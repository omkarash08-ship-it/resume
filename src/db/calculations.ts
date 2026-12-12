import type { LedgerEntry, StockMovement } from './schemas';

export interface CustomerLedgerSummary {
  balancePaise: number;
  totalDebitPaise: number;
  totalCreditPaise: number;
  totalCreditSalesPaise: number;
  totalPaymentsPaise: number;
  reversedEntryIds: Set<string>;
}

/**
 * Pure append-only ledger balance calculation.
 * Never reads or persists a stored balance field; derives everything from entries.
 * Positive balancePaise = customer owes merchant.
 * Negative balancePaise = merchant holds advance credit from customer.
 */
export function calculateCustomerLedgerSummary(
  entries: readonly LedgerEntry[],
): CustomerLedgerSummary {
  let totalDebitPaise = 0;
  let totalCreditPaise = 0;
  let totalCreditSalesPaise = 0;
  let totalPaymentsPaise = 0;
  const reversedEntryIds = new Set<string>();

  for (const entry of entries) {
    if (entry.deleted_at !== null) continue;

    if (entry.reverses_entry_id) {
      reversedEntryIds.add(entry.reverses_entry_id);
    }

    if (entry.direction === 'debit') {
      totalDebitPaise += entry.amount_paise;
    } else {
      totalCreditPaise += entry.amount_paise;
    }

    if (entry.entry_type === 'credit_sale') {
      totalCreditSalesPaise += entry.amount_paise;
    } else if (entry.entry_type === 'payment') {
      totalPaymentsPaise += entry.amount_paise;
    }
  }

  return {
    balancePaise: totalDebitPaise - totalCreditPaise,
    totalDebitPaise,
    totalCreditPaise,
    totalCreditSalesPaise,
    totalPaymentsPaise,
    reversedEntryIds,
  };
}

/**
 * Computes net balance in integer paise per customer_id from all ledger entries.
 */
export function calculateCustomerBalancesMap(
  entries: readonly LedgerEntry[],
): Map<string, number> {
  const balances = new Map<string, number>();

  for (const entry of entries) {
    if (entry.deleted_at !== null) continue;
    const prev = balances.get(entry.customer_id) ?? 0;
    const delta = entry.direction === 'debit' ? entry.amount_paise : -entry.amount_paise;
    balances.set(entry.customer_id, prev + delta);
  }

  return balances;
}

/**
 * Computes reversed entry IDs across a set of ledger entries.
 */
export function getReversedEntryIdSet(entries: readonly LedgerEntry[]): Set<string> {
  const set = new Set<string>();
  for (const entry of entries) {
    if (entry.deleted_at === null && entry.reverses_entry_id) {
      set.add(entry.reverses_entry_id);
    }
  }
  return set;
}

/**
 * Computes current stock in integer milli-units for a single product from movements.
 */
export function calculateProductStockMilli(
  movements: readonly StockMovement[],
): number {
  let total = 0;
  for (const m of movements) {
    if (m.deleted_at !== null) continue;
    total += m.quantity_delta_milli;
  }
  return total;
}

/**
 * Computes current stock in integer milli-units per product_id.
 */
export function calculateProductStockMap(
  movements: readonly StockMovement[],
): Map<string, number> {
  const stockMap = new Map<string, number>();
  for (const m of movements) {
    if (m.deleted_at !== null) continue;
    const prev = stockMap.get(m.product_id) ?? 0;
    stockMap.set(m.product_id, prev + m.quantity_delta_milli);
  }
  return stockMap;
}
