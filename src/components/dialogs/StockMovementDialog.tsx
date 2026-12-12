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
import { recordStockMovement } from '@/db/repository';
import type { Product } from '@/db/schemas';
import { parseQuantityToMilli } from '@/lib/quantity';
import { useAppStore } from '@/store/appStore';

type ManualMovementType = 'purchase_in' | 'adjustment_in' | 'adjustment_out';

interface StockMovementDialogProps {
  product: Product | null;
  defaultType?: ManualMovementType;
  onOpenChange: (open: boolean) => void;
}

export function StockMovementDialog({
  product,
  defaultType = 'purchase_in',
  onOpenChange,
}: StockMovementDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [movementType, setMovementType] = useState<ManualMovementType>(defaultType);
  const [quantityInput, setQuantityInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (product) {
      setMovementType(defaultType);
      setQuantityInput('');
      setNote('');
      setError(null);
    }
  }, [product, defaultType]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    const qtyMilli = parseQuantityToMilli(quantityInput);
    if (!qtyMilli || qtyMilli <= 0) {
      setError(t('errors.invalidQuantity'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await recordStockMovement(
        db,
        {
          productId: product.id,
          movementType,
          quantityMilli: qtyMilli,
          note: note.trim(),
        },
        deviceId,
      );
      onOpenChange(false);
      void runSync();
    } catch {
      setError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(product)} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('forms.cancel')}>
        <DialogHeader>
          <DialogTitle>
            {product ? `${product.name} — ${t('inventory.adjustStock')}` : t('inventory.adjustStock')}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t('inventory.movementType')}</Label>
            <Select
              value={movementType}
              onValueChange={(v) => setMovementType(v as ManualMovementType)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="purchase_in">{t('movementTypes.purchase_in')}</SelectItem>
                <SelectItem value="adjustment_in">{t('movementTypes.adjustment_in')}</SelectItem>
                <SelectItem value="adjustment_out">{t('movementTypes.adjustment_out')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mov-qty">
              {t('inventory.movementQuantity')}
              {product ? ` (${t(`units.${product.unit}`)})` : ''}
            </Label>
            <Input
              id="mov-qty"
              inputMode="decimal"
              value={quantityInput}
              onChange={(e) => setQuantityInput(e.target.value)}
              placeholder="0"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mov-note">{t('inventory.movementNote')}</Label>
            <Input
              id="mov-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('inventory.movementNotePlaceholder')}
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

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
