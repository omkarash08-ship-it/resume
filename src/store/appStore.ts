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

const MAX_HISTORY = 20;

function pushHistory(history: AppTab[], tab: AppTab): AppTab[] {
  if (tab === 'add_transaction' || tab === 'sync' || tab === 'login') {
    return history;
  }
  if (history[history.length - 1] === tab) {
    return history;
  }
  return [...history.slice(-(MAX_HISTORY - 1)), tab];
}

interface AppState {
  deviceId: string;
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
  tabHistory: [],
  customerReturnTab: null,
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
