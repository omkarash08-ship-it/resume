import { describe, expect, it } from 'vitest';
import { calculateCustomerLedgerSummary, calculateProductStockMilli } from '@/db/calculations';
import { createLedgerDatabase } from '@/db/database';
import {
  confirmInvoicePayment,
  createCustomer,
  createInvoice,
  createProduct,
  saveMerchantSettings,
} from '@/db/repository';
import { calculateGstInvoiceTotals, calculateGstLine, GST_RATES } from '@/lib/gst';
import { buildInvoicePdf } from '@/lib/invoicePdf';
import { buildPaymentQrPayload, generateQrCodeDataUrl } from '@/lib/qr';
import { generateUUID } from '@/lib/uuid';
import { LocalReplicaAdapter } from '@/sync/localReplicaAdapter';
import { reconcileNow } from '@/sync/reconciler';

describe('GST calculation, QR code generation, PDF invoice, and offline billing sync', () => {
  it('computes GST-inclusive and GST-exclusive totals accurately across 0/5/12/18/28% rates', () => {
    expect(GST_RATES).toEqual([0, 5, 12, 18, 28]);

    // Inclusive MRP ₹118.00 at 18% GST must NOT add GST twice
    const inclusive = calculateGstLine({
      unitPricePaise: 11800,
      quantityMilli: 1000,
      gstRate: 18,
      priceIncludesGst: true,
    });
    expect(inclusive.mrpPaise).toBe(11800);
    expect(inclusive.taxablePaise).toBe(10000);
    expect(inclusive.cgstPaise).toBe(900);
    expect(inclusive.sgstPaise).toBe(900);
    expect(inclusive.totalGstPaise).toBe(1800);
    expect(inclusive.lineTotalPaise).toBe(11800);

    // Exclusive ₹100.00 at 12% GST adds ₹12.00 (₹6 + ₹6)
    const exclusive = calculateGstLine({
      unitPricePaise: 10000,
      quantityMilli: 2000,
      gstRate: 12,
      priceIncludesGst: false,
    });
    expect(exclusive.mrpPaise).toBe(20000);
    expect(exclusive.taxablePaise).toBe(20000);
    expect(exclusive.cgstPaise).toBe(1200);
    expect(exclusive.sgstPaise).toBe(1200);
    expect(exclusive.totalGstPaise).toBe(2400);
    expect(exclusive.lineTotalPaise).toBe(22400);

    const totals = calculateGstInvoiceTotals([inclusive, exclusive]);
    expect(totals.totalMrpPaise).toBe(31800);
    expect(totals.taxableAmountPaise).toBe(30000);
    expect(totals.cgstPaise).toBe(2100);
    expect(totals.sgstPaise).toBe(2100);
    expect(totals.totalGstPaise).toBe(4200);
    expect(totals.finalAmountPaise).toBe(34200);
  });

  it('generates UPI payment QR payload and offline QR code data URL', async () => {
    const upi = buildPaymentQrPayload({
      upiId: 'mahalaxmi@okicici',
      shopName: 'Mahalaxmi Store',
      amountPaise: 34250,
      invoiceNumber: 'KS-20261213-AB12CD',
      txnRef: 'TXN-AB12CD',
    });
    expect(upi.isUpiUri).toBe(true);
    expect(upi.payload).toContain('upi://pay?');
    expect(upi.payload).toContain('pa=mahalaxmi%40okicici');
    expect(upi.payload).toContain('am=342.50');
    expect(upi.payload).toContain('tr=TXN-AB12CD');

    const dataUrl = await generateQrCodeDataUrl(upi.payload);
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('creates pending invoice without reducing stock, deducts stock once confirmed, generates PDF, and syncs idempotently', async () => {
    const db = createLedgerDatabase(`test_billing_${generateUUID()}`);
    const replica = new LocalReplicaAdapter(`test_billing_replica_${generateUUID()}`);
    const deviceId = generateUUID();

    try {
      await saveMerchantSettings(
        db,
        {
          shopName: 'Mahalaxmi General Store',
          shopAddress: '14 MG Road, Bengaluru',
          merchantPhone: '9876543210',
          upiId: 'mahalaxmi@upi',
          defaultLocale: 'en',
        },
        deviceId,
      );

      const customer = await createCustomer(db, { name: 'Kiran Stores' }, deviceId);
      const oil = await createProduct(
        db,
        {
          name: 'Fortune Oil 1L',
          barcode: '8901491100099',
          unit: 'pcs',
          unitPricePaise: 15000,
          gstRate: 5,
          priceIncludesGst: true,
          lowStockThresholdMilli: 5000,
          openingStockMilli: 20000,
        },
        deviceId,
      );

      const { invoice, items } = await createInvoice(
        db,
        {
          customerId: customer.id,
          items: [{ productId: oil.id, quantityMilli: 3000 }],
        },
        deviceId,
      );

      expect(invoice.payment_status).toBe('pending');
      expect(invoice.stock_deducted).toBe(false);
      expect(invoice.final_amount_paise).toBe(45000);
      expect(invoice.qr_payload).toContain('am=450.00');
      expect(items).toHaveLength(1);

      // Stock must NOT be reduced before payment confirmation
      let oilMovements = await db.stock_movements.where('product_id').equals(oil.id).toArray();
      expect(calculateProductStockMilli(oilMovements)).toBe(20000);

      // Confirm UPI payment -> stock reduces atomically
      const confirmed = await confirmInvoicePayment(db, invoice.id, 'paid_upi', deviceId);
      expect(confirmed.payment_status).toBe('paid_upi');
      expect(confirmed.stock_deducted).toBe(true);

      // Double confirmation must NOT double-deduct stock
      await confirmInvoicePayment(db, invoice.id, 'paid_upi', deviceId);
      oilMovements = await db.stock_movements.where('product_id').equals(oil.id).toArray();
      expect(calculateProductStockMilli(oilMovements)).toBe(17000);

      // PDF invoice builds cleanly
      const doc = buildInvoicePdf(confirmed, items);
      const pdfBytes = new Uint8Array(doc.output('arraybuffer'));
      expect(pdfBytes.byteLength).toBeGreaterThan(500);
      expect(String.fromCharCode(...pdfBytes.slice(0, 5))).toBe('%PDF-');

      // Credit ledger invoice also creates ledger debit + deducts stock
      const { invoice: creditInv } = await createInvoice(
        db,
        {
          customerId: customer.id,
          items: [{ productId: oil.id, quantityMilli: 2000 }],
        },
        deviceId,
      );
      await confirmInvoicePayment(db, creditInv.id, 'credit_ledger', deviceId);
      oilMovements = await db.stock_movements.where('product_id').equals(oil.id).toArray();
      expect(calculateProductStockMilli(oilMovements)).toBe(15000);

      const ledgerEntries = await db.ledger_entries
        .where('customer_id')
        .equals(customer.id)
        .toArray();
      expect(calculateCustomerLedgerSummary(ledgerEntries).balancePaise).toBe(30000);

      // Sync twice -> zero duplicates
      const sync1 = await reconcileNow(db, replica, deviceId);
      expect(sync1.pushedCount).toBeGreaterThan(0);
      const sync2 = await reconcileNow(db, replica, deviceId);
      expect(sync2.pushedCount).toBe(0);

      const remoteInvoices = await replica.getAllRemoteRecords('invoices');
      expect(remoteInvoices).toHaveLength(2);
    } finally {
      await db.delete();
    }
  });
});
