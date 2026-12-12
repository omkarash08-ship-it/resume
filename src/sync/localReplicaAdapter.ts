import Dexie, { type EntityTable } from 'dexie';
import type { BaseRecord, LedgerEntry, SyncEntityTable, SyncOutboxItem } from '@/db/schemas';
import {
  APPEND_ONLY_TABLES,
  compareLwwTuple,
  type RemoteChangeEnvelope,
  type SyncBackendAdapter,
  type SyncPullResult,
  type SyncPushResult,
} from './types';

interface RemoteRow {
  server_seq?: number;
  entity_table: SyncEntityTable;
  record_id: string;
  record: BaseRecord & Record<string, unknown>;
}

class RemoteReplicaDatabase extends Dexie {
  rows!: EntityTable<RemoteRow, 'server_seq'>;

  constructor(dbName: string) {
    super(dbName);
    this.version(1).stores({
      rows: '++server_seq, [entity_table+record_id], entity_table, record_id',
    });
  }
}

/**
 * Deterministic remote replica stored in a separate IndexedDB database.
 * Mirrors the exact idempotency and LWW rules enforced by supabase/schema.sql
 * so offline queuing, retries, and duplicate-free reconciliation work out of the box.
 */
export class LocalReplicaAdapter implements SyncBackendAdapter {
  readonly mode = 'local-replica' as const;
  private readonly remoteDb: RemoteReplicaDatabase;

  constructor(dbName = 'khatastock_remote_replica') {
    this.remoteDb = new RemoteReplicaDatabase(dbName);
  }

  async pushBatch(ops: SyncOutboxItem[]): Promise<SyncPushResult> {
    const ackedIds: string[] = [];

    await this.remoteDb.transaction('rw', this.remoteDb.rows, async () => {
      for (const op of ops) {
        const parsed = JSON.parse(op.payload_json) as BaseRecord & Record<string, unknown>;
        const table = op.entity_table;
        const normalizedRecord = { ...parsed, synced: true };

        const existing = await this.remoteDb.rows
          .where('[entity_table+record_id]')
          .equals([table, parsed.id])
          .first();

        if (APPEND_ONLY_TABLES.has(table)) {
          if (existing) {
            // Idempotent retry: already applied on server; ACK without creating duplicate
            ackedIds.push(op.id);
            continue;
          }

          if (table === 'ledger_entries') {
            const candidate = parsed as unknown as LedgerEntry;
            if (candidate.reverses_entry_id) {
              const allEntries = await this.remoteDb.rows
                .where('entity_table')
                .equals('ledger_entries')
                .toArray();
              const dupReversal = allEntries.some(
                (r) =>
                  (r.record as unknown as LedgerEntry).reverses_entry_id ===
                    candidate.reverses_entry_id && r.record.deleted_at === null,
              );
              if (dupReversal) {
                ackedIds.push(op.id);
                continue;
              }
            }
          }

          await this.remoteDb.rows.add({
            entity_table: table,
            record_id: parsed.id,
            record: normalizedRecord,
          });
          ackedIds.push(op.id);
          continue;
        }

        // Mutable metadata table: deterministic LWW by (updated_at, device_id)
        if (!existing) {
          await this.remoteDb.rows.add({
            entity_table: table,
            record_id: parsed.id,
            record: normalizedRecord,
          });
        } else {
          const cmp = compareLwwTuple(
            parsed.updated_at,
            parsed.device_id,
            existing.record.updated_at,
            existing.record.device_id,
          );
          if (cmp > 0 && existing.server_seq !== undefined) {
            // Re-insert with a new server_seq so incremental pull cursors pick up the update
            await this.remoteDb.rows.delete(existing.server_seq);
            await this.remoteDb.rows.add({
              entity_table: table,
              record_id: parsed.id,
              record: normalizedRecord,
            });
          }
        }
        ackedIds.push(op.id);
      }
    });

    return { ackedIds };
  }

  async pullSince(afterSeq: number): Promise<SyncPullResult> {
    const rows = await this.remoteDb.rows.where('server_seq').above(afterSeq).sortBy('server_seq');
    const changes: RemoteChangeEnvelope[] = rows
      .filter((r): r is RemoteRow & { server_seq: number } => typeof r.server_seq === 'number')
      .map((r) => ({
        server_seq: r.server_seq,
        entity_table: r.entity_table,
        record: r.record,
      }));

    const lastChange = changes[changes.length - 1];
    const latestSeq = lastChange ? lastChange.server_seq : afterSeq;
    return { changes, latestSeq };
  }

  async countRemoteRows(table?: SyncEntityTable): Promise<number> {
    if (!table) return this.remoteDb.rows.count();
    return this.remoteDb.rows.where('entity_table').equals(table).count();
  }

  async getAllRemoteRecords<T extends BaseRecord>(table: SyncEntityTable): Promise<T[]> {
    const rows = await this.remoteDb.rows.where('entity_table').equals(table).toArray();
    return rows.map((r) => r.record as unknown as T);
  }
}
