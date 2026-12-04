import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  exportDisputeCsv,
  formatCents,
  generateBatchEscalationText,
  generateCaseEscalationText,
  inspectCsvText,
  mergeAndDeduplicateLines,
  parseCsvText,
  parseCurrencyToCents,
  runCreditAudit,
  detectVarianceAlerts,
} from '../index';
import type { CreditPromise, NormalizedBillingLine } from '../types';

function makeLine(overrides: Partial<NormalizedBillingLine> & { rowFingerprint: string }): NormalizedBillingLine {
  const invoiceDate = overrides.invoiceDate ?? '2026-10-05';
  return {
    sourceFileName: 'test.csv',
    sourceRowIndex: 2,
    invoiceNumber: '2026-102-000100',
    invoiceDate,
    billingMonth: invoiceDate.slice(0, 7),
    invoiceStatus: 'approved',
    currencyCode: 'USD',
    companyName: 'Acme Corp',
    companyNameSource: 'column',
    productName: 'Microsoft 365 Business Premium',
    subscriptionId: null,
    itemType: 'subscription',
    quantity: 10,
    costTotalCents: 10000,
    description: '',
    rawRow: {},
    ...overrides,
  };
}

describe('Money integer-cents utilities', () => {
  it('parses formatted strings, accounting negatives, and avoids float drift', () => {
    expect(parseCurrencyToCents('$1,040.00')).toBe(104000);
    expect(parseCurrencyToCents('($320.00)')).toBe(-32000);
    expect(parseCurrencyToCents('-$360.00')).toBe(-36000);
    expect(parseCurrencyToCents('CAD 19.99')).toBe(1999);
    expect(parseCurrencyToCents('0.10')).toBe(10);
    expect(parseCurrencyToCents('0.20')).toBe(20);
    expect((parseCurrencyToCents('0.10') ?? 0) + (parseCurrencyToCents('0.20') ?? 0)).toBe(30);
    expect(formatCents(-42050, 'USD')).toBe('-$420.50');
    expect(formatCents(104000, 'USD')).toBe('$1,040.00');
  });
});

describe('CSV Parser, Alias Mapping & SHA-256 Fingerprint Deduplication', () => {
  it('preserves two legitimate identical rows inside one invoice while skipping duplicate file imports', () => {
    const csv = [
      'Invoice #,Billing Date,Customer,Item,Type,Partner Total,Memo',
      '2026-102-004514,10/05/2026,Acme Dental,Dropsuite Backup,service-credit,($85.00),Backup adjustment',
      '2026-102-004514,10/05/2026,Acme Dental,Dropsuite Backup,service-credit,($85.00),Backup adjustment',
    ].join('\n');

    const first = parseCsvText(csv, 'oct.csv');
    expect(first.result).not.toBeNull();
    expect(first.result!.lines).toHaveLength(2);
    expect(first.result!.lines[0].rowFingerprint).not.toBe(first.result!.lines[1].rowFingerprint);
    expect(first.result!.lines[0].costTotalCents).toBe(-8500);
    expect(first.result!.lines[0].invoiceDate).toBe('2026-10-05');

    // Re-importing the exact same file must produce 0 additions and 2 duplicates skipped
    const second = parseCsvText(csv, 'oct-copy.csv');
    const deduped = mergeAndDeduplicateLines(first.result!.lines, second.result!.lines);
    expect(deduped.addedCount).toBe(0);
    expect(deduped.duplicateCount).toBe(2);
    expect(deduped.mergedLines).toHaveLength(2);
  });

  it('flags missing required columns so UI can prompt manual mapping', () => {
    const weirdCsv = [
      'DocCode,IssuedOn,ClientOrg,NetPartnerAmt',
      'INV-1,2026-10-01,Beta LLC,100.00',
    ].join('\n');

    const inspection = inspectCsvText(weirdCsv, 'custom.csv');
    expect(inspection.missingRequired).toEqual([
      'invoiceNumber',
      'invoiceDate',
      'companyName',
      'costTotalCents',
    ]);
  });

  it('extracts end customer from Description when Azure line is billed under Partner account', () => {
    const azureCsv = [
      'Invoice Number,Invoice Date,Company Name,Product Name,Cost Total,Description',
      '2026-102-004125,2026-09-05,MSP Master (Partner),Microsoft Azure Plan,210.00,End Customer: Harbor Logistics | Azure usage',
    ].join('\n');

    const parsed = parseCsvText(azureCsv, 'sep.csv');
    expect(parsed.result!.lines[0].companyName).toBe('Harbor Logistics');
    expect(parsed.result!.lines[0].companyNameSource).toBe('description');
  });
});

describe('Deterministic Cross-Month Matcher (Zero Silent Mismatch)', () => {
  it('Tier 1: auto-matches credited invoice with unique InvoiceRef + ExactAmount and links Rebill', () => {
    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'orig-1',
        invoiceNumber: '2026-102-004110',
        invoiceDate: '2026-09-05',
        invoiceStatus: 'credited',
        companyName: 'Acme Dental',
        costTotalCents: 42000,
      }),
      makeLine({
        rowFingerprint: 'cred-1',
        invoiceNumber: '2026-102-004511',
        invoiceDate: '2026-10-05',
        itemType: 'invoice-credit',
        companyName: 'Acme Dental',
        costTotalCents: -42000,
        referencedInvoiceNumber: '2026-102-004110',
        description: 'Credit Memo for Invoice 2026-102-004110',
      }),
      makeLine({
        rowFingerprint: 'rebill-1',
        invoiceNumber: '2026-102-004512',
        invoiceDate: '2026-10-05',
        itemType: 'prorate',
        companyName: 'Acme Dental',
        costTotalCents: 38400,
        referencedInvoiceNumber: '2026-102-004110',
        description: 'Rebill of Invoice 2026-102-004110',
      }),
    ];

    const report = runCreditAudit({ lines, promises: [] });
    expect(report.cases).toHaveLength(1);
    expect(report.cases[0].status).toBe('matched');
    expect(report.cases[0].matchRule).toBe('InvoiceRef+ExactAmount');
    expect(report.cases[0].matchedAmountCents).toBe(42000);
    expect(report.cases[0].rebillLines).toHaveLength(1);
    expect(report.cases[0].rebillLines[0].invoiceNumber).toBe('2026-102-004512');
  });

  it('Tier 2: auto-matches unique SubscriptionId + Company + ExactAmount within ±1 month window', () => {
    const promise: CreditPromise = {
      id: 'p1',
      companyName: 'Northstar Legal',
      productKeyword: 'Copilot',
      subscriptionId: 'sub-nsl-cop-01',
      promisedAmountCents: 36000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-08',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'cred-sub-1',
        invoiceNumber: '2026-102-004520',
        invoiceDate: '2026-10-05',
        companyName: 'Northstar Legal',
        productName: 'Microsoft 365 Copilot',
        subscriptionId: 'sub-nsl-cop-01',
        itemType: 'service-credit',
        costTotalCents: -36000,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('matched');
    expect(report.cases[0].matchRule).toBe('Subscription+ExactAmount');
  });

  it('REFUSES auto-match on duplicate same-amount credits without invoice ref (needs_review)', () => {
    const promise: CreditPromise = {
      id: 'p-dup',
      companyName: 'Acme Dental',
      productKeyword: 'Dropsuite',
      promisedAmountCents: 8500,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-10',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'dup-1',
        invoiceNumber: '2026-102-004514',
        invoiceDate: '2026-10-05',
        companyName: 'Acme Dental',
        productName: 'Dropsuite Email Backup',
        itemType: 'service-credit',
        costTotalCents: -8500,
      }),
      makeLine({
        rowFingerprint: 'dup-2',
        invoiceNumber: '2026-102-004514',
        invoiceDate: '2026-10-05',
        companyName: 'Acme Dental',
        productName: 'Dropsuite Email Backup',
        itemType: 'service-credit',
        costTotalCents: -8500,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('needs_review');
    expect(report.cases[0].matchRule).toBe('None');
    expect(report.cases[0].reviewReasons).toContain('duplicate_same_amount');
    expect(report.cases[0].candidateLines).toHaveLength(2);
  });

  it('REFUSES auto-match on partial credit and surfaces exact shortfall gap', () => {
    const promise: CreditPromise = {
      id: 'p-partial',
      companyName: 'Summit Clinic',
      productKeyword: 'Exchange Online',
      subscriptionId: 'sub-smc-exo-01',
      promisedAmountCents: 50000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-12',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'part-1',
        invoiceNumber: '2026-102-004531',
        invoiceDate: '2026-10-05',
        companyName: 'Summit Clinic',
        productName: 'Exchange Online Plan 2',
        subscriptionId: 'sub-smc-exo-01',
        itemType: 'service-credit',
        costTotalCents: -32000,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('needs_review');
    expect(report.cases[0].reviewReasons).toContain('partial_credit_gap');
    expect(report.cases[0].gapCents).toBe(18000);
  });

  it('REFUSES auto-match on split multi-line credits and recommends exact subset for human confirmation', () => {
    const promise: CreditPromise = {
      id: 'p-split',
      companyName: 'Summit Clinic',
      productKeyword: 'Exchange Online',
      subscriptionId: 'sub-smc-exo-01',
      promisedAmountCents: 50000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-12',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'split-a',
        invoiceDate: '2026-10-05',
        companyName: 'Summit Clinic',
        productName: 'Exchange Online Plan 2',
        subscriptionId: 'sub-smc-exo-01',
        itemType: 'service-credit',
        costTotalCents: -32000,
      }),
      makeLine({
        rowFingerprint: 'split-b',
        invoiceDate: '2026-11-05',
        companyName: 'Summit Clinic',
        productName: 'Exchange Online Plan 2',
        subscriptionId: 'sub-smc-exo-01',
        itemType: 'service-credit',
        costTotalCents: -18000,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('needs_review');
    expect(report.cases[0].reviewReasons).toContain('split_credit_combination');
    expect(report.cases[0].recommendedCombination).toHaveLength(2);

    // Manual confirmation turns it into matched
    const confirmed = runCreditAudit({
      lines,
      promises: [promise],
      manualResolutions: {
        'promise:p-split': {
          action: 'confirm',
          lineFingerprints: ['split-a', 'split-b'],
          resolvedAt: '2026-11-06T00:00:00Z',
        },
      },
    });
    expect(confirmed.cases[0].status).toBe('matched');
    expect(confirmed.cases[0].matchRule).toBe('ManualReviewConfirmed');
    expect(confirmed.cases[0].matchedAmountCents).toBe(50000);
    expect(confirmed.cases[0].gapCents).toBe(0);
  });

  it('REFUSES auto-match when two open promises collide on the same single credit line', () => {
    const p1: CreditPromise = {
      id: 'p-col-1',
      companyName: 'Acme Dental',
      productKeyword: 'Copilot',
      subscriptionId: 'sub-same',
      promisedAmountCents: 10000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-01',
      recurrenceGuard: false,
      note: 'August overcharge',
    };
    const p2: CreditPromise = {
      ...p1,
      id: 'p-col-2',
      note: 'September overcharge',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'single-cred',
        invoiceDate: '2026-10-05',
        companyName: 'Acme Dental',
        productName: 'Copilot',
        subscriptionId: 'sub-same',
        itemType: 'service-credit',
        costTotalCents: -10000,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [p1, p2] });
    expect(report.cases).toHaveLength(2);
    expect(report.cases.every((c) => c.status === 'needs_review')).toBe(true);
    expect(report.cases.every((c) => c.reviewReasons.includes('credit_line_conflict'))).toBe(true);
  });

  it('REFUSES auto-match on weak key only (company + amount without invoice ref or subscriptionId)', () => {
    const promise: CreditPromise = {
      id: 'p-weak',
      companyName: 'Acme Dental',
      productKeyword: 'Dropsuite',
      promisedAmountCents: 8500,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-01',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'weak-1',
        invoiceDate: '2026-10-05',
        companyName: 'Acme Dental',
        productName: 'Dropsuite',
        itemType: 'service-credit',
        costTotalCents: -8500,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('needs_review');
    expect(report.cases[0].reviewReasons).toContain('weak_key_only');
  });

  it('ignores draft credit memos and mismatched currencies (never auto-matches)', () => {
    const promise: CreditPromise = {
      id: 'p-guard-edge',
      companyName: 'Acme Dental',
      productKeyword: 'Copilot',
      originalInvoiceNumber: '2026-102-004199',
      promisedAmountCents: 20000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-05',
      recurrenceGuard: false,
      note: '',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'draft-cred',
        invoiceNumber: '2026-102-004599',
        invoiceDate: '2026-10-05',
        invoiceStatus: 'draft',
        companyName: 'Acme Dental',
        costTotalCents: -20000,
        currencyCode: 'USD',
        referencedInvoiceNumber: '2026-102-004199',
      }),
      makeLine({
        rowFingerprint: 'cad-cred',
        invoiceNumber: '2026-102-004600',
        invoiceDate: '2026-10-05',
        invoiceStatus: 'approved',
        companyName: 'Acme Dental',
        costTotalCents: -20000,
        currencyCode: 'CAD',
        referencedInvoiceNumber: '2026-102-004199',
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('pending');
    expect(report.cases[0].matchedCreditLines).toHaveLength(0);
  });

  it('fires recharged_alert when recurrenceGuard is active and a positive charge reappears next month', () => {
    const promise: CreditPromise = {
      id: 'p-rec',
      companyName: 'Northstar Legal',
      productKeyword: 'Microsoft 365 Copilot',
      subscriptionId: 'sub-nsl-cop-01',
      ticketNumber: '#PX-88241',
      promisedAmountCents: 36000,
      currencyCode: 'USD',
      expectedMonth: '2026-10',
      createdDate: '2026-09-08',
      recurrenceGuard: true,
      note: '12 months free Copilot',
    };

    const lines: NormalizedBillingLine[] = [
      makeLine({
        rowFingerprint: 'sep-chg',
        invoiceNumber: '2026-102-004115',
        invoiceDate: '2026-09-05',
        companyName: 'Northstar Legal',
        productName: 'Microsoft 365 Copilot',
        subscriptionId: 'sub-nsl-cop-01',
        costTotalCents: 36000,
      }),
      makeLine({
        rowFingerprint: 'oct-cred',
        invoiceNumber: '2026-102-004520',
        invoiceDate: '2026-10-05',
        companyName: 'Northstar Legal',
        productName: 'Microsoft 365 Copilot',
        subscriptionId: 'sub-nsl-cop-01',
        itemType: 'service-credit',
        costTotalCents: -36000,
      }),
      makeLine({
        rowFingerprint: 'nov-rechg',
        invoiceNumber: '2026-102-004910',
        invoiceDate: '2026-11-05',
        companyName: 'Northstar Legal',
        productName: 'Microsoft 365 Copilot',
        subscriptionId: 'sub-nsl-cop-01',
        costTotalCents: 36000,
      }),
    ];

    const report = runCreditAudit({ lines, promises: [promise] });
    expect(report.cases[0].status).toBe('recharged_alert');
    expect(report.cases[0].rechargedLines).toHaveLength(1);
    expect(report.cases[0].rechargedLines[0].invoiceNumber).toBe('2026-102-004910');
  });
});

describe('Monthly Variance & Anomaly Detector', () => {
  it('flags MoM cost spike with flat quantity, ignores proportional seat growth, and catches late fees', () => {
    const lines: NormalizedBillingLine[] = [
      // Spike with flat quantity: $550 -> $759 (+38%, qty 25 -> 25) => ALERT
      makeLine({
        rowFingerprint: 'bp-oct',
        invoiceDate: '2026-10-05',
        companyName: 'Harbor Logistics',
        productName: 'M365 Business Premium',
        subscriptionId: 'sub-bp',
        quantity: 25,
        costTotalCents: 55000,
      }),
      makeLine({
        rowFingerprint: 'bp-nov',
        invoiceDate: '2026-11-05',
        companyName: 'Harbor Logistics',
        productName: 'M365 Business Premium',
        subscriptionId: 'sub-bp',
        quantity: 25,
        costTotalCents: 75900,
      }),
      // Proportional seat growth: $200 (10 seats) -> $400 (20 seats) => NO ALERT
      makeLine({
        rowFingerprint: 'ok-oct',
        invoiceDate: '2026-10-05',
        companyName: 'Harbor Logistics',
        productName: 'M365 Business Basic',
        subscriptionId: 'sub-bb',
        quantity: 10,
        costTotalCents: 20000,
      }),
      makeLine({
        rowFingerprint: 'ok-nov',
        invoiceDate: '2026-11-05',
        companyName: 'Harbor Logistics',
        productName: 'M365 Business Basic',
        subscriptionId: 'sub-bb',
        quantity: 20,
        costTotalCents: 40000,
      }),
      // Unexpected late fee => ALERT
      makeLine({
        rowFingerprint: 'fee-nov',
        invoiceDate: '2026-11-05',
        companyName: 'Harbor Logistics',
        productName: 'ACH Late Fee',
        itemType: 'service-charge',
        quantity: 1,
        costTotalCents: 7500,
        description: 'Late Fee - ACH AutoPay error',
      }),
    ];

    const alerts = detectVarianceAlerts(lines);
    expect(alerts).toHaveLength(2);
    expect(alerts.some((a) => a.kind === 'mom_spike' && a.deltaCents === 20900)).toBe(true);
    expect(alerts.some((a) => a.kind === 'unexpected_fee' && a.deltaCents === 7500)).toBe(true);
  });
});

describe('End-to-End 3-Month Demo Fixtures Verification (Scenarios A–E)', () => {
  it('reproduces all 5 demo scenarios accurately with zero silent mismatches and generates dispute exports', () => {
    const fixturesDir = resolve(__dirname, '../../fixtures');
    const files = ['demo-2026-09.csv', 'demo-2026-10.csv', 'demo-2026-11.csv'];

    let allLines: NormalizedBillingLine[] = [];
    for (const f of files) {
      const raw = readFileSync(resolve(fixturesDir, f), 'utf-8');
      const { result } = parseCsvText(raw, f);
      expect(result).not.toBeNull();
      allLines = mergeAndDeduplicateLines(allLines, result!.lines).mergedLines;
    }

    const demoPromises: CreditPromise[] = [
      {
        id: 'demo-p-copilot',
        companyName: 'Northstar Legal',
        productKeyword: 'Microsoft 365 Copilot',
        subscriptionId: 'sub-nsl-cop-01',
        ticketNumber: '#PX-88241',
        promisedAmountCents: 36000,
        currencyCode: 'USD',
        expectedMonth: '2026-10',
        createdDate: '2026-09-08',
        recurrenceGuard: true,
        note: '12-mo free promo',
      },
      {
        id: 'demo-p-harbor-nce',
        companyName: 'Harbor Logistics',
        productKeyword: 'Microsoft 365 E5',
        subscriptionId: 'sub-hbl-e5-dup',
        originalInvoiceNumber: '2026-102-004122',
        ticketNumber: '#PX-87910',
        promisedAmountCents: 104000,
        currencyCode: 'USD',
        expectedMonth: '2026-10',
        createdDate: '2026-09-10',
        recurrenceGuard: true,
        note: 'Duplicate NCE renewal',
      },
      {
        id: 'demo-p-summit-partial',
        companyName: 'Summit Clinic',
        productKeyword: 'Exchange Online Plan 2',
        subscriptionId: 'sub-smc-exo-01',
        ticketNumber: '#PX-88109',
        promisedAmountCents: 50000,
        currencyCode: 'USD',
        expectedMonth: '2026-10',
        createdDate: '2026-09-12',
        recurrenceGuard: false,
        note: 'Partial credit expected',
      },
      {
        id: 'demo-p-acme-dup',
        companyName: 'Acme Dental',
        productKeyword: 'Dropsuite Email Backup',
        ticketNumber: '#PX-88304',
        promisedAmountCents: 8500,
        currencyCode: 'USD',
        expectedMonth: '2026-10',
        createdDate: '2026-09-14',
        recurrenceGuard: false,
        note: 'Duplicate same-amount credit ambiguity',
      },
    ];

    const report = runCreditAudit({ lines: allLines, promises: demoPromises });
    expect(report.months).toEqual(['2026-09', '2026-10', '2026-11']);

    // Scenario A: Acme Dental credited invoice -> Tier 1 matched + rebill linked
    const scenarioA = report.cases.find((c) => c.originalInvoiceNumber === '2026-102-004110');
    expect(scenarioA?.status).toBe('matched');
    expect(scenarioA?.matchRule).toBe('InvoiceRef+ExactAmount');
    expect(scenarioA?.rebillLines).toHaveLength(1);

    // Scenario B: Northstar Legal Copilot -> recharged_alert
    const scenarioB = report.cases.find((c) => c.promiseId === 'demo-p-copilot');
    expect(scenarioB?.status).toBe('recharged_alert');
    expect(scenarioB?.rechargedLines[0].invoiceNumber).toBe('2026-102-004910');

    // Scenario C: Harbor Logistics $1,040 -> overdue by 1 billing cycle
    const scenarioC = report.cases.find((c) => c.promiseId === 'demo-p-harbor-nce');
    expect(scenarioC?.status).toBe('overdue');
    expect(scenarioC?.overdueMonths).toBe(1);
    expect(scenarioC?.gapCents).toBe(104000);

    // Scenario D1: Summit Clinic partial credit -> needs_review with $180 shortfall
    const scenarioD1 = report.cases.find((c) => c.promiseId === 'demo-p-summit-partial');
    expect(scenarioD1?.status).toBe('needs_review');
    expect(scenarioD1?.reviewReasons).toContain('partial_credit_gap');
    expect(scenarioD1?.gapCents).toBe(18000);

    // Scenario D2: Acme Dental two -$85 lines -> needs_review with duplicate_same_amount
    const scenarioD2 = report.cases.find((c) => c.promiseId === 'demo-p-acme-dup');
    expect(scenarioD2?.status).toBe('needs_review');
    expect(scenarioD2?.reviewReasons).toContain('duplicate_same_amount');
    expect(scenarioD2?.candidateLines).toHaveLength(2);

    // Scenario E: Harbor Logistics $75 late fee + +38% MoM spike
    expect(report.varianceAlerts.some((v) => v.kind === 'unexpected_fee' && v.deltaCents === 7500)).toBe(true);
    expect(report.varianceAlerts.some((v) => v.kind === 'mom_spike' && v.deltaPercent === 38)).toBe(true);

    // Exports include exact invoice numbers & ticket refs
    const csvOut = exportDisputeCsv(report.cases, report.varianceAlerts);
    expect(csvOut).toContain('2026-102-004910');
    expect(csvOut).toContain('#PX-87910');

    const emailB = generateCaseEscalationText(scenarioB!);
    expect(emailB).toContain('#PX-88241');
    expect(emailB).toContain('2026-102-004910');

    const batchEmail = generateBatchEscalationText(report.cases, report.varianceAlerts);
    expect(batchEmail).toContain('Harbor Logistics');
    expect(batchEmail).toContain('Northstar Legal');
  });
});
