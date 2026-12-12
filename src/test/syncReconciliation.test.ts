import { describe, expect, it } from 'vitest';
import {
  calculateCustomerLedgerSummary,
  calculateProductStockMilli,
} from '@/db/calculations';
import { createLedgerDatabase } from '@/db/database';
import {
  createCustomer,
  createProduct,
  recordCreditSale,
  recordPayment,
  updateCustomerMetadata,
} from '@/db/repository';
import { generateUUID } from '@/lib/uuid';
import { LocalReplicaAdapter } from '@/sync/localReplicaAdapter';
import { reconcileNow } from '@/sync/reconciler';

describe('deterministic offline-first sync reconciliation', () => {
  it('replays outbox idempotently without duplicates and converges across two devices', async () => {
    const dbA = createLedgerDatabase(`test_devA_${generateUUID()}`);
    const dbB = createLedgerDatabase(`test_devB_${generateUUID()}`);
    const replica = new LocalReplicaAdapter(`test_replica_${generateUUID()}`);

    const deviceA = '11111111-1111-4111-8111-111111111111';
    const deviceB = '22222222-2222-4222-8222-222222222222';

    try {
      // Device A records data offline
      const customer = await createCustomer(
        dbA,
        { name: 'Lakshmi Store', phone: '9988776655' },
        deviceA,
      );
      const sugar = await createProduct(
        dbA,
        {
          name: 'Sugar',
          unit: 'kg',
          unitPricePaise: 4200,
          lowStockThresholdMilli: 1000,
          openingStockMilli: 10000,
        },
        deviceA,
      );
      await recordCreditSale(
        dbA,
        {
          customerId: customer.id,
          items: [{ productId: sugar.id, quantityMilli: 2000, unitPricePaise: 4200 }],
        },
        deviceA,
      );

      // Reconnect Device A -> push 6 ops: customer, product, opening movement, ledger entry, sale_item, sale_out movement
      const firstSync = await reconcileNow(dbA, replica, deviceA);
      expect(firstSync.pushedCount).toBe(6);
      expect(await replica.countRemoteRows('ledger_entries')).toBe(1);
      expect(await replica.countRemoteRows('stock_movements')).toBe(2);

      // Simulate dropped ACK: reset outbox items on Device A to 'pending' and re-run sync
      await dbA.sync_outbox.toCollection().modify({ status: 'pending', synced: false });
      const retrySync = await reconcileNow(dbA, replica, deviceA);
      expect(retrySync.pushedCount).toBe(6);
      // Remote replica must still have ZERO duplicates
      expect(await replica.countRemoteRows('ledger_entries')).toBe(1);
      expect(await replica.countRemoteRows('stock_movements')).toBe(2);

      // Device B comes online and pulls from replica
      const devBPull = await reconcileNow(dbB, replica, deviceB);
      expect(devBPull.pulledCount).toBe(6);

      // Device B records a payment offline and edits customer phone, then syncs
      await recordPayment(
        dbB,
        { customerId: customer.id, amountPaise: 3000, paymentMethod: 'cash' },
        deviceB,
      );
      await updateCustomerMetadata(dbB, customer.id, { phone: '9000000001' }, deviceB);
      await reconcileNow(dbB, replica, deviceB);

      // Device A pulls Device B's updates -> both devices converge identically
      await reconcileNow(dbA, replica, deviceA);

      const entriesA = await dbA.ledger_entries.where('customer_id').equals(customer.id).toArray();
      const entriesB = await dbB.ledger_entries.where('customer_id').equals(customer.id).toArray();
      expect(calculateCustomerLedgerSummary(entriesA).balancePaise).toBe(5400);
      expect(calculateCustomerLedgerSummary(entriesB).balancePaise).toBe(5400);

      const movesA = await dbA.stock_movements.where('product_id').equals(sugar.id).toArray();
      const movesB = await dbB.stock_movements.where('product_id').equals(sugar.id).toArray();
      expect(calculateProductStockMilli(movesA)).toBe(8000);
      expect(calculateProductStockMilli(movesB)).toBe(8000);

      const custA = await dbA.customers.get(customer.id);
      const custB = await dbB.customers.get(customer.id);
      expect(custA?.phone).toBe('9000000001');
      expect(custB?.phone).toBe('9000000001');
    } finally {
      await dbA.delete();
      await dbB.delete();
    }
  });
});
