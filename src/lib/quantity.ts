const INT_FORMATTER = new Intl.NumberFormat('en-IN');

/**
 * Parses a decimal quantity string (up to 3 decimal places) into integer milli-units
 * (1 unit = 1000 milli-units) without floating-point arithmetic.
 */
export function parseQuantityToMilli(raw: string): number | null {
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned) return null;

  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(cleaned);
  if (!match) return null;

  const wholePart = match[1] ?? '0';
  const fracPart = (match[2] ?? '').padEnd(3, '0');

  const total = Number(wholePart) * 1000 + Number(fracPart);
  if (!Number.isSafeInteger(total)) return null;
  return total;
}

/**
 * Formats integer milli-units back to a clean decimal string (e.g. 1500 -> "1.5", 2000 -> "2").
 */
export function formatMilliQuantity(milli: number, showPlusSign = false): string {
  if (!Number.isSafeInteger(milli)) {
    throw new Error(`milli quantity must be a safe integer (received ${String(milli)})`);
  }

  const isNegative = milli < 0;
  const abs = Math.abs(milli);
  const whole = Math.trunc(abs / 1000);
  const rem = abs % 1000;

  const wholeStr = INT_FORMATTER.format(whole);
  const fracStr = rem === 0 ? '' : `.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
  const sign = isNegative ? '-' : showPlusSign && milli > 0 ? '+' : '';

  return `${sign}${wholeStr}${fracStr}`;
}

export function milliToInputString(milli: number): string {
  if (!Number.isSafeInteger(milli)) return '0';
  const abs = Math.abs(milli);
  const whole = Math.trunc(abs / 1000);
  const rem = abs % 1000;
  const prefix = milli < 0 ? '-' : '';
  return rem === 0 ? `${prefix}${whole}` : `${prefix}${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
}
