export type Pax8ItemType =
  | 'subscription'
  | 'prorate'
  | 'one-time'
  | 'service-charge'
  | 'service-credit'
  | 'invoice-credit'
  | 'payment-credit'
  | 'rebate'
  | 'unknown';

export type InvoiceStatus = 'approved' | 'credited' | 'draft' | 'unknown';

export interface NormalizedBillingLine {
  /** Deterministic sha256 audit & deduplication key */
  rowFingerprint: string;
  sourceFileName: string;
  sourceRowIndex: number;

  /** Invoice header dimensions */
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  billingMonth: string; // YYYY-MM
  invoiceStatus: InvoiceStatus;
  currencyCode: string; // USD / CAD / GBP / EUR

  /** Ownership dimensions */
  companyName: string;
  companyNameSource: 'column' | 'description';
  companyId?: string;
  productName: string;
  productId?: string;
  vendorName?: string;
  subscriptionId?: string | null;

  /** Period & item type */
  itemType: Pax8ItemType;
  startPeriod?: string; // YYYY-MM-DD
  endPeriod?: string; // YYYY-MM-DD
  term?: string;

  /** Monetary amounts strictly in integer cents (credits are negative) */
  quantity: number;
  unitCostCents?: number;
  costTotalCents: number;
  unitPriceCents?: number;
  totalCents?: number;
  salesTaxCents?: number;

  /** Reference & audit trail */
  description: string;
  referencedInvoiceNumber?: string;
  rawRow: Record<string, string>;
}

export type CanonicalColumnKey =
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'invoiceStatus'
  | 'companyName'
  | 'companyId'
  | 'productName'
  | 'productId'
  | 'vendorName'
  | 'subscriptionId'
  | 'itemType'
  | 'startPeriod'
  | 'endPeriod'
  | 'term'
  | 'quantity'
  | 'unitCostCents'
  | 'costTotalCents'
  | 'unitPriceCents'
  | 'totalCents'
  | 'salesTaxCents'
  | 'currencyCode'
  | 'description';

export type RequiredColumnKey =
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'companyName'
  | 'costTotalCents';

export type ColumnMapping = Partial<Record<CanonicalColumnKey, string>>;

export interface CsvParseInspection {
  fileName: string;
  headers: string[];
  rawRows: Record<string, string>[];
  detectedMapping: ColumnMapping;
  missingRequired: RequiredColumnKey[];
  parseErrors: string[];
}

export interface CsvParseResult {
  fileName: string;
  lines: NormalizedBillingLine[];
  skippedRows: number;
  warnings: string[];
  mappingUsed: ColumnMapping;
}

export interface DeduplicationResult {
  mergedLines: NormalizedBillingLine[];
  addedCount: number;
  duplicateCount: number;
}

export interface ManualResolution {
  action: 'confirm' | 'reject';
  lineFingerprints: string[];
  resolvedAt: string;
  note?: string;
}

export interface CreditPromise {
  id: string;
  companyName: string;
  productKeyword: string;
  subscriptionId?: string;
  originalInvoiceNumber?: string;
  ticketNumber?: string;
  /** Positive integer cents representing expected credit value */
  promisedAmountCents: number;
  currencyCode: string;
  /** YYYY-MM */
  expectedMonth: string;
  /** Optional YYYY-MM-DD creation date */
  createdDate?: string;
  /** If true, alert when a positive charge recurs in a later month after credit lands */
  recurrenceGuard: boolean;
  note: string;
}

export type CreditCaseStatus =
  | 'pending'
  | 'overdue'
  | 'matched'
  | 'needs_review'
  | 'recharged_alert';

export type CreditCaseSource = 'promise' | 'credited_invoice';

export type MatchRule =
  | 'InvoiceRef+ExactAmount'
  | 'Subscription+ExactAmount'
  | 'ManualReviewConfirmed'
  | 'None';

export type ReviewReason =
  | 'duplicate_same_amount'
  | 'partial_credit_gap'
  | 'amount_mismatch'
  | 'split_credit_combination'
  | 'weak_key_only'
  | 'credit_line_conflict'
  | 'outside_expected_window';

export interface CandidateCreditLine {
  line: NormalizedBillingLine;
  reason: string;
  /** targetAmountCents - abs(line.costTotalCents); >0 means partial/shortfall */
  diffCents: number;
}

export interface CreditAuditCase {
  id: string;
  source: CreditCaseSource;
  status: CreditCaseStatus;
  matchRule: MatchRule;

  companyName: string;
  productLabel: string;
  currencyCode: string;

  /** Target credit amount in positive integer cents */
  targetAmountCents: number;
  /** Confirmed matched credit amount in positive integer cents */
  matchedAmountCents: number;
  /** Positive shortfall cents if partially matched or pending */
  gapCents: number;

  expectedMonth: string; // YYYY-MM
  overdueMonths: number;

  ticketNumber?: string;
  originalInvoiceNumber?: string;
  subscriptionId?: string;
  recurrenceGuard: boolean;
  promiseId?: string;
  note?: string;

  originalLines: NormalizedBillingLine[];
  matchedCreditLines: NormalizedBillingLine[];
  rebillLines: NormalizedBillingLine[];
  rechargedLines: NormalizedBillingLine[];

  candidateLines: CandidateCreditLine[];
  recommendedCombination?: NormalizedBillingLine[];
  reviewReasons: ReviewReason[];
  reviewSummary: string;

  manuallyConfirmed: boolean;
  manuallyRejected: boolean;
}

export type VarianceAlertKind = 'mom_spike' | 'unexpected_fee' | 'revived_charge';

export interface VarianceThresholds {
  minDeltaCents: number; // default 5000 ($50.00)
  spikePercent: number; // default 25 (25%)
  detectUnexpectedFees: boolean;
  detectRevivedCharges: boolean;
}

export interface VarianceAlert {
  id: string;
  kind: VarianceAlertKind;
  severity: 'high' | 'medium';
  companyName: string;
  productName: string;
  subscriptionId?: string | null;
  currencyCode: string;
  billingMonth: string;
  currentLine: NormalizedBillingLine;
  previousLine?: NormalizedBillingLine;
  deltaCents: number;
  deltaPercent?: number;
  reason: string;
}

export interface AuditSummary {
  totalLines: number;
  monthsCount: number;
  pendingCount: number;
  overdueCount: number;
  needsReviewCount: number;
  matchedCount: number;
  rechargedAlertCount: number;
  varianceAlertCount: number;
  overdueAmountByCurrency: Record<string, number>;
  pendingAmountByCurrency: Record<string, number>;
  needsReviewAmountByCurrency: Record<string, number>;
  matchedAmountByCurrency: Record<string, number>;
  rechargedAmountByCurrency: Record<string, number>;
  varianceAmountByCurrency: Record<string, number>;
}

export interface AuditReport {
  months: string[];
  latestMonth: string | null;
  cases: CreditAuditCase[];
  unlinkedCreditLines: NormalizedBillingLine[];
  varianceAlerts: VarianceAlert[];
  summary: AuditSummary;
}
