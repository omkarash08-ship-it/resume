import { z } from 'zod';

export const uuidSchema = z.string().uuid();
export const isoDateSchema = z.string().datetime({ offset: true }).or(z.string().min(20));

export const BaseRecordSchema = z.object({
  id: uuidSchema,
  merchant_id: uuidSchema.optional(),
  created_at: isoDateSchema,
  updated_at: isoDateSchema,
  device_id: uuidSchema,
  synced: z.boolean(),
  deleted_at: isoDateSchema.nullable(),
});

export type BaseRecord = z.infer<typeof BaseRecordSchema>;

export const MerchantProfileSchema = z.object({
  id: uuidSchema,
  full_name: z.string().trim().min(1).max(120),
  shop_name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(24).default(''),
  email: z.string().trim().email(),
  created_at: isoDateSchema,
  updated_at: isoDateSchema,
});

export type MerchantProfile = z.infer<typeof MerchantProfileSchema>;

export const CustomerSchema = BaseRecordSchema.extend({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(24).default(''),
  notes: z.string().trim().max(500).default(''),
});

export type Customer = z.infer<typeof CustomerSchema>;

export const ProductUnitSchema = z.enum(['pcs', 'kg', 'g', 'l', 'ml', 'pack']);
export type ProductUnit = z.infer<typeof ProductUnitSchema>;

export const GstRateSchema = z
  .number()
  .int()
  .refine((r): r is 0 | 5 | 12 | 18 | 28 => [0, 5, 12, 18, 28].includes(r), {
    message: 'GST rate must be 0, 5, 12, 18, or 28',
  });
export type GstRateValue = z.infer<typeof GstRateSchema>;

export const ProductSchema = BaseRecordSchema.extend({
  name: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(64).default(''),
  barcode: z.string().trim().max(64).default(''),
  unit: ProductUnitSchema,
  purchase_price_paise: z.number().int().nonnegative().default(0),
  unit_price_paise: z.number().int().nonnegative(),
  gst_rate: GstRateSchema.default(0),
  price_includes_gst: z.boolean().default(true),
  low_stock_threshold_milli: z.number().int().nonnegative(),
});

export type Product = z.infer<typeof ProductSchema>;

export const LedgerEntryTypeSchema = z.enum(['credit_sale', 'payment', 'reversal']);
export type LedgerEntryType = z.infer<typeof LedgerEntryTypeSchema>;

export const LedgerDirectionSchema = z.enum(['debit', 'credit']);
export type LedgerDirection = z.infer<typeof LedgerDirectionSchema>;

export const PaymentMethodSchema = z.enum(['cash', 'upi', 'bank', 'other']);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const LedgerEntrySchema = BaseRecordSchema.extend({
  customer_id: uuidSchema,
  entry_type: LedgerEntryTypeSchema,
  direction: LedgerDirectionSchema,
  amount_paise: z.number().int().positive(),
  payment_method: PaymentMethodSchema.nullable(),
  reverses_entry_id: uuidSchema.nullable(),
  note: z.string().trim().max(500).default(''),
});

export type LedgerEntry = z.infer<typeof LedgerEntrySchema>;

export const SaleItemSchema = BaseRecordSchema.extend({
  ledger_entry_id: uuidSchema,
  product_id: uuidSchema,
  quantity_milli: z.number().int().positive(),
  unit_price_paise: z.number().int().nonnegative(),
  line_total_paise: z.number().int().nonnegative(),
});

export type SaleItem = z.infer<typeof SaleItemSchema>;

export const StockMovementTypeSchema = z.enum([
  'opening',
  'purchase_in',
  'sale_out',
  'adjustment_in',
  'adjustment_out',
  'reversal_in',
  'reversal_out',
]);
export type StockMovementType = z.infer<typeof StockMovementTypeSchema>;

export const StockMovementSchema = BaseRecordSchema.extend({
  product_id: uuidSchema,
  movement_type: StockMovementTypeSchema,
  quantity_delta_milli: z.number().int().refine((n) => n !== 0, {
    message: 'Stock movement delta cannot be zero',
  }),
  reference_entry_id: uuidSchema.nullable(),
  note: z.string().trim().max(500).default(''),
});

export type StockMovement = z.infer<typeof StockMovementSchema>;

export const SupportedLocaleSchema = z.enum(['en', 'hi', 'kn']);
export type SupportedLocale = z.infer<typeof SupportedLocaleSchema>;

export const ReminderChannelSchema = z.enum(['whatsapp', 'copy', 'share']);
export type ReminderChannel = z.infer<typeof ReminderChannelSchema>;

export const PaymentReminderSchema = BaseRecordSchema.extend({
  customer_id: uuidSchema,
  balance_paise_snapshot: z.number().int(),
  channel: ReminderChannelSchema,
  locale: SupportedLocaleSchema,
  message_preview: z.string().min(1).max(2000),
});

export type PaymentReminder = z.infer<typeof PaymentReminderSchema>;

export const MerchantSettingsSchema = BaseRecordSchema.extend({
  shop_name: z.string().trim().max(120).default(''),
  shop_address: z.string().trim().max(300).default(''),
  merchant_phone: z.string().trim().max(24).default(''),
  upi_id: z.string().trim().max(120).default(''),
  default_locale: SupportedLocaleSchema.default('en'),
});

export type MerchantSettings = z.infer<typeof MerchantSettingsSchema>;

export const InvoicePaymentStatusSchema = z.enum([
  'pending',
  'paid_upi',
  'paid_cash',
  'paid_bank',
  'credit_ledger',
]);
export type InvoicePaymentStatus = z.infer<typeof InvoicePaymentStatusSchema>;

export const InvoiceSchema = BaseRecordSchema.extend({
  invoice_number: z.string().trim().min(1).max(64),
  txn_ref: z.string().trim().min(1).max(64),
  customer_id: uuidSchema.nullable(),
  customer_name: z.string().trim().max(120).default(''),
  shop_name: z.string().trim().max(120).default(''),
  shop_address: z.string().trim().max(300).default(''),
  upi_id: z.string().trim().max(120).default(''),
  qr_payload: z.string().min(1).max(1000),
  total_mrp_paise: z.number().int().nonnegative(),
  taxable_amount_paise: z.number().int().nonnegative(),
  cgst_paise: z.number().int().nonnegative(),
  sgst_paise: z.number().int().nonnegative(),
  total_gst_paise: z.number().int().nonnegative(),
  final_amount_paise: z.number().int().positive(),
  payment_status: InvoicePaymentStatusSchema,
  stock_deducted: z.boolean().default(false),
  confirmed_at: isoDateSchema.nullable(),
});

export type Invoice = z.infer<typeof InvoiceSchema>;

export const InvoiceItemSchema = BaseRecordSchema.extend({
  invoice_id: uuidSchema,
  product_id: uuidSchema,
  product_name: z.string().trim().min(1).max(120),
  barcode: z.string().trim().max(64).default(''),
  unit: ProductUnitSchema,
  quantity_milli: z.number().int().positive(),
  unit_price_paise: z.number().int().nonnegative(),
  mrp_paise: z.number().int().nonnegative(),
  gst_rate: GstRateSchema,
  price_includes_gst: z.boolean(),
  taxable_paise: z.number().int().nonnegative(),
  cgst_paise: z.number().int().nonnegative(),
  sgst_paise: z.number().int().nonnegative(),
  total_gst_paise: z.number().int().nonnegative(),
  line_total_paise: z.number().int().nonnegative(),
});

export type InvoiceItem = z.infer<typeof InvoiceItemSchema>;

export const SyncEntityTableSchema = z.enum([
  'customers',
  'products',
  'ledger_entries',
  'sale_items',
  'stock_movements',
  'payment_reminders',
  'merchant_settings',
  'invoices',
  'invoice_items',
]);
export type SyncEntityTable = z.infer<typeof SyncEntityTableSchema>;

export const SyncOperationTypeSchema = z.enum(['insert', 'upsert', 'soft_delete']);
export type SyncOperationType = z.infer<typeof SyncOperationTypeSchema>;

export const SyncOutboxStatusSchema = z.enum(['pending', 'acked', 'failed']);
export type SyncOutboxStatus = z.infer<typeof SyncOutboxStatusSchema>;

export const SyncOutboxSchema = BaseRecordSchema.extend({
  entity_table: SyncEntityTableSchema,
  entity_id: uuidSchema,
  operation: SyncOperationTypeSchema,
  payload_json: z.string().min(2),
  client_seq: z.number().int().positive(),
  status: SyncOutboxStatusSchema,
  attempt_count: z.number().int().nonnegative(),
  last_error: z.string().nullable(),
});

export type SyncOutboxItem = z.infer<typeof SyncOutboxSchema>;

export const SyncStateSchema = BaseRecordSchema.extend({
  key: z.string().min(1),
  last_pulled_seq: z.number().int().nonnegative(),
  next_client_seq: z.number().int().positive(),
  last_synced_at: isoDateSchema.nullable(),
});

export type SyncStateRecord = z.infer<typeof SyncStateSchema>;
