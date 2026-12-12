import type { LedgerDatabase } from './database';
import {
  CustomerSchema,
  InvoiceItemSchema,
  InvoiceSchema,
  LedgerEntrySchema,
  MerchantSettingsSchema,
  PaymentReminderSchema,
  ProductSchema,
  SaleItemSchema,
  StockMovementSchema,
  SyncOutboxSchema,
  SyncStateSchema,
  type Customer,
  type Invoice,
  type InvoiceItem,
  type InvoicePaymentStatus,
  type LedgerEntry,
  type MerchantSettings,
  type PaymentMethod,
  type PaymentReminder,
  type Product,
  type ProductUnit,
  type ReminderChannel,
  type StockMovement,
  type StockMovementType,
  type SupportedLocale,
  type SyncEntityTable,
  type SyncOperationType,
} from './schemas';
import { normalizeBarcode } from '@/lib/barcode';
import { calculateGstInvoiceTotals, calculateGstLine, type GstRate } from '@/lib/gst';
import { multiplyPaiseByMilliQuantity } from '@/lib/money';
import { buildPaymentQrPayload } from '@/lib/qr';
import { nowISO } from '@/lib/utils';
import { generateUUID, getOrCreateDeviceId } from '@/lib/uuid';

export const DEFAULT_SYNC_STATE_KEY = 'default';
export const DEFAULT_SETTINGS_ID = '00000000-0000-4000-8000-000000000001';

async function getOrCreateSyncStateRow(db: LedgerDatabase, deviceId: string, now: string) {
  const existing = await db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first();
  if (existing) return existing;

  const created = SyncStateSchema.parse({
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
  await db.sync_state.add(created);
  return created;
}

async function allocateClientSeq(
  db: LedgerDatabase,
  deviceId: string,
  now: string,
): Promise<number> {
  const state = await getOrCreateSyncStateRow(db, deviceId, now);
  const seq = state.next_client_seq;
  await db.sync_state.update(state.id, {
    next_client_seq: seq + 1,
    updated_at: now,
  });
  return seq;
}

async function enqueueOutbox(
  db: LedgerDatabase,
  entityTable: SyncEntityTable,
  entityId: string,
  operation: SyncOperationType,
  payload: unknown,
  deviceId: string,
  now: string,
): Promise<void> {
  const clientSeq = await allocateClientSeq(db, deviceId, now);
  const outboxItem = SyncOutboxSchema.parse({
    id: generateUUID(),
    entity_table: entityTable,
    entity_id: entityId,
    operation,
    payload_json: JSON.stringify(payload),
    client_seq: clientSeq,
    status: 'pending',
    attempt_count: 0,
    last_error: null,
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });
  await db.sync_outbox.add(outboxItem);
}

export interface CreateCustomerInput {
  name: string;
  phone?: string;
  notes?: string;
}

export async function createCustomer(
  db: LedgerDatabase,
  input: CreateCustomerInput,
  deviceId = getOrCreateDeviceId(),
): Promise<Customer> {
  const now = nowISO();
  const customer = CustomerSchema.parse({
    id: generateUUID(),
    name: input.name,
    phone: input.phone ?? '',
    notes: input.notes ?? '',
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction('rw', [db.customers, db.sync_outbox, db.sync_state], async () => {
    await db.customers.add(customer);
    await enqueueOutbox(db, 'customers', customer.id, 'insert', customer, deviceId, now);
  });

  return customer;
}

export async function updateCustomerMetadata(
  db: LedgerDatabase,
  customerId: string,
  patch: Partial<CreateCustomerInput>,
  deviceId = getOrCreateDeviceId(),
): Promise<Customer> {
  const now = nowISO();

  return db.transaction('rw', [db.customers, db.sync_outbox, db.sync_state], async () => {
    const existing = await db.customers.get(customerId);
    if (!existing || existing.deleted_at !== null) {
      throw new Error('CUSTOMER_NOT_FOUND');
    }
    const updated = CustomerSchema.parse({
      ...existing,
      name: patch.name ?? existing.name,
      phone: patch.phone ?? existing.phone,
      notes: patch.notes ?? existing.notes,
      updated_at: now,
      device_id: deviceId,
      synced: false,
    });
    await db.customers.put(updated);
    await enqueueOutbox(db, 'customers', updated.id, 'upsert', updated, deviceId, now);
    return updated;
  });
}

export async function softDeleteCustomer(
  db: LedgerDatabase,
  customerId: string,
  deviceId = getOrCreateDeviceId(),
): Promise<void> {
  const now = nowISO();

  await db.transaction(
    'rw',
    [db.customers, db.ledger_entries, db.sync_outbox, db.sync_state],
    async () => {
      const existing = await db.customers.get(customerId);
      if (!existing || existing.deleted_at !== null) return;

      const entries = await db.ledger_entries
        .where('customer_id')
        .equals(customerId)
        .filter((e) => e.deleted_at === null)
        .count();
      if (entries > 0) {
        throw new Error('CUSTOMER_HAS_LEDGER_ENTRIES');
      }

      const deleted = CustomerSchema.parse({
        ...existing,
        updated_at: now,
        device_id: deviceId,
        synced: false,
        deleted_at: now,
      });
      await db.customers.put(deleted);
      await enqueueOutbox(db, 'customers', deleted.id, 'soft_delete', deleted, deviceId, now);
    },
  );
}

export interface CreateProductInput {
  name: string;
  sku?: string;
  barcode?: string;
  unit: ProductUnit;
  purchasePricePaise?: number;
  unitPricePaise: number;
  gstRate?: GstRate;
  priceIncludesGst?: boolean;
  lowStockThresholdMilli: number;
  openingStockMilli?: number;
  openingNote?: string;
}

async function assertUniqueProductBarcode(
  db: LedgerDatabase,
  barcode: string,
  excludeProductId?: string,
): Promise<void> {
  if (!barcode) return;
  const conflict = await db.products
    .where('barcode')
    .equals(barcode)
    .filter((p) => p.deleted_at === null && p.id !== excludeProductId)
    .first();
  if (conflict) {
    throw new Error('DUPLICATE_BARCODE');
  }
}

export async function findProductByBarcode(
  db: LedgerDatabase,
  rawBarcode: string,
): Promise<Product | null> {
  const code = normalizeBarcode(rawBarcode);
  if (!code) return null;

  const byBarcode = await db.products
    .where('barcode')
    .equals(code)
    .filter((p) => p.deleted_at === null)
    .first();
  if (byBarcode) return byBarcode;

  const lower = code.toLowerCase();
  const bySku = await db.products
    .filter((p) => p.deleted_at === null && p.sku.trim().toLowerCase() === lower)
    .first();
  return bySku ?? null;
}

export async function createProduct(
  db: LedgerDatabase,
  input: CreateProductInput,
  deviceId = getOrCreateDeviceId(),
): Promise<Product> {
  const now = nowISO();
  const normalizedBarcode = normalizeBarcode(input.barcode ?? '');
  const product = ProductSchema.parse({
    id: generateUUID(),
    name: input.name,
    sku: input.sku ?? '',
    barcode: normalizedBarcode,
    unit: input.unit,
    purchase_price_paise: input.purchasePricePaise ?? 0,
    unit_price_paise: input.unitPricePaise,
    gst_rate: input.gstRate ?? 0,
    price_includes_gst: input.priceIncludesGst ?? true,
    low_stock_threshold_milli: input.lowStockThresholdMilli,
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction(
    'rw',
    [db.products, db.stock_movements, db.sync_outbox, db.sync_state],
    async () => {
      await assertUniqueProductBarcode(db, normalizedBarcode);
      await db.products.add(product);
      await enqueueOutbox(db, 'products', product.id, 'insert', product, deviceId, now);

      if (input.openingStockMilli && input.openingStockMilli > 0) {
        const movement = StockMovementSchema.parse({
          id: generateUUID(),
          product_id: product.id,
          movement_type: 'opening',
          quantity_delta_milli: input.openingStockMilli,
          reference_entry_id: null,
          note: input.openingNote ?? '',
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        await db.stock_movements.add(movement);
        await enqueueOutbox(
          db,
          'stock_movements',
          movement.id,
          'insert',
          movement,
          deviceId,
          now,
        );
      }
    },
  );

  return product;
}

export async function updateProductMetadata(
  db: LedgerDatabase,
  productId: string,
  patch: Partial<Omit<CreateProductInput, 'openingStockMilli' | 'openingNote'>>,
  deviceId = getOrCreateDeviceId(),
): Promise<Product> {
  const now = nowISO();

  return db.transaction('rw', [db.products, db.sync_outbox, db.sync_state], async () => {
    const existing = await db.products.get(productId);
    if (!existing || existing.deleted_at !== null) {
      throw new Error('PRODUCT_NOT_FOUND');
    }

    const nextBarcode =
      patch.barcode !== undefined ? normalizeBarcode(patch.barcode) : existing.barcode;
    await assertUniqueProductBarcode(db, nextBarcode, productId);

    const updated = ProductSchema.parse({
      ...existing,
      name: patch.name ?? existing.name,
      sku: patch.sku ?? existing.sku,
      barcode: nextBarcode,
      unit: patch.unit ?? existing.unit,
      purchase_price_paise: patch.purchasePricePaise ?? existing.purchase_price_paise,
      unit_price_paise: patch.unitPricePaise ?? existing.unit_price_paise,
      gst_rate: patch.gstRate ?? existing.gst_rate,
      price_includes_gst: patch.priceIncludesGst ?? existing.price_includes_gst,
      low_stock_threshold_milli:
        patch.lowStockThresholdMilli ?? existing.low_stock_threshold_milli,
      updated_at: now,
      device_id: deviceId,
      synced: false,
    });

    await db.products.put(updated);
    await enqueueOutbox(db, 'products', updated.id, 'upsert', updated, deviceId, now);
    return updated;
  });
}

export async function softDeleteProduct(
  db: LedgerDatabase,
  productId: string,
  deviceId = getOrCreateDeviceId(),
): Promise<void> {
  const now = nowISO();
  await db.transaction('rw', [db.products, db.sync_outbox, db.sync_state], async () => {
    const existing = await db.products.get(productId);
    if (!existing || existing.deleted_at !== null) return;
    const deleted = ProductSchema.parse({
      ...existing,
      updated_at: now,
      device_id: deviceId,
      synced: false,
      deleted_at: now,
    });
    await db.products.put(deleted);
    await enqueueOutbox(db, 'products', deleted.id, 'soft_delete', deleted, deviceId, now);
  });
}

export interface RecordStockMovementInput {
  productId: string;
  movementType: Extract<
    StockMovementType,
    'opening' | 'purchase_in' | 'sale_out' | 'adjustment_in' | 'adjustment_out'
  >;
  quantityMilli: number;
  note?: string;
}

export async function recordStockMovement(
  db: LedgerDatabase,
  input: RecordStockMovementInput,
  deviceId = getOrCreateDeviceId(),
): Promise<StockMovement> {
  if (!Number.isSafeInteger(input.quantityMilli) || input.quantityMilli <= 0) {
    throw new Error('INVALID_QUANTITY');
  }
  const now = nowISO();
  const signedDelta =
    input.movementType === 'adjustment_out' || input.movementType === 'sale_out'
      ? -input.quantityMilli
      : input.quantityMilli;

  const movement = StockMovementSchema.parse({
    id: generateUUID(),
    product_id: input.productId,
    movement_type: input.movementType,
    quantity_delta_milli: signedDelta,
    reference_entry_id: null,
    note: input.note ?? '',
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction(
    'rw',
    [db.products, db.stock_movements, db.sync_outbox, db.sync_state],
    async () => {
      const product = await db.products.get(input.productId);
      if (!product || product.deleted_at !== null) {
        throw new Error('PRODUCT_NOT_FOUND');
      }
      await db.stock_movements.add(movement);
      await enqueueOutbox(
        db,
        'stock_movements',
        movement.id,
        'insert',
        movement,
        deviceId,
        now,
      );
    },
  );

  return movement;
}

export interface CreditSaleItemInput {
  productId: string;
  quantityMilli: number;
  unitPricePaise: number;
}

export interface RecordCreditSaleInput {
  customerId: string;
  items?: CreditSaleItemInput[];
  manualAmountPaise?: number;
  note?: string;
}

export async function recordCreditSale(
  db: LedgerDatabase,
  input: RecordCreditSaleInput,
  deviceId = getOrCreateDeviceId(),
): Promise<LedgerEntry> {
  const items = input.items ?? [];
  const computedItemsTotal = items.reduce(
    (sum, item) => sum + multiplyPaiseByMilliQuantity(item.unitPricePaise, item.quantityMilli),
    0,
  );
  const amountPaise = items.length > 0 ? computedItemsTotal : (input.manualAmountPaise ?? 0);

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('INVALID_AMOUNT_PAISE');
  }

  const now = nowISO();
  const entry = LedgerEntrySchema.parse({
    id: generateUUID(),
    customer_id: input.customerId,
    entry_type: 'credit_sale',
    direction: 'debit',
    amount_paise: amountPaise,
    payment_method: null,
    reverses_entry_id: null,
    note: input.note ?? '',
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction(
    'rw',
    [
      db.customers,
      db.products,
      db.ledger_entries,
      db.sale_items,
      db.stock_movements,
      db.sync_outbox,
      db.sync_state,
    ],
    async () => {
      const customer = await db.customers.get(input.customerId);
      if (!customer || customer.deleted_at !== null) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }

      await db.ledger_entries.add(entry);
      await enqueueOutbox(db, 'ledger_entries', entry.id, 'insert', entry, deviceId, now);

      for (const item of items) {
        const lineTotalPaise = multiplyPaiseByMilliQuantity(
          item.unitPricePaise,
          item.quantityMilli,
        );
        const saleItem = SaleItemSchema.parse({
          id: generateUUID(),
          ledger_entry_id: entry.id,
          product_id: item.productId,
          quantity_milli: item.quantityMilli,
          unit_price_paise: item.unitPricePaise,
          line_total_paise: lineTotalPaise,
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        await db.sale_items.add(saleItem);
        await enqueueOutbox(db, 'sale_items', saleItem.id, 'insert', saleItem, deviceId, now);

        const movement = StockMovementSchema.parse({
          id: generateUUID(),
          product_id: item.productId,
          movement_type: 'sale_out',
          quantity_delta_milli: -item.quantityMilli,
          reference_entry_id: entry.id,
          note: input.note ?? '',
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        await db.stock_movements.add(movement);
        await enqueueOutbox(
          db,
          'stock_movements',
          movement.id,
          'insert',
          movement,
          deviceId,
          now,
        );
      }
    },
  );

  return entry;
}

export interface RecordPaymentInput {
  customerId: string;
  amountPaise: number;
  paymentMethod: PaymentMethod;
  note?: string;
}

export async function recordPayment(
  db: LedgerDatabase,
  input: RecordPaymentInput,
  deviceId = getOrCreateDeviceId(),
): Promise<LedgerEntry> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('INVALID_AMOUNT_PAISE');
  }

  const now = nowISO();
  const entry = LedgerEntrySchema.parse({
    id: generateUUID(),
    customer_id: input.customerId,
    entry_type: 'payment',
    direction: 'credit',
    amount_paise: input.amountPaise,
    payment_method: input.paymentMethod,
    reverses_entry_id: null,
    note: input.note ?? '',
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction(
    'rw',
    [db.customers, db.ledger_entries, db.sync_outbox, db.sync_state],
    async () => {
      const customer = await db.customers.get(input.customerId);
      if (!customer || customer.deleted_at !== null) {
        throw new Error('CUSTOMER_NOT_FOUND');
      }
      await db.ledger_entries.add(entry);
      await enqueueOutbox(db, 'ledger_entries', entry.id, 'insert', entry, deviceId, now);
    },
  );

  return entry;
}

export interface ReverseLedgerEntryInput {
  entryId: string;
  reason: string;
}

/**
 * Append-only correction: never mutates or deletes the original entry.
 * Appends a compensating reversal entry and reverses any linked sale_items in stock_movements.
 */
export async function reverseLedgerEntry(
  db: LedgerDatabase,
  input: ReverseLedgerEntryInput,
  deviceId = getOrCreateDeviceId(),
): Promise<LedgerEntry> {
  const now = nowISO();

  return db.transaction(
    'rw',
    [db.ledger_entries, db.sale_items, db.stock_movements, db.sync_outbox, db.sync_state],
    async () => {
      const original = await db.ledger_entries.get(input.entryId);
      if (!original || original.deleted_at !== null) {
        throw new Error('LEDGER_ENTRY_NOT_FOUND');
      }
      if (original.entry_type === 'reversal') {
        throw new Error('CANNOT_REVERSE_A_REVERSAL');
      }

      const existingReversal = await db.ledger_entries
        .where('reverses_entry_id')
        .equals(original.id)
        .filter((e) => e.deleted_at === null)
        .first();
      if (existingReversal) {
        throw new Error('ALREADY_REVERSED');
      }

      const reversal = LedgerEntrySchema.parse({
        id: generateUUID(),
        customer_id: original.customer_id,
        entry_type: 'reversal',
        direction: original.direction === 'debit' ? 'credit' : 'debit',
        amount_paise: original.amount_paise,
        payment_method: original.payment_method,
        reverses_entry_id: original.id,
        note: input.reason.trim(),
        created_at: now,
        updated_at: now,
        device_id: deviceId,
        synced: false,
        deleted_at: null,
      });

      await db.ledger_entries.add(reversal);
      await enqueueOutbox(db, 'ledger_entries', reversal.id, 'insert', reversal, deviceId, now);

      const linkedItems = await db.sale_items
        .where('ledger_entry_id')
        .equals(original.id)
        .filter((i) => i.deleted_at === null)
        .toArray();

      for (const item of linkedItems) {
        const restoringMovement = StockMovementSchema.parse({
          id: generateUUID(),
          product_id: item.product_id,
          movement_type: 'reversal_in',
          quantity_delta_milli: item.quantity_milli,
          reference_entry_id: reversal.id,
          note: input.reason.trim(),
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        await db.stock_movements.add(restoringMovement);
        await enqueueOutbox(
          db,
          'stock_movements',
          restoringMovement.id,
          'insert',
          restoringMovement,
          deviceId,
          now,
        );
      }

      return reversal;
    },
  );
}

export interface LogPaymentReminderInput {
  customerId: string;
  balancePaiseSnapshot: number;
  channel: ReminderChannel;
  locale: SupportedLocale;
  messagePreview: string;
}

export async function logPaymentReminder(
  db: LedgerDatabase,
  input: LogPaymentReminderInput,
  deviceId = getOrCreateDeviceId(),
): Promise<PaymentReminder> {
  const now = nowISO();
  const reminder = PaymentReminderSchema.parse({
    id: generateUUID(),
    customer_id: input.customerId,
    balance_paise_snapshot: input.balancePaiseSnapshot,
    channel: input.channel,
    locale: input.locale,
    message_preview: input.messagePreview,
    created_at: now,
    updated_at: now,
    device_id: deviceId,
    synced: false,
    deleted_at: null,
  });

  await db.transaction('rw', [db.payment_reminders, db.sync_outbox, db.sync_state], async () => {
    await db.payment_reminders.add(reminder);
    await enqueueOutbox(
      db,
      'payment_reminders',
      reminder.id,
      'insert',
      reminder,
      deviceId,
      now,
    );
  });

  return reminder;
}

export interface SaveMerchantSettingsInput {
  shopName: string;
  shopAddress?: string;
  merchantPhone: string;
  upiId: string;
  defaultLocale: SupportedLocale;
}

export async function saveMerchantSettings(
  db: LedgerDatabase,
  input: SaveMerchantSettingsInput,
  deviceId = getOrCreateDeviceId(),
): Promise<MerchantSettings> {
  const now = nowISO();

  return db.transaction('rw', [db.merchant_settings, db.sync_outbox, db.sync_state], async () => {
    const existing = await db.merchant_settings.get(DEFAULT_SETTINGS_ID);
    const record = MerchantSettingsSchema.parse({
      id: DEFAULT_SETTINGS_ID,
      shop_name: input.shopName,
      shop_address: input.shopAddress ?? existing?.shop_address ?? '',
      merchant_phone: input.merchantPhone,
      upi_id: input.upiId,
      default_locale: input.defaultLocale,
      created_at: existing?.created_at ?? now,
      updated_at: now,
      device_id: deviceId,
      synced: false,
      deleted_at: null,
    });
    await db.merchant_settings.put(record);
    await enqueueOutbox(
      db,
      'merchant_settings',
      record.id,
      existing ? 'upsert' : 'insert',
      record,
      deviceId,
      now,
    );
    return record;
  });
}

export interface CreateInvoiceLineInput {
  productId: string;
  quantityMilli: number;
  unitPricePaise?: number;
  gstRate?: GstRate;
  priceIncludesGst?: boolean;
}

export interface CreateInvoiceInput {
  customerId?: string | null;
  customerName?: string;
  items: CreateInvoiceLineInput[];
}

export async function createInvoice(
  db: LedgerDatabase,
  input: CreateInvoiceInput,
  deviceId = getOrCreateDeviceId(),
): Promise<{ invoice: Invoice; items: InvoiceItem[] }> {
  if (input.items.length === 0) {
    throw new Error('INVOICE_ITEMS_REQUIRED');
  }

  const now = nowISO();
  const invoiceId = generateUUID();
  const datePart = now.slice(0, 10).replace(/-/g, '');
  const shortSuffix = invoiceId.replace(/-/g, '').slice(0, 6).toUpperCase();
  const invoiceNumber = `KS-${datePart}-${shortSuffix}`;
  const txnRef = `TXN-${shortSuffix}`;

  return db.transaction(
    'rw',
    [
      db.invoices,
      db.invoice_items,
      db.products,
      db.customers,
      db.merchant_settings,
      db.sync_outbox,
      db.sync_state,
    ],
    async () => {
      const settings = await db.merchant_settings.get(DEFAULT_SETTINGS_ID);
      const shopName = settings?.shop_name?.trim() || 'KhataStock';
      const shopAddress = settings?.shop_address?.trim() || '';
      const upiId = settings?.upi_id?.trim() || '';

      let customerName = input.customerName?.trim() || '';
      let customerId: string | null = null;
      if (input.customerId) {
        const customer = await db.customers.get(input.customerId);
        if (customer && customer.deleted_at === null) {
          customerId = customer.id;
          if (!customerName) customerName = customer.name;
        }
      }

      const invoiceItems: InvoiceItem[] = [];
      const lineBreakdowns = [];

      for (const line of input.items) {
        if (!Number.isSafeInteger(line.quantityMilli) || line.quantityMilli <= 0) {
          throw new Error('INVALID_QUANTITY');
        }
        const product = await db.products.get(line.productId);
        if (!product || product.deleted_at !== null) {
          throw new Error('PRODUCT_NOT_FOUND');
        }

        const unitPricePaise = line.unitPricePaise ?? product.unit_price_paise;
        const gstRate = line.gstRate ?? product.gst_rate;
        const priceIncludesGst = line.priceIncludesGst ?? product.price_includes_gst;
        const breakdown = calculateGstLine({
          unitPricePaise,
          quantityMilli: line.quantityMilli,
          gstRate,
          priceIncludesGst,
        });
        lineBreakdowns.push(breakdown);

        invoiceItems.push(
          InvoiceItemSchema.parse({
            id: generateUUID(),
            invoice_id: invoiceId,
            product_id: product.id,
            product_name: product.name,
            barcode: product.barcode || product.sku,
            unit: product.unit,
            quantity_milli: line.quantityMilli,
            unit_price_paise: unitPricePaise,
            mrp_paise: breakdown.mrpPaise,
            gst_rate: gstRate,
            price_includes_gst: priceIncludesGst,
            taxable_paise: breakdown.taxablePaise,
            cgst_paise: breakdown.cgstPaise,
            sgst_paise: breakdown.sgstPaise,
            total_gst_paise: breakdown.totalGstPaise,
            line_total_paise: breakdown.lineTotalPaise,
            created_at: now,
            updated_at: now,
            device_id: deviceId,
            synced: false,
            deleted_at: null,
          }),
        );
      }

      const totals = calculateGstInvoiceTotals(lineBreakdowns);
      if (totals.finalAmountPaise <= 0) {
        throw new Error('INVALID_AMOUNT_PAISE');
      }

      const { payload: qrPayload } = buildPaymentQrPayload({
        upiId,
        shopName,
        amountPaise: totals.finalAmountPaise,
        invoiceNumber,
        txnRef,
      });

      const invoice = InvoiceSchema.parse({
        id: invoiceId,
        invoice_number: invoiceNumber,
        txn_ref: txnRef,
        customer_id: customerId,
        customer_name: customerName,
        shop_name: shopName,
        shop_address: shopAddress,
        upi_id: upiId,
        qr_payload: qrPayload,
        total_mrp_paise: totals.totalMrpPaise,
        taxable_amount_paise: totals.taxableAmountPaise,
        cgst_paise: totals.cgstPaise,
        sgst_paise: totals.sgstPaise,
        total_gst_paise: totals.totalGstPaise,
        final_amount_paise: totals.finalAmountPaise,
        payment_status: 'pending',
        stock_deducted: false,
        confirmed_at: null,
        created_at: now,
        updated_at: now,
        device_id: deviceId,
        synced: false,
        deleted_at: null,
      });

      await db.invoices.add(invoice);
      await enqueueOutbox(db, 'invoices', invoice.id, 'insert', invoice, deviceId, now);

      for (const item of invoiceItems) {
        await db.invoice_items.add(item);
        await enqueueOutbox(db, 'invoice_items', item.id, 'insert', item, deviceId, now);
      }

      return { invoice, items: invoiceItems };
    },
  );
}

export async function confirmInvoicePayment(
  db: LedgerDatabase,
  invoiceId: string,
  paymentStatus: Exclude<InvoicePaymentStatus, 'pending'>,
  deviceId = getOrCreateDeviceId(),
): Promise<Invoice> {
  const now = nowISO();

  return db.transaction(
    'rw',
    [
      db.invoices,
      db.invoice_items,
      db.stock_movements,
      db.ledger_entries,
      db.sale_items,
      db.sync_outbox,
      db.sync_state,
    ],
    async () => {
      const existing = await db.invoices.get(invoiceId);
      if (!existing || existing.deleted_at !== null) {
        throw new Error('INVOICE_NOT_FOUND');
      }

      if (existing.stock_deducted) {
        return existing;
      }

      if (paymentStatus === 'credit_ledger' && !existing.customer_id) {
        throw new Error('CUSTOMER_REQUIRED');
      }

      const items = await db.invoice_items
        .where('invoice_id')
        .equals(invoiceId)
        .filter((i) => i.deleted_at === null)
        .toArray();

      let referenceEntryId: string | null = null;
      if (paymentStatus === 'credit_ledger' && existing.customer_id) {
        const entry = LedgerEntrySchema.parse({
          id: generateUUID(),
          customer_id: existing.customer_id,
          entry_type: 'credit_sale',
          direction: 'debit',
          amount_paise: existing.final_amount_paise,
          payment_method: null,
          reverses_entry_id: null,
          note: `Invoice ${existing.invoice_number}`,
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        referenceEntryId = entry.id;
        await db.ledger_entries.add(entry);
        await enqueueOutbox(db, 'ledger_entries', entry.id, 'insert', entry, deviceId, now);

        for (const item of items) {
          const saleItem = SaleItemSchema.parse({
            id: generateUUID(),
            ledger_entry_id: entry.id,
            product_id: item.product_id,
            quantity_milli: item.quantity_milli,
            unit_price_paise: item.unit_price_paise,
            line_total_paise: item.line_total_paise,
            created_at: now,
            updated_at: now,
            device_id: deviceId,
            synced: false,
            deleted_at: null,
          });
          await db.sale_items.add(saleItem);
          await enqueueOutbox(db, 'sale_items', saleItem.id, 'insert', saleItem, deviceId, now);
        }
      }

      for (const item of items) {
        const movement = StockMovementSchema.parse({
          id: generateUUID(),
          product_id: item.product_id,
          movement_type: 'sale_out',
          quantity_delta_milli: -item.quantity_milli,
          reference_entry_id: referenceEntryId,
          note: `Invoice ${existing.invoice_number}`,
          created_at: now,
          updated_at: now,
          device_id: deviceId,
          synced: false,
          deleted_at: null,
        });
        await db.stock_movements.add(movement);
        await enqueueOutbox(
          db,
          'stock_movements',
          movement.id,
          'insert',
          movement,
          deviceId,
          now,
        );
      }

      const updatedInvoice = InvoiceSchema.parse({
        ...existing,
        payment_status: paymentStatus,
        stock_deducted: true,
        confirmed_at: now,
        updated_at: now,
        device_id: deviceId,
        synced: false,
      });
      await db.invoices.put(updatedInvoice);
      await enqueueOutbox(
        db,
        'invoices',
        updatedInvoice.id,
        'upsert',
        updatedInvoice,
        deviceId,
        now,
      );

      return updatedInvoice;
    },
  );
}

export async function exportAllDataJson(db: LedgerDatabase): Promise<string> {
  const [
    customers,
    products,
    ledger_entries,
    sale_items,
    stock_movements,
    payment_reminders,
    merchant_settings,
    invoices,
    invoice_items,
  ] = await Promise.all([
    db.customers.toArray(),
    db.products.toArray(),
    db.ledger_entries.toArray(),
    db.sale_items.toArray(),
    db.stock_movements.toArray(),
    db.payment_reminders.toArray(),
    db.merchant_settings.toArray(),
    db.invoices.toArray(),
    db.invoice_items.toArray(),
  ]);

  return JSON.stringify(
    {
      exported_at: nowISO(),
      version: 2,
      customers,
      products,
      ledger_entries,
      sale_items,
      stock_movements,
      payment_reminders,
      merchant_settings,
      invoices,
      invoice_items,
    },
    null,
    2,
  );
}
