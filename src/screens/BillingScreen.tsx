import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  Minus,
  Plus,
  QrCode,
  Receipt,
  ScanBarcode,
  Share2,
  Trash2,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import {
  AnimatedBanner,
  AnimatedNumber,
  FAST_SPRING,
  FINTECH_EASE,
  StaggerItem,
} from '@/components/motion/MotionPrimitives';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { db } from '@/db/database';
import { confirmInvoicePayment, createInvoice, DEFAULT_SETTINGS_ID } from '@/db/repository';
import type { InvoiceItem, InvoicePaymentStatus } from '@/db/schemas';
import {
  calculateGstInvoiceTotals,
  calculateGstLine,
  GST_RATES,
  type GstRate,
} from '@/lib/gst';
import {
  buildInvoicePdfBlob,
  downloadInvoicePdf,
  formatPaymentStatusLabel,
} from '@/lib/invoicePdf';
import { formatPaiseToINR, paiseToInputString, parseRupeesToPaise } from '@/lib/money';
import { dataUrlToPngFile, generateQrCodeDataUrl } from '@/lib/qr';
import { formatMilliQuantity, parseQuantityToMilli } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import { generateUUID } from '@/lib/uuid';
import { type DraftBillingLine, useAppStore } from '@/store/appStore';

export function BillingScreen() {
  const { t } = useTranslation();
  const goBack = useAppStore((s) => s.goBack);
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openBarcodeScanner = useAppStore((s) => s.openBarcodeScanner);
  const consumeScannedBillingProduct = useAppStore((s) => s.consumeScannedBillingProduct);
  const storedLines = useAppStore((s) => s.billingLines);
  const storedCustomerId = useAppStore((s) => s.billingCustomerId);
  const storedCustomerName = useAppStore((s) => s.billingCustomerName);
  const activeInvoiceId = useAppStore((s) => s.activeInvoiceId);
  const setBillingDraft = useAppStore((s) => s.setBillingDraft);

  const [lines, setLines] = useState<DraftBillingLine[]>(storedLines);
  const [customerId, setCustomerId] = useState<string>(storedCustomerId);
  const [customerName, setCustomerName] = useState<string>(storedCustomerName);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'builder' | 'invoices'>('builder');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const products = useLiveQuery(
    () => db.products.filter((p) => p.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const customers = useLiveQuery(
    () => db.customers.filter((c) => c.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const settings = useLiveQuery(() => db.merchant_settings.get(DEFAULT_SETTINGS_ID), []);
  const invoices = useLiveQuery(
    async () => {
      const list = await db.invoices.filter((inv) => inv.deleted_at === null).toArray();
      return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    [],
    [],
  );
  const activeInvoice = useLiveQuery(
    () => (activeInvoiceId ? db.invoices.get(activeInvoiceId) : undefined),
    [activeInvoiceId],
  );
  const activeInvoiceItems = useLiveQuery(
    () =>
      activeInvoiceId
        ? db.invoice_items
            .where('invoice_id')
            .equals(activeInvoiceId)
            .filter((i) => i.deleted_at === null)
            .toArray()
        : Promise.resolve([] as InvoiceItem[]),
    [activeInvoiceId],
    [] as InvoiceItem[],
  );
  const pendingSyncCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((item) => item.deleted_at === null && item.status !== 'acked')
        .count(),
    [],
    0,
  );

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const effectiveSelectedProductId = selectedProductId || products[0]?.id || '';

  useEffect(() => {
    const scannedId = consumeScannedBillingProduct();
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
          gstRate: prod.gst_rate,
          priceIncludesGst: prod.price_includes_gst,
        },
      ];
    });
  }, [consumeScannedBillingProduct, productMap]);

  useEffect(() => {
    let active = true;
    if (!activeInvoice?.qr_payload) {
      setQrDataUrl('');
      return () => {
        active = false;
      };
    }

    void generateQrCodeDataUrl(activeInvoice.qr_payload).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [activeInvoice?.qr_payload]);

  const computedLines = useMemo(() => {
    return lines.map((line) => {
      const product = productMap.get(line.productId);
      const qtyMilli = parseQuantityToMilli(line.qtyInput) ?? 0;
      const pricePaise = parseRupeesToPaise(line.unitPriceInput) ?? 0;
      const breakdown =
        qtyMilli > 0 && pricePaise >= 0
          ? calculateGstLine({
              unitPricePaise: pricePaise,
              quantityMilli: qtyMilli,
              gstRate: line.gstRate,
              priceIncludesGst: line.priceIncludesGst,
            })
          : {
              mrpPaise: 0,
              taxablePaise: 0,
              cgstPaise: 0,
              sgstPaise: 0,
              totalGstPaise: 0,
              lineTotalPaise: 0,
            };

      return { line, product, qtyMilli, pricePaise, breakdown };
    });
  }, [lines, productMap]);

  const invoiceTotals = useMemo(
    () => calculateGstInvoiceTotals(computedLines.map((c) => c.breakdown)),
    [computedLines],
  );

  function addProductToBill(prodId: string) {
    const prod = productMap.get(prodId);
    if (!prod) return;
    setErrorMsg(null);
    setLines((prev) => {
      const existing = prev.find((l) => l.productId === prod.id);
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
          gstRate: prod.gst_rate,
          priceIncludesGst: prod.price_includes_gst,
        },
      ];
    });
  }

  async function handleGenerateBill() {
    if (lines.length === 0) {
      setErrorMsg(t('billing.noItemsHint'));
      return;
    }

    const parsedItems = [];
    for (const item of computedLines) {
      if (!item.product) {
        setErrorMsg(t('errors.productRequired'));
        return;
      }
      if (item.qtyMilli <= 0) {
        setErrorMsg(t('errors.invalidQuantity'));
        return;
      }
      if (item.pricePaise < 0) {
        setErrorMsg(t('errors.invalidAmount'));
        return;
      }
      parsedItems.push({
        productId: item.product.id,
        quantityMilli: item.qtyMilli,
        unitPricePaise: item.pricePaise,
        gstRate: item.line.gstRate,
        priceIncludesGst: item.line.priceIncludesGst,
      });
    }

    setSubmitting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      const { invoice } = await createInvoice(
        db,
        {
          customerId: customerId || null,
          customerName: customerName.trim(),
          items: parsedItems,
        },
        deviceId,
      );

      setLines([]);
      setCustomerId('');
      setCustomerName('');
      setBillingDraft({ lines: [], customerId: '', customerName: '', activeInvoiceId: invoice.id });
      void runSync();
    } catch {
      setErrorMsg(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPayment(status: Exclude<InvoicePaymentStatus, 'pending'>) {
    if (!activeInvoice) return;
    setSubmitting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);
    try {
      await confirmInvoicePayment(db, activeInvoice.id, status, deviceId);
      void runSync();
    } catch {
      setErrorMsg(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadQr() {
    if (!qrDataUrl || !activeInvoice) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `qr-${activeInvoice.invoice_number}.png`;
    a.click();
  }

  async function handleShareQr() {
    if (!activeInvoice) return;
    const text = `Invoice ${activeInvoice.invoice_number} | Amount: ${formatPaiseToINR(activeInvoice.final_amount_paise, { alwaysShowPaise: true })} | Ref: ${activeInvoice.txn_ref}`;
    const pngFile = qrDataUrl
      ? dataUrlToPngFile(qrDataUrl, `qr-${activeInvoice.invoice_number}.png`)
      : null;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        if (pngFile && navigator.canShare?.({ files: [pngFile] })) {
          await navigator.share({ title: activeInvoice.invoice_number, text, files: [pngFile] });
        } else {
          await navigator.share({ title: activeInvoice.invoice_number, text });
        }
        return;
      } catch {
        // Fall back to clipboard copy
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${text}\n${activeInvoice.qr_payload}`);
      setFeedbackMsg(t('billing.qrCopied'));
      setTimeout(() => setFeedbackMsg(null), 2500);
    }
  }

  async function handleShareInvoice() {
    if (!activeInvoice) return;
    const summaryText = `${activeInvoice.shop_name || 'KhataStock'}\nInvoice: ${activeInvoice.invoice_number}\nTotal: ${formatPaiseToINR(activeInvoice.final_amount_paise, { alwaysShowPaise: true })} (GST: ${formatPaiseToINR(activeInvoice.total_gst_paise, { alwaysShowPaise: true })})\nStatus: ${formatPaymentStatusLabel(activeInvoice.payment_status)}`;
    const blob = buildInvoicePdfBlob(activeInvoice, activeInvoiceItems);
    const pdfFile = new File([blob], `${activeInvoice.invoice_number}.pdf`, {
      type: 'application/pdf',
    });

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        if (navigator.canShare?.({ files: [pdfFile] })) {
          await navigator.share({
            title: `Invoice ${activeInvoice.invoice_number}`,
            text: summaryText,
            files: [pdfFile],
          });
        } else {
          await navigator.share({
            title: `Invoice ${activeInvoice.invoice_number}`,
            text: summaryText,
          });
        }
        return;
      } catch {
        // Fall back to clipboard
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(summaryText);
      setFeedbackMsg(t('billing.invoiceShared'));
      setTimeout(() => setFeedbackMsg(null), 2500);
    }
  }

  function startNewBill() {
    setFeedbackMsg(null);
    setErrorMsg(null);
    setBillingDraft({ activeInvoiceId: null });
    setViewMode('builder');
  }

  return (
    <div className="flex min-h-dvh flex-col bg-light-surface">
      {/* Contextual Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-light-outline-variant bg-light-surface-container-lowest px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (activeInvoiceId) {
                setBillingDraft({ activeInvoiceId: null });
              } else {
                goBack();
              }
            }}
            aria-label={t('customer.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <h1 className="font-headline text-lg font-bold text-light-on-surface">
            {t('billing.title')}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('sync')}
          className={cn(
            'inline-flex shrink-0 items-center rounded-full px-2.5 py-1 font-label text-[11px] font-semibold',
            pendingSyncCount > 0
              ? 'bg-warning-container text-on-warning-container'
              : 'bg-success-container text-on-success-container',
          )}
        >
          {pendingSyncCount > 0
            ? t('barcode.pendingSyncQueue', { count: pendingSyncCount })
            : t('barcode.offlineBadge')}
        </button>
      </header>

      <main className="flex flex-1 flex-col gap-4 px-4 pb-10 pt-4">
        {/* Top Tabs when not inspecting an invoice */}
        {!activeInvoice && (
          <div
            role="tablist"
            className="grid grid-cols-2 gap-1.5 rounded-[10px] border border-light-outline-variant bg-light-surface-container p-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={viewMode === 'builder'}
              onClick={() => setViewMode('builder')}
              className={cn(
                'rounded-[6px] px-3 py-2 font-label text-xs font-semibold transition-colors',
                viewMode === 'builder'
                  ? 'bg-light-surface-container-lowest text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface',
              )}
            >
              {t('billing.newBillTab')}
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={viewMode === 'invoices'}
              onClick={() => setViewMode('invoices')}
              className={cn(
                'rounded-[6px] px-3 py-2 font-label text-xs font-semibold transition-colors',
                viewMode === 'invoices'
                  ? 'bg-light-surface-container-lowest text-light-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface',
              )}
            >
              {t('billing.invoicesTab', { count: invoices.length })}
            </button>
          </div>
        )}

        {/* Active Invoice + QR View */}
        {activeInvoice ? (
          <div className="flex flex-col gap-4">
            {/* Invoice Status Banner */}
            <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-light-primary">
                    {activeInvoice.invoice_number}
                  </p>
                  <h2 className="font-headline text-xl font-bold text-light-on-surface tabular-nums">
                    {formatPaiseToINR(activeInvoice.final_amount_paise, { alwaysShowPaise: true })}
                  </h2>
                  <p className="font-body text-xs text-light-on-surface-variant">
                    {activeInvoice.customer_name || t('billing.noneWalkIn')} ·{' '}
                    {new Date(activeInvoice.created_at).toLocaleString()}
                  </p>
                </div>
                <Badge
                  variant={
                    activeInvoice.payment_status === 'pending'
                      ? 'amber'
                      : activeInvoice.payment_status === 'credit_ledger'
                        ? 'default'
                        : 'emerald'
                  }
                >
                  {t(`billing.status.${activeInvoice.payment_status}`)}
                </Badge>
              </div>

              {activeInvoice.stock_deducted && (
                <m.div
                  initial={{ opacity: 0, scale: 0.95, y: 4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={FAST_SPRING}
                  className="flex items-center gap-2 rounded-[10px] bg-success-container px-3 py-2 font-label text-xs font-semibold text-on-success-container"
                >
                  <m.span
                    initial={{ scale: 0.5, rotate: -15 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={FAST_SPRING}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </m.span>
                  <span>{t('billing.stockDeductedNote')}</span>
                </m.div>
              )}
            </section>

            {/* QR Code Display Card */}
            <section className="flex flex-col items-center gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 text-center shadow-xs">
              <div className="flex items-center gap-1.5 font-headline text-base font-bold text-light-on-surface">
                <QrCode className="h-4 w-4 text-light-primary" aria-hidden="true" />
                <span>{t('billing.qrSectionTitle')}</span>
              </div>

              {qrDataUrl && (
                <m.div
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={FAST_SPRING}
                  className="rounded-[14px] border border-light-primary/25 bg-white p-2 shadow-sm"
                >
                  <img
                    src={qrDataUrl}
                    alt={`QR Code for ${activeInvoice.invoice_number}`}
                    className="h-52 w-52 rounded-[10px]"
                  />
                </m.div>
              )}

              <div className="space-y-0.5 text-xs">
                <p className="font-mono font-semibold text-light-on-surface">
                  {t('billing.txnRef')}: {activeInvoice.txn_ref}
                </p>
                {activeInvoice.upi_id ? (
                  <p className="font-mono text-light-primary">
                    {t('billing.upiConfigured', { upiId: activeInvoice.upi_id })}
                  </p>
                ) : (
                  <p className="rounded-[8px] bg-warning-container px-2.5 py-1.5 font-body text-[11px] text-on-warning-container">
                    {t('billing.upiMissingHint')}
                  </p>
                )}
              </div>

              <p className="font-body text-[11px] text-light-on-surface-variant">
                {t('billing.qrConfirmNotice')}
              </p>

              <div className="grid w-full grid-cols-2 gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleDownloadQr}>
                  <Download className="h-4 w-4" />
                  <span>{t('billing.downloadQr')}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleShareQr()}
                >
                  <Share2 className="h-4 w-4" />
                  <span>{t('billing.shareQr')}</span>
                </Button>
              </div>
            </section>

            {/* Payment Confirmation Buttons (only when pending) */}
            {activeInvoice.payment_status === 'pending' && (
              <section className="flex flex-col gap-2 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
                <h3 className="font-headline text-sm font-bold text-light-on-surface">
                  {t('billing.confirmPaymentTitle')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="emerald"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleConfirmPayment('paid_upi')}
                  >
                    {t('billing.confirmUpiPaid')}
                  </Button>
                  <Button
                    type="button"
                    variant="emerald"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleConfirmPayment('paid_cash')}
                  >
                    {t('billing.confirmCashPaid')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleConfirmPayment('paid_bank')}
                  >
                    {t('billing.confirmBankPaid')}
                  </Button>
                  {activeInvoice.customer_id && (
                    <Button
                      type="button"
                      variant="amber"
                      size="sm"
                      disabled={submitting}
                      onClick={() => void handleConfirmPayment('credit_ledger')}
                    >
                      {t('billing.chargeCreditLedger')}
                    </Button>
                  )}
                </div>
              </section>
            )}

            {/* GST Invoice Summary & Items */}
            <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-base font-bold text-light-on-surface">
                  {t('billing.summaryTitle')}
                </h3>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  {activeInvoice.shop_name}
                </span>
              </div>

              <div className="divide-y divide-light-outline-variant rounded-[10px] border border-light-outline-variant">
                {activeInvoiceItems.map((item) => (
                  <div key={item.id} className="space-y-1 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-light-on-surface">
                        {item.product_name} × {formatMilliQuantity(item.quantity_milli)}{' '}
                        {t(`units.${item.unit}`)}
                      </span>
                      <span className="font-headline font-bold tabular-nums text-light-on-surface">
                        {formatPaiseToINR(item.line_total_paise, { alwaysShowPaise: true })}
                      </span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-1 font-mono text-[11px] text-light-on-surface-variant">
                      <span>{item.barcode || '—'}</span>
                      <span>
                        MRP {formatPaiseToINR(item.mrp_paise, { alwaysShowPaise: true })} · Taxable{' '}
                        {formatPaiseToINR(item.taxable_paise, { alwaysShowPaise: true })} · GST{' '}
                        {item.gst_rate}% ({formatPaiseToINR(item.cgst_paise, { alwaysShowPaise: true })}{' '}
                        + {formatPaiseToINR(item.sgst_paise, { alwaysShowPaise: true })})
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 border-t border-light-outline-variant pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.totalMrp')}</span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(activeInvoice.total_mrp_paise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">
                    {t('billing.taxableAmount')}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(activeInvoice.taxable_amount_paise, {
                      alwaysShowPaise: true,
                    })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.cgst')}</span>
                  <span className="tabular-nums">
                    {formatPaiseToINR(activeInvoice.cgst_paise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.sgst')}</span>
                  <span className="tabular-nums">
                    {formatPaiseToINR(activeInvoice.sgst_paise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.totalGst')}</span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(activeInvoice.total_gst_paise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between border-t border-light-outline-variant pt-2 font-headline text-base font-bold text-light-primary">
                  <span>{t('billing.finalPayable')}</span>
                  <span className="tabular-nums">
                    {formatPaiseToINR(activeInvoice.final_amount_paise, { alwaysShowPaise: true })}
                  </span>
                </div>
              </div>
            </section>

            <AnimatePresence>
              {feedbackMsg && (
                <AnimatedBanner
                  key="billing-feedback"
                  role="status"
                  className="flex items-center gap-2 rounded-[10px] bg-success-container px-3 py-2 text-xs font-semibold text-on-success-container"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{feedbackMsg}</span>
                </AnimatedBanner>
              )}
              {errorMsg && (
                <AnimatedBanner
                  key="billing-error"
                  role="alert"
                  className="rounded-[10px] bg-light-error-container px-3 py-2 text-xs font-semibold text-light-on-error-container"
                >
                  {errorMsg}
                </AnimatedBanner>
              )}
            </AnimatePresence>

            {/* Invoice Actions */}
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                onClick={() => {
                  downloadInvoicePdf(activeInvoice, activeInvoiceItems);
                  setFeedbackMsg(`${activeInvoice.invoice_number}.pdf`);
                  setTimeout(() => setFeedbackMsg(null), 2200);
                }}
              >
                <FileText className="h-4 w-4" />
                <span>{t('billing.downloadPdf')}</span>
              </Button>
              <Button type="button" variant="outline" onClick={() => void handleShareInvoice()}>
                <Share2 className="h-4 w-4" />
                <span>{t('billing.shareInvoice')}</span>
              </Button>
            </div>

            <Button type="button" variant="secondary" onClick={startNewBill}>
              <Plus className="h-4 w-4" />
              <span>{t('billing.newBillBtn')}</span>
            </Button>
          </div>
        ) : viewMode === 'invoices' ? (
          /* Saved Invoices List */
          <div className="flex flex-col gap-2">
            {invoices.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest py-10 text-center text-xs text-light-on-surface-variant">
                {t('billing.emptyInvoices')}
              </div>
            ) : (
              invoices.map((inv, index) => (
                <StaggerItem key={inv.id} index={index}>
                  <button
                    type="button"
                    onClick={() => setBillingDraft({ activeInvoiceId: inv.id })}
                    className="flex w-full items-center justify-between gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5 text-left transition-all duration-150 hover:-translate-y-[1px] hover:bg-light-surface-container-low hover:shadow-sm active:scale-[0.985]"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-light-primary">
                        {inv.invoice_number}
                      </p>
                      <p className="truncate font-title text-sm font-semibold text-light-on-surface">
                        {inv.customer_name || t('billing.noneWalkIn')}
                      </p>
                      <p className="font-body text-[11px] text-light-on-surface-variant">
                        {new Date(inv.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-headline text-base font-bold tabular-nums text-light-on-surface">
                        {formatPaiseToINR(inv.final_amount_paise, { alwaysShowPaise: true })}
                      </p>
                      <Badge
                        variant={
                          inv.payment_status === 'pending'
                            ? 'amber'
                            : inv.payment_status === 'credit_ledger'
                              ? 'default'
                              : 'emerald'
                        }
                        className="mt-1"
                      >
                        {t(`billing.status.${inv.payment_status}`)}
                      </Badge>
                    </div>
                  </button>
                </StaggerItem>
              ))
            )}
          </div>
        ) : (
          /* New Bill Builder */
          <div className="flex flex-col gap-4">
            {/* Add Products & Scan Barcode */}
            <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-xs font-semibold text-light-on-surface">
                  {t('billing.addProductLabel')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBillingDraft({ lines, customerId, customerName, activeInvoiceId: null });
                    openBarcodeScanner('billing');
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-light-primary bg-light-surface-variant px-3 py-1 font-label text-xs font-semibold text-light-primary"
                >
                  <ScanBarcode className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('billing.scanBarcode')}</span>
                </button>
              </div>

              {products.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label={t('billing.chooseProduct')}
                    value={effectiveSelectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="h-10 flex-1 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 text-xs text-light-on-surface"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatPaiseToINR(p.unit_price_paise)} · GST {p.gst_rate}%)
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    className="h-10 px-3"
                    onClick={() => addProductToBill(effectiveSelectedProductId)}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{t('forms.addLineItem')}</span>
                  </Button>
                </div>
              )}
            </section>

            {/* Optional Customer */}
            <section className="flex flex-col gap-2 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5">
              <span className="font-label text-xs font-semibold text-light-on-surface">
                {t('billing.customerOptional')}
              </span>
              <div className="grid grid-cols-1 gap-2">
                {customers.length > 0 && (
                  <select
                    aria-label={t('billing.registeredCustomer')}
                    value={customerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCustomerId(nextId);
                      const found = customers.find((c) => c.id === nextId);
                      if (found) setCustomerName(found.name);
                    }}
                    className="h-10 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-2.5 text-xs text-light-on-surface"
                  >
                    <option value="">{t('billing.noneWalkIn')}</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (customerId) setCustomerId('');
                  }}
                  placeholder={t('billing.walkInPlaceholder')}
                  className="h-10 rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest px-3 text-xs text-light-on-surface placeholder:text-light-on-surface-variant"
                />
              </div>
            </section>

            {/* Selected Line Items */}
            {lines.length === 0 ? (
              <div className="rounded-[12px] border border-dashed border-light-outline-variant bg-light-surface-container-lowest px-4 py-8 text-center text-xs text-light-on-surface-variant">
                {t('billing.noItemsHint')}
              </div>
            ) : (
              <section className="flex flex-col gap-2.5">
                <AnimatePresence initial={false}>
                  {computedLines.map(({ line, product, breakdown }) => (
                    <m.div
                      key={line.key}
                      initial={{ opacity: 0, y: 10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96, height: 0 }}
                      transition={{ duration: 0.18, ease: FINTECH_EASE }}
                      className="flex flex-col gap-2.5 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3.5 shadow-xs"
                    >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-title text-sm font-bold text-light-on-surface">
                          {product?.name ?? line.productId}
                        </h3>
                        {product?.barcode && (
                          <p className="font-mono text-[11px] text-light-on-surface-variant">
                            {product.barcode}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={t('forms.removeItem')}
                        onClick={() =>
                          setLines((prev) => prev.filter((l) => l.key !== line.key))
                        }
                        className="rounded-[8px] p-1.5 text-light-error hover:bg-light-error-container"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <span className="font-label text-[11px] text-light-on-surface-variant">
                          {t('forms.quantity')}
                        </span>
                        <div className="mt-0.5 flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => {
                              const cur = Number.parseFloat(line.qtyInput) || 1;
                              const next = Math.max(1, cur - 1);
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, qtyInput: String(next) } : l,
                                ),
                              );
                            }}
                            className="flex h-8 w-7 items-center justify-center rounded-[6px] border border-light-outline-variant bg-light-surface-container-low"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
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
                            aria-label={`${product?.name ?? 'Item'} ${t('forms.quantity')}`}
                            className="h-8 w-full rounded-[6px] border border-light-outline-variant px-1.5 text-center font-mono text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => {
                              const cur = Number.parseFloat(line.qtyInput) || 0;
                              setLines((prev) =>
                                prev.map((l) =>
                                  l.key === line.key ? { ...l, qtyInput: String(cur + 1) } : l,
                                ),
                              );
                            }}
                            className="flex h-8 w-7 items-center justify-center rounded-[6px] border border-light-primary bg-light-surface-variant text-light-primary"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div>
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
                          aria-label={`${product?.name ?? 'Item'} ${t('forms.unitPrice')}`}
                          className="mt-0.5 h-8 w-full rounded-[6px] border border-light-outline-variant px-2 font-mono text-xs tabular-nums"
                        />
                      </div>

                      <div>
                        <span className="font-label text-[11px] text-light-on-surface-variant">
                          {t('billing.gstRateLabel')}
                        </span>
                        <select
                          aria-label={`${product?.name ?? 'Item'} GST`}
                          value={String(line.gstRate)}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key
                                  ? { ...l, gstRate: Number(e.target.value) as GstRate }
                                  : l,
                              ),
                            )
                          }
                          className="mt-0.5 h-8 w-full rounded-[6px] border border-light-outline-variant bg-light-surface-container-lowest px-1.5 font-mono text-xs"
                        >
                          {GST_RATES.map((r) => (
                            <option key={r} value={String(r)}>
                              {r}%
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-light-outline-variant pt-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) =>
                            prev.map((l) =>
                              l.key === line.key
                                ? { ...l, priceIncludesGst: !l.priceIncludesGst }
                                : l,
                            ),
                          )
                        }
                        className="rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-0.5 font-label font-semibold text-light-primary"
                      >
                        {line.priceIncludesGst
                          ? t('billing.gstInclusive')
                          : t('billing.gstExclusive')}
                      </button>

                      <span className="font-mono text-light-on-surface-variant tabular-nums">
                        Taxable {formatPaiseToINR(breakdown.taxablePaise, { alwaysShowPaise: true })}{' '}
                        + GST {formatPaiseToINR(breakdown.totalGstPaise, { alwaysShowPaise: true })}{' '}
                        ={' '}
                        <strong className="text-light-on-surface">
                          {formatPaiseToINR(breakdown.lineTotalPaise, { alwaysShowPaise: true })}
                        </strong>
                      </span>
                    </div>
                  </m.div>
                ))}
                </AnimatePresence>
              </section>
            )}

            {/* Bill MRP & GST Summary */}
            {lines.length > 0 && (
              <section className="flex flex-col gap-2 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 text-xs">
                <div className="flex items-center gap-1.5 font-headline text-sm font-bold text-light-on-surface">
                  <Receipt className="h-4 w-4 text-light-primary" aria-hidden="true" />
                  <span>{t('billing.summaryTitle')}</span>
                </div>

                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.totalMrp')}</span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(invoiceTotals.totalMrpPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">
                    {t('billing.taxableAmount')}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(invoiceTotals.taxableAmountPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.cgst')}</span>
                  <span className="tabular-nums">
                    {formatPaiseToINR(invoiceTotals.cgstPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.sgst')}</span>
                  <span className="tabular-nums">
                    {formatPaiseToINR(invoiceTotals.sgstPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-light-on-surface-variant">{t('billing.totalGst')}</span>
                  <span className="font-semibold tabular-nums">
                    {formatPaiseToINR(invoiceTotals.totalGstPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
                <div className="flex justify-between border-t border-light-outline-variant pt-2 font-headline text-base font-bold text-light-primary">
                  <span>{t('billing.finalPayable')}</span>
                  <AnimatedNumber
                    value={invoiceTotals.finalAmountPaise}
                    format={(val) => formatPaiseToINR(val, { alwaysShowPaise: true })}
                  />
                </div>

                {!settings?.upi_id?.trim() && (
                  <p className="rounded-[8px] bg-warning-container px-2.5 py-1.5 text-[11px] text-on-warning-container">
                    {t('billing.upiMissingHint')}
                  </p>
                )}
              </section>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-[10px] border border-light-error bg-light-error-container px-3 py-2 text-xs font-semibold text-light-on-error-container"
              >
                {errorMsg}
              </div>
            )}

            <Button
              type="button"
              disabled={submitting || lines.length === 0}
              onClick={() => void handleGenerateBill()}
              className="w-full py-3"
            >
              <QrCode className="h-4 w-4" />
              <span>{t('billing.generateQrBtn')}</span>
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
