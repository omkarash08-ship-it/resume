const RUPEE_FORMATTER = new Intl.NumberFormat('en-IN');

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a safe integer (received ${String(value)})`);
  }
}

/**
 * Parses a decimal Rupee string (e.g. "1,250.50" or "19.99") directly into
 * integer paise using string splitting — never floating-point multiplication.
 */
export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.trim().replace(/[₹,\s]/g, '');
  if (!cleaned) return null;

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;

  const rupeesPart = match[1] ?? '0';
  const paisePart = (match[2] ?? '').padEnd(2, '0');

  const rupees = Number(rupeesPart);
  const paise = Number(paisePart);
  const total = rupees * 100 + paise;

  if (!Number.isSafeInteger(total)) return null;
  return total;
}

export interface FormatPaiseOptions {
  showSymbol?: boolean;
  alwaysShowPaise?: boolean;
  showPlusSign?: boolean;
}

/**
 * Formats integer paise to INR string using integer division/modulo only.
 */
export function formatPaiseToINR(
  paise: number,
  options: FormatPaiseOptions = {},
): string {
  assertSafeInteger(paise, 'paise');
  const {
    showSymbol = true,
    alwaysShowPaise = false,
    showPlusSign = false,
  } = options;

  const isNegative = paise < 0;
  const absPaise = Math.abs(paise);
  const wholeRupees = Math.trunc(absPaise / 100);
  const remPaise = absPaise % 100;

  const groupedRupees = RUPEE_FORMATTER.format(wholeRupees);
  const paiseSuffix =
    alwaysShowPaise || remPaise > 0
      ? `.${String(remPaise).padStart(2, '0')}`
      : '';

  const symbol = showSymbol ? '₹' : '';
  const sign = isNegative ? '-' : showPlusSign && paise > 0 ? '+' : '';

  return `${sign}${symbol}${groupedRupees}${paiseSuffix}`;
}

/**
 * Converts integer paise to an input string suitable for editing fields (e.g. 12550 -> "125.50").
 */
export function paiseToInputString(paise: number): string {
  assertSafeInteger(paise, 'paise');
  const absPaise = Math.abs(paise);
  const whole = Math.trunc(absPaise / 100);
  const rem = absPaise % 100;
  const prefix = paise < 0 ? '-' : '';
  return rem === 0 ? `${prefix}${whole}` : `${prefix}${whole}.${String(rem).padStart(2, '0')}`;
}

/**
 * Computes line total in integer paise from integer unit_price_paise and integer quantity_milli
 * (where 1000 milli-units = 1 unit) using BigInt half-up rounding to avoid float drift.
 */
export function multiplyPaiseByMilliQuantity(
  unitPricePaise: number,
  quantityMilli: number,
): number {
  assertSafeInteger(unitPricePaise, 'unitPricePaise');
  assertSafeInteger(quantityMilli, 'quantityMilli');
  if (unitPricePaise < 0 || quantityMilli < 0) {
    throw new Error('unitPricePaise and quantityMilli must be non-negative');
  }

  const product = BigInt(unitPricePaise) * BigInt(quantityMilli);
  const rounded = (product + 500n) / 1000n;
  const num = Number(rounded);
  assertSafeInteger(num, 'lineTotalPaise');
  return num;
}
