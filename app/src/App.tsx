import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Download,
  Flame,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  exportDisputeCsv,
  formatCurrencyBuckets,
  generateBatchEscalationText,
  inspectCsvText,
  mergeAndDeduplicateLines,
  normalizeCsvRows,
  parseCsvText,
  runCreditAudit,
} from './core';
import type {
  ColumnMapping,
  CreditAuditCase,
  CreditPromise,
  CsvParseInspection,
  ManualResolution,
  NormalizedBillingLine,
  VarianceThresholds,
} from './core/types';
import { DEMO_CSV_FILES, DEMO_PROMISES } from './fixtures/demoData';
import { AuditQueues, type QueueTab } from './components/AuditQueues';
import { ColumnMapperModal } from './components/ColumnMapperModal';
import { DropzoneUploader } from './components/DropzoneUploader';
import { EarlyAccessBanner } from './components/EarlyAccessBanner';
import { EvidenceDrawer } from './components/EvidenceDrawer';
import { PromiseForm } from './components/PromiseForm';
import {
  clearAllLocalData,
  loadSavedColumnMapping,
  loadStoredFiles,
  loadStoredLines,
  loadStoredPromises,
  loadStoredResolutions,
  loadStoredThresholds,
  saveColumnMapping,
  saveStoredFiles,
  saveStoredLines,
  saveStoredPromises,
  saveStoredResolutions,
  saveStoredThresholds,
  type ImportedFileMeta,
} from './storage';

function triggerDownload(filename: string, content: string, mimeType: string) {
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

export function App() {
  const [lines, setLines] = useState<NormalizedBillingLine[]>(() => loadStoredLines());
  const [files, setFiles] = useState<ImportedFileMeta[]>(() => loadStoredFiles());
  const [promises, setPromises] = useState<CreditPromise[]>(() => loadStoredPromises());
  const [resolutions, setResolutions] = useState<Record<string, ManualResolution>>(() =>
    loadStoredResolutions(),
  );
  const [savedMapping, setSavedMapping] = useState<ColumnMapping>(() => loadSavedColumnMapping());
  const [thresholds, setThresholds] = useState<VarianceThresholds>(() => loadStoredThresholds());

  const [pendingInspections, setPendingInspections] = useState<CsvParseInspection[]>([]);
  const [activeTab, setActiveTab] = useState<QueueTab>('pending');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedBatch, setCopiedBatch] = useState(false);

  // Sync to localStorage
  useEffect(() => saveStoredLines(lines), [lines]);
  useEffect(() => saveStoredFiles(files), [files]);
  useEffect(() => saveStoredPromises(promises), [promises]);
  useEffect(() => saveStoredResolutions(resolutions), [resolutions]);
  useEffect(() => saveStoredThresholds(thresholds), [thresholds]);

  const report = useMemo(
    () =>
      runCreditAudit({
        lines,
        promises,
        manualResolutions: resolutions,
        varianceThresholds: thresholds,
      }),
    [lines, promises, resolutions, thresholds],
  );

  const selectedCase: CreditAuditCase | null = useMemo(
    () => report.cases.find((c) => c.id === selectedCaseId) ?? null,
    [report.cases, selectedCaseId],
  );

  const knownCompanies = useMemo(
    () => Array.from(new Set(lines.map((l) => l.companyName))).sort(),
    [lines],
  );

  const defaultExpectedMonth = useMemo(() => {
    if (report.latestMonth) return report.latestMonth;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, [report.latestMonth]);

  const ingestNormalizedLines = (
    fileName: string,
    incoming: NormalizedBillingLine[],
    isDemo = false,
  ) => {
    setLines((prevLines) => {
      const deduped = mergeAndDeduplicateLines(prevLines, incoming);
      const months = Array.from(new Set(incoming.map((l) => l.billingMonth))).sort();

      setFiles((prevFiles) => {
        const filtered = prevFiles.filter((f) => f.fileName !== fileName);
        return [
          ...filtered,
          {
            fileName,
            addedRows: deduped.addedCount,
            duplicateRows: deduped.duplicateCount,
            months,
            importedAt: new Date().toISOString(),
            isDemo,
          },
        ];
      });

      if (deduped.duplicateCount > 0) {
        setNotice(
          `Imported ${fileName}: ${deduped.addedCount} new line(s), ${deduped.duplicateCount} duplicate(s) skipped by SHA-256 fingerprint.`,
        );
      } else {
        setNotice(`Imported ${fileName}: ${deduped.addedCount} line(s) parsed locally.`);
      }

      return deduped.mergedLines;
    });
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incomingFiles = Array.from(fileList);
    const needsMappingQueue: CsvParseInspection[] = [];

    for (const file of incomingFiles) {
      const text = await file.text();
      const inspection = inspectCsvText(text, file.name, savedMapping);
      if (inspection.missingRequired.length > 0) {
        needsMappingQueue.push(inspection);
      } else {
        const parsed = normalizeCsvRows(
          inspection.rawRows,
          file.name,
          inspection.detectedMapping,
        );
        ingestNormalizedLines(file.name, parsed.lines, false);
      }
    }

    if (needsMappingQueue.length > 0) {
      setPendingInspections((prev) => [...prev, ...needsMappingQueue]);
    }
  };

  const handleConfirmColumnMapping = (mapping: ColumnMapping) => {
    const current = pendingInspections[0];
    if (!current) return;

    const mergedMapping = { ...savedMapping, ...mapping };
    setSavedMapping(mergedMapping);
    saveColumnMapping(mergedMapping);

    const parsed = normalizeCsvRows(current.rawRows, current.fileName, mapping);
    ingestNormalizedLines(current.fileName, parsed.lines, false);
    setPendingInspections((prev) => prev.slice(1));
  };

  const handleLoadDemo = () => {
    let merged: NormalizedBillingLine[] = [];
    const demoFilesMeta: ImportedFileMeta[] = [];

    for (const demoFile of DEMO_CSV_FILES) {
      const { result } = parseCsvText(demoFile.content, demoFile.fileName);
      if (!result) continue;
      const deduped = mergeAndDeduplicateLines(merged, result.lines);
      merged = deduped.mergedLines;
      demoFilesMeta.push({
        fileName: demoFile.fileName,
        addedRows: deduped.addedCount,
        duplicateRows: deduped.duplicateCount,
        months: Array.from(new Set(result.lines.map((l) => l.billingMonth))).sort(),
        importedAt: new Date().toISOString(),
        isDemo: true,
      });
    }

    setLines(merged);
    setFiles(demoFilesMeta);
    setPromises(DEMO_PROMISES);
    setResolutions({});
    setSelectedCaseId(null);
    setActiveTab('pending');
    setNotice(
      'Loaded 3-month fictional Pax8 dataset (2026-09 → 2026-11, 35 lines across 4 clients). All 5 pain-point scenarios are live.',
    );
  };

  const handleRemoveFile = (fileName: string) => {
    setLines((prev) => prev.filter((l) => l.sourceFileName !== fileName));
    setFiles((prev) => prev.filter((f) => f.fileName !== fileName));
    setNotice(`Removed ${fileName} from local browser state.`);
  };

  const handleClearAll = () => {
    clearAllLocalData();
    setLines([]);
    setFiles([]);
    setPromises([]);
    setResolutions({});
    setSelectedCaseId(null);
    setNotice('All local invoice data and promises have been wiped from this browser.');
  };

  const handleConfirmManual = (caseId: string, lineFingerprints: string[]) => {
    setResolutions((prev) => ({
      ...prev,
      [caseId]: {
        action: 'confirm',
        lineFingerprints,
        resolvedAt: new Date().toISOString(),
      },
    }));
    setNotice('Credit match confirmed manually. Audit totals recalculated.');
  };

  const handleRejectManual = (caseId: string) => {
    setResolutions((prev) => ({
      ...prev,
      [caseId]: {
        action: 'reject',
        lineFingerprints: [],
        resolvedAt: new Date().toISOString(),
      },
    }));
    setNotice('Candidate credits dismissed. Case moved back to Pending / Overdue.');
  };

  const handleUndoManual = (caseId: string) => {
    setResolutions((prev) => {
      const next = { ...prev };
      delete next[caseId];
      return next;
    });
    setNotice('Manual decision reverted. Case returned to deterministic evaluation.');
  };

  const handleExportFullCsv = () => {
    const csv = exportDisputeCsv(report.cases, report.varianceAlerts);
    const stamp = report.latestMonth ?? new Date().toISOString().slice(0, 10);
    triggerDownload(
      `pax8-credit-guard-dispute-pack-${stamp}.csv`,
      '\uFEFF' + csv,
      'text/csv;charset=utf-8;',
    );
  };

  const handleCopyBatchEmail = async () => {
    const text = generateBatchEscalationText(report.cases, report.varianceAlerts);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 2000);
    } catch {
      // Fallback
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedBatch(true);
      setTimeout(() => setCopiedBatch(false), 2000);
    }
  };

  const hasData = lines.length > 0 || promises.length > 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-slate-900">
                  Pax8 Credit Guard
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  Stage 0 · Local CSV Auditor
                </span>
              </div>
              <div className="hidden sm:flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                <Lock className="h-3 w-3" />
                Zero Upload — 100% Client-Side Processing
              </div>
            </div>
          </div>

          {hasData && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyBatchEmail}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {copiedBatch ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedBatch ? 'Escalation Email Copied' : 'Copy Full Escalation Email'}
              </button>
              <button
                type="button"
                onClick={handleExportFullCsv}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-xs cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export Dispute CSV
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-2.5 text-xs text-indigo-900">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-semibold text-indigo-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <DropzoneUploader
          files={files}
          totalLines={lines.length}
          months={report.months}
          compact={hasData}
          onFilesSelected={handleFilesSelected}
          onLoadDemo={handleLoadDemo}
          onRemoveFile={handleRemoveFile}
          onClearAll={handleClearAll}
        />

        {hasData && (
          <>
            {/* KPI Summary Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => setActiveTab('pending')}
                className="rounded-xl border border-rose-200 bg-white p-4 text-left shadow-xs hover:border-rose-300 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Overdue / Missing Credits
                  </span>
                  <AlertCircle className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">
                  {formatCurrencyBuckets(report.summary.overdueAmountByCurrency)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {report.summary.overdueCount} overdue · {report.summary.pendingCount} pending
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('needs_review')}
                className="rounded-xl border border-amber-200 bg-white p-4 text-left shadow-xs hover:border-amber-300 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Needs Human Review
                  </span>
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
                  {formatCurrencyBuckets(report.summary.needsReviewAmountByCurrency)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {report.summary.needsReviewCount} case(s) · 0 silent mismatches
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('alerts')}
                className="rounded-xl border border-rose-200 bg-white p-4 text-left shadow-xs hover:border-rose-300 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Recharged &amp; Variance Alerts
                  </span>
                  <Flame className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-rose-700 tabular-nums">
                  {report.summary.rechargedAlertCount + report.summary.varianceAlertCount}
                  <span className="ml-1.5 text-sm font-semibold text-slate-500">alerts</span>
                </div>
                <div className="mt-1 text-xs text-slate-500 tabular-nums">
                  {report.summary.rechargedAlertCount} recharged (
                  {formatCurrencyBuckets(report.summary.rechargedAmountByCurrency)}) ·{' '}
                  {report.summary.varianceAlertCount} variance
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('matched')}
                className="rounded-xl border border-emerald-200 bg-white p-4 text-left shadow-xs hover:border-emerald-300 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Verified Credits Closed
                  </span>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                  {formatCurrencyBuckets(report.summary.matchedAmountByCurrency)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {report.summary.matchedCount} verified case(s)
                </div>
              </button>
            </div>

            <PromiseForm
              promises={promises}
              knownCompanies={knownCompanies}
              defaultExpectedMonth={defaultExpectedMonth}
              onAddPromise={(p) => {
                setPromises((prev) => [p, ...prev]);
                setNotice(`Added promised credit for ${p.companyName}.`);
              }}
              onDeletePromise={(id) => {
                setPromises((prev) => prev.filter((p) => p.id !== id));
              }}
            />

            <AuditQueues
              report={report}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              thresholds={thresholds}
              onThresholdsChange={setThresholds}
              onSelectCase={(c) => setSelectedCaseId(c.id)}
              onConfirmManual={handleConfirmManual}
              onRejectManual={handleRejectManual}
              onUndoManual={handleUndoManual}
            />
          </>
        )}

        <EarlyAccessBanner />

        <footer className="pb-6 text-center text-xs text-slate-400">
          Pax8 Credit Guard (Stage 0) · Independent MSP billing utility, not affiliated with Pax8
          Inc. · All CSV parsing runs locally inside your browser.
        </footer>
      </main>

      {pendingInspections[0] && (
        <ColumnMapperModal
          inspection={pendingInspections[0]}
          onConfirm={handleConfirmColumnMapping}
          onCancel={() => setPendingInspections((prev) => prev.slice(1))}
        />
      )}

      <EvidenceDrawer auditCase={selectedCase} onClose={() => setSelectedCaseId(null)} />
    </div>
  );
}

export default App;
