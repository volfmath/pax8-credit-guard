import React, { useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Lock, Mail, Sparkles } from 'lucide-react';
import {
  loadEarlyAccess,
  saveEarlyAccess,
  type EarlyAccessSubmission,
} from '../storage';

const DEFAULT_WEB3FORMS_KEY = 'eafc7ab1-d6ac-4c1f-85e8-9d1bac5bbadf';
const WEB3FORMS_KEY = (
  (import.meta.env.VITE_WEB3FORMS_KEY as string | undefined) ?? DEFAULT_WEB3FORMS_KEY
).trim();
const EARLY_ACCESS_ENDPOINT = (
  import.meta.env.VITE_EARLY_ACCESS_ENDPOINT as string | undefined
)?.trim();
const EARLY_ACCESS_FORM_URL = (
  import.meta.env.VITE_EARLY_ACCESS_FORM_URL as string | undefined
)?.trim();
const WAITLIST_EMAIL = (
  import.meta.env.VITE_WAITLIST_EMAIL as string | undefined
)?.trim();

function buildPrefilledFormUrl(baseUrl: string, payload: EarlyAccessSubmission): string {
  try {
    const url = new URL(baseUrl);
    url.searchParams.set('email', payload.email);
    url.searchParams.set('monthlyHours', payload.monthlyHours);
    url.searchParams.set('willingness', payload.willingness);
    return url.toString();
  } catch {
    return baseUrl;
  }
}

function buildMailtoUrl(to: string, payload: EarlyAccessSubmission): string {
  const subject = encodeURIComponent('Pax8 Credit Guard — Stage 1 API Beta Early Access');
  const body = encodeURIComponent(
    `Hi,\n\nI'd like to reserve a $29/mo founding MSP spot for the read-only Pax8 API auto-sync beta.\n\n` +
      `Work Email: ${payload.email}\n` +
      `Monthly Pax8 Audit Time: ${payload.monthlyHours}\n` +
      `Interest ($59/mo, $29 early bird): ${payload.willingness}\n`,
  );
  return `mailto:${to}?subject=${subject}&body=${body}`;
}

export const EarlyAccessBanner: React.FC = () => {
  const [saved, setSaved] = useState<EarlyAccessSubmission | null>(() => loadEarlyAccess());
  const [email, setEmail] = useState('');
  const [monthlyHours, setMonthlyHours] = useState('1-3 hrs/mo');
  const [willingness, setWillingness] = useState('Yes — ready to test $59/mo ($29 early bird)');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) {
      setStatusMessage('Please enter a valid work email address.');
      return;
    }

    const payload: EarlyAccessSubmission = {
      email: email.trim(),
      monthlyHours,
      willingness,
      submittedAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setStatusMessage('');

    try {
      if (WEB3FORMS_KEY) {
        const res = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: WEB3FORMS_KEY,
            subject: 'Pax8 Credit Guard — Stage 1 API Beta Early Access',
            from_name: 'Pax8 Credit Guard Waitlist',
            ...payload,
          }),
        });
        const data = (await res.json().catch(() => null)) as { success?: boolean } | null;
        if (!res.ok || data?.success === false) {
          throw new Error(`Web3Forms error (${res.status})`);
        }
        setStatusMessage(
          'Request submitted! We will reach out when read-only Pax8 API beta opens.',
        );
      } else if (EARLY_ACCESS_ENDPOINT) {
        const res = await fetch(EARLY_ACCESS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        setStatusMessage(
          'Request submitted! We will reach out when read-only Pax8 API beta opens.',
        );
      } else if (EARLY_ACCESS_FORM_URL) {
        window.open(buildPrefilledFormUrl(EARLY_ACCESS_FORM_URL, payload), '_blank', 'noopener');
        setStatusMessage(
          'Opened external waitlist form in a new tab with your details pre-filled (zero invoice data included).',
        );
      } else {
        setStatusMessage(
          'Saved locally in your browser (no external endpoint configured — zero network calls made).',
        );
      }
      saveEarlyAccess(payload);
      setSaved(payload);
    } catch {
      saveEarlyAccess(payload);
      setSaved(payload);
      setStatusMessage(
        'Saved locally. Network submission failed — you can copy or email the waitlist note below.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySubmission = async () => {
    if (!saved) return;
    const text = `Pax8 Credit Guard — API Beta Early Access\nEmail: ${saved.email}\nMonthly Pax8 audit time: ${saved.monthlyHours}\nInterest ($59/mo, $29 early bird): ${saved.willingness}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <section className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 sm:p-7 text-white shadow-sm">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6 space-y-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 px-3 py-1 text-xs font-semibold text-indigo-200">
            <Sparkles className="h-3.5 w-3.5" />
            Stage 1 Early Access · Read-Only Pax8 API Sync
          </div>
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            Want this to run automatically every 6th of the month?
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            We&apos;re testing a lightweight <strong className="text-white">$59/mo</strong>{' '}
            subscription (<strong className="text-emerald-300">$29/mo locked</strong> for the first
            10 founding MSPs) that connects read-only to Pax8 Public API v1, rolls over open credit
            promises across unlimited billing months, and emails a 1-click dispute pack within 24
            hours of invoice lock—no PSA sync bloat.
          </p>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Lock className="h-3.5 w-3.5 text-emerald-400" />
            Optional waitlist only — zero invoice, client, or CSV data is ever attached.
          </div>
        </div>

        <div className="lg:col-span-6">
          {saved ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-5 space-y-3">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                <CheckCircle2 className="h-5 w-5" />
                Early Access Interest Recorded
              </div>
              <div className="text-xs text-slate-200 space-y-1">
                <div>
                  <span className="text-slate-400">Email:</span> {saved.email}
                </div>
                <div>
                  <span className="text-slate-400">Monthly Pax8 Billing Audit Time:</span>{' '}
                  {saved.monthlyHours}
                </div>
                <div>
                  <span className="text-slate-400">API Auto-Sync Interest:</span>{' '}
                  {saved.willingness}
                </div>
              </div>
              {statusMessage && <p className="text-xs text-emerald-200/90">{statusMessage}</p>}
              <div className="flex flex-wrap gap-2 pt-1">
                {EARLY_ACCESS_FORM_URL && (
                  <a
                    href={buildPrefilledFormUrl(EARLY_ACCESS_FORM_URL, saved)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Waitlist Form
                  </a>
                )}
                {WAITLIST_EMAIL && !WEB3FORMS_KEY && !EARLY_ACCESS_ENDPOINT && !EARLY_ACCESS_FORM_URL && (
                  <a
                    href={buildMailtoUrl(WAITLIST_EMAIL, saved)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Send via Email
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCopySubmission}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedSummary ? 'Copied!' : 'Copy Waitlist Note'}
                </button>
                <button
                  type="button"
                  onClick={() => setSaved(null)}
                  className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  Update Response
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3"
            >
              <label className="block">
                <span className="text-xs font-medium text-slate-200">Work Email</span>
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="finance@yourmsp.com"
                    className="w-full rounded-lg border border-white/15 bg-slate-900/80 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-400 focus:border-indigo-400 focus:outline-none"
                  />
                </div>
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-200">
                    Monthly Time Auditing Pax8 Bills
                  </span>
                  <select
                    value={monthlyHours}
                    onChange={(e) => setMonthlyHours(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="< 1 hr/mo">&lt; 1 hr / month</option>
                    <option value="1-3 hrs/mo">1–3 hrs / month</option>
                    <option value="3-6 hrs/mo">3–6 hrs / month</option>
                    <option value="6+ hrs/mo">6+ hrs / month</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-200">
                    Would you pay $59/mo for API auto-sync?
                  </span>
                  <select
                    value={willingness}
                    onChange={(e) => setWillingness(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-slate-900/80 px-2.5 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
                  >
                    <option value="Yes — ready to test $59/mo ($29 early bird)">
                      Yes — ready to test ($29 early bird)
                    </option>
                    <option value="Maybe — want to see live API demo first">
                      Maybe — show me a live API demo
                    </option>
                    <option value="No — free local CSV scanner is enough">
                      No — local CSV tool is enough
                    </option>
                  </select>
                </label>
              </div>

              {statusMessage && <p className="text-xs text-amber-300">{statusMessage}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Reserve $29/mo Founding MSP Spot'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
