import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/App';
import { db } from '@/db/database';
import { createCustomer, recordCreditSale } from '@/db/repository';
import { changeAppLanguage } from '@/i18n';

describe('App UI offline-first flow and i18n rendering', () => {
  beforeEach(async () => {
    changeAppLanguage('en');
    await Promise.all([
      db.customers.clear(),
      db.products.clear(),
      db.ledger_entries.clear(),
      db.sale_items.clear(),
      db.stock_movements.clear(),
      db.payment_reminders.clear(),
      db.merchant_settings.clear(),
      db.sync_outbox.clear(),
      db.sync_state.clear(),
    ]);
  });

  it('renders live computed receivables from Dexie and switches languages cleanly', async () => {
    const customer = await createCustomer(db, { name: 'Kaveri Mart', phone: '9876543210' });
    await recordCreditSale(db, {
      customerId: customer.id,
      manualAmountPaise: 25050,
      note: 'Sugar & Oil',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText('Kaveri Mart').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('₹250.50').length).toBeGreaterThan(0);

    // Navigate to Settings and switch language to Kannada
    fireEvent.click(screen.getByText('Settings'));
    await waitFor(() => {
      expect(screen.getByText('ಕನ್ನಡ')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('ಕನ್ನಡ'));

    await waitFor(() => {
      expect(screen.getByText('ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಸಿಂಕ್')).toBeInTheDocument();
    });

    // Switch to Hindi
    fireEvent.click(screen.getByText('हिन्दी'));
    await waitFor(() => {
      expect(screen.getByText('सेटिंग्स और सिंक')).toBeInTheDocument();
    });
  });
});
