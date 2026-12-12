import type { Table } from 'dexie';
import type { LedgerDatabase } from '@/db/database';
import { DEFAULT_SYNC_STATE_KEY } from '@/db/repository';
import type { BaseRecord, LedgerEntry, SyncEntityTable, SyncOutboxItem } from '@/db/schemas';
import { nowISO } from '@/lib/utils';
import { generateUUID, getOrCreateDeviceId } from '@/lib/uuid';
import { isSupabaseConfigured } from './config';
import {
  DEFAULT_REPLICA_MERCHANT_ID,
  LocalReplicaAdapter,
} from './localReplicaAdapter';
import {
  APPEND_ONLY_TABLES,
  compareLwwTuple,
  type ReconcileSummary,
  type SyncBackendAdapter,
} from './types';

const defaultAdapters = new Map<string, SyncBackendAdapter>();
let inFlightSync: Promise<ReconcileSummary> | null = null;

export async function getDefaultSyncAdapter(
  merchantId = DEFAULT_REPLICA_MERCHANT_ID,
): Promise<SyncBackendAdapter> {
  const cached = defaultAdapters.get(merchantId);
  if (cached) return cached;
  let adapter: SyncBackendAdapter;
  if (isSupabaseConfigured()) {
    const { SupabaseAdapter } = await import('./supabaseAdapter');
    adapter = new SupabaseAdapter();
  } else {
    adapter = new LocalReplicaAdapter(undefined, merchantId);
  }
  defaultAdapters.set(merchantId, adapter);
  return adapter;
}

function getDexieTable(
  db: LedgerDatabase,
  tableName: SyncEntityTable,
): Table<BaseRecord & Record<string, unknown>, string> {
  return db[tableName] as unknown as Table<BaseRecord & Record<string, unknown>, string>;
}

/**
 * Deterministic outbox sort: (client_seq ASC, created_at ASC, id ASC).
 */
export function sortOutboxDeterministic(items: SyncOutboxItem[]): SyncOutboxItem[] {
  return [...items].sort((a, b) => {
    if (a.client_seq !== b.client_seq) return a.client_seq - b.client_seq;
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

async function runReconcile(
  db: LedgerDatabase,
  adapter: SyncBackendAdapter,
  deviceId: string,
): Promise<ReconcileSummary> {
  const BATCH_SIZE = 50;
  let pushedCount = 0;
  let pulledCount = 0;
  let dedupedOrIgnoredCount = 0;

  // 1. PUSH PHASE (deterministic ordered outbox replay)
  const pendingItems = await db.sync_outbox
    .filter((item) => item.deleted_at === null && (item.status === 'pending' || item.status === 'failed'))
    .toArray();

  const ordered = sortOutboxDeterministic(pendingItems);

  for (let i = 0; i < ordered.length; i += BATCH_SIZE) {
    const batch = ordered.slice(i, i + BATCH_SIZE);
    try {
      const { ackedIds } = await adapter.pushBatch(batch);
      const ackSet = new Set(ackedIds);
      const ackNow = nowISO();

      await db.transaction(
        'rw',
        [
          db.sync_outbox,
          db.customers,
          db.products,
          db.ledger_entries,
          db.sale_items,
          db.stock_movements,
          db.payment_reminders,
          db.merchant_settings,
          db.invoices,
          db.invoice_items,
        ],
        async () => {
          for (const op of batch) {
            if (!ackSet.has(op.id)) continue;

            await db.sync_outbox.update(op.id, {
              status: 'acked',
              synced: true,
              updated_at: ackNow,
              last_error: null,
            });
            pushedCount += 1;

            const payload = JSON.parse(op.payload_json) as BaseRecord;
            const targetTable = getDexieTable(db, op.entity_table);
            const currentLocal = await targetTable.get(op.entity_id);
            if (currentLocal && currentLocal.updated_at === payload.updated_at) {
              await targetTable.update(op.entity_id, { synced: true });
            }
          }
        },
      );
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Sync push failed';
      const failNow = nowISO();
      await db.transaction('rw', db.sync_outbox, async () => {
        for (const op of batch) {
          await db.sync_outbox.update(op.id, {
            status: 'failed',
            attempt_count: op.attempt_count + 1,
            last_error: errMsg,
            updated_at: failNow,
          });
        }
      });
      throw err;
    }
  }

  // 2. PULL PHASE (cursor-based deterministic merge)
  const syncStateRow = await db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first();
  const afterSeq = syncStateRow?.last_pulled_seq ?? 0;
  const { changes, latestSeq } = await adapter.pullSince(afterSeq);
  const syncDoneAt = nowISO();

  await db.transaction(
    'rw',
    [
      db.sync_state,
      db.customers,
      db.products,
      db.ledger_entries,
      db.sale_items,
      db.stock_movements,
      db.payment_reminders,
      db.merchant_settings,
      db.invoices,
      db.invoice_items,
    ],
    async () => {
      for (const change of changes) {
        const table = getDexieTable(db, change.entity_table);
        const existing = await table.get(change.record.id);

        if (APPEND_ONLY_TABLES.has(change.entity_table)) {
          if (existing) {
            dedupedOrIgnoredCount += 1;
            continue;
          }

          if (change.entity_table === 'ledger_entries') {
            const incomingEntry = change.record as unknown as LedgerEntry;
            if (incomingEntry.reverses_entry_id) {
              const dupReversal = await db.ledger_entries
                .where('reverses_entry_id')
                .equals(incomingEntry.reverses_entry_id)
                .filter((e) => e.deleted_at === null)
                .first();
              if (dupReversal) {
                dedupedOrIgnoredCount += 1;
                continue;
              }
            }
          }

          await table.add({ ...change.record, synced: true });
          pulledCount += 1;
          continue;
        }

        // Mutable metadata table: LWW merge without clobbering newer local edits
        if (!existing) {
          await table.add({ ...change.record, synced: true });
          pulledCount += 1;
        } else {
          const cmp = compareLwwTuple(
            change.record.updated_at,
            change.record.device_id,
            existing.updated_at,
            existing.device_id,
          );
          if (cmp > 0) {
            await table.put({ ...change.record, synced: true });
            pulledCount += 1;
          } else {
            dedupedOrIgnoredCount += 1;
          }
        }
      }

      if (syncStateRow) {
        await db.sync_state.update(syncStateRow.id, {
          last_pulled_seq: latestSeq,
          last_synced_at: syncDoneAt,
          updated_at: syncDoneAt,
          synced: true,
        });
      } else {
        await db.sync_state.add({
          id: generateUUID(),
          key: DEFAULT_SYNC_STATE_KEY,
          last_pulled_seq: latestSeq,
          next_client_seq: 1,
          last_synced_at: syncDoneAt,
          created_at: syncDoneAt,
          updated_at: syncDoneAt,
          device_id: deviceId,
          synced: true,
          deleted_at: null,
        });
      }
    },
  );

  return {
    pushedCount,
    pulledCount,
    dedupedOrIgnoredCount,
    latestSeq,
    syncedAt: syncDoneAt,
  };
}

export async function reconcileNow(
  db: LedgerDatabase,
  adapter?: SyncBackendAdapter,
  deviceId = getOrCreateDeviceId(),
  merchantId?: string,
): Promise<ReconcileSummary> {
  if (inFlightSync) {
    return inFlightSync;
  }
  const resolvedAdapter = adapter ?? (await getDefaultSyncAdapter(merchantId));
  inFlightSync = runReconcile(db, resolvedAdapter, deviceId).finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
