import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { formatCents } from '../core/money';
import type {
  AuditReport,
  CreditAuditCase,
  VarianceAlert,
  VarianceThresholds,
} from '../core/types';

export type QueueTab = 'pending' | 'needs_review' | 'alerts' | 'matched';

interface AuditQueuesProps {
  report: AuditReport;
  activeTab: QueueTab;
  onTabChange: (tab: QueueTab) => void;
  thresholds: VarianceThresholds;
  onThresholdsChange: (next: VarianceThresholds) => void;
  onSelectCase: (auditCase: CreditAuditCase) => void;
  onConfirmManual: (caseId: string, lineFingerprints: string[]) => void;
  onRejectManual: (caseId: string) => void;
  onUndoManual: (caseId: string) => void;
}

const REASON_LABELS: Record<string, string> = {
  duplicate_same_amount: 'Duplicate Same-Amount Credits',
  partial_credit_gap: 'Partial Credit Shortfall',
  amount_mismatch: 'Amount Mismatch',
  split_credit_combination: 'Split Multi-Line Credit',
  weak_key_only: 'Weak Key Only (No Inv Ref / Sub ID)',
  credit_line_conflict: 'Conflict Across Two Promises',
  outside_expected_window: 'Outside Expected ±1 Mo Window',
};

const ReviewCaseCard: React.FC<{
  auditCase: CreditAuditCase;
  onSelectCase: (c: CreditAuditCase) => void;
  onConfirmManual: (caseId: string, fps: string[]) => void;
  onRejectManual: (caseId: string) => void;
}> = ({ auditCase, onSelectCase, onConfirmManual, onRejectManual }) => {
  const [selectedFps, setSelectedFps] = useState<string[]>(() =>
    auditCase.recommendedCombination
      ? auditCase.recommendedCombination.map((l) => l.rowFingerprint)
      : auditCase.candidateLines.length === 1
        ? [auditCase.candidateLines[0].line.rowFingerprint]
        : [],
  );

  const toggleFp = (fp: string) => {
    setSelectedFps((prev) =>
      prev.includes(fp) ? prev.filter((item) => item !== fp) : [...prev, fp],
    );
  };

  const selectedSumCents = auditCase.candidateLines
    .filter((c) => selectedFps.includes(c.line.rowFingerprint))
    .reduce((acc, c) => acc + Math.abs(c.line.costTotalCents), 0);

  const remainingShortfall = Math.max(0, auditCase.targetAmountCents - selectedSumCents);

  return (
    <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-900">{auditCase.companyName}</span>
            <span className="text-xs text-slate-500">·</span>
            <span className="text-xs font-medium text-slate-700">{auditCase.productLabel}</span>
            {auditCase.ticketNumber && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                {auditCase.ticketNumber}
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {auditCase.reviewReasons.map((r) => (
              <span
                key={r}
                className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
              >
                {REASON_LABELS[r] ?? r}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{auditCase.reviewSummary}</p>
        </div>

        <div className="text-right">
          <div className="text-xs text-slate-500">Target Credit</div>
          <div className="text-base font-bold text-slate-900 tabular-nums">
            {formatCents(auditCase.targetAmountCents, auditCase.currencyCode)}
          </div>
          {auditCase.gapCents > 0 && (
            <div className="text-xs font-semibold text-rose-600 tabular-nums">
              Shortfall: {formatCents(auditCase.gapCents, auditCase.currencyCode)}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            Candidate Credit Line(s) — Auto-Match Blocked by Zero Silent Mismatch Policy
          </span>
          {auditCase.recommendedCombination && (
            <button
              type="button"
              onClick={() =>
                setSelectedFps(
                  auditCase.recommendedCombination!.map((l) => l.rowFingerprint),
                )
              }
              className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              Select Recommended Split ({auditCase.recommendedCombination.length} lines)
            </button>
          )}
        </div>

        <div className="space-y-2">
          {auditCase.candidateLines.map((cand) => {
            const checked = selectedFps.includes(cand.line.rowFingerprint);
            return (
              <label
                key={cand.line.rowFingerprint}
                className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer transition-colors ${
                  checked
                    ? 'border-indigo-300 bg-indigo-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleFp(cand.line.rowFingerprint)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-800">
                        {cand.line.invoiceNumber}
                      </span>
                      <span className="text-slate-500">{cand.line.invoiceDate}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[11px] text-slate-600">
                        {cand.line.itemType}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        fp:{cand.line.rowFingerprint.slice(0, 7)}
                      </span>
                    </div>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      {formatCents(cand.line.costTotalCents, cand.line.currencyCode)}
                    </span>
                  </div>
                  <div className="mt-1 text-slate-700">{cand.line.productName}</div>
                  {cand.line.description && (
                    <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                      {cand.line.description}
                    </div>
                  )}
                  <div className="mt-1 text-[11px] font-medium text-amber-700">{cand.reason}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-600 tabular-nums">
          Selected:{' '}
          <strong className="text-slate-900">
            {formatCents(selectedSumCents, auditCase.currencyCode)}
          </strong>
          {selectedFps.length > 0 && remainingShortfall > 0 && (
            <span className="ml-2 text-rose-600">
              (Leaves {formatCents(remainingShortfall, auditCase.currencyCode)} unrecovered gap)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectCase(auditCase)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            Inspect &amp; Ticket
          </button>
          <button
            type="button"
            onClick={() => onRejectManual(auditCase.id)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            None Match (Keep Pending)
          </button>
          <button
            type="button"
            disabled={selectedFps.length === 0}
            onClick={() => onConfirmManual(auditCase.id, selectedFps)}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirm Selected Credit{selectedFps.length > 1 ? 's' : ''}
          </button>
        </div>
      </div>
    </div>
  );
};

export const AuditQueues: React.FC<AuditQueuesProps> = ({
  report,
  activeTab,
  onTabChange,
  thresholds,
  onThresholdsChange,
  onSelectCase,
  onConfirmManual,
  onRejectManual,
  onUndoManual,
}) => {
  const [showThresholdControls, setShowThresholdControls] = useState(false);

  const pendingAndOverdue = report.cases.filter(
    (c) => c.status === 'overdue' || c.status === 'pending',
  );
  const needsReview = report.cases.filter((c) => c.status === 'needs_review');
  const rechargedCases = report.cases.filter((c) => c.status === 'recharged_alert');
  const matchedCases = report.cases.filter((c) => c.status === 'matched');
  const alertsTotalCount = rechargedCases.length + report.varianceAlerts.length;

  const tabs: {
    id: QueueTab;
    label: string;
    count: number;
    badgeTone: string;
  }[] = [
    {
      id: 'pending',
      label: 'Pending & Overdue',
      count: pendingAndOverdue.length,
      badgeTone:
        report.summary.overdueCount > 0
          ? 'bg-rose-100 text-rose-700'
          : 'bg-slate-100 text-slate-700',
    },
    {
      id: 'needs_review',
      label: 'Needs Review',
      count: needsReview.length,
      badgeTone:
        needsReview.length > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700',
    },
    {
      id: 'alerts',
      label: 'Recharged & Variance',
      count: alertsTotalCount,
      badgeTone:
        alertsTotalCount > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-700',
    },
    {
      id: 'matched',
      label: 'Confirmed',
      count: matchedCases.length,
      badgeTone:
        matchedCases.length > 0
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-slate-100 text-slate-700',
    },
  ];

  const renderVarianceRow = (alert: VarianceAlert) => (
    <div
      key={alert.id}
      className="rounded-xl border border-rose-200/80 bg-white p-4 shadow-xs flex flex-wrap items-start justify-between gap-3"
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              alert.kind === 'unexpected_fee'
                ? 'bg-rose-100 text-rose-800'
                : alert.kind === 'mom_spike'
                  ? 'bg-orange-100 text-orange-800'
                  : 'bg-rose-100 text-rose-800'
            }`}
          >
            {alert.kind === 'unexpected_fee' && <AlertCircle className="h-3 w-3" />}
            {alert.kind === 'mom_spike' && <TrendingUp className="h-3 w-3" />}
            {alert.kind === 'revived_charge' && <Flame className="h-3 w-3" />}
            {alert.kind === 'unexpected_fee'
              ? 'Unexpected Fee'
              : alert.kind === 'mom_spike'
                ? `MoM Spike +${alert.deltaPercent?.toFixed(1)}%`
                : 'Revived Charge'}
          </span>
          <span className="text-sm font-semibold text-slate-900">{alert.companyName}</span>
          <span className="text-xs text-slate-500">·</span>
          <span className="text-xs font-medium text-slate-700">{alert.productName}</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
            {alert.currentLine.invoiceNumber}
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{alert.reason}</p>
        {alert.currentLine.companyNameSource === 'description' && (
          <div className="mt-1 text-[11px] text-indigo-700">
            Client extracted from Partner-level Azure description.
          </div>
        )}
      </div>

      <div className="text-right">
        <div className="text-xs text-slate-500">Cost Impact ({alert.billingMonth})</div>
        <div className="text-base font-bold text-rose-700 tabular-nums">
          +{formatCents(alert.deltaCents, alert.currencyCode)}
        </div>
        <div className="text-[11px] text-slate-500 tabular-nums">
          Line Total: {formatCents(alert.currentLine.costTotalCents, alert.currencyCode)}
        </div>
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 pt-3">
        <div className="flex flex-wrap gap-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`inline-flex items-center gap-2 rounded-t-lg border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-indigo-600 bg-white text-indigo-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${tab.badgeTone}`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {activeTab === 'alerts' && (
          <button
            type="button"
            onClick={() => setShowThresholdControls((v) => !v)}
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Alert Thresholds
          </button>
        )}
      </div>

      {activeTab === 'alerts' && showThresholdControls && (
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-700">
            <span>Min MoM Delta ($):</span>
            <input
              type="number"
              min={0}
              step={10}
              value={Math.round(thresholds.minDeltaCents / 100)}
              onChange={(e) =>
                onThresholdsChange({
                  ...thresholds,
                  minDeltaCents: Math.max(0, Number(e.target.value) || 0) * 100,
                })
              }
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-slate-700">
            <span>Min Spike (%):</span>
            <input
              type="number"
              min={5}
              step={5}
              value={thresholds.spikePercent}
              onChange={(e) =>
                onThresholdsChange({
                  ...thresholds,
                  spikePercent: Math.max(1, Number(e.target.value) || 25),
                })
              }
              className="w-16 rounded border border-slate-300 bg-white px-2 py-1 tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={thresholds.detectUnexpectedFees}
              onChange={(e) =>
                onThresholdsChange({ ...thresholds, detectUnexpectedFees: e.target.checked })
              }
            />
            <span>Detect Late Fees</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={thresholds.detectRevivedCharges}
              onChange={(e) =>
                onThresholdsChange({ ...thresholds, detectRevivedCharges: e.target.checked })
              }
            />
            <span>Detect Revived Charges</span>
          </label>
        </div>
      )}

      <div className="p-4 space-y-3 bg-slate-50/40">
        {activeTab === 'pending' && (
          <>
            {pendingAndOverdue.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No missing or pending credits. All open items are either in Needs Review or
                Confirmed.
              </div>
            ) : (
              pendingAndOverdue.map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border bg-white p-4 shadow-xs ${
                    c.status === 'overdue' ? 'border-rose-200' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {c.status === 'overdue' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-800">
                            <AlertCircle className="h-3 w-3" />
                            Overdue {c.overdueMonths} {c.overdueMonths === 1 ? 'cycle' : 'cycles'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            <Clock className="h-3 w-3" />
                            Pending ({c.expectedMonth})
                          </span>
                        )}
                        <span className="text-sm font-semibold text-slate-900">
                          {c.companyName}
                        </span>
                        <span className="text-xs text-slate-500">·</span>
                        <span className="text-xs font-medium text-slate-700">{c.productLabel}</span>
                        {c.ticketNumber && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                            {c.ticketNumber}
                          </span>
                        )}
                        {c.originalInvoiceNumber && (
                          <span className="font-mono text-[11px] text-slate-500">
                            Orig Inv: {c.originalInvoiceNumber}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600">{c.reviewSummary}</p>
                      {c.note && <p className="mt-1 text-xs text-slate-500 italic">{c.note}</p>}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Still Unpaid</div>
                        <div className="text-base font-bold text-rose-700 tabular-nums">
                          {formatCents(c.gapCents, c.currencyCode)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.manuallyRejected && (
                          <button
                            type="button"
                            onClick={() => onUndoManual(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Re-open Review
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectCase(c)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Generate Chase Ticket
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'needs_review' && (
          <>
            {needsReview.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No ambiguous or partial credits awaiting manual review.
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    <strong>Zero Silent Mismatch Protection:</strong> Partial credits, split lines,
                    missing invoice refs, and duplicate same-amount credits never auto-confirm.
                    Check the exact line(s) below to confirm or keep pending.
                  </span>
                </div>
                {needsReview.map((c) => (
                  <ReviewCaseCard
                    key={c.id}
                    auditCase={c}
                    onSelectCase={onSelectCase}
                    onConfirmManual={onConfirmManual}
                    onRejectManual={onRejectManual}
                  />
                ))}
              </>
            )}
          </>
        )}

        {activeTab === 'alerts' && (
          <>
            {alertsTotalCount === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No recurring re-bill alerts or billing variance anomalies detected.
              </div>
            ) : (
              <div className="space-y-3">
                {rechargedCases.map((c) => {
                  const rechargedTotal = c.rechargedLines.reduce(
                    (acc, l) => acc + l.costTotalCents,
                    0,
                  );
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border-2 border-rose-300 bg-rose-50/30 p-4 shadow-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                              <Flame className="h-3 w-3" />
                              RECHARGED AFTER CREDIT
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              {c.companyName}
                            </span>
                            <span className="text-xs text-slate-500">·</span>
                            <span className="text-xs font-semibold text-slate-800">
                              {c.productLabel}
                            </span>
                            {c.ticketNumber && (
                              <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700 border border-rose-200">
                                {c.ticketNumber}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 text-xs text-slate-700">{c.reviewSummary}</p>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                            {c.originalLines[0] && (
                              <span className="rounded-md bg-white border border-slate-200 px-2 py-1 text-slate-700">
                                1. Billed {c.originalLines[0].billingMonth} (
                                {c.originalLines[0].invoiceNumber}):{' '}
                                <strong>
                                  {formatCents(
                                    c.originalLines[0].costTotalCents,
                                    c.currencyCode,
                                  )}
                                </strong>
                              </span>
                            )}
                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            {c.matchedCreditLines[0] && (
                              <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-1 text-emerald-800">
                                2. Credited {c.matchedCreditLines[0].billingMonth} (
                                {c.matchedCreditLines[0].invoiceNumber}):{' '}
                                <strong>
                                  {formatCents(
                                    c.matchedCreditLines[0].costTotalCents,
                                    c.currencyCode,
                                  )}
                                </strong>
                              </span>
                            )}
                            <ArrowRight className="h-3.5 w-3.5 text-rose-500" />
                            {c.rechargedLines.map((rl) => (
                              <span
                                key={rl.rowFingerprint}
                                className="rounded-md bg-rose-100 border border-rose-300 px-2 py-1 text-rose-900 font-semibold"
                              >
                                3. Recharged {rl.billingMonth} ({rl.invoiceNumber}):{' '}
                                {formatCents(rl.costTotalCents, rl.currencyCode)}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-2">
                          <div className="text-right">
                            <div className="text-xs text-rose-700 font-medium">Re-billed Again</div>
                            <div className="text-base font-bold text-rose-700 tabular-nums">
                              {formatCents(rechargedTotal, c.currencyCode)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectCase(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Copy Escalation Ticket
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {report.varianceAlerts.map(renderVarianceRow)}
              </div>
            )}
          </>
        )}

        {activeTab === 'matched' && (
          <>
            {matchedCases.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No confirmed credits yet.
              </div>
            ) : (
              matchedCases.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <ShieldCheck className="h-3 w-3" />
                          {c.matchRule}
                        </span>
                        <span className="text-sm font-semibold text-slate-900">
                          {c.companyName}
                        </span>
                        <span className="text-xs text-slate-500">·</span>
                        <span className="text-xs font-medium text-slate-700">{c.productLabel}</span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                        {c.originalInvoiceNumber && (
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono">
                            Orig: {c.originalInvoiceNumber}
                          </span>
                        )}
                        {c.matchedCreditLines.map((cl) => (
                          <span
                            key={cl.rowFingerprint}
                            className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-emerald-800"
                          >
                            Credit: {cl.invoiceNumber} ({formatCents(cl.costTotalCents, cl.currencyCode)})
                          </span>
                        ))}
                        {c.rebillLines.map((rb) => (
                          <span
                            key={rb.rowFingerprint}
                            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-indigo-800"
                          >
                            Rebill: {rb.invoiceNumber} ({formatCents(rb.costTotalCents, rb.currencyCode)})
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">Verified Credit</div>
                        <div className="text-base font-bold text-emerald-700 tabular-nums">
                          {formatCents(c.matchedAmountCents, c.currencyCode)}
                        </div>
                        {c.gapCents > 0 && (
                          <div className="text-[11px] font-semibold text-amber-700 tabular-nums">
                            Remaining Gap: {formatCents(c.gapCents, c.currencyCode)}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {c.manuallyConfirmed && (
                          <button
                            type="button"
                            onClick={() => onUndoManual(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Undo Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectCase(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View Chain
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
};
