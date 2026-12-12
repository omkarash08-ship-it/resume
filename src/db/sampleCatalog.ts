import type { LedgerDatabase } from './database';
import {
  ProductSchema,
  StockMovementSchema,
  SyncOutboxSchema,
  SyncStateSchema,
  type Product,
  type ProductUnit,
} from './schemas';
import { DEFAULT_SYNC_STATE_KEY } from './repository';
import { nowISO } from '@/lib/utils';
import { generateUUID, getOrCreateDeviceId } from '@/lib/uuid';

export interface SampleProductSeed {
  id: string;
  openingMovementId: string;
  name: string;
  barcode: string;
  unit: ProductUnit;
  unitPricePaise: number;
  purchasePricePaise: number;
  openingStockMilli: number;
  lowStockThresholdMilli: number;
}

export const SAMPLE_PRODUCTS: readonly SampleProductSeed[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    openingMovementId: '20000000-0000-4000-8000-000000000001',
    name: 'Parle-G Biscuits',
    barcode: '8901719100012',
    unit: 'pcs',
    unitPricePaise: 1000,
    purchasePricePaise: 800,
    openingStockMilli: 100000,
    lowStockThresholdMilli: 10000,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    openingMovementId: '20000000-0000-4000-8000-000000000002',
    name: 'Dairy Milk Chocolate',
    barcode: '8901234567890',
    unit: 'pcs',
    unitPricePaise: 2000,
    purchasePricePaise: 1600,
    openingStockMilli: 50000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    openingMovementId: '20000000-0000-4000-8000-000000000003',
    name: 'Maggi Noodles',
    barcode: '8901058001234',
    unit: 'pcs',
    unitPricePaise: 1400,
    purchasePricePaise: 1100,
    openingStockMilli: 80000,
    lowStockThresholdMilli: 10000,
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    openingMovementId: '20000000-0000-4000-8000-000000000004',
    name: 'Coca-Cola',
    barcode: '8901764012345',
    unit: 'pcs',
    unitPricePaise: 4000,
    purchasePricePaise: 3200,
    openingStockMilli: 60000,
    lowStockThresholdMilli: 10000,
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    openingMovementId: '20000000-0000-4000-8000-000000000005',
    name: 'Lays Chips',
    barcode: '8901491100012',
    unit: 'pcs',
    unitPricePaise: 2000,
    purchasePricePaise: 1600,
    openingStockMilli: 70000,
    lowStockThresholdMilli: 10000,
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    openingMovementId: '20000000-0000-4000-8000-000000000006',
    name: 'Aashirvaad Atta',
    barcode: '8901725112345',
    unit: 'pcs',
    unitPricePaise: 25000,
    purchasePricePaise: 22000,
    openingStockMilli: 30000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    openingMovementId: '20000000-0000-4000-8000-000000000007',
    name: 'Tata Salt',
    barcode: '8904043901234',
    unit: 'pcs',
    unitPricePaise: 2800,
    purchasePricePaise: 2200,
    openingStockMilli: 40000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    openingMovementId: '20000000-0000-4000-8000-000000000008',
    name: 'Amul Butter',
    barcode: '8901262150012',
    unit: 'pcs',
    unitPricePaise: 5800,
    purchasePricePaise: 5000,
    openingStockMilli: 25000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000009',
    openingMovementId: '20000000-0000-4000-8000-000000000009',
    name: 'Red Label Tea',
    barcode: '8901030891234',
    unit: 'pcs',
    unitPricePaise: 12000,
    purchasePricePaise: 10200,
    openingStockMilli: 20000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000010',
    openingMovementId: '20000000-0000-4000-8000-000000000010',
    name: 'Colgate Toothpaste',
    barcode: '8901314001234',
    unit: 'pcs',
    unitPricePaise: 5500,
    purchasePricePaise: 4600,
    openingStockMilli: 35000,
    lowStockThresholdMilli: 5000,
  },
  {
    id: '10000000-0000-4000-8000-000000000011',
    openingMovementId: '20000000-0000-4000-8000-000000000011',
    name: 'Bourbon Biscuits',
    barcode: '890233501472',
    unit: 'pcs',
    unitPricePaise: 2000,
    purchasePricePaise: 1600,
    openingStockMilli: 50000,
    lowStockThresholdMilli: 5000,
  },
];

/**
 * Pre-fed barcodes that stay hidden from the app UI and database until scanned.
 * Once scanned, the product is materialized into Dexie and queued for sync.
 */
export const PREFED_SCAN_ONLY_PRODUCTS: readonly SampleProductSeed[] = [
  {
    id: '10000000-0000-4000-8000-000000000012',
    openingMovementId: '20000000-0000-4000-8000-000000000012',
    name: 'Bourbon Biscuits',
    barcode: '8902335014672',
    unit: 'pcs',
    unitPricePaise: 2000,
    purchasePricePaise: 1600,
    openingStockMilli: 50000,
    lowStockThresholdMilli: 5000,
  },
];

const SAMPLE_SEED_FLAG = 'khatastock_sample_catalog_v2';

async function getOrInitSyncState(db: LedgerDatabase, deviceId: string, now: string) {
  let state = await db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first();
  if (!state) {
    state = SyncStateSchema.parse({
      id: generateUUID(),
      key: DEFAULT_SYNC_STATE_KEY,
      last_pulled_seq: 0,
      next_client_seq: 1,
      last_synced_at: null,
      created_at: now,
      updated_at: now,
      device_id: deviceId,
      synced: true,
      deleted_at: null,
    });
    await db.sync_state.add(state);
  }
  return state;
}

async function insertSeedProductInTx(
  db: LedgerDatabase,
  sample: SampleProductSeed,
  deviceId: string,
  now: string,
  startSeq: number,
  openingNote: string,
): Promise<{ product: Product; nextSeq: number; inserted: boolean }> {
  const existingById = await db.products.get(sample.id);
  if (existingById) {
    return { product: existingById, nextSeq: startSeq, inserted: false };
  }

  const existingByBarcode = await db.products
    .where('barcode')
    .equals(sample.barcode)
    .filter((p) => p.deleted_at === null)
    .first();
  if (existingByBarcode) {
    return { product: existingByBarcode, nextSeq: startSeq, inserted: false };
  }

  let nextSeq = startSeq;
  const product = ProductSchema.parse({
    id: sample.id,
    name: sample.name,
    sku: '',
    barcode: sample.barcode,
    unit: sample.unit,
    purchase_price_paise: sample.purchasePricePaise,
    unit_price_paise: sample.unitPricePaise,
    low_stock_threshold_milli: sample.lowStockThresholdMilli,
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.products.add(product);
  await db.sync_outbox.add(
    SyncOutboxSchema.parse({
      id: generateUUID(),
      entity_table: 'products',
      entity_id: product.id,
      operation: 'insert',
      payload_json: JSON.stringify(product),
      client_seq: nextSeq,
      status: 'pending',
      attempt_count: 0,
      last_error: null,
      created_at: now,
      updated_at: now,
      device_id: deviceId,
      synced: false,
      deleted_at: null,
    }),
  );
  nextSeq += 1;

  const existingMovement = await db.stock_movements.get(sample.openingMovementId);
  if (!existingMovement && sample.openingStockMilli > 0) {
    const movement = StockMovementSchema.parse({
      id: sample.openingMovementId,
      product_id: product.id,
      movement_type: 'opening',
      quantity_delta_milli: sample.openingStockMilli,
      reference_entry_id: null,
      note: openingNote,
      created_at: now,
      updated_at: now,
      device_id: deviceId,
      synced: false,
      deleted_at: null,
    });
    await db.stock_movements.add(movement);
    await db.sync_outbox.add(
      SyncOutboxSchema.parse({
        id: generateUUID(),
        entity_table: 'stock_movements',
        entity_id: movement.id,
        operation: 'insert',
        payload_json: JSON.stringify(movement),
        client_seq: nextSeq,
        status: 'pending',
        attempt_count: 0,
        last_error: null,
        created_at: now,
        updated_at: now,
        device_id: deviceId,
        synced: false,
        deleted_at: null,
      }),
    );
    nextSeq += 1;
  }

  return { product, nextSeq, inserted: true };
}

export async function seedSampleProducts(
  db: LedgerDatabase,
  deviceId = getOrCreateDeviceId(),
): Promise<number> {
  const now = nowISO();
  let insertedCount = 0;

  await db.transaction(
    'rw',
    [db.products, db.stock_movements, db.sync_outbox, db.sync_state],
    async () => {
      const state = await getOrInitSyncState(db, deviceId, now);
      let nextSeq = state.next_client_seq;

      for (const sample of SAMPLE_PRODUCTS) {
        const res = await insertSeedProductInTx(
          db,
          sample,
          deviceId,
          now,
          nextSeq,
          'Sample initial stock',
        );
        nextSeq = res.nextSeq;
        if (res.inserted) insertedCount += 1;
      }

      if (nextSeq !== state.next_client_seq) {
        await db.sync_state.update(state.id, {
          next_client_seq: nextSeq,
          updated_at: now,
        });
      }
    },
  );

  return insertedCount;
}

export async function provisionPrefedBarcodeProduct(
  db: LedgerDatabase,
  barcode: string,
  deviceId = getOrCreateDeviceId(),
): Promise<Product | null> {
  const match = PREFED_SCAN_ONLY_PRODUCTS.find((p) => p.barcode === barcode);
  if (!match) return null;

  const now = nowISO();
  return db.transaction(
    'rw',
    [db.products, db.stock_movements, db.sync_outbox, db.sync_state],
    async () => {
      const state = await getOrInitSyncState(db, deviceId, now);
      const res = await insertSeedProductInTx(
        db,
        match,
        deviceId,
        now,
        state.next_client_seq,
        'Pre-fed barcode initial stock',
      );

      if (res.nextSeq !== state.next_client_seq) {
        await db.sync_state.update(state.id, {
          next_client_seq: res.nextSeq,
          updated_at: now,
        });
      }

      return res.product.deleted_at === null ? res.product : null;
    },
  );
}

export async function seedSampleProductsOnceOnStartup(db: LedgerDatabase): Promise<void> {
  try {
    if (window.localStorage.getItem(SAMPLE_SEED_FLAG) === '1') {
      return;
    }
    await seedSampleProducts(db);
    window.localStorage.setItem(SAMPLE_SEED_FLAG, '1');
  } catch {
    // Do not block app boot if storage is unavailable
  }
}
