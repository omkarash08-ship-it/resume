import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowLeft, ArrowUp, Package, Plus, ScanBarcode, Trash2, UserPlus } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { CustomerFormDialog } from '@/components/dialogs/CustomerFormDialog';
import { FINTECH_EASE } from '@/components/motion/MotionPrimitives';
import { calculateCustomerBalancesMap } from '@/db/calculations';
import { db } from '@/db/database';
import { recordCreditSale, recordPayment } from '@/db/repository';
import type { PaymentMethod } from '@/db/schemas';
import {
  formatPaiseToINR,
  multiplyPaiseByMilliQuantity,
  paiseToInputString,
  parseRupeesToPaise,
} from '@/lib/money';
import { parseQuantityToMilli } from '@/lib/quantity';
import { cn, getInitials } from '@/lib/utils';
import { generateUUID } from '@/lib/uuid';
import { type DraftSaleLine, useAppStore } from '@/store/appStore';

export function AddTransactionScreen() {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const goBack = useAppStore((s) => s.goBack);
  const runSync = useAppStore((s) => s.runSync);
  const openBarcodeScanner = useAppStore((s) => s.openBarcodeScanner);
  const consumeScannedSaleProduct = useAppStore((s) => s.consumeScannedSaleProduct);
  const setAddTxDraft = useAppStore((s) => s.setAddTxDraft);
  const initialDirection = useAppStore((s) => s.addTxDirection);
  const initialCustomerId = useAppStore((s) => s.addTxCustomerId);
  const initialLines = useAppStore((s) => s.addTxLines);

  const customers = useLiveQuery(
    () => db.customers.filter((c) => c.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const products = useLiveQuery(
    () => db.products.filter((p) => p.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const entries = useLiveQuery(
    () => db.ledger_entries.filter((e) => e.deleted_at === null).toArray(),
    [],
    [],
  );

  const balanceMap = useMemo(() => calculateCustomerBalancesMap(entries), [entries]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const [direction, setDirection] = useState<'credit_sale' | 'payment'>(initialDirection);
  const [customerId, setCustomerId] = useState<string>(initialCustomerId ?? '');
  const [pickingCustomer, setPickingCustomer] = useState(false);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [lines, setLines] = useState<DraftSaleLine[]>(initialLines);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const scannedId = consumeScannedSaleProduct();
    if (!scannedId) return;
    const prod = productMap.get(scannedId);
    if (!prod) return;

    setLines((prev) => {
      const existing = prev.find((l) => l.productId === scannedId);
      if (existing) {
        const nextQty = (Number.parseFloat(existing.qtyInput) || 0) + 1;
        return prev.map((l) =>
          l.key === existing.key ? { ...l, qtyInput: String(nextQty) } : l,
        );
      }
      return [
        ...prev,
        {
          key: generateUUID(),
          productId: prod.id,
          qtyInput: '1',
          unitPriceInput: paiseToInputString(prod.unit_price_paise),
        },
      ];
    });
  }, [consumeScannedSaleProduct, productMap]);

  useEffect(() => {
    const firstCustomer = customers[0];
    if (!customerId && firstCustomer) {
      setCustomerId(initialCustomerId ?? firstCustomer.id);
    }
  }, [customers, customerId, initialCustomerId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId],
  );
  const selectedBalancePaise = selectedCustomer ? (balanceMap.get(selectedCustomer.id) ?? 0) : 0;

  const computedItemsSummary = useMemo(() => {
    let totalPaise = 0;
    const parsedItems: Array<{ productId: string; quantityMilli: number; unitPricePaise: number }> =
      [];

    for (const line of lines) {
      if (!line.productId) return { valid: false, totalPaise: 0, parsedItems: [] };
      const qtyMilli = parseQuantityToMilli(line.qtyInput);
      const pricePaise = parseRupeesToPaise(line.unitPriceInput);
      if (!qtyMilli || qtyMilli <= 0 || pricePaise === null || pricePaise < 0) {
        return { valid: false, totalPaise: 0, parsedItems: [] };
      }
      totalPaise += multiplyPaiseByMilliQuantity(pricePaise, qtyMilli);
      parsedItems.push({
        productId: line.productId,
        quantityMilli: qtyMilli,
        unitPricePaise: pricePaise,
      });
    }

    return { valid: true, totalPaise, parsedItems };
  }, [lines]);

  const effectiveAmountPaise = useMemo(() => {
    if (direction === 'credit_sale' && lines.length > 0) {
      return computedItemsSummary.totalPaise;
    }
    return parseRupeesToPaise(amountInput) ?? 0;
  }, [direction, lines.length, computedItemsSummary.totalPaise, amountInput]);

  function handleQuickAddAmount(deltaRupees: number) {
    const currentPaise = parseRupeesToPaise(amountInput) ?? 0;
    const nextPaise = currentPaise + deltaRupees * 100;
    setAmountInput(paiseToInputString(nextPaise));
  }

  function handleAddLine() {
    const defaultProduct = products[0];
    setLines((prev) => [
      ...prev,
      {
        key: generateUUID(),
        productId: defaultProduct?.id ?? '',
        qtyInput: '1',
        unitPriceInput: defaultProduct ? paiseToInputString(defaultProduct.unit_price_paise) : '0',
      },
    ]);
  }

  function handleProductChange(lineKey: string, nextProductId: string) {
    const prod = productMap.get(nextProductId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === lineKey
          ? {
              ...l,
              productId: nextProductId,
              unitPriceInput: prod ? paiseToInputString(prod.unit_price_paise) : l.unitPriceInput,
            }
          : l,
      ),
    );
  }

  async function handleSubmit() {
    if (!customerId) {
      setError(t('errors.customerRequired'));
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      if (direction === 'credit_sale') {
        if (lines.length > 0) {
          if (!computedItemsSummary.valid || computedItemsSummary.totalPaise <= 0) {
            setError(t('errors.invalidQuantity'));
            setSubmitting(false);
            return;
          }
          await recordCreditSale(
            db,
            {
              customerId,
              items: computedItemsSummary.parsedItems,
              note: note.trim(),
            },
            deviceId,
          );
        } else {
          const manualPaise = parseRupeesToPaise(amountInput);
          if (manualPaise === null || manualPaise <= 0) {
            setError(t('errors.invalidAmount'));
            setSubmitting(false);
            return;
          }
          await recordCreditSale(
            db,
            {
              customerId,
              manualAmountPaise: manualPaise,
              note: note.trim(),
            },
            deviceId,
          );
        }
      } else {
        const parsedPaise = parseRupeesToPaise(amountInput);
        if (parsedPaise === null || parsedPaise <= 0) {
          setError(t('errors.invalidAmount'));
          setSubmitting(false);
          return;
        }
        await recordPayment(
          db,
          {
            customerId,
            amountPaise: parsedPaise,
            paymentMethod,
            note: note.trim(),
          },
          deviceId,
        );
      }

      void runSync();
      goBack();
    } catch {
      setError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-light-surface">
      {/* Contextual Task Flow Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-light-outline-variant bg-light-surface-container-lowest px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={goBack}
            aria-label={t('customer.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <h1 className="font-headline text-xl font-bold text-light-on-surface">
            {t('addTx.title')}
          </h1>
        </div>

        <span className="inline-flex items-center rounded-full bg-light-surface-container-low px-2.5 py-1 font-label text-[11px] font-semibold text-light-on-surface-variant">
          {t('addTx.offlineReady')}
        </span>
      </header>

      <main className="flex flex-1 flex-col gap-5 px-4 pb-28 pt-4">
        {/* Transaction Direction Switcher */}
        <div
          role="tablist"
          aria-label="Transaction direction"
          className="grid grid-cols-2 gap-2 rounded-[10px] border border-light-outline-variant bg-light-surface-container p-1"
        >
          <button
            role="tab"
            type="button"
            aria-selected={direction === 'credit_sale'}
            onClick={() => {
              setDirection('credit_sale');
              setError(null);
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[6px] px-3 py-2.5 font-label text-sm font-semibold transition-colors duration-120',
              direction === 'credit_sale'
                ? 'bg-light-error-container text-light-on-error-container'
                : 'text-light-on-surface-variant hover:text-light-on-surface',
            )}
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
            <span>{t('addTx.youGave')}</span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={direction === 'payment'}
            onClick={() => {
              setDirection('payment');
              setError(null);
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-[6px] px-3 py-2.5 font-label text-sm font-semibold transition-colors duration-120',
              direction === 'payment'
                ? 'bg-success-container text-on-success-container'
                : 'text-light-on-surface-variant hover:text-light-on-surface',
            )}
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
            <span>{t('addTx.youGot')}</span>
          </button>
        </div>

        {/* Amount Input Card */}
        <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
          <label
            htmlFor="add-tx-amount"
            className="font-label text-xs font-semibold text-light-on-surface-variant"
          >
            {t('forms.amountRupees')}
          </label>
          <div className="flex items-baseline gap-2 border-b border-light-outline-variant pb-2">
            <span className="font-headline text-[28px] font-bold text-light-on-surface-variant">
              ₹
            </span>
            {direction === 'credit_sale' && lines.length > 0 ? (
              <span className="font-headline text-[28px] font-bold text-light-primary tabular-nums">
                {paiseToInputString(computedItemsSummary.totalPaise)}
              </span>
            ) : (
              <input
                id="add-tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder={t('forms.amountPlaceholder')}
                className="w-full border-0 bg-transparent p-0 font-headline text-[28px] font-bold text-light-on-surface tabular-nums focus:outline-none focus:ring-0"
              />
            )}
          </div>

          {!(direction === 'credit_sale' && lines.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {[500, 1000, 5000].map((amt) => (
                <m.button
                  key={amt}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => handleQuickAddAmount(amt)}
                  className="rounded-full border border-light-outline-variant bg-light-surface-container-low px-3 py-1 font-mono text-[11px] font-medium text-light-on-surface transition-all duration-150 hover:bg-light-surface-variant"
                >
                  +₹{amt.toLocaleString('en-IN')}
                </m.button>
              ))}
              {direction === 'payment' && selectedBalancePaise > 0 && (
                <m.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setAmountInput(paiseToInputString(selectedBalancePaise))}
                  className="rounded-full border border-light-primary bg-light-surface-variant px-3 py-1 font-label text-[11px] font-semibold text-light-primary transition-all duration-150"
                >
                  {t('forms.useFullBalance', {
                    amount: formatPaiseToINR(selectedBalancePaise, { alwaysShowPaise: true }),
                  })}
                </m.button>
              )}
            </div>
          )}
        </section>

        {/* Customer Selection */}
        <section className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-xs font-semibold text-light-on-surface">
              {t('forms.selectCustomer')}
            </span>
            <button
              type="button"
              onClick={() => setCustomerDialogOpen(true)}
              className="inline-flex items-center gap-1 font-label text-xs font-semibold text-light-primary hover:underline"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('home.addCustomer')}</span>
            </button>
          </div>

          {customers.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest p-3 text-xs text-light-on-surface-variant">
              {t('addTx.noCustomersHint')}
            </div>
          ) : pickingCustomer ? (
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setPickingCustomer(false);
              }}
              aria-label={t('forms.selectCustomer')}
              className="w-full rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest px-3 py-3 font-body text-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({formatPaiseToINR(balanceMap.get(c.id) ?? 0, { alwaysShowPaise: true })})
                </option>
              ))}
            </select>
          ) : selectedCustomer ? (
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-light-secondary-container font-headline text-sm font-semibold text-light-on-secondary-container">
                  {getInitials(selectedCustomer.name)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-title text-base font-semibold text-light-on-surface">
                    {selectedCustomer.name}
                  </p>
                  <p className="font-mono text-[11px] font-medium text-light-on-surface-variant tabular-nums">
                    {t('addTx.currentBalance', {
                      amount: formatPaiseToINR(selectedBalancePaise, { alwaysShowPaise: true }),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPickingCustomer(true)}
                className="shrink-0 font-label text-xs font-semibold text-light-primary hover:underline"
              >
                {t('addTx.change')}
              </button>
            </div>
          ) : null}
        </section>

        {/* Linked Inventory Movement (Credit Sale only) */}
        {direction === 'credit_sale' && (
          <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-light-primary" aria-hidden="true" />
                <span className="font-title text-sm font-semibold text-light-on-surface">
                  {t('forms.attachItems')}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAddTxDraft({ direction, customerId, lines });
                    openBarcodeScanner('sale');
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-light-primary bg-light-surface-variant px-2.5 py-0.5 font-label text-[11px] font-semibold text-light-primary"
                >
                  <ScanBarcode className="h-3 w-3" aria-hidden="true" />
                  <span>{t('inventory.scanBarcode')}</span>
                </button>
                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="inline-flex items-center gap-1 rounded-full bg-light-surface-variant px-2.5 py-0.5 font-label text-[11px] font-semibold text-light-primary"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>{t('forms.addLineItem')}</span>
                  </button>
                )}
              </div>
            </div>

            {lines.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-light-outline-variant pt-2">
                <AnimatePresence initial={false}>
                  {lines.map((line) => (
                    <m.div
                      key={line.key}
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96, height: 0 }}
                      transition={{ duration: 0.16, ease: FINTECH_EASE }}
                      className="flex flex-col gap-2 rounded-[10px] bg-light-surface-container-low p-2.5"
                    >
                    <div className="flex items-center gap-2">
                      <select
                        value={line.productId}
                        onChange={(e) => handleProductChange(line.key, e.target.value)}
                        aria-label={t('forms.product')}
                        className="flex-1 rounded-[8px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs text-light-on-surface"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatPaiseToINR(p.unit_price_paise)}/{t(`units.${p.unit}`)})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={t('forms.removeItem')}
                        onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                        className="rounded-[8px] p-1.5 text-light-error hover:bg-light-error-container"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-label text-[11px] text-light-on-surface-variant">
                          {t('forms.quantity')}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          value={line.qtyInput}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key ? { ...l, qtyInput: e.target.value } : l,
                              ),
                            )
                          }
                          className="rounded-[8px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-label text-[11px] text-light-on-surface-variant">
                          {t('forms.unitPrice')}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          value={line.unitPriceInput}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key ? { ...l, unitPriceInput: e.target.value } : l,
                              ),
                            )
                          }
                          className="rounded-[8px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </label>
                    </div>
                  </m.div>
                ))}
                </AnimatePresence>
              </div>
            )}
          </section>
        )}

        {/* Payment Mode & Notes */}
        <section className="flex flex-col gap-3">
          {direction === 'payment' && (
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                {t('forms.paymentMethod')}
              </span>
              <div className="grid grid-cols-4 gap-2">
                {(['cash', 'upi', 'bank', 'other'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentMethod(mode)}
                    className={cn(
                      'rounded-[10px] border py-2 font-label text-xs font-semibold transition-colors',
                      paymentMethod === mode
                        ? 'border-light-primary bg-light-surface-variant text-light-primary'
                        : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant',
                    )}
                  >
                    {t(`paymentMethods.${mode}`)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-xs font-semibold text-light-on-surface">
              {t('forms.noteOptional')}
            </span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                direction === 'credit_sale'
                  ? t('forms.saleNotePlaceholder')
                  : t('forms.paymentNotePlaceholder')
              }
              className="w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2.5 font-body text-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
            />
          </label>
        </section>

        <AnimatePresence>
          {error && (
            <m.div
              key="add-tx-error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15, ease: FINTECH_EASE }}
              className="rounded-[10px] border border-light-error bg-light-error-container px-3 py-2 font-label text-xs font-semibold text-light-on-error-container"
            >
              {error}
            </m.div>
          )}
        </AnimatePresence>
      </main>

      {/* Sticky Bottom Save Bar */}
      <footer className="safe-bottom sticky bottom-0 z-30 border-t border-[#293548] bg-[#111827]/95 px-4 py-3 backdrop-blur-md">
        <button
          type="button"
          disabled={submitting || customers.length === 0}
          onClick={() => void handleSubmit()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[12px] bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] px-4 py-3 font-label text-sm font-semibold text-white shadow-sm shadow-[#6366F1]/25 transition-all duration-150 hover:from-[#5558E6] hover:to-[#7C4DEF] disabled:opacity-50"
        >
          <span>
            {submitting
              ? t('forms.saving')
              : t('addTx.saveEntry', {
                  amount: formatPaiseToINR(effectiveAmountPaise, { alwaysShowPaise: true }),
                })}
          </span>
        </button>
      </footer>

      <CustomerFormDialog
        open={customerDialogOpen}
        onOpenChange={setCustomerDialogOpen}
        onSaved={(c) => {
          setCustomerId(c.id);
          setPickingCustomer(false);
        }}
      />
    </div>
  );
}
