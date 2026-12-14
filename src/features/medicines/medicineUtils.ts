export type StockStatus = 'out_of_stock' | 'low_stock' | 'in_stock';
export type ExpiryStatus = 'none' | 'expired' | 'expiring_soon' | 'valid';

export const LOW_STOCK_THRESHOLD = 5;
export const EXPIRING_SOON_DAYS = 30;

export function getStockStatus(currentStock: number): StockStatus {
  if (currentStock <= 0) return 'out_of_stock';
  if (currentStock <= LOW_STOCK_THRESHOLD) return 'low_stock';
  return 'in_stock';
}

export function getExpiryStatus(
  expiryDate: string | null,
  referenceDate: Date = new Date()
): ExpiryStatus {
  if (!expiryDate) return 'none';

  const parsed = new Date(`${expiryDate}T23:59:59Z`);
  if (Number.isNaN(parsed.getTime())) return 'none';

  const refTime = referenceDate.getTime();
  if (parsed.getTime() < refTime) {
    return 'expired';
  }

  const daysUntilExpiry = (parsed.getTime() - refTime) / (1000 * 60 * 60 * 24);
  if (daysUntilExpiry <= EXPIRING_SOON_DAYS) {
    return 'expiring_soon';
  }

  return 'valid';
}

/**
 * Conservatively estimates daily tablet usage from standard dosage phrasing.
 * Returns null if the frequency cannot be inferred reliably.
 */
export function estimateDailyTabletsFromDosage(
  dosageInstructions: string | null | undefined
): number | null {
  if (!dosageInstructions) return null;
  const text = dosageInstructions.toLowerCase();

  const perDoseMatch = text.match(/\b(\d+)\s*(?:tablet|tablets|tab|tabs|capsule|capsules|cap)\b/);
  const tabletsPerDose = perDoseMatch ? Math.min(10, Math.max(1, Number(perDoseMatch[1]))) : 1;

  if (/\b(once\s+daily|once\s+a\s+day|od|every\s+morning|at\s+bedtime|1-0-0|0-0-1)\b/.test(text)) {
    return tabletsPerDose;
  }
  if (/\b(twice\s+daily|twice\s+a\s+day|bd|bid|two\s+times\s+daily|1-0-1)\b/.test(text)) {
    return tabletsPerDose * 2;
  }
  if (/\b(thrice\s+daily|three\s+times\s+daily|tid|1-1-1)\b/.test(text)) {
    return tabletsPerDose * 3;
  }
  if (/\b(four\s+times\s+daily|qid)\b/.test(text)) {
    return tabletsPerDose * 4;
  }

  return null;
}

export function estimateRemainingSupplyDays(
  currentStock: number,
  dailyTablets: number | null
): number | null {
  if (currentStock <= 0) return 0;
  if (!dailyTablets || dailyTablets <= 0) return null;
  return Math.floor(currentStock / dailyTablets);
}
