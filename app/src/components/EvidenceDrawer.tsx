import React, { useState } from 'react';
import { Check, Copy, Download, FileText, X } from 'lucide-react';
import { exportDisputeCsv, generateCaseEscalationText } from '../core/exporter';
import { formatCents } from '../core/money';
import type { CreditAuditCase, NormalizedBillingLine } from '../core/types';

interface EvidenceDrawerProps {
  auditCase: CreditAuditCase | null;
  onClose: () => void;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const LineListSection: React.FC<{
  title: string;
  badgeColor: string;
  lines: NormalizedBillingLine[];
}> = ({ title, badgeColor, lines }) => {
  if (lines.length === 0) return null;
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${badgeColor}`} />
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {title} ({lines.length})
        </h4>
      </div>
      <div className="space-y-2">
        {lines.map((l) => (
          <div
            key={l.rowFingerprint}
            className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold text-slate-900">{l.invoiceNumber}</span>
                <span className="text-slate-500">{l.invoiceDate}</span>
                <span className="rounded bg-white border border-slate-200 px-1.5 py-0.2 text-[10px] uppercase text-slate-600">
                  {l.invoiceStatus} · {l.itemType}
                </span>
              </div>
              <span
                className={`font-bold tabular-nums ${
                  l.costTotalCents < 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {formatCents(l.costTotalCents, l.currencyCode)}
              </span>
            </div>
            <div className="mt-1 font-medium text-slate-800">{l.productName}</div>
            {l.description && <div className="mt-0.5 text-[11px] text-slate-600">{l.description}</div>}
            <div className="mt-1 flex flex-wrap gap-3 text-[10px] font-mono text-slate-400">
              <span>src: {l.sourceFileName}:{l.sourceRowIndex}</span>
              {l.subscriptionId && <span>sub: {l.subscriptionId}</span>}
              <span>sha256: {l.rowFingerprint.slice(0, 12)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const EvidenceDrawer: React.FC<EvidenceDrawerProps> = ({ auditCase, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!auditCase) return null;

  const ticketText = generateCaseEscalationText(auditCase);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ticketText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for non-secure contexts
      const textarea = document.createElement('textarea');
      textarea.value = ticketText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportDisputeCsv([auditCase], []);
    const safeSlug = auditCase.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(
      `pax8-dispute-${safeSlug}-${auditCase.expectedMonth}.csv`,
      '\uFEFF' + csv,
      'text/csv;charset=utf-8;',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-slate-700">
                {auditCase.status.replace('_', ' ')}
              </span>
              {auditCase.ticketNumber && (
                <span className="font-mono text-xs font-semibold text-indigo-700">
                  {auditCase.ticketNumber}
                </span>
              )}
            </div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">
              {auditCase.companyName} — {auditCase.productLabel}
            </h3>
            <p className="text-xs text-slate-500">
              Target: {formatCents(auditCase.targetAmountCents, auditCase.currencyCode)} · Expected{' '}
              {auditCase.expectedMonth} · Match Rule: {auditCase.matchRule}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
            <div className="font-semibold text-slate-900 mb-1">Audit Assessment</div>
            <p>{auditCase.reviewSummary}</p>
            {auditCase.note && <p className="mt-1 text-slate-500">Note: {auditCase.note}</p>}
          </div>

          <LineListSection
            title="1. Original Billed / Credited Invoice Line(s)"
            badgeColor="bg-slate-500"
            lines={auditCase.originalLines}
          />

          <LineListSection
            title="2. Verified Credit Memo Line(s)"
            badgeColor="bg-emerald-500"
            lines={auditCase.matchedCreditLines}
          />

          <LineListSection
            title="3. Associated Rebill Invoice Line(s)"
            badgeColor="bg-indigo-500"
            lines={auditCase.rebillLines}
          />

          <LineListSection
            title="4. Recharged Again (Recurrence Guard Alert)"
            badgeColor="bg-rose-600"
            lines={auditCase.rechargedLines}
          />

          {auditCase.candidateLines.length > 0 && (
            <LineListSection
              title="Unverified Candidate Credit Line(s)"
              badgeColor="bg-amber-500"
              lines={auditCase.candidateLines.map((c) => c.line)}
            />
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <FileText className="h-4 w-4 text-indigo-600" />
                Copy-Ready Pax8 Billing Support Ticket / Email
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Case CSV
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied!' : 'Copy Ticket Text'}
                </button>
              </div>
            </div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
              {ticketText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
