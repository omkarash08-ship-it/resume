import { describe, expect, it } from 'vitest';
import en from '@/i18n/locales/en.json';
import hi from '@/i18n/locales/hi.json';
import kn from '@/i18n/locales/kn.json';
import '@/i18n';
import { buildPaymentReminderMessage } from '@/lib/reminders';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('i18n completeness and localized reminders', () => {
  it('ensures English, Hindi, and Kannada locale files contain identical translation keys', () => {
    const enKeys = flattenKeys(en);
    const hiKeys = flattenKeys(hi);
    const knKeys = flattenKeys(kn);

    expect(hiKeys).toEqual(enKeys);
    expect(knKeys).toEqual(enKeys);
  });

  it('generates localized payment reminders with formatted paise balance and UPI ID', () => {
    const enMsg = buildPaymentReminderMessage({
      customerName: 'Ramesh',
      balancePaise: 125050,
      shopName: 'Sri Lakshmi Traders',
      upiId: 'lakshmi@upi',
      locale: 'en',
    });
    expect(enMsg).toContain('Ramesh');
    expect(enMsg).toContain('₹1,250.50');
    expect(enMsg).toContain('lakshmi@upi');

    const hiMsg = buildPaymentReminderMessage({
      customerName: 'रमेश',
      balancePaise: 50000,
      shopName: 'लक्ष्मी स्टोर्स',
      locale: 'hi',
    });
    expect(hiMsg).toContain('₹500.00');
    expect(hiMsg).toContain('नमस्ते');

    const knMsg = buildPaymentReminderMessage({
      customerName: 'ರಮೇಶ್',
      balancePaise: 50000,
      shopName: 'ಲಕ್ಷ್ಮಿ ಟ್ರೇಡರ್ಸ್',
      locale: 'kn',
    });
    expect(knMsg).toContain('₹500.00');
    expect(knMsg).toContain('ನಮಸ್ಕಾರ');
  });
});
