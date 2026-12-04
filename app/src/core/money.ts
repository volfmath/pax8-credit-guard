/**
 * Strict integer-cent monetary utilities.
 * Never performs floating-point addition/subtraction on currency totals.
 */

export function parseCurrencyToCents(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;

  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return parseCurrencyToCents(raw.toFixed(4));
  }

  const trimmed = raw.trim();
  if (!trimmed) return null;

  let isNegative = false;
  let cleaned = trimmed;

  // Accounting negative notation: ($320.00) or (320.00)
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip currency codes/symbols and spaces/commas
  cleaned = cleaned.replace(/\b(USD|CAD|GBP|EUR|AUD|NZD)\b/gi, '').trim();
  cleaned = cleaned.replace(/[$£€,_\s]/g, '');

  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1);
  } else if (cleaned.endsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(0, -1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const wholeCents = Number.parseInt(wholePart, 10) * 100;
  if (!Number.isSafeInteger(wholeCents)) return null;

  const paddedFrac = (fracPart + '000').slice(0, 3);
  let fracCents = Number.parseInt(paddedFrac.slice(0, 2), 10);
  const thirdDigit = Number.parseInt(paddedFrac[2], 10);
  if (thirdDigit >= 5) {
    fracCents += 1;
  }

  const absCents = wholeCents + fracCents;
  if (absCents === 0) return 0;
  return isNegative ? -absCents : absCents;
}

export function formatCents(
  cents: number,
  currencyCode = 'USD',
  options?: { showPlus?: boolean },
): string {
  const safeCents = Math.round(cents);
  const isNeg = safeCents < 0;
  const absCents = Math.abs(safeCents);
  const whole = Math.floor(absCents / 100);
  const frac = String(absCents % 100).padStart(2, '0');

  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const symbolMap: Record<string, string> = {
    USD: '$',
    CAD: 'CA$',
    GBP: '£',
    EUR: '€',
    AUD: 'A$',
  };
  const code = (currencyCode || 'USD').toUpperCase();
  const symbol = symbolMap[code] ?? `${code} `;
  const sign = isNeg ? '-' : options?.showPlus && safeCents > 0 ? '+' : '';

  return `${sign}${symbol}${wholeFormatted}.${frac}`;
}

export function formatCurrencyBuckets(buckets: Record<string, number>): string {
  const entries = Object.entries(buckets).filter(([, amount]) => amount !== 0);
  if (entries.length === 0) return formatCents(0, 'USD');
  return entries
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([curr, amount]) => formatCents(amount, curr))
    .join(' · ');
}
