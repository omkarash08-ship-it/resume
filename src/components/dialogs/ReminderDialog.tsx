import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { db } from '@/db/database';
import { DEFAULT_SETTINGS_ID, logPaymentReminder } from '@/db/repository';
import type {
  Customer,
  PaymentReminder,
  ReminderChannel,
  SupportedLocale,
} from '@/db/schemas';
import { buildPaymentReminderMessage, buildWhatsAppReminderUrl } from '@/lib/reminders';
import { useAppStore } from '@/store/appStore';

interface ReminderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: Customer | null;
  balancePaise: number;
}

export function ReminderDialog({
  open,
  onOpenChange,
  customer,
  balancePaise,
}: ReminderDialogProps) {
  const { t, i18n } = useTranslation();
  const deviceId = useAppStore((s) => s.deviceId);
  const runSync = useAppStore((s) => s.runSync);

  const settings = useLiveQuery(() => db.merchant_settings.get(DEFAULT_SETTINGS_ID), []);
  const recentReminders = useLiveQuery(
    () =>
      customer
        ? db.payment_reminders
            .where('customer_id')
            .equals(customer.id)
            .filter((r) => r.deleted_at === null)
            .reverse()
            .sortBy('created_at')
        : Promise.resolve([] as PaymentReminder[]),
    [customer?.id],
    [],
  );

  const defaultLang = (
    i18n.language === 'hi' || i18n.language === 'kn' ? i18n.language : 'en'
  ) as SupportedLocale;

  const [locale, setLocale] = useState<SupportedLocale>(defaultLang);
  const [customMessage, setCustomMessage] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const generatedMessage = useMemo(() => {
    if (!customer) return '';
    return buildPaymentReminderMessage({
      customerName: customer.name,
      balancePaise,
      shopName: settings?.shop_name ?? '',
      upiId: settings?.upi_id,
      locale,
    });
  }, [customer, balancePaise, settings?.shop_name, settings?.upi_id, locale]);

  useEffect(() => {
    if (open) {
      setLocale(defaultLang);
      setFeedback(null);
    }
  }, [open, defaultLang]);

  useEffect(() => {
    setCustomMessage(generatedMessage);
  }, [generatedMessage]);

  async function recordLog(channel: ReminderChannel) {
    if (!customer) return;
    await logPaymentReminder(
      db,
      {
        customerId: customer.id,
        balancePaiseSnapshot: balancePaise,
        channel,
        locale,
        messagePreview: customMessage,
      },
      deviceId,
    );
    void runSync();
  }

  async function handleCopy() {
    if (!customMessage) return;
    try {
      await navigator.clipboard?.writeText(customMessage);
    } catch {
      // Fallback ignored if clipboard is restricted
    }
    await recordLog('copy');
    setFeedback(t('reminder.copied'));
  }

  async function handleWhatsApp() {
    if (!customer) return;
    await recordLog('whatsapp');
    setFeedback(t('reminder.sentLogged'));
    const url = buildWhatsAppReminderUrl(customer.phone, customMessage);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function handleNativeShare() {
    if (!customer) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: t('reminder.title'),
          text: customMessage,
        });
      } catch {
        return;
      }
    }
    await recordLog('share');
    setFeedback(t('reminder.sentLogged'));
  }

  const canShareNative = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t('forms.cancel')}>
        <DialogHeader>
          <DialogTitle>{t('reminder.title')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {balancePaise <= 0 && (
            <div className="rounded-xl border border-[#293548] bg-[#131C31] px-3 py-2 text-xs text-[#94A3B8]">
              {t('reminder.noDueWarning')}
            </div>
          )}

          <div className="space-y-1.5">
            <Label>{t('reminder.language')}</Label>
            <Select value={locale} onValueChange={(v) => setLocale(v as SupportedLocale)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en">{t('languages.en')}</SelectItem>
                <SelectItem value="hi">{t('languages.hi')}</SelectItem>
                <SelectItem value="kn">{t('languages.kn')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reminder-preview">{t('reminder.preview')}</Label>
            <Textarea
              id="reminder-preview"
              rows={5}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
            />
          </div>

          {feedback && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-on-success-container">
              <Check className="h-3.5 w-3.5" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="emerald" onClick={() => void handleWhatsApp()}>
              <MessageCircle className="h-4 w-4" />
              <span>{t('reminder.sendWhatsApp')}</span>
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleCopy()}>
              <Copy className="h-4 w-4" />
              <span>{t('reminder.copyText')}</span>
            </Button>
          </div>

          {canShareNative && (
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => void handleNativeShare()}
            >
              <Share2 className="h-4 w-4" />
              <span>{t('reminder.shareNative')}</span>
            </Button>
          )}

          {recentReminders.length > 0 && (
            <div className="space-y-1.5 border-t border-[#293548] pt-3">
              <p className="text-xs font-semibold text-[#94A3B8]">
                {t('reminder.recentReminders')}
              </p>
              <div className="max-h-28 space-y-1.5 overflow-y-auto">
                {recentReminders.slice(0, 3).map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[#293548] bg-[#131C31] px-2.5 py-2 text-[11px] text-[#94A3B8]"
                  >
                    <div className="flex items-center justify-between font-semibold text-[#F8FAFC]">
                      <span>{r.channel.toUpperCase()} · {r.locale.toUpperCase()}</span>
                      <span>{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
