-- Supabase / PostgreSQL Schema for Offline-First Merchant Ledger & Inventory PWA
-- Guarantees:
--   1. Append-only ledger_entries, sale_items, stock_movements (no updates, no stored balances)
--   2. Integer paise for all monetary values (BIGINT)
--   3. Integer milli-units for stock quantities (BIGINT)
--   4. Client-generated UUIDs + deterministic server_seq for incremental pull
--   5. Idempotent push reconciliation with zero duplicates

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE IF NOT EXISTS sync_server_seq START 1;

-- 1. Customers (balance is NEVER stored; computed from ledger_entries)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

-- 2. Products (current stock is NEVER stored; computed from stock_movements)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL CHECK (unit IN ('pcs', 'kg', 'g', 'l', 'ml', 'pack')),
  purchase_price_paise BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price_paise >= 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  low_stock_threshold_milli BIGINT NOT NULL CHECK (low_stock_threshold_milli >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode TEXT NOT NULL DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS purchase_price_paise BIGINT NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(barcode) WHERE barcode <> '' AND deleted_at IS NULL;

-- 3. Append-only Ledger Entries
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('credit_sale', 'payment', 'reversal')),
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NULL CHECK (payment_method IN ('cash', 'upi', 'bank', 'other')),
  reverses_entry_id UUID NULL REFERENCES public.ledger_entries(id),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

-- Prevent double-reversal of the same ledger entry across offline devices
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_unique_reversal
  ON public.ledger_entries(reverses_entry_id)
  WHERE reverses_entry_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_customer ON public.ledger_entries(customer_id, created_at);

-- 4. Append-only Sale Items
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY,
  ledger_entry_id UUID NOT NULL REFERENCES public.ledger_entries(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity_milli BIGINT NOT NULL CHECK (quantity_milli > 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise BIGINT NOT NULL CHECK (line_total_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

-- 5. Append-only Stock Movements
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY,
  product_id UUID NOT NULL REFERENCES public.products(id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('opening', 'purchase_in', 'sale_out', 'adjustment_in', 'adjustment_out', 'reversal_in', 'reversal_out')
  ),
  quantity_delta_milli BIGINT NOT NULL CHECK (quantity_delta_milli <> 0),
  reference_entry_id UUID NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

CREATE INDEX IF NOT EXISTS idx_stock_product ON public.stock_movements(product_id, created_at);

-- 6. Payment Reminders Log
CREATE TABLE IF NOT EXISTS public.payment_reminders (
  id UUID PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  balance_paise_snapshot BIGINT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'copy', 'share')),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'hi', 'kn')),
  message_preview TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

-- 7. Merchant Settings
CREATE TABLE IF NOT EXISTS public.merchant_settings (
  id UUID PRIMARY KEY,
  shop_name TEXT NOT NULL DEFAULT '',
  merchant_phone TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  default_locale TEXT NOT NULL DEFAULT 'en' CHECK (default_locale IN ('en', 'hi', 'kn')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq')
);

-- Enforce immutability on append-only tables
CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; updates and deletes are forbidden', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_ledger_entries_immutable ON public.ledger_entries;
CREATE TRIGGER trg_ledger_entries_immutable
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_sale_items_immutable ON public.sale_items;
CREATE TRIGGER trg_sale_items_immutable
  BEFORE UPDATE OR DELETE ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

DROP TRIGGER IF EXISTS trg_stock_movements_immutable ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_immutable
  BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

-- Idempotent Batch Push RPC (ordered deterministically by client_seq)
CREATE OR REPLACE FUNCTION public.reconcile_push_batch(ops JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  op JSONB;
  tbl TEXT;
  rec JSONB;
  acked_ids JSONB := '[]'::JSONB;
  op_id TEXT;
BEGIN
  FOR op IN SELECT * FROM jsonb_array_elements(ops)
  LOOP
    op_id := op->>'id';
    tbl := op->>'entity_table';
    rec := op->'payload';

    IF tbl = 'customers' THEN
      INSERT INTO public.customers (id, name, phone, notes, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, rec->>'name', COALESCE(rec->>'phone',''), COALESCE(rec->>'notes',''),
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        phone = EXCLUDED.phone,
        notes = EXCLUDED.notes,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.customers.updated_at, public.customers.device_id::TEXT);

    ELSIF tbl = 'products' THEN
      INSERT INTO public.products (id, name, sku, barcode, unit, purchase_price_paise, unit_price_paise, low_stock_threshold_milli, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, rec->>'name', COALESCE(rec->>'sku',''), COALESCE(rec->>'barcode',''), rec->>'unit',
        COALESCE(NULLIF(rec->>'purchase_price_paise','')::BIGINT, 0),
        (rec->>'unit_price_paise')::BIGINT, (rec->>'low_stock_threshold_milli')::BIGINT,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        sku = EXCLUDED.sku,
        barcode = EXCLUDED.barcode,
        unit = EXCLUDED.unit,
        purchase_price_paise = EXCLUDED.purchase_price_paise,
        unit_price_paise = EXCLUDED.unit_price_paise,
        low_stock_threshold_milli = EXCLUDED.low_stock_threshold_milli,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.products.updated_at, public.products.device_id::TEXT);

    ELSIF tbl = 'merchant_settings' THEN
      INSERT INTO public.merchant_settings (id, shop_name, merchant_phone, upi_id, default_locale, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, COALESCE(rec->>'shop_name',''), COALESCE(rec->>'merchant_phone',''),
        COALESCE(rec->>'upi_id',''), COALESCE(rec->>'default_locale','en'),
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO UPDATE SET
        shop_name = EXCLUDED.shop_name,
        merchant_phone = EXCLUDED.merchant_phone,
        upi_id = EXCLUDED.upi_id,
        default_locale = EXCLUDED.default_locale,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.merchant_settings.updated_at, public.merchant_settings.device_id::TEXT);

    ELSIF tbl = 'ledger_entries' THEN
      INSERT INTO public.ledger_entries (id, customer_id, entry_type, direction, amount_paise, payment_method, reverses_entry_id, note, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, (rec->>'customer_id')::UUID, rec->>'entry_type', rec->>'direction',
        (rec->>'amount_paise')::BIGINT, NULLIF(rec->>'payment_method',''), NULLIF(rec->>'reverses_entry_id','')::UUID,
        COALESCE(rec->>'note',''), (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ,
        (rec->>'device_id')::UUID, TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT DO NOTHING;

    ELSIF tbl = 'sale_items' THEN
      INSERT INTO public.sale_items (id, ledger_entry_id, product_id, quantity_milli, unit_price_paise, line_total_paise, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, (rec->>'ledger_entry_id')::UUID, (rec->>'product_id')::UUID,
        (rec->>'quantity_milli')::BIGINT, (rec->>'unit_price_paise')::BIGINT, (rec->>'line_total_paise')::BIGINT,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO NOTHING;

    ELSIF tbl = 'stock_movements' THEN
      INSERT INTO public.stock_movements (id, product_id, movement_type, quantity_delta_milli, reference_entry_id, note, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, (rec->>'product_id')::UUID, rec->>'movement_type',
        (rec->>'quantity_delta_milli')::BIGINT, NULLIF(rec->>'reference_entry_id','')::UUID,
        COALESCE(rec->>'note',''), (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ,
        (rec->>'device_id')::UUID, TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO NOTHING;

    ELSIF tbl = 'payment_reminders' THEN
      INSERT INTO public.payment_reminders (id, customer_id, balance_paise_snapshot, channel, locale, message_preview, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, (rec->>'customer_id')::UUID, (rec->>'balance_paise_snapshot')::BIGINT,
        rec->>'channel', rec->>'locale', rec->>'message_preview',
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;

    acked_ids := acked_ids || to_jsonb(op_id);
  END LOOP;

  RETURN jsonb_build_object('acked_ids', acked_ids);
END;
$$;
