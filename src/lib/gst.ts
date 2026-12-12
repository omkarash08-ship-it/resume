import { multiplyPaiseByMilliQuantity } from './money';

export const GST_RATES = [0, 5, 12, 18, 28] as const;
export type GstRate = (typeof GST_RATES)[number];

export interface GstLineInput {
  unitPricePaise: number;
  quantityMilli: number;
  gstRate: GstRate;
  priceIncludesGst: boolean;
}

export interface GstLineBreakdown {
  mrpPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalGstPaise: number;
  lineTotalPaise: number;
}

export interface GstInvoiceTotals {
  totalMrpPaise: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  totalGstPaise: number;
  finalAmountPaise: number;
}

export function isSupportedGstRate(rate: number): rate is GstRate {
  return rate === 0 || rate === 5 || rate === 12 || rate === 18 || rate === 28;
}

/**
 * Pure integer-paise GST calculation.
 * - Inclusive pricing extracts GST from MRP so GST is never added twice.
 * - Exclusive pricing adds GST on top of the base taxable amount.
 * - CGST + SGST always sum exactly to totalGstPaise without rounding drift.
 */
export function calculateGstLine(input: GstLineInput): GstLineBreakdown {
  const mrpPaise = multiplyPaiseByMilliQuantity(input.unitPricePaise, input.quantityMilli);
  const rate = input.gstRate;

  if (rate === 0) {
    return {
      mrpPaise,
      taxablePaise: mrpPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      totalGstPaise: 0,
      lineTotalPaise: mrpPaise,
    };
  }

  let taxablePaise: number;
  let totalGstPaise: number;
  let lineTotalPaise: number;

  if (input.priceIncludesGst) {
    taxablePaise = Math.round((mrpPaise * 100) / (100 + rate));
    totalGstPaise = mrpPaise - taxablePaise;
    lineTotalPaise = mrpPaise;
  } else {
    taxablePaise = mrpPaise;
    totalGstPaise = Math.round((taxablePaise * rate) / 100);
    lineTotalPaise = taxablePaise + totalGstPaise;
  }

  const cgstPaise = Math.floor(totalGstPaise / 2);
  const sgstPaise = totalGstPaise - cgstPaise;

  return {
    mrpPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    totalGstPaise,
    lineTotalPaise,
  };
}

export function calculateGstInvoiceTotals(
  lines: readonly GstLineBreakdown[],
): GstInvoiceTotals {
  let totalMrpPaise = 0;
  let taxableAmountPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let totalGstPaise = 0;
  let finalAmountPaise = 0;

  for (const line of lines) {
    totalMrpPaise += line.mrpPaise;
    taxableAmountPaise += line.taxablePaise;
    cgstPaise += line.cgstPaise;
    sgstPaise += line.sgstPaise;
    totalGstPaise += line.totalGstPaise;
    finalAmountPaise += line.lineTotalPaise;
  }

  return {
    totalMrpPaise,
    taxableAmountPaise,
    cgstPaise,
    sgstPaise,
    totalGstPaise,
    finalAmountPaise,
  };
}
