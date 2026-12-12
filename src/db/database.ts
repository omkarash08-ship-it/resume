import Dexie, { type EntityTable } from 'dexie';
import type {
  Customer,
  LedgerEntry,
  MerchantSettings,
  PaymentReminder,
  Product,
  SaleItem,
  StockMovement,
  SyncOutboxItem,
  SyncStateRecord,
} from './schemas';

export class LedgerDatabase extends Dexie {
  customers!: EntityTable<Customer, 'id'>;
  products!: EntityTable<Product, 'id'>;
  ledger_entries!: EntityTable<LedgerEntry, 'id'>;
  sale_items!: EntityTable<SaleItem, 'id'>;
  stock_movements!: EntityTable<StockMovement, 'id'>;
  payment_reminders!: EntityTable<PaymentReminder, 'id'>;
  merchant_settings!: EntityTable<MerchantSettings, 'id'>;
  sync_outbox!: EntityTable<SyncOutboxItem, 'id'>;
  sync_state!: EntityTable<SyncStateRecord, 'id'>;

  constructor(dbName = 'khatastock_ledger_db') {
    super(dbName);
    this.version(1).stores({
      customers: 'id, name, phone, updated_at, synced, deleted_at',
      products: 'id, name, sku, updated_at, synced, deleted_at',
      ledger_entries:
        'id, customer_id, entry_type, reverses_entry_id, created_at, updated_at, synced, deleted_at',
      sale_items: 'id, ledger_entry_id, product_id, synced, deleted_at',
      stock_movements:
        'id, product_id, movement_type, reference_entry_id, created_at, synced, deleted_at',
      payment_reminders: 'id, customer_id, created_at, synced, deleted_at',
      merchant_settings: 'id, updated_at, synced, deleted_at',
      sync_outbox:
        'id, entity_table, entity_id, client_seq, status, created_at, synced, deleted_at',
      sync_state: 'id, &key, synced, deleted_at',
    });

    this.version(2)
      .stores({
        customers: 'id, name, phone, updated_at, synced, deleted_at',
        products: 'id, name, sku, barcode, updated_at, synced, deleted_at',
        ledger_entries:
          'id, customer_id, entry_type, reverses_entry_id, created_at, updated_at, synced, deleted_at',
        sale_items: 'id, ledger_entry_id, product_id, synced, deleted_at',
        stock_movements:
          'id, product_id, movement_type, reference_entry_id, created_at, synced, deleted_at',
        payment_reminders: 'id, customer_id, created_at, synced, deleted_at',
        merchant_settings: 'id, updated_at, synced, deleted_at',
        sync_outbox:
          'id, entity_table, entity_id, client_seq, status, created_at, synced, deleted_at',
        sync_state: 'id, &key, synced, deleted_at',
      })
      .upgrade(async (tx) => {
        await tx
          .table('products')
          .toCollection()
          .modify((prod: Partial<Product>) => {
            if (typeof prod.barcode !== 'string') prod.barcode = '';
            if (typeof prod.purchase_price_paise !== 'number') prod.purchase_price_paise = 0;
          });
      });
  }
}

export function createLedgerDatabase(dbName?: string): LedgerDatabase {
  return new LedgerDatabase(dbName);
}

export const db = createLedgerDatabase();
