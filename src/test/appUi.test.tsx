import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { db } from '@/db/database';
import { createCustomer, recordCreditSale } from '@/db/repository';
import { changeAppLanguage } from '@/i18n';
import { clearBiometricCredential } from '@/lib/biometrics';
import { clearStoredPin, setStoredPin } from '@/lib/pin';
import { useAppStore } from '@/store/appStore';

function enterSixDigitPin(pin: string) {
  for (let i = 0; i < 6; i += 1) {
    const input = screen.getByLabelText(`PIN digit ${i + 1}`);
    fireEvent.change(input, { target: { value: pin.charAt(i) } });
  }
}

describe('App UI offline-first flow, intro 6-digit PIN gate, fingerprint unlock, and i18n rendering', () => {
  beforeEach(async () => {
    changeAppLanguage('en');
    clearStoredPin();
    clearBiometricCredential();
    useAppStore.getState().lockApp();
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

  it('shows intro with Next, enforces 6-digit PIN, renders Dexie receivables, resets PIN in Settings, and switches languages', async () => {
    const customer = await createCustomer(db, { name: 'Kaveri Mart', phone: '9876543210' });
    await recordCreditSale(db, {
      customerId: customer.id,
      manualAmountPaise: 25050,
      note: 'Sugar & Oil',
    });

    render(<App />);

    // 1. Intro page appears first with "Next" button
    expect(screen.getByText('Next')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Next'));

    // 2. Set initial 6-digit PIN
    await waitFor(() => {
      expect(screen.getByText('Set your 6-digit PIN')).toBeInTheDocument();
    });
    enterSixDigitPin('123456');
    fireEvent.click(screen.getByText('Set PIN & Continue'));

    // 3. Loading screen with uploaded KhataStock icon appears before main page
    await waitFor(() => {
      expect(screen.getByText('Opening your shop ledger...')).toBeInTheDocument();
    });
    expect(screen.getByRole('img', { name: 'KhataStock' })).toHaveAttribute(
      'src',
      '/icons/khatastock-logo.png',
    );

    // 4. Main page renders live computed receivables from Dexie
    await waitFor(
      () => {
        expect(screen.getAllByText('Kaveri Mart').length).toBeGreaterThan(0);
      },
      { timeout: 2500 },
    );
    expect(screen.getAllByText('₹250.50').length).toBeGreaterThan(0);

    // 4. Navigate to Settings and reset the 6-digit PIN
    fireEvent.click(screen.getByText('Settings'));
    await waitFor(() => {
      expect(screen.getByLabelText('New 6-Digit PIN')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText('New 6-Digit PIN'), { target: { value: '654321' } });
    fireEvent.click(screen.getByText('Reset 6-Digit PIN'));
    await waitFor(() => {
      expect(screen.getByText('6-digit PIN updated.')).toBeInTheDocument();
    });

    // 5. Switch language to Kannada and Hindi
    fireEvent.click(screen.getByText('ಕನ್ನಡ'));
    await waitFor(() => {
      expect(screen.getByText('ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ಸಿಂಕ್')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('हिन्दी'));
    await waitFor(() => {
      expect(screen.getByText('सेटिंग्स और सिंक')).toBeInTheDocument();
    });

    // 6. Lock app, go through Intro -> Next, verify old PIN fails and new PIN unlocks
    fireEvent.click(screen.getByText('ऐप लॉक करें और परिचय देखें'));
    await waitFor(() => {
      expect(screen.getByText('आगे बढ़ें')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('आगे बढ़ें'));

    enterSixDigitPin('123456');
    fireEvent.click(screen.getByText('बही-खाता खोलें'));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    enterSixDigitPin('654321');
    fireEvent.click(screen.getByText('बही-खाता खोलें'));
    await waitFor(
      () => {
        expect(screen.getAllByText('Kaveri Mart').length).toBeGreaterThan(0);
      },
      { timeout: 2500 },
    );
  });

  it('enables fingerprint unlock in Settings and unlocks from Intro via WebAuthn', async () => {
    setStoredPin('112233');
    useAppStore.getState().unlockApp();

    const originalSecureContext = window.isSecureContext;
    const originalPublicKeyCredential = window.PublicKeyCredential;
    const originalCredentials = navigator.credentials;

    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(window, 'PublicKeyCredential', {
      value: {
        isUserVerifyingPlatformAuthenticatorAvailable: vi.fn().mockResolvedValue(true),
      },
      configurable: true,
    });
    Object.defineProperty(navigator, 'credentials', {
      value: {
        create: vi.fn().mockResolvedValue({ rawId: new Uint8Array([1, 2, 3, 4]).buffer }),
        get: vi.fn().mockResolvedValue({ id: 'cred-1' }),
      },
      configurable: true,
    });

    try {
      render(<App />);

      fireEvent.click(screen.getByText('Settings'));
      await waitFor(() => {
        expect(screen.getByText('Enable Fingerprint Unlock')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Enable Fingerprint Unlock'));
      await waitFor(() => {
        expect(screen.getByText('Fingerprint unlock enabled.')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Lock App & Show Intro'));
      await waitFor(() => {
        expect(screen.getByText('Next')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Next'));

      await waitFor(() => {
        expect(screen.getByText('Unlock with Fingerprint')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Unlock with Fingerprint'));

      await waitFor(
        () => {
          expect(screen.getByText('Net Receivable')).toBeInTheDocument();
        },
        { timeout: 2500 },
      );

      // Navigate across tabs and verify Back returns through history
      fireEvent.click(screen.getByText('Customers'));
      await waitFor(() => {
        expect(screen.getByText('All (0)')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Back'));
      await waitFor(() => {
        expect(screen.getByText('Net Receivable')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Stock'));
      await waitFor(() => {
        expect(screen.getByText('All Items (0)')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Back'));
      await waitFor(() => {
        expect(screen.getByText('Net Receivable')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('History'));
      await waitFor(() => {
        expect(screen.getByText('Transaction History')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Back'));
      await waitFor(() => {
        expect(screen.getByText('Net Receivable')).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(window, 'isSecureContext', {
        value: originalSecureContext,
        configurable: true,
      });
      Object.defineProperty(window, 'PublicKeyCredential', {
        value: originalPublicKeyCredential,
        configurable: true,
      });
      Object.defineProperty(navigator, 'credentials', {
        value: originalCredentials,
        configurable: true,
      });
    }
  });

  it('registers a new product from manual barcode scan, adds and reduces stock offline, and displays low-stock alert', async () => {
    setStoredPin('112233');
    useAppStore.getState().unlockApp();

    render(<App />);

    fireEvent.click(screen.getByText('Stock'));
    await waitFor(() => {
      expect(screen.getAllByText('Scan Barcode').length).toBeGreaterThan(0);
    });

    const scanButtons = screen.getAllByText('Scan Barcode');
    fireEvent.click(scanButtons[0]!);
    await waitFor(() => {
      expect(screen.getByText('Barcode Scanner')).toBeInTheDocument();
    });

    // Lookup unregistered EAN-13 barcode manually
    fireEvent.change(screen.getByLabelText('Manual Barcode Entry'), {
      target: { value: '8901030895524' },
    });
    fireEvent.click(screen.getByText('Find'));

    await waitFor(() => {
      expect(screen.getByText('Product Not Found')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Add Product with Barcode'));
    await waitFor(() => {
      expect(screen.getByLabelText('Product Name')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Product Name'), {
      target: { value: 'Parle-G Gold' },
    });
    fireEvent.change(screen.getByLabelText('Purchase Price (₹)'), {
      target: { value: '8' },
    });
    fireEvent.change(screen.getByLabelText('Selling Price (₹)'), {
      target: { value: '10' },
    });
    fireEvent.change(screen.getByLabelText('Min Stock Level'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText('Available Opening Stock'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => {
      expect(screen.getByText('Parle-G Gold')).toBeInTheDocument();
    });
    expect(screen.getByText('EAN-13')).toBeInTheDocument();

    // Add 3 pcs -> 8 pcs
    fireEvent.change(screen.getByLabelText('Quantity (pcs)'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Add Stock'));
    await waitFor(() => {
      expect(screen.getByText('Added 3 pcs to Parle-G Gold.')).toBeInTheDocument();
    });

    // Reduce 4 pcs -> 4 pcs (triggers Low Stock <= 5 pcs)
    fireEvent.change(screen.getByLabelText('Quantity (pcs)'), { target: { value: '4' } });
    fireEvent.click(screen.getByText('Sell Product'));
    await waitFor(() => {
      expect(screen.getByText(/Reduced 4 pcs from Parle-G Gold\./)).toBeInTheDocument();
    });
    expect(screen.getByText(/Low Stock \(4 \/ 5 pcs\)/)).toBeInTheDocument();

    // Hidden pre-fed barcode 8902335014672 is not shown until scanned, then shows Bourbon Biscuits
    expect(screen.queryByText('Bourbon Biscuits')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Manual Barcode Entry'), {
      target: { value: '8902335014672' },
    });
    fireEvent.click(screen.getByText('Find'));
    await waitFor(() => {
      expect(screen.getByText('Bourbon Biscuits')).toBeInTheDocument();
      expect(screen.getByText('50 pcs')).toBeInTheDocument();
      expect(screen.getByText('₹20.00')).toBeInTheDocument();
    });
  });
});
