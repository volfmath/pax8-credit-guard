import React, { useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { REQUIRED_COLUMNS } from '../core/csvParser';
import type {
  CanonicalColumnKey,
  ColumnMapping,
  CsvParseInspection,
} from '../core/types';

interface ColumnMapperModalProps {
  inspection: CsvParseInspection;
  onConfirm: (mapping: ColumnMapping) => void;
  onCancel: () => void;
}

const FIELD_META: { key: CanonicalColumnKey; label: string; required?: boolean }[] = [
  { key: 'invoiceNumber', label: 'Invoice Number', required: true },
  { key: 'invoiceDate', label: 'Invoice Date', required: true },
  { key: 'companyName', label: 'Company / Customer Name', required: true },
  { key: 'costTotalCents', label: 'Partner Cost Total (Credits Negative)', required: true },
  { key: 'invoiceStatus', label: 'Invoice Status (Approved / Credited)' },
  { key: 'productName', label: 'Product / SKU Name' },
  { key: 'subscriptionId', label: 'Subscription ID' },
  { key: 'itemType', label: 'Item Type (subscription / invoice-credit / ...)' },
  { key: 'quantity', label: 'Quantity / Seats' },
  { key: 'currencyCode', label: 'Currency Code' },
  { key: 'description', label: 'Description / Memo' },
];

export const ColumnMapperModal: React.FC<ColumnMapperModalProps> = ({
  inspection,
  onConfirm,
  onCancel,
}) => {
  const [mapping, setMapping] = useState<ColumnMapping>({ ...inspection.detectedMapping });

  const missingNow = REQUIRED_COLUMNS.filter((req) => !mapping[req]);
  const previewRows = inspection.rawRows.slice(0, 3);

  const handleSelect = (key: CanonicalColumnKey, value: string) => {
    setMapping((prev) => ({
      ...prev,
      [key]: value || undefined,
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-amber-100 p-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Map CSV Columns — {inspection.fileName}
              </h2>
              <p className="text-xs text-slate-500">
                Some required Pax8 headers could not be auto-detected. Map them once and we&apos;ll
                remember your layout in localStorage.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FIELD_META.map((field) => {
              const isMissing = field.required && !mapping[field.key];
              return (
                <label key={field.key} className="block">
                  <span className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span>
                      {field.label}
                      {field.required && <span className="ml-1 text-rose-600">*</span>}
                    </span>
                    {isMissing && (
                      <span className="text-[11px] font-semibold text-rose-600">Required</span>
                    )}
                  </span>
                  <select
                    value={mapping[field.key] ?? ''}
                    onChange={(e) => handleSelect(field.key, e.target.value)}
                    className={`mt-1 w-full rounded-lg border px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isMissing
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <option value="">— Not mapped —</option>
                    {inspection.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>

          {previewRows.length > 0 && (
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Sample Rows Preview ({inspection.rawRows.length} total rows detected)
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      {inspection.headers.slice(0, 8).map((h) => (
                        <th
                          key={h}
                          className="whitespace-nowrap px-3 py-2 text-left font-medium text-slate-600"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {inspection.headers.slice(0, 8).map((h) => (
                          <td
                            key={h}
                            className="max-w-[180px] truncate px-3 py-1.5 text-slate-700"
                          >
                            {row[h] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-xs text-slate-500">
            {missingNow.length > 0
              ? `Map ${missingNow.length} required field(s) to continue.`
              : 'All required fields mapped.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Skip File
            </button>
            <button
              type="button"
              disabled={missingNow.length > 0}
              onClick={() => onConfirm(mapping)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              Save Mapping &amp; Import
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
