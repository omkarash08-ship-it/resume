import { create } from 'zustand';
import { db } from '@/db/database';
import { getOrCreateDeviceId } from '@/lib/uuid';
import { reconcileNow } from '@/sync/reconciler';
import type { ReconcileSummary } from '@/sync/types';

export type AppTab =
  | 'home'
  | 'customers'
  | 'inventory'
  | 'ledger'
  | 'settings'
  | 'sync'
  | 'add_transaction'
  | 'login';

export type CustomerFilter = 'all' | 'due' | 'settled';

interface AppState {
  deviceId: string;
  unlocked: boolean;
  enteringMain: boolean;
  activeTab: AppTab;
  previousTab: AppTab;
  selectedCustomerId: string | null;
  selectedProductId: string | null;
  customerFilter: CustomerFilter;
  addTxDirection: 'credit_sale' | 'payment';
  addTxCustomerId: string | null;
  browserOnline: boolean;
  simulatedOffline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncSummary: ReconcileSummary | null;
  lastSyncError: string | null;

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
  setCustomerFilter: (filter: CustomerFilter) => void;
  setBrowserOnline: (online: boolean) => void;
  setSimulatedOffline: (offline: boolean) => void;
  runSync: () => Promise<ReconcileSummary | null>;
}

export const useAppStore = create<AppState>((set, get) => ({
  deviceId: getOrCreateDeviceId(),
  unlocked: false,
  enteringMain: false,
  activeTab: 'home',
  previousTab: 'home',
  selectedCustomerId: null,
  selectedProductId: null,
  customerFilter: 'all',
  addTxDirection: 'credit_sale',
  addTxCustomerId: null,
  browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulatedOffline: false,
  syncStatus: 'idle',
  lastSyncSummary: null,
  lastSyncError: null,

  unlockApp: () => set({ unlocked: true, enteringMain: false, activeTab: 'home' }),

  beginEnterMain: () => set({ enteringMain: true }),

  finishEnterMain: () => set({ unlocked: true, enteringMain: false, activeTab: 'home' }),

  lockApp: () =>
    set({ unlocked: false, enteringMain: false, activeTab: 'home', selectedCustomerId: null }),

  setActiveTab: (tab) => {
    const cur = get().activeTab;
    const isPrimary = cur === 'home' || cur === 'customers' || cur === 'inventory' || cur === 'ledger';
    set({
      activeTab: tab,
      previousTab: isPrimary ? cur : get().previousTab,
      selectedCustomerId: tab === 'customers' ? get().selectedCustomerId : null,
      selectedProductId: tab === 'inventory' ? get().selectedProductId : null,
    });
  },

  goBack: () => {
    const prev = get().previousTab;
    set({
      activeTab: prev === 'add_transaction' || prev === 'sync' || prev === 'login' ? 'home' : prev,
    });
  },

  openCustomer: (customerId) => {
    const cur = get().activeTab;
    const isPrimary = cur === 'home' || cur === 'customers' || cur === 'inventory' || cur === 'ledger';
    set({
      selectedCustomerId: customerId,
      activeTab: customerId ? 'customers' : isPrimary ? cur : 'customers',
      previousTab: isPrimary ? cur : get().previousTab,
    });
  },

  openCustomersWithFilter: (filter) =>
    set({
      activeTab: 'customers',
      selectedCustomerId: null,
      customerFilter: filter,
    }),

  openProduct: (productId) => set({ selectedProductId: productId, activeTab: 'inventory' }),

  openAddTransaction: (opts) => {
    const cur = get().activeTab;
    const isPrimary = cur === 'home' || cur === 'customers' || cur === 'inventory' || cur === 'ledger';
    set({
      activeTab: 'add_transaction',
      previousTab: isPrimary ? cur : get().previousTab,
      addTxDirection: opts?.direction ?? 'credit_sale',
      addTxCustomerId: opts?.customerId ?? null,
    });
  },

  setCustomerFilter: (customerFilter) => set({ customerFilter }),

  setBrowserOnline: (online) => set({ browserOnline: online }),

  setSimulatedOffline: (offline) => set({ simulatedOffline: offline }),

  runSync: async () => {
    const { browserOnline, simulatedOffline, deviceId, syncStatus } = get();
    if (!browserOnline || simulatedOffline || syncStatus === 'syncing') {
      return null;
    }

    set({ syncStatus: 'syncing', lastSyncError: null });
    try {
      const summary = await reconcileNow(db, undefined, deviceId);
      set({ syncStatus: 'idle', lastSyncSummary: summary, lastSyncError: null });
      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SYNC_FAILED';
      set({ syncStatus: 'error', lastSyncError: msg });
      return null;
    }
  },
}));
