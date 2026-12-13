import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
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
import { recordCreditSale } from '@/db/repository';
import {
  formatPaiseToINR,
  multiplyPaiseByMilliQuantity,
  paiseToInputString,
  parseRupeesToPaise,
} from '@/lib/money';
import { parseQuantityToMilli } from '@/lib/quantity';
import { generateUUID } from '@/lib/uuid';
import { useAppStore } from '@/store/appStore';

interface DraftSaleLine {
  key: string;
  productId: string;
  qtyInput: string;
  unitPriceInput: string;
}

interface CreditSaleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCustomerId?: string | null;
}

export function CreditSaleDialog({
  open,
  onOpenChange,
  defaultCustomerId,
}: CreditSaleDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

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

  const [customerId, setCustomerId] = useState<string>('');
  const [manualAmountInput, setManualAmountInput] = useState('');
  const [lines, setLines] = useState<DraftSaleLine[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCustomerId(defaultCustomerId ?? '');
      setManualAmountInput('');
      setLines([]);
      setNote('');
      setError(null);
    }
  }, [open, defaultCustomerId]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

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

  function handleAddLine() {
    const firstProduct = products[0];
    setLines((prev) => [
      ...prev,
      {
        key: generateUUID(),
        productId: firstProduct?.id ?? '',
        qtyInput: '1',
        unitPriceInput: firstProduct ? paiseToInputString(firstProduct.unit_price_paise) : '0',
      },
    ]);
  }

  function handleSelectProduct(lineKey: string, nextProductId: string) {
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId) {
      setError(t('errors.customerRequired'));
      return;
    }

    let itemsToSave:
      | Array<{ productId: string; quantityMilli: number; unitPricePaise: number }>
      | undefined;
    let manualPaise: number | undefined;

    if (lines.length > 0) {
      if (!computedItemsSummary.valid || computedItemsSummary.totalPaise <= 0) {
        setError(t('errors.invalidQuantity'));
        return;
      }
      itemsToSave = computedItemsSummary.parsedItems;
    } else {
      const parsed = parseRupeesToPaise(manualAmountInput);
      if (parsed === null || parsed <= 0) {
        setError(t('errors.invalidAmount'));
        return;
      }
      manualPaise = parsed;
    }

    setSubmitting(true);
    setError(null);
    try {
      await recordCreditSale(
        db,
        {
          customerId,
          items: itemsToSave,
          manualAmountPaise: manualPaise,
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('forms.cancel')}>
        <DialogHeader>
          <DialogTitle>{t('home.quickCreditSale')}</DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t('forms.selectCustomer')}</Label>
            <Select value={customerId} onValueChange={setCustomerId}>
              <SelectTrigger>
                <SelectValue placeholder={t('forms.chooseCustomer')} />
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {products.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#293548] bg-[#131C31] p-3">
              <div className="flex items-center justify-between">
                <Label>{t('forms.attachItems')}</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAddLine}
                  className="h-8 rounded-lg px-2.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('forms.addLineItem')}</span>
                </Button>
              </div>

              {lines.map((line) => {
                const qtyMilli = parseQuantityToMilli(line.qtyInput);
                const pricePaise = parseRupeesToPaise(line.unitPriceInput);
                const lineTotal =
                  qtyMilli && pricePaise !== null
                    ? multiplyPaiseByMilliQuantity(pricePaise, qtyMilli)
                    : 0;
                const prod = productMap.get(line.productId);

                return (
                  <div
                    key={line.key}
                    className="space-y-2 rounded-xl border border-[#293548] bg-[#182338] p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <div className="flex-1">
                        <Select
                          value={line.productId}
                          onValueChange={(val) => handleSelectProduct(line.key, val)}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue placeholder={t('forms.chooseProduct')} />
                          </SelectTrigger>
                          <SelectContent>
                            {products.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name} ({t(`units.${p.unit}`)})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <button
                        type="button"
                        aria-label={t('forms.removeItem')}
                        onClick={() =>
                          setLines((prev) => prev.filter((item) => item.key !== line.key))
                        }
                        className="rounded-lg p-2 text-[#94A3B8] hover:bg-light-error-container hover:text-light-on-error-container"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <Label className="text-[11px] text-[#94A3B8]">
                          {t('forms.quantity')} {prod ? `(${t(`units.${prod.unit}`)})` : ''}
                        </Label>
                        <Input
                          inputMode="decimal"
                          value={line.qtyInput}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key ? { ...l, qtyInput: e.target.value } : l,
                              ),
                            )
                          }
                          className="mt-1 h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-[#94A3B8]">{t('forms.unitPrice')}</Label>
                        <Input
                          inputMode="decimal"
                          value={line.unitPriceInput}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l) =>
                                l.key === line.key ? { ...l, unitPriceInput: e.target.value } : l,
                              ),
                            )
                          }
                          className="mt-1 h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-[#94A3B8]">{t('forms.lineTotal')}</Label>
                        <div className="mt-1 flex h-9 items-center rounded-xl bg-[#131C31] px-2.5 text-xs font-semibold tabular-nums text-[#F8FAFC]">
                          {formatPaiseToINR(lineTotal, { alwaysShowPaise: true })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {lines.length > 0 && (
                <div className="flex items-center justify-between pt-1 text-sm font-bold text-[#F8FAFC]">
                  <span>{t('forms.computedTotal')}</span>
                  <span className="tabular-nums text-[#818CF8]">
                    {formatPaiseToINR(computedItemsSummary.totalPaise, { alwaysShowPaise: true })}
                  </span>
                </div>
              )}
            </div>
          )}

          {lines.length === 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="sale-amount">{t('forms.amountRupees')}</Label>
              <Input
                id="sale-amount"
                inputMode="decimal"
                value={manualAmountInput}
                onChange={(e) => setManualAmountInput(e.target.value)}
                placeholder={t('forms.amountPlaceholder')}
                className="text-lg font-semibold tabular-nums"
              />
              {products.length > 0 && (
                <p className="text-[11px] text-[#94A3B8]">{t('forms.manualAmountHint')}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="sale-note">{t('forms.noteOptional')}</Label>
            <Input
              id="sale-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('forms.saleNotePlaceholder')}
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
            <Button type="submit" variant="amber" className="flex-1" disabled={submitting}>
              {submitting ? t('forms.saving') : t('forms.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
