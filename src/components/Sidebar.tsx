import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Cloud,
  History,
  Home,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  QrCode,
  ScanBarcode,
  Settings,
  Users,
} from 'lucide-react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { FAST_SPRING } from '@/components/motion/MotionPrimitives';
import { db } from '@/db/database';
import { DEFAULT_SETTINGS_ID } from '@/db/repository';
import { cn, getInitials } from '@/lib/utils';
import { useAppStore, type AppTab } from '@/store/appStore';

interface SidebarProps {
  className?: string;
}

export function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 768px)');
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);

  return isDesktop;
}

export function Sidebar({ className }: SidebarProps) {
  const { t } = useTranslation();
  const isDesktop = useIsDesktop();
  const [collapsed, setCollapsed] = useState(false);

  if (!isDesktop) {
    return null;
  }

  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openBilling = useAppStore((s) => s.openBilling);
  const openBarcodeScanner = useAppStore((s) => s.openBarcodeScanner);
  const authSession = useAppStore((s) => s.authSession);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulatedOffline = useAppStore((s) => s.simulatedOffline);
  const effectiveOnline = browserOnline && !simulatedOffline;

  const settings = useLiveQuery(() => db.merchant_settings.get(DEFAULT_SETTINGS_ID), []);
  const pendingCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((item) => item.deleted_at === null && item.status !== 'acked')
        .count(),
    [],
    0,
  );

  const shopTitle = settings?.shop_name?.trim() || authSession?.shopName || t('app.name');
  const merchantName = authSession?.fullName?.trim() || authSession?.email || t('app.tagline');

  const navItems: Array<{
    id: AppTab;
    label: string;
    Icon: typeof Home;
    badge?: number;
    onClick: () => void;
  }> = [
    { id: 'home', label: t('nav.home'), Icon: Home, onClick: () => setActiveTab('home') },
    {
      id: 'customers',
      label: t('nav.customers'),
      Icon: Users,
      onClick: () => setActiveTab('customers'),
    },
    {
      id: 'inventory',
      label: t('nav.inventory'),
      Icon: Package,
      onClick: () => setActiveTab('inventory'),
    },
    { id: 'ledger', label: t('nav.ledger'), Icon: History, onClick: () => setActiveTab('ledger') },
    {
      id: 'billing',
      label: 'Billing & GST',
      Icon: QrCode,
      onClick: () => openBilling(),
    },
    {
      id: 'barcode_scanner',
      label: 'Scanner',
      Icon: ScanBarcode,
      onClick: () => openBarcodeScanner('inventory'),
    },
    {
      id: 'sync',
      label: t('syncScreen.title'),
      Icon: Cloud,
      badge: pendingCount > 0 ? pendingCount : undefined,
      onClick: () => setActiveTab('sync'),
    },
    {
      id: 'settings',
      label: t('nav.settings'),
      Icon: Settings,
      onClick: () => setActiveTab('settings'),
    },
  ];

  return (
    <aside
      aria-label="Desktop sidebar navigation"
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col justify-between border-r border-[#293548] bg-[#111827] transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] md:flex',
        collapsed ? 'w-[78px]' : 'w-64',
        className,
      )}
    >
      {/* Top Brand + Collapse Control */}
      <div className="flex flex-col gap-5 p-3.5">
        <div
          className={cn(
            'flex items-center gap-2.5',
            collapsed ? 'flex-col justify-center' : 'justify-between',
          )}
        >
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[#6366F1]/40 shadow-sm shadow-[#6366F1]/20">
              <img
                src="/icons/khatastock-logo.png"
                alt={t('app.name')}
                className="h-10 w-10 object-cover"
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate font-headline text-base font-bold text-[#F8FAFC]">
                  {t('app.name')}
                </p>
                <p className="truncate font-body text-[11px] text-[#94A3B8]">Fintech Ledger</p>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[#293548] bg-[#182338] text-[#94A3B8] transition-colors hover:border-[#6366F1]/50 hover:text-[#F8FAFC]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-col gap-1">
          {navItems.map(({ id, label, Icon, badge, onClick }) => {
            const isActive = activeTab === id;
            return (
              <m.button
                key={id}
                type="button"
                whileTap={{ scale: 0.97 }}
                onClick={onClick}
                title={collapsed ? label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-3 rounded-[12px] px-3 py-2.5 font-label text-sm font-medium transition-all duration-150',
                  collapsed && 'justify-center px-2',
                  isActive
                    ? 'text-[#F8FAFC] shadow-sm shadow-[#6366F1]/20'
                    : 'text-[#94A3B8] hover:bg-[#182338] hover:text-[#F8FAFC]',
                )}
              >
                {isActive && (
                  <m.span
                    layoutId="sidebar-active-indicator"
                    transition={FAST_SPRING}
                    className="absolute inset-0 rounded-[12px] border border-[#8B5CF6]/45 bg-gradient-to-r from-[#6366F1]/25 via-[#8B5CF6]/20 to-[#06B6D4]/10"
                  />
                )}
                <Icon
                  className={cn(
                    'relative z-10 h-[18px] w-[18px] shrink-0 transition-colors',
                    isActive
                      ? 'text-[#A78BFA]'
                      : 'text-[#94A3B8] group-hover:text-[#F8FAFC]',
                  )}
                  aria-hidden="true"
                />
                {!collapsed && (
                  <span className="relative z-10 flex-1 truncate text-left">{label}</span>
                )}
                {!collapsed && badge !== undefined && (
                  <span className="relative z-10 rounded-full bg-warning-container px-2 py-0.5 font-mono text-[10px] font-semibold text-on-warning-container">
                    {badge}
                  </span>
                )}
              </m.button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Merchant Profile Card */}
      <div className="border-t border-[#293548] p-3">
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          title={collapsed ? `${shopTitle} · ${merchantName}` : undefined}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-[14px] border border-[#293548] bg-[#182338] p-2.5 text-left transition-all duration-150 hover:border-[#6366F1]/50 hover:bg-[#1E293B]',
            collapsed && 'justify-center p-2',
          )}
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] font-headline text-xs font-bold text-white shadow-xs">
            {getInitials(shopTitle)}
            <span
              className={cn(
                'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#182338]',
                effectiveOnline ? 'bg-[#22C55E]' : 'bg-[#F59E0B]',
              )}
            />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-title text-xs font-bold text-[#F8FAFC]">{shopTitle}</p>
              <p className="truncate font-body text-[11px] text-[#94A3B8]">{merchantName}</p>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
}
