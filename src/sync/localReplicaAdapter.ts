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
  merchant_id: string;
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
    this.version(2)
      .stores({
        rows: '++server_seq, [merchant_id+entity_table+record_id], merchant_id, entity_table, record_id',
      })
      .upgrade(async (tx) => {
        await tx
          .table('rows')
          .toCollection()
          .modify((row: Partial<RemoteRow>) => {
            if (!row.merchant_id) row.merchant_id = 'default';
          });
      });
  }
}

export const DEFAULT_REPLICA_MERCHANT_ID = '00000000-0000-4000-8000-000000000000';

/**
 * Deterministic remote replica stored in a separate IndexedDB database.
 * Mirrors the exact merchant_id isolation, idempotency, and LWW rules enforced by supabase/schema.sql.
 */
export class LocalReplicaAdapter implements SyncBackendAdapter {
  readonly mode = 'local-replica' as const;
  private readonly remoteDb: RemoteReplicaDatabase;
  private readonly merchantId: string;

  constructor(dbName = 'khatastock_remote_replica', merchantId = DEFAULT_REPLICA_MERCHANT_ID) {
    this.remoteDb = new RemoteReplicaDatabase(dbName);
    this.merchantId = merchantId;
  }

  forMerchant(merchantId: string): LocalReplicaAdapter {
    return new LocalReplicaAdapter(this.remoteDb.name, merchantId);
  }

  async pushBatch(ops: SyncOutboxItem[]): Promise<SyncPushResult> {
    const ackedIds: string[] = [];
    const scopeMerchantId = this.merchantId;

    await this.remoteDb.transaction('rw', this.remoteDb.rows, async () => {
      for (const op of ops) {
        const parsed = JSON.parse(op.payload_json) as BaseRecord & Record<string, unknown>;
        const table = op.entity_table;
        const normalizedRecord = {
          ...parsed,
          merchant_id: scopeMerchantId,
          synced: true,
        };

        const existing = await this.remoteDb.rows
          .where('[merchant_id+entity_table+record_id]')
          .equals([scopeMerchantId, table, parsed.id])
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
                .where('merchant_id')
                .equals(scopeMerchantId)
                .filter((r) => r.entity_table === 'ledger_entries')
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
            merchant_id: scopeMerchantId,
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
            merchant_id: scopeMerchantId,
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
            await this.remoteDb.rows.delete(existing.server_seq);
            await this.remoteDb.rows.add({
              merchant_id: scopeMerchantId,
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
    const scopedRows = rows.filter(
      (r): r is RemoteRow & { server_seq: number } =>
        typeof r.server_seq === 'number' && r.merchant_id === this.merchantId,
    );

    const changes: RemoteChangeEnvelope[] = scopedRows.map((r) => ({
      server_seq: r.server_seq,
      entity_table: r.entity_table,
      record: r.record,
    }));

    const lastRow = rows[rows.length - 1];
    const latestSeq = lastRow?.server_seq ?? afterSeq;
    return { changes, latestSeq };
  }

  async countRemoteRows(table?: SyncEntityTable): Promise<number> {
    return this.remoteDb.rows
      .where('merchant_id')
      .equals(this.merchantId)
      .filter((r) => (!table ? true : r.entity_table === table))
      .count();
  }

  async getAllRemoteRecords<T extends BaseRecord>(table: SyncEntityTable): Promise<T[]> {
    const rows = await this.remoteDb.rows
      .where('merchant_id')
      .equals(this.merchantId)
      .filter((r) => r.entity_table === table)
      .toArray();
    return rows.map((r) => r.record as unknown as T);
  }
}
