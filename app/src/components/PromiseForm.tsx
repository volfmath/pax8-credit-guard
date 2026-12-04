import React, { useState } from 'react';
import { Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { formatCents, parseCurrencyToCents } from '../core/money';
import type { CreditPromise } from '../core/types';

interface PromiseFormProps {
  promises: CreditPromise[];
  knownCompanies: string[];
  defaultExpectedMonth: string;
  onAddPromise: (promise: CreditPromise) => void;
  onDeletePromise: (id: string) => void;
}

export const PromiseForm: React.FC<PromiseFormProps> = ({
  promises,
  knownCompanies,
  defaultExpectedMonth,
  onAddPromise,
  onDeletePromise,
}) => {
  const [open, setOpen] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [productKeyword, setProductKeyword] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [expectedMonth, setExpectedMonth] = useState(defaultExpectedMonth);
  const [ticketNumber, setTicketNumber] = useState('');
  const [originalInvoiceNumber, setOriginalInvoiceNumber] = useState('');
  const [subscriptionId, setSubscriptionId] = useState('');
  const [recurrenceGuard, setRecurrenceGuard] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cents = parseCurrencyToCents(amountInput);
    if (!companyName.trim()) {
      setError('Company name is required.');
      return;
    }
    if (cents === null || cents <= 0) {
      setError('Enter a valid positive promised credit amount (e.g. 360.00).');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(expectedMonth)) {
      setError('Expected month must be in YYYY-MM format.');
      return;
    }

    const newPromise: CreditPromise = {
      id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      companyName: companyName.trim(),
      productKeyword: productKeyword.trim(),
      subscriptionId: subscriptionId.trim() || undefined,
      originalInvoiceNumber: originalInvoiceNumber.trim() || undefined,
      ticketNumber: ticketNumber.trim() || undefined,
      promisedAmountCents: cents,
      currencyCode,
      expectedMonth,
      recurrenceGuard,
      note: note.trim(),
    };

    onAddPromise(newPromise);
    setCompanyName('');
    setProductKeyword('');
    setAmountInput('');
    setTicketNumber('');
    setOriginalInvoiceNumber('');
    setSubscriptionId('');
    setNote('');
    setOpen(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Promised Credits &amp; Open Pax8 Tickets ({promises.length})
          </h2>
          <p className="text-xs text-slate-500">
            Track credits promised by Pax8 support alongside auto-detected &ldquo;Credited&rdquo;
            invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {open ? 'Hide Form' : 'Log Promised Credit'}
        </button>
      </div>

      {open && (
        <form
          onSubmit={handleSubmit}
          className="border-t border-slate-200 bg-slate-50/70 px-4 py-4 space-y-3"
        >
          <datalist id="known-companies-list">
            {knownCompanies.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Company Name <span className="text-rose-600">*</span>
              </span>
              <input
                type="text"
                list="known-companies-list"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Northstar Legal"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Product / SKU Keyword</span>
              <input
                type="text"
                value={productKeyword}
                onChange={(e) => setProductKeyword(e.target.value)}
                placeholder="e.g. Microsoft 365 Copilot"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Promised Credit Amount <span className="text-rose-600">*</span>
              </span>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="360.00"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                />
                <select
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="USD">USD</option>
                  <option value="CAD">CAD</option>
                  <option value="GBP">GBP</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Expected Billing Month <span className="text-rose-600">*</span>
              </span>
              <input
                type="month"
                value={expectedMonth}
                onChange={(e) => setExpectedMonth(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Pax8 Ticket #</span>
              <input
                type="text"
                value={ticketNumber}
                onChange={(e) => setTicketNumber(e.target.value)}
                placeholder="e.g. #PX-88241"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Original Invoice # (Tier 1 Match)
              </span>
              <input
                type="text"
                value={originalInvoiceNumber}
                onChange={(e) => setOriginalInvoiceNumber(e.target.value)}
                placeholder="e.g. 2026-102-004122"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">
                Subscription ID (Tier 2 Match)
              </span>
              <input
                type="text"
                value={subscriptionId}
                onChange={(e) => setSubscriptionId(e.target.value)}
                placeholder="e.g. sub-nsl-cop-01"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-mono focus:border-indigo-500 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Notes</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Promo terms or support rep note"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={recurrenceGuard}
                onChange={(e) => setRecurrenceGuard(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
              <span>
                <strong>Recurrence Guard</strong> — Alert if Pax8 re-bills this subscription in a
                future month after the credit lands
              </span>
            </label>

            <div className="flex items-center gap-2">
              {error && <span className="text-xs font-medium text-rose-600">{error}</span>}
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                Save Promise
              </button>
            </div>
          </div>
        </form>
      )}

      {promises.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-2.5">
          {promises.map((p) => (
            <div
              key={p.id}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs"
            >
              <span className="font-semibold text-slate-800">{p.companyName}</span>
              <span className="text-slate-600 tabular-nums">
                {formatCents(p.promisedAmountCents, p.currencyCode)}
              </span>
              {p.ticketNumber && (
                <span className="font-mono text-[11px] text-slate-500">{p.ticketNumber}</span>
              )}
              <span className="text-[11px] text-slate-500">exp {p.expectedMonth}</span>
              {p.recurrenceGuard && (
                <span
                  title="Recurrence Guard enabled"
                  className="rounded bg-rose-100 px-1.5 py-0.2 text-[10px] font-semibold text-rose-700"
                >
                  Guard
                </span>
              )}
              <button
                type="button"
                onClick={() => onDeletePromise(p.id)}
                title="Remove promise"
                className="rounded p-0.5 text-slate-400 hover:bg-rose-100 hover:text-rose-700 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
