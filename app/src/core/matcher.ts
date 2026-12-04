import { formatCents } from './money';
import type {
  AuditReport,
  AuditSummary,
  CandidateCreditLine,
  CreditAuditCase,
  CreditPromise,
  ManualResolution,
  MatchRule,
  NormalizedBillingLine,
  ReviewReason,
  VarianceAlert,
  VarianceThresholds,
} from './types';
import { DEFAULT_VARIANCE_THRESHOLDS, detectVarianceAlerts } from './variance';

export function normText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function monthToIndex(month: string): number {
  const [yStr, mStr] = month.split('-');
  const y = Number.parseInt(yStr ?? '0', 10);
  const m = Number.parseInt(mStr ?? '1', 10);
  return y * 12 + (m - 1);
}

export function monthDiff(fromMonth: string, toMonth: string): number {
  return monthToIndex(toMonth) - monthToIndex(fromMonth);
}

export function addMonths(month: string, delta: number): string {
  const idx = monthToIndex(month) + delta;
  const year = Math.floor(idx / 12);
  const m = (idx % 12 + 12) % 12;
  return `${String(year).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}`;
}

export function productMatchesKeyword(
  productName: string,
  description: string,
  keyword: string,
): boolean {
  const k = normText(keyword);
  if (!k) return true;
  const haystack = `${normText(productName)} ${normText(description)}`;
  if (haystack.includes(k)) return true;

  const tokens = k.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  if (tokens.length === 0) return false;
  return tokens.every((token) => haystack.includes(token));
}

export function isCreditCandidateLine(line: NormalizedBillingLine): boolean {
  return line.costTotalCents < 0 && line.invoiceStatus !== 'draft';
}

interface InternalTarget {
  id: string;
  source: 'promise' | 'credited_invoice';
  companyName: string;
  productLabel: string;
  productKeyword: string;
  currencyCode: string;
  targetAmountCents: number;
  expectedMonth: string;
  earliestValidDate: string;
  ticketNumber?: string;
  originalInvoiceNumber?: string;
  subscriptionId?: string;
  recurrenceGuard: boolean;
  promiseId?: string;
  note?: string;
  originalLines: NormalizedBillingLine[];
}

interface ProposedMatch {
  line: NormalizedBillingLine;
  rule: MatchRule;
}

/**
 * Find a subset of 2..4 candidate credit lines whose absolute amounts sum exactly to targetAmountCents.
 * Strictly for recommending split credits to a human reviewer — never auto-confirmed.
 */
function findSplitCombination(
  candidates: NormalizedBillingLine[],
  targetAmountCents: number,
): NormalizedBillingLine[] | undefined {
  const pool = candidates
    .filter((c) => Math.abs(c.costTotalCents) > 0 && Math.abs(c.costTotalCents) < targetAmountCents)
    .slice(0, 14);

  if (pool.length < 2) return undefined;

  const chosen: NormalizedBillingLine[] = [];
  let found: NormalizedBillingLine[] | undefined;

  function dfs(startIdx: number, remaining: number, maxPick: number): void {
    if (found) return;
    if (remaining === 0 && chosen.length >= 2) {
      found = [...chosen];
      return;
    }
    if (remaining <= 0 || chosen.length >= maxPick) return;

    for (let i = startIdx; i < pool.length; i++) {
      const amt = Math.abs(pool[i].costTotalCents);
      if (amt <= remaining) {
        chosen.push(pool[i]);
        dfs(i + 1, remaining - amt, maxPick);
        chosen.pop();
        if (found) return;
      }
    }
  }

  dfs(0, targetAmountCents, 4);
  return found;
}

function buildTargets(
  lines: NormalizedBillingLine[],
  promises: CreditPromise[],
): InternalTarget[] {
  const targets: InternalTarget[] = [];
  const coveredCreditedInvoices = new Set<string>();

  // 1. User-entered Credit Promises
  for (const p of promises) {
    const currency = (p.currencyCode || 'USD').toUpperCase();
    const origInvNorm = normText(p.originalInvoiceNumber);
    const subNorm = normText(p.subscriptionId);
    const compNorm = normText(p.companyName);

    if (origInvNorm) {
      coveredCreditedInvoices.add(`${origInvNorm}|${currency}`);
    }

    const originalLines = lines.filter((line) => {
      if (line.currencyCode.toUpperCase() !== currency) return false;
      if (origInvNorm && normText(line.invoiceNumber) === origInvNorm) {
        return line.costTotalCents > 0;
      }
      if (
        !origInvNorm &&
        subNorm &&
        normText(line.subscriptionId) === subNorm &&
        normText(line.companyName) === compNorm &&
        line.costTotalCents > 0 &&
        line.billingMonth <= p.expectedMonth
      ) {
        return true;
      }
      if (
        !origInvNorm &&
        !subNorm &&
        normText(line.companyName) === compNorm &&
        line.costTotalCents > 0 &&
        line.billingMonth <= p.expectedMonth &&
        productMatchesKeyword(line.productName, line.description, p.productKeyword)
      ) {
        return true;
      }
      return false;
    });

    const earliestOrigDate = originalLines
      .map((l) => l.invoiceDate)
      .sort()[0];

    const earliestValidDate =
      p.createdDate ||
      earliestOrigDate ||
      `${addMonths(p.expectedMonth, -1)}-01`;

    targets.push({
      id: `promise:${p.id}`,
      source: 'promise',
      companyName: p.companyName.trim(),
      productLabel: p.productKeyword.trim() || originalLines[0]?.productName || 'Promised Credit',
      productKeyword: p.productKeyword.trim(),
      currencyCode: currency,
      targetAmountCents: Math.abs(Math.round(p.promisedAmountCents)),
      expectedMonth: p.expectedMonth,
      earliestValidDate,
      ticketNumber: p.ticketNumber?.trim() || undefined,
      originalInvoiceNumber: p.originalInvoiceNumber?.trim() || undefined,
      subscriptionId: p.subscriptionId?.trim() || undefined,
      recurrenceGuard: Boolean(p.recurrenceGuard),
      promiseId: p.id,
      note: p.note?.trim() || undefined,
      originalLines,
    });
  }

  // 2. Auto-detected Credited Invoices (grouped by invoiceNumber + currencyCode)
  const creditedGroups = new Map<string, NormalizedBillingLine[]>();
  for (const line of lines) {
    if (line.invoiceStatus !== 'credited' || line.costTotalCents <= 0) continue;
    const key = `${normText(line.invoiceNumber)}|${line.currencyCode.toUpperCase()}`;
    if (coveredCreditedInvoices.has(key)) continue;
    const list = creditedGroups.get(key) ?? [];
    list.push(line);
    creditedGroups.set(key, list);
  }

  for (const [, groupLines] of creditedGroups) {
    const first = groupLines[0];
    const targetAmountCents = groupLines.reduce((acc, l) => acc + l.costTotalCents, 0);
    const earliestDate = groupLines.map((l) => l.invoiceDate).sort()[0];
    const uniqueProducts = Array.from(new Set(groupLines.map((l) => l.productName)));
    const uniqueSubIds = Array.from(
      new Set(groupLines.map((l) => l.subscriptionId).filter((s): s is string => Boolean(s))),
    );

    targets.push({
      id: `credited:${first.invoiceNumber}:${first.currencyCode.toUpperCase()}`,
      source: 'credited_invoice',
      companyName: first.companyName,
      productLabel:
        uniqueProducts.length === 1
          ? uniqueProducts[0]
          : `${uniqueProducts[0]} (+${uniqueProducts.length - 1} items)`,
      productKeyword: uniqueProducts.length === 1 ? uniqueProducts[0] : '',
      currencyCode: first.currencyCode.toUpperCase(),
      targetAmountCents,
      expectedMonth: addMonths(first.billingMonth, 1),
      earliestValidDate: earliestDate,
      originalInvoiceNumber: first.invoiceNumber,
      subscriptionId: uniqueSubIds.length === 1 ? uniqueSubIds[0] : undefined,
      recurrenceGuard: false,
      note: 'Auto-detected from invoice marked "Credited". Verify matching Credit Memo and Rebill.',
      originalLines: groupLines,
    });
  }

  return targets;
}

function findRebillLines(
  target: InternalTarget,
  allLines: NormalizedBillingLine[],
): NormalizedBillingLine[] {
  if (!target.originalInvoiceNumber) return [];
  const origNorm = normText(target.originalInvoiceNumber);
  const compNorm = normText(target.companyName);

  return allLines.filter((line) => {
    if (line.costTotalCents <= 0) return false;
    if (line.invoiceStatus === 'credited' || line.invoiceStatus === 'draft') return false;
    if (normText(line.invoiceNumber) === origNorm) return false;
    if (line.currencyCode.toUpperCase() !== target.currencyCode) return false;
    if (line.invoiceDate < target.earliestValidDate) return false;

    if (normText(line.referencedInvoiceNumber) === origNorm) return true;
    if (
      normText(line.companyName) === compNorm &&
      /\brebill\b/i.test(line.description) &&
      line.description.toLowerCase().includes(origNorm)
    ) {
      return true;
    }
    return false;
  });
}

function findRechargedLines(
  target: InternalTarget,
  matchedCreditLines: NormalizedBillingLine[],
  allLines: NormalizedBillingLine[],
): NormalizedBillingLine[] {
  if (!target.recurrenceGuard || matchedCreditLines.length === 0) return [];
  const latestCreditMonth = matchedCreditLines
    .map((c) => c.billingMonth)
    .sort()
    .at(-1);
  if (!latestCreditMonth) return [];

  const compNorm = normText(target.companyName);
  const subNorm = normText(target.subscriptionId);

  return allLines.filter((line) => {
    if (line.costTotalCents <= 0) return false;
    if (line.invoiceStatus === 'credited' || line.invoiceStatus === 'draft') return false;
    if (line.currencyCode.toUpperCase() !== target.currencyCode) return false;
    if (line.billingMonth <= latestCreditMonth) return false;
    if (normText(line.companyName) !== compNorm) return false;

    if (subNorm && normText(line.subscriptionId) === subNorm) {
      return true;
    }
    if (
      target.productKeyword &&
      productMatchesKeyword(line.productName, line.description, target.productKeyword)
    ) {
      return true;
    }
    return false;
  });
}

function addBucket(buckets: Record<string, number>, currency: string, amountCents: number): void {
  if (amountCents === 0) return;
  const code = currency.toUpperCase();
  buckets[code] = (buckets[code] ?? 0) + amountCents;
}

export interface RunAuditOptions {
  lines: NormalizedBillingLine[];
  promises: CreditPromise[];
  manualResolutions?: Record<string, ManualResolution>;
  varianceThresholds?: Partial<VarianceThresholds>;
}

export function runCreditAudit(options: RunAuditOptions): AuditReport {
  const { lines, promises, manualResolutions = {} } = options;
  const thresholds: VarianceThresholds = {
    ...DEFAULT_VARIANCE_THRESHOLDS,
    ...(options.varianceThresholds ?? {}),
  };

  const months = Array.from(new Set(lines.map((l) => l.billingMonth))).sort();
  const latestMonth = months.at(-1) ?? null;

  const creditLines = lines.filter(isCreditCandidateLine);
  const creditLineByFp = new Map(creditLines.map((c) => [c.rowFingerprint, c]));
  const targets = buildTargets(lines, promises);

  const consumedFingerprints = new Set<string>();
  const resolvedManual = new Map<string, NormalizedBillingLine[]>();
  const rejectedManual = new Set<string>();

  // Pass 0: Apply user manual resolutions first
  for (const target of targets) {
    const manual = manualResolutions[target.id];
    if (!manual) continue;
    if (manual.action === 'reject') {
      rejectedManual.add(target.id);
    } else if (manual.action === 'confirm') {
      const picked = manual.lineFingerprints
        .map((fp) => creditLineByFp.get(fp))
        .filter((l): l is NormalizedBillingLine => Boolean(l));
      if (picked.length > 0) {
        resolvedManual.set(target.id, picked);
        for (const p of picked) consumedFingerprints.add(p.rowFingerprint);
      }
    }
  }

  // Pass 1: Strict deterministic proposals (Tier 1 & Tier 2)
  const proposals = new Map<string, ProposedMatch>();
  const claimCounts = new Map<string, number>();

  for (const target of targets) {
    if (resolvedManual.has(target.id) || rejectedManual.has(target.id)) continue;

    const eligible = creditLines.filter(
      (c) =>
        !consumedFingerprints.has(c.rowFingerprint) &&
        c.currencyCode.toUpperCase() === target.currencyCode &&
        c.invoiceDate >= target.earliestValidDate,
    );

    const origNorm = normText(target.originalInvoiceNumber);
    const subNorm = normText(target.subscriptionId);
    const compNorm = normText(target.companyName);

    let proposal: ProposedMatch | undefined;

    // Tier 1: referencedInvoiceNumber === originalInvoiceNumber + exact amount + unique candidate
    if (origNorm) {
      const refMatches = eligible.filter(
        (c) => normText(c.referencedInvoiceNumber) === origNorm,
      );
      const exactRefMatches = refMatches.filter(
        (c) => Math.abs(c.costTotalCents) === target.targetAmountCents,
      );
      if (exactRefMatches.length === 1 && refMatches.length === 1) {
        proposal = {
          line: exactRefMatches[0],
          rule: 'InvoiceRef+ExactAmount',
        };
      }
    }

    // Tier 2: subscriptionId exact + companyName exact + exact amount + expectedMonth ± 1 + unique candidate
    if (!proposal && subNorm) {
      const subMatches = eligible.filter(
        (c) =>
          normText(c.subscriptionId) === subNorm &&
          normText(c.companyName) === compNorm &&
          Math.abs(c.costTotalCents) === target.targetAmountCents &&
          Math.abs(monthDiff(target.expectedMonth, c.billingMonth)) <= 1,
      );
      // Also verify there aren't additional ambiguous same-sub credits in the same window
      const allWindowSubCredits = eligible.filter(
        (c) =>
          normText(c.subscriptionId) === subNorm &&
          normText(c.companyName) === compNorm &&
          Math.abs(monthDiff(target.expectedMonth, c.billingMonth)) <= 1,
      );
      if (subMatches.length === 1 && allWindowSubCredits.length === 1) {
        proposal = {
          line: subMatches[0],
          rule: 'Subscription+ExactAmount',
        };
      }
    }

    if (proposal) {
      proposals.set(target.id, proposal);
      const fp = proposal.line.rowFingerprint;
      claimCounts.set(fp, (claimCounts.get(fp) ?? 0) + 1);
    }
  }

  // Pass 2: Finalize globally unique Tier 1 / Tier 2 matches; demote any shared-credit conflict
  const autoMatched = new Map<string, ProposedMatch>();
  const conflictedTargets = new Map<string, NormalizedBillingLine>();

  for (const [targetId, proposal] of proposals.entries()) {
    const fp = proposal.line.rowFingerprint;
    if ((claimCounts.get(fp) ?? 0) === 1) {
      autoMatched.set(targetId, proposal);
      consumedFingerprints.add(fp);
    } else {
      conflictedTargets.set(targetId, proposal.line);
    }
  }

  // Pass 3 & 4: Build final CreditAuditCase list with Tier 3 review reasons & recurrence guard
  const cases: CreditAuditCase[] = [];

  for (const target of targets) {
    const rebillLines = findRebillLines(target, lines);
    const manualPicked = resolvedManual.get(target.id);
    const autoPicked = autoMatched.get(target.id);

    if (manualPicked || autoPicked) {
      const matchedCreditLines = manualPicked ?? [autoPicked!.line];
      const matchRule: MatchRule = manualPicked ? 'ManualReviewConfirmed' : autoPicked!.rule;
      const matchedAmountCents = matchedCreditLines.reduce(
        (sum, l) => sum + Math.abs(l.costTotalCents),
        0,
      );
      const gapCents = Math.max(0, target.targetAmountCents - matchedAmountCents);
      const rechargedLines = findRechargedLines(target, matchedCreditLines, lines);
      const status = rechargedLines.length > 0 ? 'recharged_alert' : 'matched';

      cases.push({
        id: target.id,
        source: target.source,
        status,
        matchRule,
        companyName: target.companyName,
        productLabel: target.productLabel,
        currencyCode: target.currencyCode,
        targetAmountCents: target.targetAmountCents,
        matchedAmountCents,
        gapCents,
        expectedMonth: target.expectedMonth,
        overdueMonths: 0,
        ticketNumber: target.ticketNumber,
        originalInvoiceNumber: target.originalInvoiceNumber,
        subscriptionId: target.subscriptionId,
        recurrenceGuard: target.recurrenceGuard,
        promiseId: target.promiseId,
        note: target.note,
        originalLines: target.originalLines,
        matchedCreditLines,
        rebillLines,
        rechargedLines,
        candidateLines: [],
        reviewReasons: [],
        reviewSummary:
          status === 'recharged_alert'
            ? `Credit landed (${formatCents(matchedAmountCents, target.currencyCode)}), but client was billed again in ${rechargedLines.map((l) => l.billingMonth).join(', ')}.`
            : `Verified via ${matchRule}.`,
        manuallyConfirmed: Boolean(manualPicked),
        manuallyRejected: false,
      });
      continue;
    }

    // If explicitly rejected by user, go straight to pending/overdue
    if (rejectedManual.has(target.id)) {
      const overdueMonths =
        latestMonth && monthDiff(target.expectedMonth, latestMonth) > 0
          ? monthDiff(target.expectedMonth, latestMonth)
          : 0;
      cases.push({
        id: target.id,
        source: target.source,
        status: overdueMonths > 0 ? 'overdue' : 'pending',
        matchRule: 'None',
        companyName: target.companyName,
        productLabel: target.productLabel,
        currencyCode: target.currencyCode,
        targetAmountCents: target.targetAmountCents,
        matchedAmountCents: 0,
        gapCents: target.targetAmountCents,
        expectedMonth: target.expectedMonth,
        overdueMonths,
        ticketNumber: target.ticketNumber,
        originalInvoiceNumber: target.originalInvoiceNumber,
        subscriptionId: target.subscriptionId,
        recurrenceGuard: target.recurrenceGuard,
        promiseId: target.promiseId,
        note: target.note,
        originalLines: target.originalLines,
        matchedCreditLines: [],
        rebillLines,
        rechargedLines: [],
        candidateLines: [],
        reviewReasons: [],
        reviewSummary: 'Candidate credits rejected manually; still awaiting valid credit memo.',
        manuallyConfirmed: false,
        manuallyRejected: true,
      });
      continue;
    }

    // Gather Tier 3 candidates for Needs Review (never auto-confirmed)
    const compNorm = normText(target.companyName);
    const origNorm = normText(target.originalInvoiceNumber);
    const subNorm = normText(target.subscriptionId);
    const conflictedLine = conflictedTargets.get(target.id);

    const eligible = creditLines.filter(
      (c) =>
        (!consumedFingerprints.has(c.rowFingerprint) ||
          c.rowFingerprint === conflictedLine?.rowFingerprint) &&
        c.currencyCode.toUpperCase() === target.currencyCode &&
        c.invoiceDate >= target.earliestValidDate,
    );

    const candidates: CandidateCreditLine[] = [];
    const seenCand = new Set<string>();

    const pushCandidate = (line: NormalizedBillingLine, reason: string) => {
      if (seenCand.has(line.rowFingerprint)) return;
      seenCand.add(line.rowFingerprint);
      candidates.push({
        line,
        reason,
        diffCents: target.targetAmountCents - Math.abs(line.costTotalCents),
      });
    };

    if (conflictedLine) {
      pushCandidate(
        conflictedLine,
        'Matched multiple open promises/credited invoices simultaneously (conflict)',
      );
    }

    for (const c of eligible) {
      const sameOrigInv = Boolean(origNorm && normText(c.referencedInvoiceNumber) === origNorm);
      const sameSub = Boolean(subNorm && normText(c.subscriptionId) === subNorm);
      const sameCompany = normText(c.companyName) === compNorm;
      const exactAmount = Math.abs(c.costTotalCents) === target.targetAmountCents;
      const prodMatch =
        Boolean(target.productKeyword) &&
        productMatchesKeyword(c.productName, c.description, target.productKeyword);
      const withinWindow = Math.abs(monthDiff(target.expectedMonth, c.billingMonth)) <= 1;

      if (sameOrigInv) {
        pushCandidate(
          c,
          exactAmount
            ? 'References original invoice (ambiguous multiple lines)'
            : `References original invoice, but amount differs by ${formatCents(Math.abs(target.targetAmountCents - Math.abs(c.costTotalCents)), target.currencyCode)}`,
        );
      } else if (sameCompany && sameSub) {
        if (!exactAmount) {
          pushCandidate(
            c,
            `Same subscription ID, partial/mismatched credit (${formatCents(Math.abs(c.costTotalCents), target.currencyCode)} vs ${formatCents(target.targetAmountCents, target.currencyCode)})`,
          );
        } else if (!withinWindow) {
          pushCandidate(
            c,
            `Same subscription ID & exact amount, but landed outside expected ±1 month window (${c.billingMonth})`,
          );
        } else {
          pushCandidate(c, 'Same subscription ID with multiple candidate credits in window');
        }
      } else if (sameCompany && exactAmount) {
        pushCandidate(
          c,
          'Same company & exact amount, but missing original invoice ref / subscription ID proof',
        );
      } else if (sameCompany && prodMatch) {
        pushCandidate(
          c,
          `Same company & product match, partial/mismatched amount (${formatCents(Math.abs(c.costTotalCents), target.currencyCode)} vs ${formatCents(target.targetAmountCents, target.currencyCode)})`,
        );
      }
    }

    if (candidates.length > 0) {
      const reviewReasons = new Set<ReviewReason>();

      if (conflictedLine) {
        reviewReasons.add('credit_line_conflict');
      }

      const exactAmountCandidates = candidates.filter((c) => c.diffCents === 0);
      if (exactAmountCandidates.length >= 2) {
        reviewReasons.add('duplicate_same_amount');
      }

      const partialCandidates = candidates.filter((c) => c.diffCents > 0);
      const overCandidates = candidates.filter((c) => c.diffCents < 0);

      const recommendedCombination = findSplitCombination(
        candidates.map((c) => c.line),
        target.targetAmountCents,
      );

      if (recommendedCombination) {
        reviewReasons.add('split_credit_combination');
      } else if (partialCandidates.length > 0 && exactAmountCandidates.length === 0) {
        reviewReasons.add('partial_credit_gap');
      }

      if (overCandidates.length > 0 && exactAmountCandidates.length === 0) {
        reviewReasons.add('amount_mismatch');
      }

      if (
        candidates.some(
          (c) =>
            subNorm &&
            normText(c.line.subscriptionId) === subNorm &&
            c.diffCents === 0 &&
            Math.abs(monthDiff(target.expectedMonth, c.line.billingMonth)) > 1,
        )
      ) {
        reviewReasons.add('outside_expected_window');
      }

      if (reviewReasons.size === 0) {
        reviewReasons.add('weak_key_only');
      }

      // Compute representative shortfall for display (if partial credit without exact match)
      let displayGapCents = target.targetAmountCents;
      if (recommendedCombination) {
        displayGapCents = 0;
      } else if (partialCandidates.length === 1 && exactAmountCandidates.length === 0) {
        displayGapCents = partialCandidates[0].diffCents;
      }

      const summaryParts: string[] = [];
      if (reviewReasons.has('credit_line_conflict')) {
        summaryParts.push(
          'Credit line conflicts with another open promise/invoice — manual assignment required.',
        );
      }
      if (reviewReasons.has('duplicate_same_amount')) {
        summaryParts.push(
          `Found ${exactAmountCandidates.length} identical ${formatCents(target.targetAmountCents, target.currencyCode)} credit lines without invoice ref — select which line applies.`,
        );
      }
      if (reviewReasons.has('split_credit_combination') && recommendedCombination) {
        summaryParts.push(
          `${recommendedCombination.length} split credit lines sum to exact ${formatCents(target.targetAmountCents, target.currencyCode)} — confirm combination.`,
        );
      }
      if (reviewReasons.has('partial_credit_gap')) {
        const bestPartial = partialCandidates.sort((a, b) => a.diffCents - b.diffCents)[0];
        summaryParts.push(
          `Partial credit found (${formatCents(Math.abs(bestPartial.line.costTotalCents), target.currencyCode)} of ${formatCents(target.targetAmountCents, target.currencyCode)} — ${formatCents(bestPartial.diffCents, target.currencyCode)} shortfall).`,
        );
      }
      if (reviewReasons.has('amount_mismatch')) {
        summaryParts.push('Candidate credit amount differs from expected target amount.');
      }
      if (reviewReasons.has('outside_expected_window')) {
        summaryParts.push('Exact credit landed outside expected ±1 month window.');
      }
      if (reviewReasons.has('weak_key_only')) {
        summaryParts.push(
          'Matched only by company name & amount (missing invoice reference or subscription ID) — verify before confirming.',
        );
      }

      cases.push({
        id: target.id,
        source: target.source,
        status: 'needs_review',
        matchRule: 'None',
        companyName: target.companyName,
        productLabel: target.productLabel,
        currencyCode: target.currencyCode,
        targetAmountCents: target.targetAmountCents,
        matchedAmountCents: 0,
        gapCents: displayGapCents,
        expectedMonth: target.expectedMonth,
        overdueMonths:
          latestMonth && monthDiff(target.expectedMonth, latestMonth) > 0
            ? monthDiff(target.expectedMonth, latestMonth)
            : 0,
        ticketNumber: target.ticketNumber,
        originalInvoiceNumber: target.originalInvoiceNumber,
        subscriptionId: target.subscriptionId,
        recurrenceGuard: target.recurrenceGuard,
        promiseId: target.promiseId,
        note: target.note,
        originalLines: target.originalLines,
        matchedCreditLines: [],
        rebillLines,
        rechargedLines: [],
        candidateLines: candidates,
        recommendedCombination,
        reviewReasons: Array.from(reviewReasons),
        reviewSummary: summaryParts.join(' '),
        manuallyConfirmed: false,
        manuallyRejected: false,
      });
      continue;
    }

    // No candidates found -> Pending or Overdue
    const overdueMonths =
      latestMonth && monthDiff(target.expectedMonth, latestMonth) > 0
        ? monthDiff(target.expectedMonth, latestMonth)
        : 0;

    cases.push({
      id: target.id,
      source: target.source,
      status: overdueMonths > 0 ? 'overdue' : 'pending',
      matchRule: 'None',
      companyName: target.companyName,
      productLabel: target.productLabel,
      currencyCode: target.currencyCode,
      targetAmountCents: target.targetAmountCents,
      matchedAmountCents: 0,
      gapCents: target.targetAmountCents,
      expectedMonth: target.expectedMonth,
      overdueMonths,
      ticketNumber: target.ticketNumber,
      originalInvoiceNumber: target.originalInvoiceNumber,
      subscriptionId: target.subscriptionId,
      recurrenceGuard: target.recurrenceGuard,
      promiseId: target.promiseId,
      note: target.note,
      originalLines: target.originalLines,
      matchedCreditLines: [],
      rebillLines,
      rechargedLines: [],
      candidateLines: [],
      reviewReasons: [],
      reviewSummary:
        overdueMonths > 0
          ? `Overdue by ${overdueMonths} billing ${overdueMonths === 1 ? 'cycle' : 'cycles'} (expected ${target.expectedMonth}, latest imported ${latestMonth}).`
          : `Awaiting credit memo in ${target.expectedMonth} or later invoice.`,
      manuallyConfirmed: false,
      manuallyRejected: false,
    });
  }

  // Sort cases by urgency: overdue -> recharged_alert -> needs_review -> pending -> matched
  const statusRank: Record<CreditAuditCase['status'], number> = {
    overdue: 0,
    recharged_alert: 1,
    needs_review: 2,
    pending: 3,
    matched: 4,
  };
  cases.sort((a, b) => {
    const rankDiff = statusRank[a.status] - statusRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    return b.targetAmountCents - a.targetAmountCents;
  });

  // Track credit lines not matched to any case
  const allMatchedCreditFps = new Set(
    cases.flatMap((c) => c.matchedCreditLines.map((l) => l.rowFingerprint)),
  );
  const unlinkedCreditLines = creditLines.filter(
    (c) => !allMatchedCreditFps.has(c.rowFingerprint),
  );

  // Detect monthly variance anomalies (avoid duplicate revived_charge noise if already raised as recharged_alert)
  const rechargedLineFps = new Set(
    cases
      .filter((c) => c.status === 'recharged_alert')
      .flatMap((c) => c.rechargedLines.map((l) => l.rowFingerprint)),
  );
  const varianceAlerts: VarianceAlert[] = detectVarianceAlerts(lines, thresholds).filter(
    (v) => !(v.kind === 'revived_charge' && rechargedLineFps.has(v.currentLine.rowFingerprint)),
  );

  // Build summary buckets
  const summary: AuditSummary = {
    totalLines: lines.length,
    monthsCount: months.length,
    pendingCount: 0,
    overdueCount: 0,
    needsReviewCount: 0,
    matchedCount: 0,
    rechargedAlertCount: 0,
    varianceAlertCount: varianceAlerts.length,
    overdueAmountByCurrency: {},
    pendingAmountByCurrency: {},
    needsReviewAmountByCurrency: {},
    matchedAmountByCurrency: {},
    rechargedAmountByCurrency: {},
    varianceAmountByCurrency: {},
  };

  for (const c of cases) {
    switch (c.status) {
      case 'overdue':
        summary.overdueCount += 1;
        addBucket(summary.overdueAmountByCurrency, c.currencyCode, c.gapCents);
        break;
      case 'pending':
        summary.pendingCount += 1;
        addBucket(summary.pendingAmountByCurrency, c.currencyCode, c.gapCents);
        break;
      case 'needs_review':
        summary.needsReviewCount += 1;
        addBucket(summary.needsReviewAmountByCurrency, c.currencyCode, c.targetAmountCents);
        break;
      case 'matched':
        summary.matchedCount += 1;
        addBucket(summary.matchedAmountByCurrency, c.currencyCode, c.matchedAmountCents);
        break;
      case 'recharged_alert':
        summary.rechargedAlertCount += 1;
        addBucket(
          summary.rechargedAmountByCurrency,
          c.currencyCode,
          c.rechargedLines.reduce((acc, l) => acc + l.costTotalCents, 0),
        );
        break;
    }
  }

  for (const v of varianceAlerts) {
    addBucket(summary.varianceAmountByCurrency, v.currencyCode, v.deltaCents);
  }

  return {
    months,
    latestMonth,
    cases,
    unlinkedCreditLines,
    varianceAlerts,
    summary,
  };
}
