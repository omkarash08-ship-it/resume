import QRCode from 'qrcode';

export interface InvoiceQrPayloadInput {
  upiId?: string;
  shopName?: string;
  amountPaise: number;
  invoiceNumber: string;
  txnRef: string;
}

export function buildPaymentQrPayload(input: InvoiceQrPayloadInput): {
  payload: string;
  isUpiUri: boolean;
} {
  const amountDecimal = (input.amountPaise / 100).toFixed(2);
  const upiId = input.upiId?.trim() ?? '';
  const shopName = input.shopName?.trim() || 'KhataStock Merchant';

  if (upiId) {
    const params = new URLSearchParams({
      pa: upiId,
      pn: shopName,
      tr: input.txnRef,
      tn: `Invoice ${input.invoiceNumber}`,
      am: amountDecimal,
      cu: 'INR',
    });
    return {
      payload: `upi://pay?${params.toString()}`,
      isUpiUri: true,
    };
  }

  const offlinePayload = JSON.stringify({
    app: 'KhataStock',
    invoiceNumber: input.invoiceNumber,
    txnRef: input.txnRef,
    amountINR: amountDecimal,
    merchant: shopName,
  });
  return {
    payload: offlinePayload,
    isUpiUri: false,
  };
}

export async function generateQrCodeDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#181C1C',
      light: '#FFFFFF',
    },
  });
}

export function dataUrlToPngFile(dataUrl: string, fileName: string): File | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const base64 = dataUrl.slice(commaIdx + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: 'image/png' });
}
