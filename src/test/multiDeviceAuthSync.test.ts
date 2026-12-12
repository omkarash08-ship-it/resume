import { afterEach, describe, expect, it } from 'vitest';
import {
  clearCachedMerchantSession,
  readCachedMerchantSession,
  saveCachedMerchantSession,
} from '@/auth/authService';
import { calculateCustomerLedgerSummary, calculateProductStockMilli } from '@/db/calculations';
import {
  createLedgerDatabase,
  db as activeDb,
  getMerchantDbName,
  switchActiveDatabase,
} from '@/db/database';
import {
  confirmInvoicePayment,
  createCustomer,
  createInvoice,
  createProduct,
  findProductByBarcode,
  logPaymentReminder,
  recordCreditSale,
  recordPayment,
} from '@/db/repository';
import { generateUUID } from '@/lib/uuid';
import { useAppStore } from '@/store/appStore';
import { LocalReplicaAdapter } from '@/sync/localReplicaAdapter';
import { reconcileNow } from '@/sync/reconciler';

describe('Multi-device account sync, merchant isolation, and offline session persistence', () => {
  afterEach(async () => {
    clearCachedMerchantSession();
    await useAppStore.getState().logout();
  });

  it('converges Rahul ₹500 credit -> Device B ₹200 payment -> ₹300 balance plus inventory, GST invoice & reminders across two devices', async () => {
    const merchantId = generateUUID();
    const replicaName = `test_cloud_${generateUUID()}`;
    const deviceA = generateUUID();
    const deviceB = generateUUID();

    const dbA = createLedgerDatabase(`dev_a_${generateUUID()}`);
    const dbB = createLedgerDatabase(`dev_b_${generateUUID()}`);
    const replicaA = new LocalReplicaAdapter(replicaName, merchantId);
    const replicaB = replicaA.forMerchant(merchantId);

    try {
      // Device A (offline): add Rahul + ₹500 credit + Dairy Milk barcode + GST invoice + reminder
      const rahul = await createCustomer(dbA, { name: 'Rahul', phone: '9876543210' }, deviceA);
      await recordCreditSale(
        dbA,
        {
          customerId: rahul.id,
          manualAmountPaise: 50000,
          note: 'Groceries on credit',
        },
        deviceA,
      );

      const chocolate = await createProduct(
        dbA,
        {
          name: 'Dairy Milk Chocolate',
          barcode: '8901234567890',
          unit: 'pcs',
          purchasePricePaise: 1600,
          unitPricePaise: 2000,
          gstRate: 18,
          priceIncludesGst: true,
          lowStockThresholdMilli: 5000,
          openingStockMilli: 50000,
        },
        deviceA,
      );

      const { invoice } = await createInvoice(
        dbA,
        {
          customerId: rahul.id,
          customerName: 'Rahul',
          items: [{ productId: chocolate.id, quantityMilli: 2000 }],
        },
        deviceA,
      );
      await confirmInvoicePayment(dbA, invoice.id, 'paid_cash', deviceA);

      await logPaymentReminder(
        dbA,
        {
          customerId: rahul.id,
          balancePaiseSnapshot: 50000,
          channel: 'whatsapp',
          locale: 'en',
          messagePreview: 'Reminder for ₹500.00 due',
        },
        deviceA,
      );

      // Device A comes online and pushes all pending ops (9 ops: createInvoice + confirmInvoicePayment both touch invoice.id)
      const syncA1 = await reconcileNow(dbA, replicaA, deviceA, merchantId);
      expect(syncA1.pushedCount).toBe(9);

      // Device B logs into the same merchant account and pulls the 8 distinct entity rows
      const syncB1 = await reconcileNow(dbB, replicaB, deviceB, merchantId);
      expect(syncB1.pulledCount).toBe(8);

      const rahulOnB = await dbB.customers.get(rahul.id);
      expect(rahulOnB?.name).toBe('Rahul');
      const entriesOnB = await dbB.ledger_entries.where('customer_id').equals(rahul.id).toArray();
      expect(calculateCustomerLedgerSummary(entriesOnB).balancePaise).toBe(50000);

      // Barcode, stock, GST invoice, and reminder synced to Device B
      const scannedOnB = await findProductByBarcode(dbB, '8901234567890');
      expect(scannedOnB?.name).toBe('Dairy Milk Chocolate');
      const stockMovesB = await dbB.stock_movements
        .where('product_id')
        .equals(chocolate.id)
        .toArray();
      expect(calculateProductStockMilli(stockMovesB)).toBe(48000);
      const invoiceOnB = await dbB.invoices.get(invoice.id);
      expect(invoiceOnB?.payment_status).toBe('paid_cash');
      expect(await dbB.payment_reminders.count()).toBe(1);

      // Device B records a ₹200 payment and syncs
      await recordPayment(
        dbB,
        { customerId: rahul.id, amountPaise: 20000, paymentMethod: 'upi' },
        deviceB,
      );
      await reconcileNow(dbB, replicaB, deviceB, merchantId);

      // Device A syncs and receives the ₹200 payment
      await reconcileNow(dbA, replicaA, deviceA, merchantId);

      const entriesA = await dbA.ledger_entries.where('customer_id').equals(rahul.id).toArray();
      const entriesB = await dbB.ledger_entries.where('customer_id').equals(rahul.id).toArray();
      expect(calculateCustomerLedgerSummary(entriesA).balancePaise).toBe(30000);
      expect(calculateCustomerLedgerSummary(entriesB).balancePaise).toBe(30000);

      // Duplicate prevention on retry (simulated dropped ACK)
      await dbB.sync_outbox.toCollection().modify({ status: 'pending', synced: false });
      await reconcileNow(dbB, replicaB, deviceB, merchantId);
      expect(await dbB.ledger_entries.where('customer_id').equals(rahul.id).count()).toBe(2);
      expect(await replicaB.countRemoteRows('ledger_entries')).toBe(2);
    } finally {
      await dbA.delete();
      await dbB.delete();
    }
  });

  it('strictly isolates data between different merchant accounts on shared backend replica and local DBs', async () => {
    const merchantA = generateUUID();
    const merchantB = generateUUID();
    const replicaName = `test_isolation_${generateUUID()}`;
    const deviceA = generateUUID();
    const deviceB = generateUUID();

    expect(getMerchantDbName(merchantA)).not.toBe(getMerchantDbName(merchantB));

    const dbA = createLedgerDatabase(`iso_a_${generateUUID()}`);
    const dbB = createLedgerDatabase(`iso_b_${generateUUID()}`);
    const replicaA = new LocalReplicaAdapter(replicaName, merchantA);
    const replicaB = replicaA.forMerchant(merchantB);

    try {
      const custA = await createCustomer(dbA, { name: 'Merchant A Private', phone: '9000000001' }, deviceA);
      await createProduct(
        dbA,
        {
          name: 'Secret Masala A',
          barcode: '8909999000001',
          unit: 'pcs',
          unitPricePaise: 5000,
          lowStockThresholdMilli: 2000,
          openingStockMilli: 10000,
        },
        deviceA,
      );
      await reconcileNow(dbA, replicaA, deviceA, merchantA);

      // Merchant B syncs against the SAME backend replica DB
      const pullB = await reconcileNow(dbB, replicaB, deviceB, merchantB);
      expect(pullB.pulledCount).toBe(0);
      expect(await dbB.customers.get(custA.id)).toBeUndefined();
      expect(await findProductByBarcode(dbB, '8909999000001')).toBeNull();

      // Merchant B pushes its own customer; Merchant A must never receive it
      const custB = await createCustomer(dbB, { name: 'Merchant B Private', phone: '9000000002' }, deviceB);
      await reconcileNow(dbB, replicaB, deviceB, merchantB);
      const pullA = await reconcileNow(dbA, replicaA, deviceA, merchantA);
      expect(pullA.pulledCount).toBe(0);
      expect(await dbA.customers.get(custB.id)).toBeUndefined();
    } finally {
      await dbA.delete();
      await dbB.delete();
    }
  });

  it('persists offline cached session for Remember Me, isolates per-merchant IndexedDB on switch, and clears on logout', async () => {
    const merchant1 = {
      merchantId: generateUUID(),
      email: 'shop1@khatastock.local',
      fullName: 'Asha Rao',
      shopName: 'Rao Kirana',
      phone: '9880011223',
      rememberMe: true,
    };
    const merchant2 = {
      merchantId: generateUUID(),
      email: 'shop2@khatastock.local',
      fullName: 'Ramesh Nair',
      shopName: 'Nair Traders',
      phone: '9880044556',
      rememberMe: false,
    };

    saveCachedMerchantSession(merchant1);
    expect(readCachedMerchantSession()?.merchantId).toBe(merchant1.merchantId);

    switchActiveDatabase(merchant1.merchantId);
    expect(activeDb.name).toBe(getMerchantDbName(merchant1.merchantId));
    await createCustomer(activeDb, { name: 'Merchant1 Only Customer' });
    expect(await activeDb.customers.count()).toBe(1);

    switchActiveDatabase(merchant2.merchantId);
    expect(activeDb.name).toBe(getMerchantDbName(merchant2.merchantId));
    expect(await activeDb.customers.count()).toBe(0);

    // Non-remembered sessions should NOT persist to localStorage (only tab-scoped sessionStorage)
    saveCachedMerchantSession(merchant2);
    expect(window.localStorage.getItem('khatastock_auth_session_v1')).toBeNull();
    expect(readCachedMerchantSession()?.merchantId).toBe(merchant2.merchantId);

    useAppStore.getState().completeAuthSignIn(merchant1);
    expect(useAppStore.getState().authStatus).toBe('authenticated');

    await useAppStore.getState().logout();
    expect(useAppStore.getState().authStatus).toBe('unauthenticated');
    expect(useAppStore.getState().authSession).toBeNull();
    expect(readCachedMerchantSession()).toBeNull();
  });
});
