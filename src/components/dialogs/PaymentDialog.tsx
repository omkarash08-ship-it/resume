import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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
import { calculateCustomerBalancesMap } from '@/db/calculations';
import { db } from '@/db/database';
import { recordPayment } from '@/db/repository';
import type { PaymentMethod } from '@/db/schemas';
import { formatPaiseToINR, paiseToInputString, parseRupeesToPaise } from '@/lib/money';
import { useAppStore } from '@/store/appStore';

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCustomerId?: string | null;
}

export function PaymentDialog({ open, onOpenChange, defaultCustomerId }: PaymentDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const customers = useLiveQuery(
    () => db.customers.filter((c) => c.deleted_at === null).sortBy('name'),
    [],
    [],
  );
  const entries = useLiveQuery(
    () => db.ledger_entries.filter((e) => e.deleted_at === null).toArray(),
    [],
    [],
  );

  const balanceMap = useMemo(() => calculateCustomerBalancesMap(entries), [entries]);

  const [customerId, setCustomerId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCustomerId(defaultCustomerId ?? '');
      setAmountInput('');
      setPaymentMethod('cash');
      setNote('');
      setError(null);
    }
  }, [open, defaultCustomerId]);

  const currentDuePaise = customerId ? (balanceMap.get(customerId) ?? 0) : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerId) {
      setError(t('errors.customerRequired'));
      return;
    }
    const parsedPaise = parseRupeesToPaise(amountInput);
    if (parsedPaise === null || parsedPaise <= 0) {
      setError(t('errors.invalidAmount'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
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
          <DialogTitle>{t('home.quickPayment')}</DialogTitle>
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

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="pay-amount">{t('forms.amountRupees')}</Label>
              {currentDuePaise > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(paiseToInputString(currentDuePaise))}
                  className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  {t('forms.useFullBalance', {
                    amount: formatPaiseToINR(currentDuePaise, { alwaysShowPaise: true }),
                  })}
                </button>
              )}
            </div>
            <Input
              id="pay-amount"
              inputMode="decimal"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={t('forms.amountPlaceholder')}
              className="text-lg font-semibold tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t('forms.paymentMethod')}</Label>
            <Select
              value={paymentMethod}
              onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['cash', 'upi', 'bank', 'other'] as const).map((method) => (
                  <SelectItem key={method} value={method}>
                    {t(`paymentMethods.${method}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-note">{t('forms.noteOptional')}</Label>
            <Input
              id="pay-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t('forms.paymentNotePlaceholder')}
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
            <Button type="submit" variant="emerald" className="flex-1" disabled={submitting}>
              {submitting ? t('forms.saving') : t('forms.save')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
