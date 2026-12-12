import i18n from '@/i18n';
import type { SupportedLocale } from '@/db/schemas';
import { formatPaiseToINR } from './money';

export interface BuildReminderParams {
  customerName: string;
  balancePaise: number;
  shopName: string;
  upiId?: string;
  locale: SupportedLocale;
}

export function buildPaymentReminderMessage({
  customerName,
  balancePaise,
  shopName,
  upiId,
  locale,
}: BuildReminderParams): string {
  const t = i18n.getFixedT(locale);
  const amount = formatPaiseToINR(Math.max(0, balancePaise), { alwaysShowPaise: true });
  const resolvedShop = shopName.trim() || t('app.name');

  const lines = [
    t('reminder.template.greeting', { customerName }),
    t('reminder.template.body', { amount, shopName: resolvedShop }),
  ];

  if (upiId && upiId.trim().length > 0) {
    lines.push(t('reminder.template.upi', { upiId: upiId.trim() }));
  }

  lines.push(t('reminder.template.closing', { shopName: resolvedShop }));
  return lines.join('\n');
}

export function sanitizeIndianPhoneForWhatsApp(rawPhone: string): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function buildWhatsAppReminderUrl(phone: string, message: string): string {
  const normalized = sanitizeIndianPhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
