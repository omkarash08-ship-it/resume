import { describe, expect, it } from 'vitest';
import { calculateProductStockMap, calculateProductStockMilli } from '@/db/calculations';
import { createLedgerDatabase } from '@/db/database';
import {
  createCustomer,
  createProduct,
  findProductByBarcode,
  recordCreditSale,
  recordStockMovement,
} from '@/db/repository';
import {
  provisionPrefedBarcodeProduct,
  SAMPLE_PRODUCTS,
  seedSampleProducts,
} from '@/db/sampleCatalog';
import { classifyBarcodeFormat, isValidBarcode, normalizeBarcode } from '@/lib/barcode';
import { generateUUID } from '@/lib/uuid';
import { LocalReplicaAdapter } from '@/sync/localReplicaAdapter';
import { reconcileNow } from '@/sync/reconciler';

describe('offline barcode validation, product lookup, stock updates, and sync', () => {
  it('validates and classifies EAN-13, EAN-8, UPC-A, UPC-E, and Code 128 barcodes', () => {
    expect(classifyBarcodeFormat('8901030895524')).toBe('EAN-13');
    expect(classifyBarcodeFormat('96385074')).toBe('EAN-8');
    expect(classifyBarcodeFormat('036000291452')).toBe('UPC-A');
    expect(classifyBarcodeFormat('0123456')).toBe('UPC-E');
    expect(classifyBarcodeFormat('KS-ITEM-128A')).toBe('Code 128');

    expect(isValidBarcode('')).toBe(false);
    expect(isValidBarcode('12')).toBe(false);
    expect(normalizeBarcode('  8901030895524\r\n ')).toBe('8901030895524');
  });

  it('prevents duplicate barcodes, updates stock on scan, and reconciles offline queue without duplicates', async () => {
    const db = createLedgerDatabase(`test_barcode_${generateUUID()}`);
    const replica = new LocalReplicaAdapter(`test_barcode_replica_${generateUUID()}`);
    const deviceId = generateUUID();

    try {
      const salt = await createProduct(
        db,
        {
          name: 'Tata Salt 1 kg',
          barcode: '8901030895524',
          unit: 'pcs',
          purchasePricePaise: 2200,
          unitPricePaise: 2800,
          lowStockThresholdMilli: 5000,
          openingStockMilli: 6000,
        },
        deviceId,
      );

      expect(salt.barcode).toBe('8901030895524');
      expect(salt.purchase_price_paise).toBe(2200);
      expect(salt.unit_price_paise).toBe(2800);

      // Duplicate barcode must be rejected
      await expect(
        createProduct(
          db,
          {
            name: 'Duplicate Salt',
            barcode: '8901030895524',
            unit: 'pcs',
            unitPricePaise: 2800,
            lowStockThresholdMilli: 2000,
          },
          deviceId,
        ),
      ).rejects.toThrow('DUPLICATE_BARCODE');

      // Offline lookup by barcode
      const found = await findProductByBarcode(db, ' 8901030895524 ');
      expect(found?.id).toBe(salt.id);

      // Scan stock addition (+4 pcs => 10 pcs)
      await recordStockMovement(
        db,
        { productId: salt.id, movementType: 'purchase_in', quantityMilli: 4000 },
        deviceId,
      );

      // Scan sale reduction (-6 pcs => 4 pcs, triggers low-stock <= 5 pcs)
      const customer = await createCustomer(db, { name: 'Asha Store' }, deviceId);
      await recordCreditSale(
        db,
        {
          customerId: customer.id,
          items: [{ productId: salt.id, quantityMilli: 6000, unitPricePaise: 2800 }],
        },
        deviceId,
      );

      const movements = await db.stock_movements.where('product_id').equals(salt.id).toArray();
      expect(calculateProductStockMilli(movements)).toBe(4000);

      // Offline sync reconciliation pushes unique stock transactions without duplicates
      const firstSync = await reconcileNow(db, replica, deviceId);
      expect(firstSync.pushedCount).toBeGreaterThan(0);

      const secondSync = await reconcileNow(db, replica, deviceId);
      expect(secondSync.pushedCount).toBe(0);

      const remoteMovements = await replica.getAllRemoteRecords('stock_movements');
      expect(remoteMovements).toHaveLength(movements.length);
    } finally {
      await db.delete();
    }
  });

  it('preloads all 11 sample products idempotently, recognizes every sample barcode, and updates/syncs stock', async () => {
    const db = createLedgerDatabase(`test_sample_catalog_${generateUUID()}`);
    const replica = new LocalReplicaAdapter(`test_sample_replica_${generateUUID()}`);
    const deviceId = generateUUID();

    try {
      const firstInserted = await seedSampleProducts(db, deviceId);
      expect(firstInserted).toBe(11);

      // Re-seeding must be a no-op with zero duplicates
      const secondInserted = await seedSampleProducts(db, deviceId);
      expect(secondInserted).toBe(0);

      const expectedSamples: Array<[string, string, number, number]> = [
        ['8901719100012', 'Parle-G Biscuits', 1000, 100000],
        ['8901234567890', 'Dairy Milk Chocolate', 2000, 50000],
        ['8901058001234', 'Maggi Noodles', 1400, 80000],
        ['8901764012345', 'Coca-Cola', 4000, 60000],
        ['8901491100012', 'Lays Chips', 2000, 70000],
        ['8901725112345', 'Aashirvaad Atta', 25000, 30000],
        ['8904043901234', 'Tata Salt', 2800, 40000],
        ['8901262150012', 'Amul Butter', 5800, 25000],
        ['8901030891234', 'Red Label Tea', 12000, 20000],
        ['8901314001234', 'Colgate Toothpaste', 5500, 35000],
        ['890233501472', 'Bourbon Biscuits', 2000, 50000],
      ];

      expect(SAMPLE_PRODUCTS).toHaveLength(11);
      const movements = await db.stock_movements.toArray();
      const stockMap = calculateProductStockMap(movements);

      for (const [barcode, name, pricePaise, stockMilli] of expectedSamples) {
        const found = await findProductByBarcode(db, barcode);
        expect(found).not.toBeNull();
        expect(found?.name).toBe(name);
        expect(found?.unit_price_paise).toBe(pricePaise);
        expect(stockMap.get(found!.id)).toBe(stockMilli);
      }

      // Unknown barcode returns null
      expect(await findProductByBarcode(db, '9999999999999')).toBeNull();

      // Hidden pre-fed barcode 8902335014672 must NOT exist in DB before scanning
      expect(await findProductByBarcode(db, '8902335014672')).toBeNull();

      // Scanning 8902335014672 provisions Bourbon Biscuits once without duplicates
      const provisioned = await provisionPrefedBarcodeProduct(db, '8902335014672', deviceId);
      expect(provisioned?.name).toBe('Bourbon Biscuits');
      expect(provisioned?.unit_price_paise).toBe(2000);
      const provisionedAgain = await provisionPrefedBarcodeProduct(db, '8902335014672', deviceId);
      expect(provisionedAgain?.id).toBe(provisioned?.id);
      const matchingRows = await db.products.where('barcode').equals('8902335014672').toArray();
      expect(matchingRows).toHaveLength(1);

      // Add Stock (+10) & Sell Product (-5) on Parle-G Biscuits
      const parleg = await findProductByBarcode(db, '8901719100012');
      await recordStockMovement(
        db,
        { productId: parleg!.id, movementType: 'purchase_in', quantityMilli: 10000 },
        deviceId,
      );
      await recordStockMovement(
        db,
        { productId: parleg!.id, movementType: 'sale_out', quantityMilli: 5000 },
        deviceId,
      );

      const parlegMovements = await db.stock_movements
        .where('product_id')
        .equals(parleg!.id)
        .toArray();
      expect(calculateProductStockMilli(parlegMovements)).toBe(105000);

      // Sync offline queue cleanly without duplicates
      const sync1 = await reconcileNow(db, replica, deviceId);
      expect(sync1.pushedCount).toBe(26); // 11 sample + 1 pre-fed (x2 ops each) + 2 stock updates
      const sync2 = await reconcileNow(db, replica, deviceId);
      expect(sync2.pushedCount).toBe(0);
    } finally {
      await db.delete();
    }
  });
});
