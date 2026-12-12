import type { User } from '@supabase/supabase-js';
import { db, switchActiveDatabase } from '@/db/database';
import { DEFAULT_SETTINGS_ID, DEFAULT_SYNC_STATE_KEY, saveMerchantSettings } from '@/db/repository';
import { seedSampleProducts } from '@/db/sampleCatalog';
import { reconcileNow } from '@/sync/reconciler';
import { getSupabaseClient } from './supabaseClient';

const SESSION_STORAGE_KEY = 'khatastock_auth_session_v1';

export interface MerchantSession {
  merchantId: string;
  email: string;
  fullName: string;
  shopName: string;
  phone: string;
  rememberMe: boolean;
}

export interface SignUpInput {
  fullName: string;
  shopName: string;
  phone: string;
  email: string;
  password: string;
}

export type SignUpResult =
  | { status: 'authenticated'; session: MerchantSession }
  | { status: 'confirmation_required'; email: string };

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function saveCachedMerchantSession(session: MerchantSession): void {
  try {
    const serialized = JSON.stringify(session);
    if (session.rememberMe) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, serialized);
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function readCachedMerchantSession(): MerchantSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(SESSION_STORAGE_KEY) ??
      window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MerchantSession>;
    if (!parsed.merchantId || !parsed.email) return null;
    return {
      merchantId: parsed.merchantId,
      email: parsed.email,
      fullName: parsed.fullName ?? '',
      shopName: parsed.shopName ?? '',
      phone: parsed.phone ?? '',
      rememberMe: Boolean(parsed.rememberMe),
    };
  } catch {
    return null;
  }
}

export function clearCachedMerchantSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildSessionFromUser(
  user: User,
  overrides?: Partial<Pick<MerchantSession, 'fullName' | 'shopName' | 'phone' | 'rememberMe'>>,
): MerchantSession {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  return {
    merchantId: user.id,
    email: user.email ?? '',
    fullName:
      overrides?.fullName ??
      (typeof meta.full_name === 'string' ? meta.full_name : '') ??
      '',
    shopName:
      overrides?.shopName ??
      (typeof meta.shop_name === 'string' ? meta.shop_name : '') ??
      '',
    phone: overrides?.phone ?? (typeof meta.phone === 'string' ? meta.phone : '') ?? '',
    rememberMe: overrides?.rememberMe ?? true,
  };
}

async function ensureLocalMerchantSeeded(
  session: MerchantSession,
  deviceId: string,
  allowInitialPull = true,
): Promise<void> {
  switchActiveDatabase(session.merchantId);

  if (
    allowInitialPull &&
    (await db.products.count()) === 0 &&
    (typeof navigator === 'undefined' || navigator.onLine)
  ) {
    try {
      await reconcileNow(db, undefined, deviceId, session.merchantId);
    } catch {
      // Offline or backend schema not yet applied; proceed with local offline-first state
    }
  }

  const syncState = await db.sync_state.where('key').equals(DEFAULT_SYNC_STATE_KEY).first();
  const hasSyncedHistory = (syncState?.last_pulled_seq ?? 0) > 0;

  const existingSettings = await db.merchant_settings.get(DEFAULT_SETTINGS_ID);
  if (!existingSettings && !hasSyncedHistory && session.shopName) {
    await saveMerchantSettings(
      db,
      {
        shopName: session.shopName,
        shopAddress: '',
        merchantPhone: session.phone,
        upiId: '',
        defaultLocale: 'en',
      },
      deviceId,
    );
  }

  if (!hasSyncedHistory && (await db.products.count()) === 0) {
    await seedSampleProducts(db, deviceId);
  }
}

export async function signUpMerchant(
  input: SignUpInput,
  deviceId: string,
): Promise<SignUpResult> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  const shopName = input.shopName.trim();
  const phone = input.phone.trim();

  const { data, error } = await client.auth.signUp({
    email,
    password: input.password,
    options: {
      data: {
        full_name: fullName,
        shop_name: shopName,
        phone,
      },
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (!data.session || !data.user) {
    return { status: 'confirmation_required', email };
  }

  await client.from('merchant_profiles').upsert({
    id: data.user.id,
    full_name: fullName,
    shop_name: shopName,
    phone,
    email,
    updated_at: new Date().toISOString(),
  });

  const session = buildSessionFromUser(data.user, {
    fullName,
    shopName,
    phone,
    rememberMe: true,
  });

  saveCachedMerchantSession(session);
  await ensureLocalMerchantSeeded(session, deviceId, false);
  return { status: 'authenticated', session };
}

export async function signInMerchant(
  identifier: string,
  password: string,
  rememberMe: boolean,
  deviceId: string,
): Promise<MerchantSession> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const trimmed = identifier.trim();
  let loginEmail = trimmed.toLowerCase();

  if (!trimmed.includes('@')) {
    const { data: resolvedEmail, error: resolveErr } = await client.rpc(
      'resolve_merchant_login_email',
      { p_identifier: trimmed },
    );
    if (resolveErr) {
      throw new Error(resolveErr.message);
    }
    if (!resolvedEmail || typeof resolvedEmail !== 'string') {
      throw new Error('ACCOUNT_NOT_FOUND');
    }
    loginEmail = resolvedEmail.toLowerCase();
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: loginEmail,
    password,
  });

  if (error || !data.user) {
    throw new Error(error?.message || 'INVALID_CREDENTIALS');
  }

  let profileFullName: string | undefined;
  let profileShopName: string | undefined;
  let profilePhone: string | undefined;

  const { data: profile } = await client
    .from('merchant_profiles')
    .select('full_name, shop_name, phone')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profile) {
    profileFullName = typeof profile.full_name === 'string' ? profile.full_name : undefined;
    profileShopName = typeof profile.shop_name === 'string' ? profile.shop_name : undefined;
    profilePhone = typeof profile.phone === 'string' ? profile.phone : undefined;
  } else {
    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
    const metaName = typeof meta.full_name === 'string' ? meta.full_name : '';
    const metaShop = typeof meta.shop_name === 'string' ? meta.shop_name : '';
    const metaPhone = typeof meta.phone === 'string' ? meta.phone : '';
    if (metaName || metaShop) {
      await client.from('merchant_profiles').upsert({
        id: data.user.id,
        full_name: metaName || loginEmail,
        shop_name: metaShop || 'KhataStock Store',
        phone: metaPhone,
        email: loginEmail,
      });
    }
  }

  const session = buildSessionFromUser(data.user, {
    fullName: profileFullName,
    shopName: profileShopName,
    phone: profilePhone,
    rememberMe,
  });

  saveCachedMerchantSession(session);
  await ensureLocalMerchantSeeded(session, deviceId, true);
  return session;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function restoreMerchantSession(deviceId: string): Promise<MerchantSession | null> {
  const cached = readCachedMerchantSession();
  const client = getSupabaseClient();

  if (!client) {
    return null;
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine && cached) {
    switchActiveDatabase(cached.merchantId);
    return cached;
  }

  try {
    const { data } = await client.auth.getSession();
    if (data.session?.user) {
      const { data: profile } = await client
        .from('merchant_profiles')
        .select('full_name, shop_name, phone')
        .eq('id', data.session.user.id)
        .maybeSingle();

      const session = buildSessionFromUser(data.session.user, {
        fullName: typeof profile?.full_name === 'string' ? profile.full_name : cached?.fullName,
        shopName: typeof profile?.shop_name === 'string' ? profile.shop_name : cached?.shopName,
        phone: typeof profile?.phone === 'string' ? profile.phone : cached?.phone,
        rememberMe: cached?.rememberMe ?? true,
      });
      saveCachedMerchantSession(session);
      await ensureLocalMerchantSeeded(session, deviceId, true);
      return session;
    }
  } catch {
    // Offline or network failure: allow previously authenticated merchant offline access
    if (cached) {
      switchActiveDatabase(cached.merchantId);
      return cached;
    }
  }

  return null;
}

export async function updateRemoteMerchantProfile(
  session: MerchantSession,
  patch: { fullName: string; shopName: string; phone: string },
): Promise<MerchantSession> {
  const updated: MerchantSession = {
    ...session,
    fullName: patch.fullName.trim(),
    shopName: patch.shopName.trim(),
    phone: patch.phone.trim(),
  };

  saveCachedMerchantSession(updated);

  const client = getSupabaseClient();
  if (client && (typeof navigator === 'undefined' || navigator.onLine)) {
    await client.from('merchant_profiles').upsert({
      id: session.merchantId,
      full_name: updated.fullName,
      shop_name: updated.shopName,
      phone: updated.phone,
      email: updated.email,
      updated_at: new Date().toISOString(),
    });
    await client.auth.updateUser({
      data: {
        full_name: updated.fullName,
        shop_name: updated.shopName,
        phone: updated.phone,
      },
    });
  }

  return updated;
}

export async function signOutMerchant(): Promise<void> {
  clearCachedMerchantSession();
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.auth.signOut();
    } catch {
      // Allow clean offline logout even if network call fails
    }
  }
  switchActiveDatabase(null);
}
