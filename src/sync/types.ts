import type { BaseRecord, SyncEntityTable, SyncOutboxItem } from '@/db/schemas';

export interface RemoteChangeEnvelope {
  server_seq: number;
  entity_table: SyncEntityTable;
  record: BaseRecord & Record<string, unknown>;
}

export interface SyncPushResult {
  ackedIds: string[];
}

export interface SyncPullResult {
  changes: RemoteChangeEnvelope[];
  latestSeq: number;
}

export interface SyncBackendAdapter {
  readonly mode: 'local-replica' | 'supabase';
  pushBatch(ops: SyncOutboxItem[]): Promise<SyncPushResult>;
  pullSince(afterSeq: number): Promise<SyncPullResult>;
}

export interface ReconcileSummary {
  pushedCount: number;
  pulledCount: number;
  dedupedOrIgnoredCount: number;
  latestSeq: number;
  syncedAt: string;
}

export const APPEND_ONLY_TABLES = new Set<SyncEntityTable>([
  'ledger_entries',
  'sale_items',
  'stock_movements',
  'payment_reminders',
  'invoice_items',
]);

export function compareLwwTuple(
  aUpdatedAt: string,
  aDeviceId: string,
  bUpdatedAt: string,
  bDeviceId: string,
): number {
  const aMs = Date.parse(aUpdatedAt);
  const bMs = Date.parse(bUpdatedAt);
  if (aMs !== bMs) {
    return aMs > bMs ? 1 : -1;
  }
  if (aDeviceId === bDeviceId) return 0;
  return aDeviceId > bDeviceId ? 1 : -1;
}
