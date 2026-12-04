import { formatCents } from './money';
import type { NormalizedBillingLine, VarianceAlert, VarianceThresholds } from './types';

export const DEFAULT_VARIANCE_THRESHOLDS: VarianceThresholds = {
  minDeltaCents: 5000, // $50.00
  spikePercent: 25, // 25%
  detectUnexpectedFees: true,
  detectRevivedCharges: true,
};

const UNEXPECTED_FEE_RE =
  /\b(late\s*fee|finance\s*charge|penalty|retroactive|interest\s*charge|past\s*due\s*fee)\b/i;

function normKey(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function seriesKey(line: NormalizedBillingLine): string {
  const anchor = line.subscriptionId ? `sub:${normKey(line.subscriptionId)}` : `prod:${normKey(line.productName)}`;
  return `${normKey(line.companyName)}|${anchor}|${line.currencyCode.toUpperCase()}`;
}

export function detectVarianceAlerts(
  lines: NormalizedBillingLine[],
  thresholds: VarianceThresholds = DEFAULT_VARIANCE_THRESHOLDS,
): VarianceAlert[] {
  const alerts: VarianceAlert[] = [];
  const validLines = lines.filter((l) => l.invoiceStatus !== 'draft');

  // 1. Unexpected Late Fees / Service Charges
  if (thresholds.detectUnexpectedFees) {
    for (const line of validLines) {
      if (line.costTotalCents <= 0 || line.invoiceStatus === 'credited') continue;
      const isFeeType = line.itemType === 'service-charge';
      const matchesKeyword =
        UNEXPECTED_FEE_RE.test(line.description) || UNEXPECTED_FEE_RE.test(line.productName);

      if (isFeeType || matchesKeyword) {
        alerts.push({
          id: `fee:${line.rowFingerprint}`,
          kind: 'unexpected_fee',
          severity: 'high',
          companyName: line.companyName,
          productName: line.productName,
          subscriptionId: line.subscriptionId,
          currencyCode: line.currencyCode,
          billingMonth: line.billingMonth,
          currentLine: line,
          deltaCents: line.costTotalCents,
          reason: `Unexpected ${line.itemType === 'service-charge' ? 'service charge / fee' : 'fee/retroactive charge'} on invoice ${line.invoiceNumber}: "${line.description || line.productName}".`,
        });
      }
    }
  }

  // Group recurring/subscription positive charges by (seriesKey, billingMonth)
  const months = Array.from(new Set(validLines.map((l) => l.billingMonth))).sort();
  if (months.length < 2) {
    return alerts;
  }

  interface MonthlyBucket {
    positiveCostCents: number;
    creditCents: number; // stored as positive magnitude
    quantity: number;
    representativeLine?: NormalizedBillingLine;
    hasCreditedInvoice: boolean;
    hasRebill: boolean;
  }

  const seriesByMonth = new Map<string, Map<string, MonthlyBucket>>();

  for (const line of validLines) {
    // Skip service-charges & one-time fees from MoM recurring spike comparisons
    if (line.itemType === 'service-charge' || line.itemType === 'one-time') continue;

    const sk = seriesKey(line);
    let byMonth = seriesByMonth.get(sk);
    if (!byMonth) {
      byMonth = new Map();
      seriesByMonth.set(sk, byMonth);
    }

    let bucket = byMonth.get(line.billingMonth);
    if (!bucket) {
      bucket = {
        positiveCostCents: 0,
        creditCents: 0,
        quantity: 0,
        hasCreditedInvoice: false,
        hasRebill: false,
      };
      byMonth.set(line.billingMonth, bucket);
    }

    if (line.invoiceStatus === 'credited') {
      bucket.hasCreditedInvoice = true;
      continue;
    }

    if (line.costTotalCents > 0) {
      bucket.positiveCostCents += line.costTotalCents;
      bucket.quantity += line.quantity;
      if (/\brebill\b/i.test(line.description)) {
        bucket.hasRebill = true;
      }
      if (
        !bucket.representativeLine ||
        line.costTotalCents > bucket.representativeLine.costTotalCents
      ) {
        bucket.representativeLine = line;
      }
    } else if (line.costTotalCents < 0) {
      bucket.creditCents += Math.abs(line.costTotalCents);
    }
  }

  // Compare consecutive months
  for (const [sk, byMonth] of seriesByMonth.entries()) {
    for (let i = 1; i < months.length; i++) {
      const prevMonth = months[i - 1];
      const currMonth = months[i];
      const prev = byMonth.get(prevMonth);
      const curr = byMonth.get(currMonth);
      if (!prev || !curr || !curr.representativeLine) continue;

      // 2. MoM Cost Spike (without proportional seat/quantity increase)
      if (prev.positiveCostCents > 0 && curr.positiveCostCents > prev.positiveCostCents && prev.representativeLine) {
        const deltaCents = curr.positiveCostCents - prev.positiveCostCents;
        const pctThresholdCents = Math.round(
          (prev.positiveCostCents * thresholds.spikePercent) / 100,
        );
        const minThreshold = Math.max(thresholds.minDeltaCents, pctThresholdCents);

        if (deltaCents >= minThreshold) {
          const costRatio = curr.positiveCostCents / prev.positiveCostCents;
          const qtyRatio = prev.quantity > 0 ? curr.quantity / prev.quantity : 1;
          const qtyDidNotGrowProportionally =
            curr.quantity <= prev.quantity || qtyRatio < costRatio - 0.05;

          if (qtyDidNotGrowProportionally) {
            const deltaPercent = Math.round((deltaCents / prev.positiveCostCents) * 1000) / 10;
            alerts.push({
              id: `spike:${sk}:${currMonth}`,
              kind: 'mom_spike',
              severity: deltaPercent >= 35 || deltaCents >= 15000 ? 'high' : 'medium',
              companyName: curr.representativeLine.companyName,
              productName: curr.representativeLine.productName,
              subscriptionId: curr.representativeLine.subscriptionId,
              currencyCode: curr.representativeLine.currencyCode,
              billingMonth: currMonth,
              currentLine: curr.representativeLine,
              previousLine: prev.representativeLine,
              deltaCents,
              deltaPercent,
              reason: `MoM cost jumped +${deltaPercent.toFixed(1)}% (+${formatCents(deltaCents, curr.representativeLine.currencyCode)}) from ${prevMonth} (${formatCents(prev.positiveCostCents, curr.representativeLine.currencyCode)}, qty ${prev.quantity}) to ${currMonth} (${formatCents(curr.positiveCostCents, curr.representativeLine.currencyCode)}, qty ${curr.quantity}) without proportional seat growth.`,
            });
          }
        }
      }

      // 3. Revived Charge (previously zeroed/credited out in prevMonth without rebill, billed positively again in currMonth)
      if (thresholds.detectRevivedCharges) {
        const wasFullyCreditedOut =
          prev.creditCents > 0 &&
          prev.positiveCostCents <= prev.creditCents &&
          !prev.hasRebill;

        if (wasFullyCreditedOut && curr.positiveCostCents > 0) {
          alerts.push({
            id: `revived:${sk}:${currMonth}`,
            kind: 'revived_charge',
            severity: 'high',
            companyName: curr.representativeLine.companyName,
            productName: curr.representativeLine.productName,
            subscriptionId: curr.representativeLine.subscriptionId,
            currencyCode: curr.representativeLine.currencyCode,
            billingMonth: currMonth,
            currentLine: curr.representativeLine,
            deltaCents: curr.positiveCostCents,
            reason: `Subscription/product had net credit in ${prevMonth} (-${formatCents(prev.creditCents, curr.representativeLine.currencyCode)}) with no rebill, then billed ${formatCents(curr.positiveCostCents, curr.representativeLine.currencyCode)} again in ${currMonth} (Invoice ${curr.representativeLine.invoiceNumber}).`,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => b.deltaCents - a.deltaCents);
}
