import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { db } from '@/db/database';
import { createProduct, updateProductMetadata } from '@/db/repository';
import type { Product, ProductUnit } from '@/db/schemas';
import { isValidBarcode, normalizeBarcode } from '@/lib/barcode';
import { GST_RATES, type GstRate } from '@/lib/gst';
import { paiseToInputString, parseRupeesToPaise } from '@/lib/money';
import { milliToInputString, parseQuantityToMilli } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingProduct?: Product | null;
  defaultBarcode?: string;
  onSaved?: (product: Product) => void;
}

const UNITS: ProductUnit[] = ['pcs', 'kg', 'g', 'l', 'ml', 'pack'];

export function ProductFormDialog({
  open,
  onOpenChange,
  existingProduct,
  defaultBarcode,
  onSaved,
}: ProductFormDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sku, setSku] = useState('');
  const [unit, setUnit] = useState<ProductUnit>('pcs');
  const [purchasePriceInput, setPurchasePriceInput] = useState('0');
  const [priceInput, setPriceInput] = useState('');
  const [gstRate, setGstRate] = useState<GstRate>(0);
  const [priceIncludesGst, setPriceIncludesGst] = useState(true);
  const [lowThresholdInput, setLowThresholdInput] = useState('5');
  const [openingStockInput, setOpeningStockInput] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName(existingProduct?.name ?? '');
      setBarcode(existingProduct?.barcode ?? defaultBarcode ?? '');
      setSku(existingProduct?.sku ?? '');
      setUnit(existingProduct?.unit ?? 'pcs');
      setPurchasePriceInput(
        existingProduct ? paiseToInputString(existingProduct.purchase_price_paise) : '0',
      );
      setPriceInput(
        existingProduct ? paiseToInputString(existingProduct.unit_price_paise) : '',
      );
      setGstRate(existingProduct?.gst_rate ?? 0);
      setPriceIncludesGst(existingProduct?.price_includes_gst ?? true);
      setLowThresholdInput(
        existingProduct ? milliToInputString(existingProduct.low_stock_threshold_milli) : '5',
      );
      setOpeningStockInput('0');
      setError(null);
    }
  }, [open, existingProduct, defaultBarcode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError(t('errors.productRequired'));
      return;
    }

    const cleanedBarcode = normalizeBarcode(barcode);
    if (cleanedBarcode && !isValidBarcode(cleanedBarcode)) {
      setError(t('barcode.invalidBarcode'));
      return;
    }

    const purchasePaise = parseRupeesToPaise(purchasePriceInput || '0');
    if (purchasePaise === null || purchasePaise < 0) {
      setError(t('errors.invalidAmount'));
      return;
    }

    const pricePaise = parseRupeesToPaise(priceInput);
    if (pricePaise === null || pricePaise < 0) {
      setError(t('errors.invalidAmount'));
      return;
    }

    const thresholdMilli = parseQuantityToMilli(lowThresholdInput || '0');
    if (thresholdMilli === null || thresholdMilli < 0) {
      setError(t('errors.invalidQuantity'));
      return;
    }

    const openingMilli = existingProduct ? 0 : parseQuantityToMilli(openingStockInput || '0');
    if (openingMilli === null || openingMilli < 0) {
      setError(t('errors.invalidQuantity'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let saved: Product;
      if (existingProduct) {
        saved = await updateProductMetadata(
          db,
          existingProduct.id,
          {
            name: name.trim(),
            sku: sku.trim(),
            barcode: cleanedBarcode,
            unit,
            purchasePricePaise: purchasePaise,
            unitPricePaise: pricePaise,
            gstRate,
            priceIncludesGst,
            lowStockThresholdMilli: thresholdMilli,
          },
          deviceId,
        );
      } else {
        saved = await createProduct(
          db,
          {
            name: name.trim(),
            sku: sku.trim(),
            barcode: cleanedBarcode,
            unit,
            purchasePricePaise: purchasePaise,
            unitPricePaise: pricePaise,
            gstRate,
            priceIncludesGst,
            lowStockThresholdMilli: thresholdMilli,
            openingStockMilli: openingMilli,
          },
          deviceId,
        );
      }
      onSaved?.(saved);
      onOpenChange(false);
      void runSync();
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_BARCODE') {
        setError(t('barcode.duplicateBarcode'));
      } else {
        setError(t('errors.generic'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('forms.cancel')}>
        <DialogHeader>
          <DialogTitle>
            {existingProduct ? t('barcode.editProductBtn') : t('inventory.addProduct')}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="prod-name">{t('inventory.productName')}</Label>
            <Input
              id="prod-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('inventory.productNamePlaceholder')}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-barcode">{t('inventory.barcode')}</Label>
            <Input
              id="prod-barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder={t('inventory.barcodePlaceholder')}
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="prod-sku">{t('inventory.sku')}</Label>
              <Input
                id="prod-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder={t('inventory.skuPlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t('inventory.unit')}</Label>
              <Select value={unit} onValueChange={(v) => setUnit(v as ProductUnit)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {t(`units.${u}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="prod-purchase-price">{t('inventory.purchasePrice')}</Label>
              <Input
                id="prod-purchase-price"
                inputMode="decimal"
                value={purchasePriceInput}
                onChange={(e) => setPurchasePriceInput(e.target.value)}
                placeholder={t('forms.amountPlaceholder')}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-price">{t('inventory.sellingPrice')}</Label>
              <Input
                id="prod-price"
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder={t('forms.amountPlaceholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="prod-gst">{t('inventory.gstRate')}</Label>
              <Select
                value={String(gstRate)}
                onValueChange={(v) => setGstRate(Number(v) as GstRate)}
              >
                <SelectTrigger id="prod-gst">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GST_RATES.map((rate) => (
                    <SelectItem key={rate} value={String(rate)}>
                      {rate}%
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-threshold">{t('inventory.lowStockAlert')}</Label>
              <Input
                id="prod-threshold"
                inputMode="decimal"
                value={lowThresholdInput}
                onChange={(e) => setLowThresholdInput(e.target.value)}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-[10px] border border-light-outline-variant bg-light-surface-container-low px-3 py-2 text-xs font-medium text-light-on-surface">
            <input
              type="checkbox"
              checked={priceIncludesGst}
              onChange={(e) => setPriceIncludesGst(e.target.checked)}
              className="h-4 w-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
            />
            <span>{t('inventory.priceIncludesGst')}</span>
          </label>

          {!existingProduct && (
            <div className="space-y-1.5">
              <Label htmlFor="prod-opening">{t('inventory.openingStock')}</Label>
              <Input
                id="prod-opening"
                inputMode="decimal"
                value={openingStockInput}
                onChange={(e) => setOpeningStockInput(e.target.value)}
              />
            </div>
          )}

          {error && <p className="text-xs font-medium text-light-error">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange(false)}
            >
              {t('forms.cancel')}
            </Button>
            <Button type="submit" className="flex-1" disabled={submitting}>
              {submitting ? t('forms.saving') : t('forms.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
