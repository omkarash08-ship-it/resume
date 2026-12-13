import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useTranslation } from 'react-i18next';
import { ProductFormDialog } from '@/components/dialogs/ProductFormDialog';
import {
  AnimatedBanner,
  FAST_SPRING,
  FINTECH_EASE,
  PulsePop,
} from '@/components/motion/MotionPrimitives';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { calculateProductStockMilli } from '@/db/calculations';
import { db } from '@/db/database';
import { findProductByBarcode, recordStockMovement } from '@/db/repository';
import { provisionPrefedBarcodeProduct, SAMPLE_PRODUCTS } from '@/db/sampleCatalog';
import type { Product, StockMovement } from '@/db/schemas';
import {
  classifyBarcodeFormat,
  isCameraSupported,
  isValidBarcode,
  normalizeBarcode,
  OfflineBarcodeDecoder,
  type SupportedBarcodeFormat,
} from '@/lib/barcode';
import { formatPaiseToINR } from '@/lib/money';
import { formatMilliQuantity, parseQuantityToMilli } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/store/appStore';

type ScanMode = 'lookup' | 'stock_in' | 'sale_out';

export function BarcodeScannerScreen() {
  const { t } = useTranslation();
  const goBack = useAppStore((s) => s.goBack);
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const scannerPurpose = useAppStore((s) => s.scannerPurpose);
  const pickScannedProductForSale = useAppStore((s) => s.pickScannedProductForSale);
  const pickScannedProductForBilling = useAppStore((s) => s.pickScannedProductForBilling);

  const [mode, setMode] = useState<ScanMode>(
    scannerPurpose === 'sale' || scannerPurpose === 'billing' ? 'sale_out' : 'lookup',
  );
  const [manualCode, setManualCode] = useState('');
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [scannedFormat, setScannedFormat] = useState<SupportedBarcodeFormat | null>(null);
  const [matchedProductId, setMatchedProductId] = useState<string | null>(null);
  const [qtyInput, setQtyInput] = useState('1');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registerDialogOpen, setRegisterDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const decoderRef = useRef<OfflineBarcodeDecoder | null>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const pendingSyncCount = useLiveQuery(
    () =>
      db.sync_outbox
        .filter((item) => item.deleted_at === null && item.status !== 'acked')
        .count(),
    [],
    0,
  );

  const matchedProduct = useLiveQuery(
    () => (matchedProductId ? db.products.get(matchedProductId) : undefined),
    [matchedProductId],
  );

  const matchedMovements = useLiveQuery(
    () =>
      matchedProductId
        ? db.stock_movements
            .where('product_id')
            .equals(matchedProductId)
            .filter((m) => m.deleted_at === null)
            .toArray()
        : Promise.resolve([] as StockMovement[]),
    [matchedProductId],
    [] as StockMovement[],
  );

  const currentStockMilli = useMemo(
    () => calculateProductStockMilli(matchedMovements),
    [matchedMovements],
  );

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const applyStockAdjustment = useCallback(
    async (
      product: Product,
      movementType: 'purchase_in' | 'sale_out',
      rawQty: string,
    ): Promise<boolean> => {
      const qtyMilli = parseQuantityToMilli(rawQty);
      if (!qtyMilli || qtyMilli <= 0) {
        setErrorMessage(t('errors.invalidQuantity'));
        return false;
      }

      setSubmitting(true);
      setErrorMessage(null);
      try {
        await recordStockMovement(
          db,
          {
            productId: product.id,
            movementType,
            quantityMilli: qtyMilli,
            note:
              movementType === 'purchase_in'
                ? `Barcode stock in (${product.barcode || product.sku || product.name})`
                : `Barcode sale (${product.barcode || product.sku || product.name})`,
          },
          deviceId,
        );

        const freshMovements = await db.stock_movements
          .where('product_id')
          .equals(product.id)
          .filter((m) => m.deleted_at === null)
          .toArray();
        const updatedStock = calculateProductStockMilli(freshMovements);
        const unitLabel = t(`units.${product.unit}`);
        const qtyDisplay = formatMilliQuantity(qtyMilli);

        const baseMsg =
          movementType === 'purchase_in'
            ? t('barcode.stockAdded', { qty: qtyDisplay, unit: unitLabel, name: product.name })
            : t('barcode.stockReduced', { qty: qtyDisplay, unit: unitLabel, name: product.name });

        if (updatedStock <= product.low_stock_threshold_milli) {
          const lowWarn = t('barcode.insufficientStockWarn', {
            qty: formatMilliQuantity(updatedStock),
            unit: unitLabel,
          });
          setStatusMessage(`${baseMsg} ${lowWarn}`);
        } else {
          setStatusMessage(baseMsg);
        }

        void runSync();
        return true;
      } catch {
        setErrorMessage(t('errors.generic'));
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [deviceId, runSync, t],
  );

  const handleResolvedBarcode = useCallback(
    async (rawCode: string, formatHint?: SupportedBarcodeFormat) => {
      const code = normalizeBarcode(rawCode);
      if (!isValidBarcode(code)) {
        setErrorMessage(t('barcode.invalidBarcode'));
        setStatusMessage(null);
        return;
      }

      setErrorMessage(null);
      setStatusMessage(null);
      setScannedCode(code);
      setScannedFormat(formatHint ?? classifyBarcodeFormat(code) ?? 'Code 128');
      setManualCode(code);

      let found = await findProductByBarcode(db, code);
      if (!found) {
        found = await provisionPrefedBarcodeProduct(db, code, deviceId);
      }
      if (!found) {
        setMatchedProductId(null);
        return;
      }

      setMatchedProductId(found.id);

      if (scannerPurpose === 'sale') {
        stopCamera();
        pickScannedProductForSale(found.id);
        return;
      }

      if (scannerPurpose === 'billing') {
        stopCamera();
        pickScannedProductForBilling(found.id);
        return;
      }

      if (mode === 'stock_in') {
        await applyStockAdjustment(found, 'purchase_in', qtyInput);
      } else if (mode === 'sale_out') {
        await applyStockAdjustment(found, 'sale_out', qtyInput);
      }
    },
    [
      applyStockAdjustment,
      mode,
      pickScannedProductForBilling,
      pickScannedProductForSale,
      qtyInput,
      scannerPurpose,
      stopCamera,
      t,
    ],
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!isCameraSupported()) {
      const insecure = typeof window !== 'undefined' && !window.isSecureContext;
      setCameraError(insecure ? t('barcode.cameraInsecure') : t('barcode.cameraUnavailable'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(t('barcode.cameraPermissionDenied'));
      } else {
        setCameraError(t('barcode.cameraUnavailable'));
      }
      stopCamera();
    }
  }, [stopCamera, t]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive) return;

    if (!decoderRef.current) {
      decoderRef.current = new OfflineBarcodeDecoder();
    }

    let cancelled = false;
    let timerId = 0;

    const scanFrame = async () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const decoded = await decoderRef.current?.decodeCanvas(canvas);
          if (decoded && !cancelled) {
            const now = Date.now();
            const last = lastScanRef.current;
            if (!last || last.code !== decoded.code || now - last.at > 1800) {
              lastScanRef.current = { code: decoded.code, at: now };
              await handleResolvedBarcode(decoded.code, decoded.format);
              if (mode === 'lookup' && scannerPurpose === 'inventory') {
                stopCamera();
                return;
              }
            }
          }
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(() => {
          void scanFrame();
        }, 200);
      }
    };

    timerId = window.setTimeout(() => {
      void scanFrame();
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [cameraActive, handleResolvedBarcode, mode, scannerPurpose, stopCamera]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    void handleResolvedBarcode(manualCode);
  }

  const isOut = matchedProduct ? currentStockMilli <= 0 : false;
  const isLow = matchedProduct
    ? currentStockMilli <= matchedProduct.low_stock_threshold_milli
    : false;

  return (
    <div className="flex min-h-dvh flex-col bg-light-surface">
      {/* Contextual Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-light-outline-variant bg-light-surface-container-lowest px-4 py-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              goBack();
            }}
            aria-label={t('customer.back')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-container-low text-light-on-surface transition-colors duration-120 hover:bg-light-surface-container"
          >
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
          <div>
            <h1 className="font-headline text-lg font-bold text-light-on-surface">
              {t('barcode.title')}
            </h1>
            <p className="font-body text-[11px] text-light-on-surface-variant">
              {t('barcode.formatsHint')}
            </p>
          </div>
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

      <main className="flex flex-1 flex-col gap-4 px-4 pb-8 pt-4">
        {/* Scan Mode Selector */}
        {scannerPurpose === 'inventory' && (
          <div
            role="tablist"
            aria-label="Barcode scan mode"
            className="grid grid-cols-3 gap-1.5 rounded-[10px] border border-light-outline-variant bg-light-surface-container p-1"
          >
            {(
              [
                { id: 'lookup', label: t('barcode.modeLookup') },
                { id: 'stock_in', label: t('barcode.modeStockIn') },
                { id: 'sale_out', label: t('barcode.modeSaleOut') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={mode === tab.id}
                onClick={() => {
                  setMode(tab.id);
                  setStatusMessage(null);
                  setErrorMessage(null);
                }}
                className={cn(
                  'rounded-[6px] px-2 py-2 font-label text-xs font-semibold transition-colors duration-120',
                  mode === tab.id
                    ? 'bg-light-surface-container-lowest text-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Camera Viewfinder */}
        <section className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3">
          <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[10px] bg-slate-900">
            <video
              ref={videoRef}
              playsInline
              muted
              className={cn('h-full w-full object-cover', !cameraActive && 'hidden')}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative flex h-28 w-56 items-center justify-center overflow-hidden rounded-[10px] border-2 border-teal-300/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]">
                  <div className="animate-scan-laser h-0.5 w-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_12px_2px_rgba(52,211,153,0.9)]" />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2 px-4 text-center text-white">
                <m.div
                  animate={{ scale: [1, 1.06, 1] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10"
                >
                  <ScanBarcode className="h-6 w-6 text-teal-200" aria-hidden="true" />
                </m.div>
                <p className="max-w-xs font-body text-xs text-slate-200">
                  {cameraError ?? t('barcode.cameraPrompt')}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {cameraActive ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={stopCamera}
              >
                <CameraOff className="h-4 w-4" />
                <span>{t('barcode.stopCamera')}</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                className="flex-1"
                onClick={() => void startCamera()}
              >
                <Camera className="h-4 w-4" />
                <span>{t('barcode.startCamera')}</span>
              </Button>
            )}
          </div>
        </section>

        {/* Manual Barcode Entry */}
        <section className="flex flex-col gap-2 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-3">
          <label
            htmlFor="manual-barcode-input"
            className="font-label text-xs font-semibold text-light-on-surface"
          >
            {t('barcode.manualLabel')}
          </label>
          <form onSubmit={handleManualSubmit} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-on-surface-variant"
                aria-hidden="true"
              />
              <input
                id="manual-barcode-input"
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={t('barcode.manualPlaceholder')}
                className="h-10 w-full rounded-[10px] border border-light-outline-variant bg-light-surface-container-lowest pl-9 pr-3 font-mono text-xs text-light-on-surface placeholder:font-body placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-light-primary"
              />
            </div>
            <Button type="submit" size="sm" className="h-10 px-4">
              {t('barcode.lookupBtn')}
            </Button>
          </form>

          <details className="pt-1 text-xs text-light-on-surface-variant">
            <summary className="cursor-pointer font-label font-semibold text-light-primary hover:underline">
              {t('barcode.sampleBarcodesToggle', { count: SAMPLE_PRODUCTS.length })}
            </summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SAMPLE_PRODUCTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => void handleResolvedBarcode(sample.barcode)}
                  className="rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1 font-mono text-[11px] text-light-on-surface hover:bg-light-surface-variant"
                >
                  {sample.name} · {sample.barcode}
                </button>
              ))}
            </div>
          </details>
        </section>

        <AnimatePresence>
          {errorMessage && (
            <AnimatedBanner
              key="barcode-error"
              role="alert"
              className="rounded-[10px] border border-light-error bg-light-error-container px-3 py-2.5 font-label text-xs font-semibold text-light-on-error-container"
            >
              {errorMessage}
            </AnimatedBanner>
          )}

          {statusMessage && (
            <AnimatedBanner
              key="barcode-status"
              role="status"
              className="flex items-center gap-2 rounded-[10px] border border-success bg-success-container px-3 py-2.5 font-label text-xs font-semibold text-on-success-container"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </AnimatedBanner>
          )}
        </AnimatePresence>

        {/* Scanned Result Card */}
        <AnimatePresence mode="wait">
          {matchedProduct && matchedProduct.deleted_at === null ? (
            <m.section
              key={matchedProduct.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={FAST_SPRING}
              className="flex flex-col gap-3 rounded-[12px] border border-light-outline-variant bg-light-surface-container-lowest p-4 shadow-sm"
            >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="emerald">{t('barcode.productFound')}</Badge>
                  {scannedFormat && <Badge variant="outline">{scannedFormat}</Badge>}
                </div>
                <h2 className="mt-1.5 truncate font-headline text-lg font-bold text-light-on-surface">
                  {matchedProduct.name}
                </h2>
                <p className="font-mono text-xs text-light-on-surface-variant">
                  {matchedProduct.barcode || matchedProduct.sku}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditDialogOpen(true)}
                className="inline-flex shrink-0 items-center gap-1 rounded-[8px] border border-light-outline-variant px-2.5 py-1.5 font-label text-xs font-semibold text-light-primary hover:bg-light-surface-container-low"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('barcode.editProductBtn')}</span>
              </button>
            </div>

            {/* Prices & Current Stock */}
            <div className="grid grid-cols-3 gap-2 rounded-[10px] bg-light-surface-container-low p-3">
              <div>
                <p className="font-label text-[11px] text-light-on-surface-variant">
                  {t('barcode.purchaseShort')}
                </p>
                <p className="font-headline text-sm font-bold tabular-nums text-light-on-surface">
                  {formatPaiseToINR(matchedProduct.purchase_price_paise, { alwaysShowPaise: true })}
                </p>
              </div>
              <div>
                <p className="font-label text-[11px] text-light-on-surface-variant">
                  {t('barcode.sellingShort')}
                </p>
                <p className="font-headline text-sm font-bold tabular-nums text-light-primary">
                  {formatPaiseToINR(matchedProduct.unit_price_paise, { alwaysShowPaise: true })}
                </p>
              </div>
              <div className="text-right">
                <p className="font-label text-[11px] text-light-on-surface-variant">
                  {t('inventory.currentStock')}
                </p>
                <PulsePop triggerKey={currentStockMilli}>
                  <p
                    className={cn(
                      'font-headline text-sm font-bold tabular-nums',
                      isOut ? 'text-light-error' : isLow ? 'text-warning' : 'text-success',
                    )}
                  >
                    {formatMilliQuantity(currentStockMilli)} {t(`units.${matchedProduct.unit}`)}
                  </p>
                </PulsePop>
              </div>
            </div>

            {/* Low-Stock Warning */}
            {(isOut || isLow) && (
              <m.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, ease: FINTECH_EASE }}
                className={cn(
                  'flex items-center gap-2 rounded-[10px] px-3 py-2 font-label text-xs font-semibold',
                  isOut
                    ? 'bg-light-error-container text-light-on-error-container'
                    : 'bg-warning-container text-on-warning-container',
                )}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 animate-pulse" aria-hidden="true" />
                <span>
                  {isOut ? t('inventory.outOfStock') : t('inventory.lowStock')} (
                  {formatMilliQuantity(currentStockMilli)} /{' '}
                  {formatMilliQuantity(matchedProduct.low_stock_threshold_milli)}{' '}
                  {t(`units.${matchedProduct.unit}`)})
                </span>
              </m.div>
            )}

            {/* Quantity & Add / Reduce Stock Controls */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label
                htmlFor="barcode-qty-input"
                className="font-label text-xs font-semibold text-light-on-surface"
              >
                {t('barcode.quantityLabel')} ({t(`units.${matchedProduct.unit}`)})
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => {
                    const cur = Number.parseFloat(qtyInput) || 1;
                    setQtyInput(String(Math.max(1, cur - 1)));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-light-outline-variant bg-light-surface-container-low text-light-on-surface"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  id="barcode-qty-input"
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  className="h-9 w-20 rounded-[8px] border border-light-outline-variant bg-light-surface-container-lowest text-center font-mono text-sm font-bold tabular-nums"
                />
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => {
                    const cur = Number.parseFloat(qtyInput) || 0;
                    setQtyInput(String(cur + 1));
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-light-primary bg-light-surface-variant text-light-primary"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="emerald"
                disabled={submitting}
                onClick={() => void applyStockAdjustment(matchedProduct, 'purchase_in', qtyInput)}
              >
                <Plus className="h-4 w-4" />
                <span>{t('barcode.addStockBtn')}</span>
              </Button>
              <Button
                type="button"
                variant="amber"
                disabled={submitting}
                onClick={() => void applyStockAdjustment(matchedProduct, 'sale_out', qtyInput)}
              >
                <Minus className="h-4 w-4" />
                <span>{t('barcode.reduceStockBtn')}</span>
              </Button>
            </div>

            {scannerPurpose === 'sale' && (
              <Button
                type="button"
                className="w-full"
                onClick={() => {
                  stopCamera();
                  pickScannedProductForSale(matchedProduct.id);
                }}
              >
                <ShoppingCart className="h-4 w-4" />
                <span>{t('barcode.useInSale')}</span>
              </Button>
            )}

            {scannerPurpose === 'billing' && (
              <Button
                type="button"
                className="w-full"
                onClick={() => {
                  stopCamera();
                  pickScannedProductForBilling(matchedProduct.id);
                }}
              >
                <ShoppingCart className="h-4 w-4" />
                <span>{t('barcode.useInBill')}</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                setScannedCode(null);
                setMatchedProductId(null);
                setManualCode('');
                setStatusMessage(null);
                setErrorMessage(null);
                void startCamera();
              }}
            >
              <ScanBarcode className="h-4 w-4" />
              <span>{t('barcode.scanAnother')}</span>
            </Button>
          </m.section>
          ) : scannedCode && !matchedProduct ? (
            <m.section
              key={`unregistered-${scannedCode}`}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={FAST_SPRING}
              className="flex flex-col gap-3 rounded-[12px] border border-dashed border-light-primary bg-light-surface-container-lowest p-4"
            >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-light-surface-variant text-light-primary">
                  <PackagePlus className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-headline text-base font-bold text-light-on-surface">
                    {t('barcode.newBarcodeTitle')}
                  </h2>
                  <p className="font-mono text-xs text-light-on-surface-variant">{scannedCode}</p>
                </div>
              </div>
              {scannedFormat && <Badge variant="outline">{scannedFormat}</Badge>}
            </div>

            <p className="font-body text-xs text-light-on-surface-variant">
              {t('barcode.newBarcodeHint', { code: scannedCode })}
            </p>

            <Button type="button" onClick={() => setRegisterDialogOpen(true)} className="w-full">
              <PackagePlus className="h-4 w-4" />
              <span>{t('barcode.registerProductBtn')}</span>
            </Button>
          </m.section>
          ) : null}
        </AnimatePresence>
      </main>

      <ProductFormDialog
        open={registerDialogOpen}
        onOpenChange={setRegisterDialogOpen}
        defaultBarcode={scannedCode ?? ''}
        onSaved={(created) => {
          setMatchedProductId(created.id);
          setStatusMessage(null);
          setErrorMessage(null);
          if (scannerPurpose === 'sale') {
            stopCamera();
            pickScannedProductForSale(created.id);
          } else if (scannerPurpose === 'billing') {
            stopCamera();
            pickScannedProductForBilling(created.id);
          }
        }}
      />

      <ProductFormDialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        existingProduct={matchedProduct ?? null}
      />
    </div>
  );
}
