import { describe, expect, it } from 'vitest';
import {
  formatPaiseToINR,
  multiplyPaiseByMilliQuantity,
  paiseToInputString,
  parseRupeesToPaise,
} from '@/lib/money';
import { formatMilliQuantity, parseQuantityToMilli } from '@/lib/quantity';

describe('integer paise money helpers', () => {
  it('parses decimal rupee strings into exact integer paise without float drift', () => {
    expect(parseRupeesToPaise('19.99')).toBe(1999);
    expect(parseRupeesToPaise('0.01')).toBe(1);
    expect(parseRupeesToPaise('1,250.5')).toBe(125050);
    expect(parseRupeesToPaise('₹ 500')).toBe(50000);
    expect(parseRupeesToPaise('100.00')).toBe(10000);
    expect(parseRupeesToPaise('')).toBeNull();
    expect(parseRupeesToPaise('12.345')).toBeNull();
    expect(parseRupeesToPaise('-10')).toBeNull();
  });

  it('formats integer paise with Indian digit grouping', () => {
    expect(formatPaiseToINR(12345678, { alwaysShowPaise: true })).toBe('₹1,23,456.78');
    expect(formatPaiseToINR(50000)).toBe('₹500');
    expect(formatPaiseToINR(50000, { alwaysShowPaise: true })).toBe('₹500.00');
    expect(formatPaiseToINR(-1999, { alwaysShowPaise: true })).toBe('-₹19.99');
    expect(paiseToInputString(12550)).toBe('125.50');
  });

  it('multiplies unit price paise by milli-quantity accurately via BigInt', () => {
    // 19.99 * 1.5 = 29.985 -> 2999 paise
    expect(multiplyPaiseByMilliQuantity(1999, 1500)).toBe(2999);
    // 45.50 * 2.5 = 113.75 -> 11375 paise
    expect(multiplyPaiseByMilliQuantity(4550, 2500)).toBe(11375);
  });
});

describe('integer milli-unit stock quantity helpers', () => {
  it('parses and formats fractional quantities cleanly', () => {
    expect(parseQuantityToMilli('2.5')).toBe(2500);
    expect(parseQuantityToMilli('0.125')).toBe(125);
    expect(parseQuantityToMilli('10')).toBe(10000);
    expect(parseQuantityToMilli('1.2345')).toBeNull();

    expect(formatMilliQuantity(2500)).toBe('2.5');
    expect(formatMilliQuantity(-2500, true)).toBe('-2.5');
    expect(formatMilliQuantity(10000, true)).toBe('+10');
  });
});
