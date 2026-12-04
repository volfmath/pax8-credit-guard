import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Lock,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ImportedFileMeta } from '../storage';

interface DropzoneUploaderProps {
  files: ImportedFileMeta[];
  totalLines: number;
  months: string[];
  compact: boolean;
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadDemo: () => void;
  onRemoveFile: (fileName: string) => void;
  onClearAll: () => void;
}

export const DropzoneUploader: React.FC<DropzoneUploaderProps> = ({
  files,
  totalLines,
  months,
  compact,
  onFilesSelected,
  onLoadDemo,
  onRemoveFile,
  onClearAll,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const triggerFilePicker = () => {
    inputRef.current?.click();
  };

  if (compact) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border transition-colors ${
          dragging
            ? 'border-indigo-500 bg-indigo-50/70'
            : 'border-slate-200 bg-white'
        } p-4 shadow-xs`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onFilesSelected(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
              Loaded CSVs ({files.length})
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
              {totalLines} deduplicated lines · {months.length} billing {months.length === 1 ? 'cycle' : 'cycles'}
            </span>
            {months.map((m) => (
              <span
                key={m}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-mono text-slate-700"
              >
                {m}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={triggerFilePicker}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Add More CSVs
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Reset to 3-Month Demo
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local Data
            </button>
          </div>
        </div>

        {files.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {files.map((f) => (
              <div
                key={f.fileName}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
              >
                <span className="font-medium text-slate-800">{f.fileName}</span>
                <span className="text-slate-500 tabular-nums">
                  {f.addedRows} rows
                  {f.duplicateRows > 0 ? ` (${f.duplicateRows} dupes skipped)` : ''}
                </span>
                {f.isDemo && (
                  <span className="rounded bg-indigo-100 px-1.5 py-0.2 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                    Demo
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onRemoveFile(f.fileName)}
                  title={`Remove ${f.fileName}`}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="mx-auto max-w-3xl text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
          <Lock className="h-3.5 w-3.5" />
          100% Browser-Local · Zero Upload (Verify in DevTools Network Tab)
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Stop hunting across 4 months of Pax8 CSVs for missing credit memos.
        </h1>

        <p className="mt-3 text-base leading-relaxed text-slate-600">
          Drop 2–6 months of Pax8 invoice CSVs right in your browser. Instantly link{' '}
          <span className="font-semibold text-slate-800">credited invoices</span>,{' '}
          <span className="font-semibold text-slate-800">credit memos</span>,{' '}
          <span className="font-semibold text-slate-800">rebills</span>, and{' '}
          <span className="font-semibold text-slate-800">recurring overcharges</span>—without
          paying $299/mo for a full PSA reconciliation suite.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onLoadDemo}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Try with 3-Month Sample Data
          </button>

          <button
            type="button"
            onClick={triggerFilePicker}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50 cursor-pointer"
          >
            <Upload className="h-4 w-4 text-slate-600" />
            Drop Your Pax8 CSVs (Local Only)
          </button>
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={triggerFilePicker}
        className={`mt-7 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition-colors ${
          dragging
            ? 'border-indigo-500 bg-indigo-50/70'
            : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-slate-50'
        }`}
      >
        <FileSpreadsheet className="h-9 w-9 text-slate-400" />
        <p className="mt-2 text-sm font-medium text-slate-700">
          Drag &amp; drop 2–6 monthly Pax8 Invoice Detail CSV files here, or click to browse
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Auto-detects Pax8 headers, extracts Azure end-customers from descriptions, deduplicates
          via SHA-256 fingerprints, and never sends a single byte off your machine.
        </p>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Zero Silent Mismatch
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Only unique InvoiceRef or Subscription+ExactAmount matches auto-confirm. Partial credits
            and duplicate same-amount lines always pause for human review.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-rose-700">
            Recurrence &amp; Spike Guard
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Catches when a credited &ldquo;free&rdquo; license quietly bills again next cycle, plus
            unexpected ACH late fees and flat-seat cost spikes.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            1-Click Ticket Evidence
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Export an audit-ready CSV or copy a structured Pax8 Billing Support escalation email
            citing every invoice number, date, and shortfall.
          </p>
        </div>
      </div>
    </div>
  );
};
