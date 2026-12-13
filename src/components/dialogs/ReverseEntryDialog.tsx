import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { db } from '@/db/database';
import { reverseLedgerEntry } from '@/db/repository';
import type { LedgerEntry } from '@/db/schemas';
import { formatPaiseToINR } from '@/lib/money';
import { useAppStore } from '@/store/appStore';

interface ReverseEntryDialogProps {
  entry: LedgerEntry | null;
  onOpenChange: (open: boolean) => void;
}

export function ReverseEntryDialog({ entry, onOpenChange }: ReverseEntryDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (entry) {
      setReason('');
      setError(null);
    }
  }, [entry]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!entry) return;
    if (!reason.trim()) {
      setError(t('errors.reasonRequired'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await reverseLedgerEntry(db, { entryId: entry.id, reason: reason.trim() }, deviceId);
      onOpenChange(false);
      void runSync();
    } catch {
      setError(t('errors.generic'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(entry)} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('forms.cancel')}>
        <DialogHeader>
          <DialogTitle>{t('forms.confirmReversal')}</DialogTitle>
        </DialogHeader>

        {entry && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/30 bg-warning-container p-3 text-xs text-on-warning-container">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <p>{t('forms.reverseWarning')}</p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#293548] bg-[#131C31] px-3.5 py-2.5 text-sm">
              <span className="font-medium text-[#94A3B8]">
                {t(`entryTypes.${entry.entry_type}`)}
              </span>
              <span className="font-bold tabular-nums text-[#F8FAFC]">
                {formatPaiseToINR(entry.amount_paise, { alwaysShowPaise: true })}
              </span>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rev-reason">{t('forms.reverseReason')}</Label>
              <Input
                id="rev-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t('forms.reverseReasonPlaceholder')}
                autoFocus
              />
            </div>

            {error && <p className="text-xs font-medium text-[#EF4444]">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => onOpenChange(false)}
              >
                {t('forms.cancel')}
              </Button>
              <Button type="submit" variant="destructive" className="flex-1" disabled={submitting}>
                {submitting ? t('forms.saving') : t('forms.confirmReversal')}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
