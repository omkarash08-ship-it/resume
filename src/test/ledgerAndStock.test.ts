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
  recordStockMovement,
  reverseLedgerEntry,
} from '@/db/repository';
import { generateUUID } from '@/lib/uuid';

describe('append-only ledger and movement-based inventory', () => {
  it('computes customer balances from entries and stock from movements, supporting atomic reversals', async () => {
    const db = createLedgerDatabase(`test_ledger_${generateUUID()}`);
    const deviceId = generateUUID();

    try {
      const customer = await createCustomer(db, { name: 'Ramesh', phone: '9876543210' }, deviceId);
      expect('balance' in customer).toBe(false);
      expect(customer.device_id).toBe(deviceId);
      expect(customer.synced).toBe(false);
      expect(customer.deleted_at).toBeNull();

      const rice = await createProduct(
        db,
        {
          name: 'Sona Masoori Rice',
          unit: 'kg',
          unitPricePaise: 4550,
          lowStockThresholdMilli: 2000,
          openingStockMilli: 5000,
        },
        deviceId,
      );
      expect('stock' in rice).toBe(false);

      // Stock purchase +5 kg => total 10 kg
      await recordStockMovement(
        db,
        { productId: rice.id, movementType: 'purchase_in', quantityMilli: 5000 },
        deviceId,
      );

      // Itemized credit sale: 2.5 kg * ₹45.50 = ₹113.75 (11375 paise)
      const saleEntry = await recordCreditSale(
        db,
        {
          customerId: customer.id,
          items: [{ productId: rice.id, quantityMilli: 2500, unitPricePaise: 4550 }],
          note: 'Rice bag',
        },
        deviceId,
      );
      expect(saleEntry.amount_paise).toBe(11375);

      // Partial payment: ₹50.00 (5000 paise)
      await recordPayment(
        db,
        { customerId: customer.id, amountPaise: 5000, paymentMethod: 'upi' },
        deviceId,
      );

      let entries = await db.ledger_entries.where('customer_id').equals(customer.id).toArray();
      let summary = calculateCustomerLedgerSummary(entries);
      expect(summary.balancePaise).toBe(6375);

      let movements = await db.stock_movements.where('product_id').equals(rice.id).toArray();
      expect(calculateProductStockMilli(movements)).toBe(7500); // 10 - 2.5 = 7.5 kg

      // Reverse the credit sale (append-only, restores 2.5 kg stock)
      const reversal = await reverseLedgerEntry(
        db,
        { entryId: saleEntry.id, reason: 'Returned bag' },
        deviceId,
      );
      expect(reversal.entry_type).toBe('reversal');
      expect(reversal.reverses_entry_id).toBe(saleEntry.id);

      entries = await db.ledger_entries.where('customer_id').equals(customer.id).toArray();
      summary = calculateCustomerLedgerSummary(entries);
      expect(summary.balancePaise).toBe(-5000); // Payment remains as advance
      expect(summary.reversedEntryIds.has(saleEntry.id)).toBe(true);

      movements = await db.stock_movements.where('product_id').equals(rice.id).toArray();
      expect(calculateProductStockMilli(movements)).toBe(10000);

      // Double-reversal must be blocked
      await expect(
        reverseLedgerEntry(db, { entryId: saleEntry.id, reason: 'Duplicate' }, deviceId),
      ).rejects.toThrow('ALREADY_REVERSED');
    } finally {
      await db.delete();
    }
  });
});
