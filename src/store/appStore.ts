import { create } from 'zustand';
import { db } from '@/db/database';
import { getOrCreateDeviceId } from '@/lib/uuid';
import { reconcileNow } from '@/sync/reconciler';
import type { ReconcileSummary } from '@/sync/types';

export type AppTab = 'home' | 'ledger' | 'inventory' | 'settings';

interface AppState {
  deviceId: string;
  activeTab: AppTab;
  selectedCustomerId: string | null;
  selectedProductId: string | null;
  browserOnline: boolean;
  simulatedOffline: boolean;
  syncStatus: 'idle' | 'syncing' | 'error';
  lastSyncSummary: ReconcileSummary | null;
  lastSyncError: string | null;

  setActiveTab: (tab: AppTab) => void;
  openCustomer: (customerId: string | null) => void;
  openProduct: (productId: string | null) => void;
  setBrowserOnline: (online: boolean) => void;
  setSimulatedOffline: (offline: boolean) => void;
  runSync: () => Promise<ReconcileSummary | null>;
}

export const useAppStore = create<AppState>((set, get) => ({
  deviceId: getOrCreateDeviceId(),
  activeTab: 'home',
  selectedCustomerId: null,
  selectedProductId: null,
  browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulatedOffline: false,
  syncStatus: 'idle',
  lastSyncSummary: null,
  lastSyncError: null,

  setActiveTab: (tab) =>
    set({
      activeTab: tab,
      selectedCustomerId: tab === 'home' ? get().selectedCustomerId : null,
      selectedProductId: tab === 'inventory' ? get().selectedProductId : null,
    }),

  openCustomer: (customerId) => set({ selectedCustomerId: customerId, activeTab: 'home' }),

  openProduct: (productId) => set({ selectedProductId: productId, activeTab: 'inventory' }),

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
