import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { db } from '@/db/database';
import { createCustomer, updateCustomerMetadata } from '@/db/repository';
import type { Customer } from '@/db/schemas';
import { useAppStore } from '@/store/appStore';

interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingCustomer?: Customer | null;
  onSaved?: (customer: Customer) => void;
}

export function CustomerFormDialog({
  open,
  onOpenChange,
  existingCustomer,
  onSaved,
}: CustomerFormDialogProps) {
  const { t } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setName(existingCustomer?.name ?? '');
      setPhone(existingCustomer?.phone ?? '');
      setNotes(existingCustomer?.notes ?? '');
      setError(null);
    }
  }, [open, existingCustomer]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError(t('errors.customerRequired'));
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const saved = existingCustomer
        ? await updateCustomerMetadata(
            db,
            existingCustomer.id,
            { name: name.trim(), phone: phone.trim(), notes: notes.trim() },
            deviceId,
          )
        : await createCustomer(
            db,
            { name: name.trim(), phone: phone.trim(), notes: notes.trim() },
            deviceId,
          );
      onOpenChange(false);
      onSaved?.(saved);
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
          <DialogTitle>
            {existingCustomer ? t('customer.editCustomer') : t('home.addCustomer')}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cust-name">{t('forms.customerName')}</Label>
            <Input
              id="cust-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('forms.customerNamePlaceholder')}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-phone">{t('forms.phone')}</Label>
            <Input
              id="cust-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t('forms.phonePlaceholder')}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-notes">{t('forms.notes')}</Label>
            <Textarea
              id="cust-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('forms.notesPlaceholder')}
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
