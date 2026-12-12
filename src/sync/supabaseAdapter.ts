import { getSupabaseClient } from '@/auth/supabaseClient';
import type { BaseRecord, SyncEntityTable, SyncOutboxItem } from '@/db/schemas';
import type {
  RemoteChangeEnvelope,
  SyncBackendAdapter,
  SyncPullResult,
  SyncPushResult,
} from './types';

const SYNC_TABLES: SyncEntityTable[] = [
  'customers',
  'products',
  'merchant_settings',
  'ledger_entries',
  'sale_items',
  'stock_movements',
  'payment_reminders',
  'invoices',
  'invoice_items',
];

export class SupabaseAdapter implements SyncBackendAdapter {
  readonly mode = 'supabase' as const;

  private getClient() {
    const client = getSupabaseClient();
    if (!client) {
      throw new Error('Supabase is not configured');
    }
    return client;
  }

  async pushBatch(ops: SyncOutboxItem[]): Promise<SyncPushResult> {
    const client = this.getClient();
    const serializedOps = ops.map((op) => ({
      id: op.id,
      entity_table: op.entity_table,
      entity_id: op.entity_id,
      operation: op.operation,
      payload: JSON.parse(op.payload_json) as Record<string, unknown>,
      client_seq: op.client_seq,
    }));

    const { data, error } = await client.rpc('reconcile_push_batch', {
      ops: serializedOps,
    });

    if (error) {
      throw new Error(`Supabase push failed: ${error.message}`);
    }

    const ackedIds = Array.isArray((data as { acked_ids?: unknown })?.acked_ids)
      ? ((data as { acked_ids: string[] }).acked_ids)
      : [];
    return { ackedIds };
  }

  async pullSince(afterSeq: number): Promise<SyncPullResult> {
    const client = this.getClient();
    const { data: userData } = await client.auth.getUser();
    const merchantId = userData.user?.id;
    if (!merchantId) {
      throw new Error('Authentication required for sync pull');
    }

    const changes: RemoteChangeEnvelope[] = [];
    let latestSeq = afterSeq;

    for (const table of SYNC_TABLES) {
      const { data, error } = await client
        .from(table)
        .select('*')
        .eq('merchant_id', merchantId)
        .gt('server_seq', afterSeq)
        .order('server_seq', { ascending: true });

      if (error) {
        throw new Error(`Supabase pull failed on ${table}: ${error.message}`);
      }

      for (const row of data ?? []) {
        const { server_seq, ...rest } = row as Record<string, unknown> & { server_seq: number };
        if (typeof server_seq === 'number' && server_seq > latestSeq) {
          latestSeq = server_seq;
        }
        changes.push({
          server_seq: Number(server_seq ?? 0),
          entity_table: table,
          record: { ...(rest as unknown as BaseRecord), synced: true },
        });
      }
    }

    changes.sort((a, b) => a.server_seq - b.server_seq);
    return { changes, latestSeq };
  }
}
