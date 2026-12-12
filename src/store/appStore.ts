import { create } from 'zustand';
import {
  restoreMerchantSession,
  saveCachedMerchantSession,
  signOutMerchant,
  type MerchantSession,
} from '@/auth/authService';
import { db } from '@/db/database';
import type { GstRate } from '@/lib/gst';
import { getOrCreateDeviceId } from '@/lib/uuid';
import { reconcileNow } from '@/sync/reconciler';
import type { ReconcileSummary } from '@/sync/types';

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated';
export type AuthView = 'welcome' | 'login' | 'signup' | 'forgot';

export type AppTab =
  | 'home'
  | 'customers'
  | 'inventory'
  | 'ledger'
  | 'settings'
  | 'sync'
  | 'add_transaction'
  | 'barcode_scanner'
  | 'billing'
  | 'login';

export type CustomerFilter = 'all' | 'due' | 'settled';

export interface DraftSaleLine {
  key: string;
  productId: string;
  qtyInput: string;
  unitPriceInput: string;
}

export interface DraftBillingLine {
  key: string;
  productId: string;
  qtyInput: string;
  unitPriceInput: string;
  gstRate: GstRate;
  priceIncludesGst: boolean;
}

const MAX_HISTORY = 20;

function pushHistory(history: AppTab[], tab: AppTab): AppTab[] {
  if (tab === 'sync' || tab === 'login' || tab === 'barcode_scanner') {
    return history;
  }
  if (history[history.length - 1] === tab) {
    return history;
  }
  return [...history.slice(-(MAX_HISTORY - 1)), tab];
}

interface AppState {
  deviceId: string;
  authStatus: AuthStatus;
  authView: AuthView;
  authSession: MerchantSession | null;
  unlocked: boolean;
  enteringMain: boolean;
  activeTab: AppTab;
  tabHistory: AppTab[];
  customerReturnTab: AppTab | null;
  selectedCustomerId: string | null;
  selectedProductId: string | null;
  customerFilter: CustomerFilter;
  addTxDirection: 'credit_sale' | 'payment';
  addTxCustomerId: string | null;
  addTxLines: DraftSaleLine[];
  billingLines: DraftBillingLine[];
  billingCustomerId: string;
  billingCustomerName: string;
  activeInvoiceId: string | null;
  scannerPurpose: 'inventory' | 'sale' | 'billing';
  scannedSaleProductId: string | null;
  scannedBillingProductId: string | null;
  browserOnline: boolean;
  simulatedOffline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncSummary: ReconcileSummary | null;
  lastSyncError: string | null;

  setAuthView: (view: AuthView) => void;
  restoreAuth: () => Promise<MerchantSession | null>;
  completeAuthSignIn: (session: MerchantSession) => void;
  updateAuthSession: (session: MerchantSession) => void;
  logout: () => Promise<void>;
  unlockApp: () => void;
  beginEnterMain: () => void;
  finishEnterMain: () => void;
  lockApp: () => void;
  setActiveTab: (tab: AppTab) => void;
  goBack: () => void;
  openCustomer: (customerId: string | null) => void;
  openCustomersWithFilter: (filter: CustomerFilter) => void;
  openProduct: (productId: string | null) => void;
  openAddTransaction: (opts?: {
    direction?: 'credit_sale' | 'payment';
    customerId?: string | null;
  }) => void;
  setAddTxDraft: (patch: {
    direction?: 'credit_sale' | 'payment';
    customerId?: string | null;
    lines?: DraftSaleLine[];
  }) => void;
  openBarcodeScanner: (purpose?: 'inventory' | 'sale' | 'billing') => void;
  openBilling: (invoiceId?: string | null) => void;
  setBillingDraft: (patch: {
    lines?: DraftBillingLine[];
    customerId?: string;
    customerName?: string;
    activeInvoiceId?: string | null;
  }) => void;
  pickScannedProductForSale: (productId: string) => void;
  consumeScannedSaleProduct: () => string | null;
  pickScannedProductForBilling: (productId: string) => void;
  consumeScannedBillingProduct: () => string | null;
  setCustomerFilter: (filter: CustomerFilter) => void;
  setBrowserOnline: (online: boolean) => void;
  setSimulatedOffline: (offline: boolean) => void;
  runSync: () => Promise<ReconcileSummary | null>;
}

export const useAppStore = create<AppState>((set, get) => ({
  deviceId: getOrCreateDeviceId(),
  authStatus: 'checking',
  authView: 'welcome',
  authSession: null,
  unlocked: false,
  enteringMain: false,
  activeTab: 'home',
  tabHistory: [],
  customerReturnTab: null,
  selectedCustomerId: null,
  selectedProductId: null,
  customerFilter: 'all',
  addTxDirection: 'credit_sale',
  addTxCustomerId: null,
  addTxLines: [],
  billingLines: [],
  billingCustomerId: '',
  billingCustomerName: '',
  activeInvoiceId: null,
  scannerPurpose: 'inventory',
  scannedSaleProductId: null,
  scannedBillingProductId: null,
  browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulatedOffline: false,
  syncStatus: 'idle',
  lastSyncSummary: null,
  lastSyncError: null,

  setAuthView: (authView) => set({ authView }),

  restoreAuth: async () => {
    set({ authStatus: 'checking' });
    try {
      const session = await restoreMerchantSession(get().deviceId);
      if (session) {
        get().completeAuthSignIn(session);
        return session;
      }
      set({ authStatus: 'unauthenticated', authSession: null });
      return null;
    } catch {
      set({ authStatus: 'unauthenticated', authSession: null });
      return null;
    }
  },

  completeAuthSignIn: (session) =>
    set({
      authStatus: 'authenticated',
      authSession: session,
      authView: 'welcome',
      unlocked: false,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
      selectedCustomerId: null,
      selectedProductId: null,
      addTxCustomerId: null,
      addTxLines: [],
      billingLines: [],
      billingCustomerId: '',
      billingCustomerName: '',
      activeInvoiceId: null,
      syncStatus: 'idle',
      lastSyncSummary: null,
      lastSyncError: null,
    }),

  updateAuthSession: (session) => {
    saveCachedMerchantSession(session);
    set({ authSession: session });
  },

  logout: async () => {
    await signOutMerchant();
    set({
      authStatus: 'unauthenticated',
      authView: 'welcome',
      authSession: null,
      unlocked: false,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
      selectedCustomerId: null,
      selectedProductId: null,
      addTxCustomerId: null,
      addTxLines: [],
      billingLines: [],
      billingCustomerId: '',
      billingCustomerName: '',
      activeInvoiceId: null,
      syncStatus: 'idle',
      lastSyncSummary: null,
      lastSyncError: null,
    });
  },

  unlockApp: () =>
    set({
      unlocked: true,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
    }),

  beginEnterMain: () => set({ enteringMain: true }),

  finishEnterMain: () =>
    set({
      unlocked: true,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
    }),

  lockApp: () =>
    set({
      unlocked: false,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
      selectedCustomerId: null,
      selectedProductId: null,
    }),

  setActiveTab: (tab) => {
    const { activeTab, tabHistory, selectedCustomerId, selectedProductId } = get();
    if (tab === activeTab && !selectedCustomerId && !selectedProductId) return;
    set({
      activeTab: tab,
      tabHistory: tab !== activeTab ? pushHistory(tabHistory, activeTab) : tabHistory,
      customerReturnTab: null,
      selectedCustomerId: tab === 'customers' ? selectedCustomerId : null,
      selectedProductId: tab === 'inventory' ? selectedProductId : null,
    });
  },

  goBack: () => {
    const {
      activeTab,
      tabHistory,
      selectedCustomerId,
      selectedProductId,
      customerReturnTab,
    } = get();

    if (activeTab === 'customers' && selectedCustomerId) {
      set({
        selectedCustomerId: null,
        activeTab: customerReturnTab && customerReturnTab !== 'customers' ? customerReturnTab : 'customers',
        customerReturnTab: null,
      });
      return;
    }

    if (activeTab === 'inventory' && selectedProductId) {
      set({ selectedProductId: null });
      return;
    }

    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1] ?? 'home';
      set({
        activeTab: prev,
        tabHistory: tabHistory.slice(0, -1),
        selectedCustomerId: null,
        selectedProductId: null,
        customerReturnTab: null,
      });
      return;
    }

    if (activeTab !== 'home') {
      set({
        activeTab: 'home',
        selectedCustomerId: null,
        selectedProductId: null,
        customerReturnTab: null,
      });
      return;
    }

    set({
      unlocked: false,
      enteringMain: false,
      activeTab: 'home',
      tabHistory: [],
      customerReturnTab: null,
      selectedCustomerId: null,
      selectedProductId: null,
    });
  },

  openCustomer: (customerId) => {
    const { activeTab, customerReturnTab } = get();
    if (customerId === null) {
      set({
        selectedCustomerId: null,
        activeTab:
          customerReturnTab && customerReturnTab !== 'customers' ? customerReturnTab : 'customers',
        customerReturnTab: null,
      });
      return;
    }
    set({
      selectedCustomerId: customerId,
      activeTab: 'customers',
      customerReturnTab: activeTab,
    });
  },

  openCustomersWithFilter: (filter) => {
    const { activeTab, tabHistory } = get();
    set({
      activeTab: 'customers',
      tabHistory: activeTab !== 'customers' ? pushHistory(tabHistory, activeTab) : tabHistory,
      selectedCustomerId: null,
      customerReturnTab: null,
      customerFilter: filter,
    });
  },

  openProduct: (productId) => {
    const { activeTab, tabHistory } = get();
    set({
      selectedProductId: productId,
      activeTab: 'inventory',
      tabHistory:
        productId !== null && activeTab !== 'inventory'
          ? pushHistory(tabHistory, activeTab)
          : tabHistory,
    });
  },

  openAddTransaction: (opts) => {
    const { activeTab, tabHistory } = get();
    set({
      activeTab: 'add_transaction',
      tabHistory: pushHistory(tabHistory, activeTab),
      addTxDirection: opts?.direction ?? 'credit_sale',
      addTxCustomerId: opts?.customerId ?? null,
      addTxLines: [],
      scannedSaleProductId: null,
    });
  },

  setAddTxDraft: (patch) =>
    set((state) => ({
      addTxDirection: patch.direction ?? state.addTxDirection,
      addTxCustomerId:
        patch.customerId !== undefined ? patch.customerId : state.addTxCustomerId,
      addTxLines: patch.lines ?? state.addTxLines,
    })),

  openBarcodeScanner: (purpose = 'inventory') => {
    const { activeTab, tabHistory } = get();
    set({
      activeTab: 'barcode_scanner',
      scannerPurpose: purpose,
      tabHistory: pushHistory(tabHistory, activeTab),
    });
  },

  openBilling: (invoiceId = null) => {
    const { activeTab, tabHistory } = get();
    set({
      activeTab: 'billing',
      activeInvoiceId: invoiceId,
      tabHistory: activeTab !== 'billing' ? pushHistory(tabHistory, activeTab) : tabHistory,
    });
  },

  setBillingDraft: (patch) =>
    set((state) => ({
      billingLines: patch.lines ?? state.billingLines,
      billingCustomerId:
        patch.customerId !== undefined ? patch.customerId : state.billingCustomerId,
      billingCustomerName:
        patch.customerName !== undefined ? patch.customerName : state.billingCustomerName,
      activeInvoiceId:
        patch.activeInvoiceId !== undefined ? patch.activeInvoiceId : state.activeInvoiceId,
    })),

  pickScannedProductForSale: (productId) => {
    set({
      scannedSaleProductId: productId,
      activeTab: 'add_transaction',
      scannerPurpose: 'inventory',
    });
  },

  consumeScannedSaleProduct: () => {
    const id = get().scannedSaleProductId;
    if (id !== null) {
      set({ scannedSaleProductId: null });
    }
    return id;
  },

  pickScannedProductForBilling: (productId) => {
    set({
      scannedBillingProductId: productId,
      activeTab: 'billing',
      activeInvoiceId: null,
      scannerPurpose: 'inventory',
    });
  },

  consumeScannedBillingProduct: () => {
    const id = get().scannedBillingProductId;
    if (id !== null) {
      set({ scannedBillingProductId: null });
    }
    return id;
  },

  setCustomerFilter: (customerFilter) => set({ customerFilter }),

  setBrowserOnline: (online) => set({ browserOnline: online }),

  setSimulatedOffline: (offline) => set({ simulatedOffline: offline }),

  runSync: async () => {
    const { browserOnline, simulatedOffline, deviceId, syncStatus, authSession } = get();
    if (!browserOnline || simulatedOffline || syncStatus === 'syncing') {
      return null;
    }

    set({ syncStatus: 'syncing', lastSyncError: null });
    try {
      const summary = await reconcileNow(db, undefined, deviceId, authSession?.merchantId);
      set({ syncStatus: 'idle', lastSyncSummary: summary, lastSyncError: null });
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SYNC_FAILED';
      set({ syncStatus: 'error', lastSyncError: msg });
      return null;
    }
  },
}));
