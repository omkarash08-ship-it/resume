-- Supabase / PostgreSQL Schema for Multi-Device Offline-First Merchant Ledger & Inventory PWA
-- Guarantees:
--   1. Strict per-merchant isolation via merchant_id = auth.uid() + Row Level Security (RLS)
--   2. Append-only ledger_entries, sale_items, stock_movements, invoice_items (no updates, no stored balances)
--   3. Integer paise for all monetary values (BIGINT) & integer milli-units for quantities (BIGINT)
--   4. Client-generated UUIDs + deterministic server_seq for incremental multi-device pull
--   5. Idempotent push reconciliation with zero duplicates

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE IF NOT EXISTS sync_server_seq START 1;

-- 0. Merchant Account Profiles (linked 1:1 with Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.merchant_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_merchant_profiles_email
  ON public.merchant_profiles(LOWER(email));

CREATE UNIQUE INDEX IF NOT EXISTS idx_merchant_profiles_phone
  ON public.merchant_profiles((REGEXP_REPLACE(phone, '[^0-9]', '', 'g')))
  WHERE REGEXP_REPLACE(phone, '[^0-9]', '', 'g') <> '';

-- Resolve email from email OR mobile number for password login
CREATE OR REPLACE FUNCTION public.resolve_merchant_login_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trimmed TEXT;
  v_digits TEXT;
  v_email TEXT;
BEGIN
  v_trimmed := LOWER(TRIM(COALESCE(p_identifier, '')));
  IF v_trimmed = '' THEN
    RETURN NULL;
  END IF;

  IF POSITION('@' IN v_trimmed) > 0 THEN
    RETURN v_trimmed;
  END IF;

  v_digits := REGEXP_REPLACE(v_trimmed, '[^0-9]', '', 'g');
  IF LENGTH(v_digits) < 6 THEN
    RETURN NULL;
  END IF;

  SELECT email INTO v_email
  FROM public.merchant_profiles
  WHERE REGEXP_REPLACE(phone, '[^0-9]', '', 'g') = v_digits
     OR RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 10) = RIGHT(v_digits, 10)
  LIMIT 1;

  RETURN v_email;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_merchant_login_email(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_merchant_login_email(TEXT) TO anon, authenticated;

-- Auto-populate merchant_profiles when a user registers in auth.users (works even when email confirmation is required)
CREATE OR REPLACE FUNCTION public.handle_new_merchant_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.merchant_profiles (id, full_name, shop_name, phone, email)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), COALESCE(NEW.email, '')),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'shop_name'), ''), 'KhataStock Store'),
    COALESCE(TRIM(NEW.raw_user_meta_data->>'phone'), ''),
    COALESCE(NEW.email, '')
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    shop_name = EXCLUDED.shop_name,
    phone = EXCLUDED.phone,
    email = EXCLUDED.email,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_merchant_created ON auth.users;
CREATE TRIGGER on_auth_merchant_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_merchant_user();

REVOKE ALL ON FUNCTION public.handle_new_merchant_user() FROM PUBLIC, anon, authenticated;

-- 1. Customers (balance is NEVER stored; computed from ledger_entries)
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id)
);

ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_customers_merchant ON public.customers(merchant_id, server_seq);

-- 2. Products (current stock is NEVER stored; computed from stock_movements)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL CHECK (unit IN ('pcs', 'kg', 'g', 'l', 'ml', 'pack')),
  purchase_price_paise BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price_paise >= 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  gst_rate INTEGER NOT NULL DEFAULT 0 CHECK (gst_rate IN (0, 5, 12, 18, 28)),
  price_includes_gst BOOLEAN NOT NULL DEFAULT TRUE,
  low_stock_threshold_milli BIGINT NOT NULL CHECK (low_stock_threshold_milli >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id)
);

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS barcode TEXT NOT NULL DEFAULT '';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS purchase_price_paise BIGINT NOT NULL DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS gst_rate INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS price_includes_gst BOOLEAN NOT NULL DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS idx_products_merchant ON public.products(merchant_id, server_seq);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(merchant_id, barcode) WHERE barcode <> '' AND deleted_at IS NULL;

-- 3. Append-only Ledger Entries
CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  customer_id UUID NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('credit_sale', 'payment', 'reversal')),
  direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_method TEXT NULL CHECK (payment_method IN ('cash', 'upi', 'bank', 'other')),
  reverses_entry_id UUID NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, customer_id) REFERENCES public.customers(merchant_id, id),
  FOREIGN KEY (merchant_id, reverses_entry_id) REFERENCES public.ledger_entries(merchant_id, id)
);

ALTER TABLE public.ledger_entries ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_unique_reversal
  ON public.ledger_entries(merchant_id, reverses_entry_id)
  WHERE reverses_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ledger_customer ON public.ledger_entries(merchant_id, customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_merchant ON public.ledger_entries(merchant_id, server_seq);

-- 4. Append-only Sale Items
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  ledger_entry_id UUID NOT NULL,
  product_id UUID NOT NULL,
  quantity_milli BIGINT NOT NULL CHECK (quantity_milli > 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise BIGINT NOT NULL CHECK (line_total_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, ledger_entry_id) REFERENCES public.ledger_entries(merchant_id, id),
  FOREIGN KEY (merchant_id, product_id) REFERENCES public.products(merchant_id, id)
);

ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_sale_items_merchant ON public.sale_items(merchant_id, server_seq);
CREATE INDEX IF NOT EXISTS idx_sale_items_ledger ON public.sale_items(merchant_id, ledger_entry_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product ON public.sale_items(merchant_id, product_id);

-- 5. Append-only Stock Movements
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  product_id UUID NOT NULL,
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
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, product_id) REFERENCES public.products(merchant_id, id)
);

ALTER TABLE public.stock_movements ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_stock_product ON public.stock_movements(merchant_id, product_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_merchant ON public.stock_movements(merchant_id, server_seq);

-- 6. Payment Reminders Log
CREATE TABLE IF NOT EXISTS public.payment_reminders (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  customer_id UUID NOT NULL,
  balance_paise_snapshot BIGINT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'copy', 'share')),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'hi', 'kn')),
  message_preview TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, customer_id) REFERENCES public.customers(merchant_id, id)
);

ALTER TABLE public.payment_reminders ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_reminders_merchant ON public.payment_reminders(merchant_id, server_seq);
CREATE INDEX IF NOT EXISTS idx_reminders_customer ON public.payment_reminders(merchant_id, customer_id);

-- 7. Merchant Settings (Composite/per-merchant isolated; client sends fixed UUID, server scopes by (merchant_id, id))
CREATE TABLE IF NOT EXISTS public.merchant_settings (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  shop_name TEXT NOT NULL DEFAULT '',
  shop_address TEXT NOT NULL DEFAULT '',
  merchant_phone TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  default_locale TEXT NOT NULL DEFAULT 'en' CHECK (default_locale IN ('en', 'hi', 'kn')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id)
);

ALTER TABLE public.merchant_settings ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
ALTER TABLE public.merchant_settings ADD COLUMN IF NOT EXISTS shop_address TEXT NOT NULL DEFAULT '';

-- 8. GST Invoices
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  invoice_number TEXT NOT NULL,
  txn_ref TEXT NOT NULL,
  customer_id UUID NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  shop_name TEXT NOT NULL DEFAULT '',
  shop_address TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  qr_payload TEXT NOT NULL,
  total_mrp_paise BIGINT NOT NULL CHECK (total_mrp_paise >= 0),
  taxable_amount_paise BIGINT NOT NULL CHECK (taxable_amount_paise >= 0),
  cgst_paise BIGINT NOT NULL CHECK (cgst_paise >= 0),
  sgst_paise BIGINT NOT NULL CHECK (sgst_paise >= 0),
  total_gst_paise BIGINT NOT NULL CHECK (total_gst_paise >= 0),
  final_amount_paise BIGINT NOT NULL CHECK (final_amount_paise > 0),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('pending', 'paid_upi', 'paid_cash', 'paid_bank', 'credit_ledger')),
  stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, customer_id) REFERENCES public.customers(merchant_id, id),
  UNIQUE (merchant_id, invoice_number)
);

ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_invoices_merchant ON public.invoices(merchant_id, server_seq);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON public.invoices(merchant_id, customer_id);

-- 9. Append-only Invoice Line Items
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID NOT NULL,
  merchant_id UUID NOT NULL DEFAULT auth.uid(),
  invoice_id UUID NOT NULL,
  product_id UUID NOT NULL,
  product_name TEXT NOT NULL,
  barcode TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL CHECK (unit IN ('pcs', 'kg', 'g', 'l', 'ml', 'pack')),
  quantity_milli BIGINT NOT NULL CHECK (quantity_milli > 0),
  unit_price_paise BIGINT NOT NULL CHECK (unit_price_paise >= 0),
  mrp_paise BIGINT NOT NULL CHECK (mrp_paise >= 0),
  gst_rate INTEGER NOT NULL CHECK (gst_rate IN (0, 5, 12, 18, 28)),
  price_includes_gst BOOLEAN NOT NULL DEFAULT TRUE,
  taxable_paise BIGINT NOT NULL CHECK (taxable_paise >= 0),
  cgst_paise BIGINT NOT NULL CHECK (cgst_paise >= 0),
  sgst_paise BIGINT NOT NULL CHECK (sgst_paise >= 0),
  total_gst_paise BIGINT NOT NULL CHECK (total_gst_paise >= 0),
  line_total_paise BIGINT NOT NULL CHECK (line_total_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  device_id UUID NOT NULL,
  synced BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ NULL,
  server_seq BIGINT NOT NULL DEFAULT nextval('sync_server_seq'),
  PRIMARY KEY (merchant_id, id),
  FOREIGN KEY (merchant_id, invoice_id) REFERENCES public.invoices(merchant_id, id),
  FOREIGN KEY (merchant_id, product_id) REFERENCES public.products(merchant_id, id)
);

ALTER TABLE public.invoice_items ADD COLUMN IF NOT EXISTS merchant_id UUID DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON public.invoice_items(merchant_id, invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product ON public.invoice_items(merchant_id, product_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_merchant ON public.invoice_items(merchant_id, server_seq);

-- Enforce immutability on append-only tables
CREATE OR REPLACE FUNCTION public.prevent_append_only_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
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

DROP TRIGGER IF EXISTS trg_invoice_items_immutable ON public.invoice_items;
CREATE TRIGGER trg_invoice_items_immutable
  BEFORE UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_append_only_mutation();

-- Row Level Security (strict per-merchant isolation)
ALTER TABLE public.merchant_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;

-- Explicit schema/table grants for authenticated merchants (RLS enforces row ownership)
REVOKE ALL ON public.merchant_profiles, public.customers, public.products, public.ledger_entries, public.sale_items, public.stock_movements, public.payment_reminders, public.merchant_settings, public.invoices, public.invoice_items FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.merchant_profiles, public.customers, public.products, public.ledger_entries, public.sale_items, public.stock_movements, public.payment_reminders, public.merchant_settings, public.invoices, public.invoice_items TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.sync_server_seq TO authenticated;

DROP POLICY IF EXISTS merchant_profiles_owner_all ON public.merchant_profiles;
CREATE POLICY merchant_profiles_owner_all ON public.merchant_profiles
  FOR ALL TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS customers_owner_all ON public.customers;
CREATE POLICY customers_owner_all ON public.customers
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS products_owner_all ON public.products;
CREATE POLICY products_owner_all ON public.products
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS ledger_entries_owner_all ON public.ledger_entries;
CREATE POLICY ledger_entries_owner_all ON public.ledger_entries
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS sale_items_owner_all ON public.sale_items;
CREATE POLICY sale_items_owner_all ON public.sale_items
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS stock_movements_owner_all ON public.stock_movements;
CREATE POLICY stock_movements_owner_all ON public.stock_movements
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS payment_reminders_owner_all ON public.payment_reminders;
CREATE POLICY payment_reminders_owner_all ON public.payment_reminders
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS merchant_settings_owner_all ON public.merchant_settings;
CREATE POLICY merchant_settings_owner_all ON public.merchant_settings
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS invoices_owner_all ON public.invoices;
CREATE POLICY invoices_owner_all ON public.invoices
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

DROP POLICY IF EXISTS invoice_items_owner_all ON public.invoice_items;
CREATE POLICY invoice_items_owner_all ON public.invoice_items
  FOR ALL TO authenticated USING ((select auth.uid()) = merchant_id) WITH CHECK ((select auth.uid()) = merchant_id);

-- Idempotent Batch Push RPC (ordered deterministically by client_seq, strictly scoped to auth.uid())
CREATE OR REPLACE FUNCTION public.reconcile_push_batch(ops JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_merchant_id UUID;
  op JSONB;
  tbl TEXT;
  rec JSONB;
  acked_ids JSONB := '[]'::JSONB;
  op_id TEXT;
BEGIN
  v_merchant_id := auth.uid();
  IF v_merchant_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required for sync';
  END IF;

  FOR op IN SELECT * FROM jsonb_array_elements(ops)
  LOOP
    op_id := op->>'id';
    tbl := op->>'entity_table';
    rec := op->'payload';

    IF tbl = 'customers' THEN
      INSERT INTO public.customers (id, merchant_id, name, phone, notes, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, rec->>'name', COALESCE(rec->>'phone',''), COALESCE(rec->>'notes',''),
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO UPDATE SET
        name = EXCLUDED.name,
        phone = EXCLUDED.phone,
        notes = EXCLUDED.notes,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.customers.updated_at, public.customers.device_id::TEXT);

    ELSIF tbl = 'products' THEN
      INSERT INTO public.products (id, merchant_id, name, sku, barcode, unit, purchase_price_paise, unit_price_paise, gst_rate, price_includes_gst, low_stock_threshold_milli, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, rec->>'name', COALESCE(rec->>'sku',''), COALESCE(rec->>'barcode',''), rec->>'unit',
        COALESCE(NULLIF(rec->>'purchase_price_paise','')::BIGINT, 0),
        (rec->>'unit_price_paise')::BIGINT,
        COALESCE(NULLIF(rec->>'gst_rate','')::INTEGER, 0),
        COALESCE(NULLIF(rec->>'price_includes_gst','')::BOOLEAN, TRUE),
        (rec->>'low_stock_threshold_milli')::BIGINT,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO UPDATE SET
        name = EXCLUDED.name,
        sku = EXCLUDED.sku,
        barcode = EXCLUDED.barcode,
        unit = EXCLUDED.unit,
        purchase_price_paise = EXCLUDED.purchase_price_paise,
        unit_price_paise = EXCLUDED.unit_price_paise,
        gst_rate = EXCLUDED.gst_rate,
        price_includes_gst = EXCLUDED.price_includes_gst,
        low_stock_threshold_milli = EXCLUDED.low_stock_threshold_milli,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.products.updated_at, public.products.device_id::TEXT);

    ELSIF tbl = 'merchant_settings' THEN
      INSERT INTO public.merchant_settings (id, merchant_id, shop_name, shop_address, merchant_phone, upi_id, default_locale, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, COALESCE(rec->>'shop_name',''), COALESCE(rec->>'shop_address',''),
        COALESCE(rec->>'merchant_phone',''), COALESCE(rec->>'upi_id',''), COALESCE(rec->>'default_locale','en'),
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO UPDATE SET
        shop_name = EXCLUDED.shop_name,
        shop_address = EXCLUDED.shop_address,
        merchant_phone = EXCLUDED.merchant_phone,
        upi_id = EXCLUDED.upi_id,
        default_locale = EXCLUDED.default_locale,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.merchant_settings.updated_at, public.merchant_settings.device_id::TEXT);

    ELSIF tbl = 'ledger_entries' THEN
      INSERT INTO public.ledger_entries (id, merchant_id, customer_id, entry_type, direction, amount_paise, payment_method, reverses_entry_id, note, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, (rec->>'customer_id')::UUID, rec->>'entry_type', rec->>'direction',
        (rec->>'amount_paise')::BIGINT, NULLIF(rec->>'payment_method',''), NULLIF(rec->>'reverses_entry_id','')::UUID,
        COALESCE(rec->>'note',''), (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ,
        (rec->>'device_id')::UUID, TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT DO NOTHING;

    ELSIF tbl = 'sale_items' THEN
      INSERT INTO public.sale_items (id, merchant_id, ledger_entry_id, product_id, quantity_milli, unit_price_paise, line_total_paise, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, (rec->>'ledger_entry_id')::UUID, (rec->>'product_id')::UUID,
        (rec->>'quantity_milli')::BIGINT, (rec->>'unit_price_paise')::BIGINT, (rec->>'line_total_paise')::BIGINT,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO NOTHING;

    ELSIF tbl = 'stock_movements' THEN
      INSERT INTO public.stock_movements (id, merchant_id, product_id, movement_type, quantity_delta_milli, reference_entry_id, note, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, (rec->>'product_id')::UUID, rec->>'movement_type',
        (rec->>'quantity_delta_milli')::BIGINT, NULLIF(rec->>'reference_entry_id','')::UUID,
        COALESCE(rec->>'note',''), (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ,
        (rec->>'device_id')::UUID, TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO NOTHING;

    ELSIF tbl = 'payment_reminders' THEN
      INSERT INTO public.payment_reminders (id, merchant_id, customer_id, balance_paise_snapshot, channel, locale, message_preview, created_at, updated_at, device_id, synced, deleted_at, server_seq)
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, (rec->>'customer_id')::UUID, (rec->>'balance_paise_snapshot')::BIGINT,
        rec->>'channel', rec->>'locale', rec->>'message_preview',
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO NOTHING;

    ELSIF tbl = 'invoices' THEN
      INSERT INTO public.invoices (
        id, merchant_id, invoice_number, txn_ref, customer_id, customer_name, shop_name, shop_address, upi_id,
        qr_payload, total_mrp_paise, taxable_amount_paise, cgst_paise, sgst_paise, total_gst_paise,
        final_amount_paise, payment_status, stock_deducted, confirmed_at,
        created_at, updated_at, device_id, synced, deleted_at, server_seq
      )
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, rec->>'invoice_number', rec->>'txn_ref', NULLIF(rec->>'customer_id','')::UUID,
        COALESCE(rec->>'customer_name',''), COALESCE(rec->>'shop_name',''), COALESCE(rec->>'shop_address',''),
        COALESCE(rec->>'upi_id',''), rec->>'qr_payload',
        (rec->>'total_mrp_paise')::BIGINT, (rec->>'taxable_amount_paise')::BIGINT,
        (rec->>'cgst_paise')::BIGINT, (rec->>'sgst_paise')::BIGINT, (rec->>'total_gst_paise')::BIGINT,
        (rec->>'final_amount_paise')::BIGINT, rec->>'payment_status',
        COALESCE(NULLIF(rec->>'stock_deducted','')::BOOLEAN, FALSE),
        NULLIF(rec->>'confirmed_at','')::TIMESTAMPTZ,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO UPDATE SET
        payment_status = EXCLUDED.payment_status,
        stock_deducted = EXCLUDED.stock_deducted,
        confirmed_at = EXCLUDED.confirmed_at,
        updated_at = EXCLUDED.updated_at,
        device_id = EXCLUDED.device_id,
        deleted_at = EXCLUDED.deleted_at,
        server_seq = nextval('sync_server_seq')
      WHERE (EXCLUDED.updated_at, EXCLUDED.device_id::TEXT) > (public.invoices.updated_at, public.invoices.device_id::TEXT);

    ELSIF tbl = 'invoice_items' THEN
      INSERT INTO public.invoice_items (
        id, merchant_id, invoice_id, product_id, product_name, barcode, unit, quantity_milli,
        unit_price_paise, mrp_paise, gst_rate, price_includes_gst,
        taxable_paise, cgst_paise, sgst_paise, total_gst_paise, line_total_paise,
        created_at, updated_at, device_id, synced, deleted_at, server_seq
      )
      VALUES (
        (rec->>'id')::UUID, v_merchant_id, (rec->>'invoice_id')::UUID, (rec->>'product_id')::UUID,
        rec->>'product_name', COALESCE(rec->>'barcode',''), rec->>'unit',
        (rec->>'quantity_milli')::BIGINT, (rec->>'unit_price_paise')::BIGINT,
        (rec->>'mrp_paise')::BIGINT, (rec->>'gst_rate')::INTEGER,
        COALESCE(NULLIF(rec->>'price_includes_gst','')::BOOLEAN, TRUE),
        (rec->>'taxable_paise')::BIGINT, (rec->>'cgst_paise')::BIGINT,
        (rec->>'sgst_paise')::BIGINT, (rec->>'total_gst_paise')::BIGINT,
        (rec->>'line_total_paise')::BIGINT,
        (rec->>'created_at')::TIMESTAMPTZ, (rec->>'updated_at')::TIMESTAMPTZ, (rec->>'device_id')::UUID,
        TRUE, NULLIF(rec->>'deleted_at','')::TIMESTAMPTZ, nextval('sync_server_seq')
      )
      ON CONFLICT (merchant_id, id) DO NOTHING;
    END IF;

    acked_ids := acked_ids || to_jsonb(op_id);
  END LOOP;

  RETURN jsonb_build_object('acked_ids', acked_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_push_batch(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reconcile_push_batch(JSONB) TO authenticated;
