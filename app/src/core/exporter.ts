import { formatCents } from './money';
import type { CreditAuditCase, VarianceAlert } from './types';

function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportDisputeCsv(
  cases: CreditAuditCase[],
  varianceAlerts: VarianceAlert[] = [],
): string {
  const headers = [
    'RecordType',
    'CaseID',
    'Status',
    'Company',
    'Product / SKU',
    'SubscriptionID',
    'TicketNumber',
    'Currency',
    'ExpectedMonth',
    'TargetAmount',
    'MatchedCreditAmount',
    'OutstandingGapOrImpact',
    'OriginalInvoiceNumbers',
    'CreditMemoInvoices',
    'RebillInvoices',
    'RechargedOrAlertInvoices',
    'MatchRule',
    'Summary',
  ];

  const rows: string[][] = [];

  for (const c of cases) {
    const origInvs = Array.from(
      new Set([
        ...(c.originalInvoiceNumber ? [c.originalInvoiceNumber] : []),
        ...c.originalLines.map((l) => l.invoiceNumber),
      ]),
    ).join('; ');
    const creditInvs = Array.from(
      new Set(c.matchedCreditLines.map((l) => `${l.invoiceNumber} (${l.invoiceDate})`)),
    ).join('; ');
    const rebillInvs = Array.from(
      new Set(c.rebillLines.map((l) => `${l.invoiceNumber} (${formatCents(l.costTotalCents, l.currencyCode)})`)),
    ).join('; ');
    const rechargedInvs = Array.from(
      new Set(
        c.rechargedLines.map(
          (l) => `${l.invoiceNumber} (${l.invoiceDate}: ${formatCents(l.costTotalCents, l.currencyCode)})`,
        ),
      ),
    ).join('; ');

    const impactCents =
      c.status === 'recharged_alert'
        ? c.rechargedLines.reduce((acc, l) => acc + l.costTotalCents, 0)
        : c.gapCents;

    rows.push([
      'CREDIT_CASE',
      c.id,
      c.status.toUpperCase(),
      c.companyName,
      c.productLabel,
      c.subscriptionId ?? '',
      c.ticketNumber ?? '',
      c.currencyCode,
      c.expectedMonth,
      formatCents(c.targetAmountCents, c.currencyCode),
      formatCents(c.matchedAmountCents, c.currencyCode),
      formatCents(impactCents, c.currencyCode),
      origInvs,
      creditInvs,
      rebillInvs,
      rechargedInvs,
      c.matchRule,
      c.reviewSummary,
    ]);
  }

  for (const v of varianceAlerts) {
    rows.push([
      'VARIANCE_ALERT',
      v.id,
      v.kind.toUpperCase(),
      v.companyName,
      v.productName,
      v.subscriptionId ?? '',
      '',
      v.currencyCode,
      v.billingMonth,
      v.previousLine ? formatCents(v.previousLine.costTotalCents, v.currencyCode) : '',
      '',
      formatCents(v.deltaCents, v.currencyCode),
      v.previousLine ? `${v.previousLine.invoiceNumber} (${v.previousLine.invoiceDate})` : '',
      '',
      '',
      `${v.currentLine.invoiceNumber} (${v.currentLine.invoiceDate})`,
      'VarianceDetector',
      v.reason,
    ]);
  }

  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ];

  return lines.join('\r\n');
}

export function generateCaseEscalationText(auditCase: CreditAuditCase): string {
  const curr = auditCase.currencyCode;
  const ticketRef = auditCase.ticketNumber ? ` (Prior Ticket: ${auditCase.ticketNumber})` : '';

  let subject = '';
  let requestLine = '';

  switch (auditCase.status) {
    case 'recharged_alert': {
      const rechargedTotal = auditCase.rechargedLines.reduce((acc, l) => acc + l.costTotalCents, 0);
      subject = `Billing Escalation: Recurring Charge Reappeared After Credit — ${auditCase.companyName}${ticketRef}`;
      requestLine = `Please issue a full credit of ${formatCents(rechargedTotal, curr)} for the re-billed invoice(s) below and permanently suppress recurring billing on this subscription so it does not recur next cycle.`;
      break;
    }
    case 'overdue':
    case 'pending': {
      subject = `Billing Follow-Up: Missing Promised Credit (${formatCents(auditCase.gapCents, curr)}) — ${auditCase.companyName}${ticketRef}`;
      requestLine = `We have audited all invoices through the latest billing cycle and this credit has not yet landed. Please confirm the Credit Memo invoice number and exact billing cycle it will apply to.`;
      break;
    }
    case 'needs_review': {
      subject = `Billing Clarification Needed: Partial / Ambiguous Credit — ${auditCase.companyName}${ticketRef}`;
      requestLine = `Please verify the exact credit allocation below and confirm whether an additional adjustment of ${formatCents(auditCase.gapCents, curr)} is still pending.`;
      break;
    }
    case 'matched': {
      subject = `Audit Record: Verified Credit Memo — ${auditCase.companyName}${ticketRef}`;
      requestLine = `Credit verified and closed via deterministic audit rule (${auditCase.matchRule}).`;
      break;
    }
  }

  const lines: string[] = [
    `Subject: ${subject}`,
    '',
    'Hi Pax8 Billing Support,',
    '',
    `We are following up on a cross-month billing adjustment for ${auditCase.companyName} (${auditCase.productLabel}).`,
    '',
    '--- AUDIT SUMMARY ---',
    `Client: ${auditCase.companyName}`,
    `Product / SKU: ${auditCase.productLabel}`,
  ];

  if (auditCase.subscriptionId) lines.push(`Subscription ID: ${auditCase.subscriptionId}`);
  if (auditCase.ticketNumber) lines.push(`Reference Ticket #: ${auditCase.ticketNumber}`);
  if (auditCase.originalInvoiceNumber) {
    lines.push(`Original Invoice #: ${auditCase.originalInvoiceNumber}`);
  }
  lines.push(`Expected Credit Amount: ${formatCents(auditCase.targetAmountCents, curr)}`);
  lines.push(`Expected Billing Month: ${auditCase.expectedMonth}`);

  if (auditCase.originalLines.length > 0) {
    lines.push('', 'Original Billed Line(s):');
    for (const l of auditCase.originalLines) {
      lines.push(
        `  - Invoice ${l.invoiceNumber} (${l.invoiceDate}, status: ${l.invoiceStatus}): ${formatCents(l.costTotalCents, l.currencyCode)} | ${l.productName} | "${l.description}"`,
      );
    }
  }

  if (auditCase.matchedCreditLines.length > 0) {
    lines.push('', 'Credit Memo Line(s) Applied:');
    for (const l of auditCase.matchedCreditLines) {
      lines.push(
        `  - Invoice ${l.invoiceNumber} (${l.invoiceDate}): ${formatCents(l.costTotalCents, l.currencyCode)} | ${l.productName} | "${l.description}"`,
      );
    }
  }

  if (auditCase.rebillLines.length > 0) {
    lines.push('', 'Associated Rebill Invoice(s):');
    for (const l of auditCase.rebillLines) {
      lines.push(
        `  - Invoice ${l.invoiceNumber} (${l.invoiceDate}): ${formatCents(l.costTotalCents, l.currencyCode)} | ${l.productName}`,
      );
    }
  }

  if (auditCase.rechargedLines.length > 0) {
    lines.push('', 'RECHARGED AGAIN (Unexpected Recurring Charge):');
    for (const l of auditCase.rechargedLines) {
      lines.push(
        `  - Invoice ${l.invoiceNumber} (${l.invoiceDate}): ${formatCents(l.costTotalCents, l.currencyCode)} | ${l.productName} | "${l.description}"`,
      );
    }
  }

  if (auditCase.candidateLines.length > 0) {
    lines.push('', 'Candidate Credit Line(s) Found (Unverified / Partial):');
    for (const c of auditCase.candidateLines) {
      lines.push(
        `  - Invoice ${c.line.invoiceNumber} (${c.line.invoiceDate}): ${formatCents(c.line.costTotalCents, c.line.currencyCode)} | ${c.reason}`,
      );
    }
  }

  lines.push('', '--- ACTION REQUESTED ---', requestLine, '', 'Thank you,', 'Billing & Finance Team');
  return lines.join('\n');
}

export function generateBatchEscalationText(
  cases: CreditAuditCase[],
  varianceAlerts: VarianceAlert[],
): string {
  const actionableCases = cases.filter((c) => c.status !== 'matched');
  const lines: string[] = [
    'Subject: Pax8 Monthly Billing Audit — Open Credit Memos & Billing Discrepancies',
    '',
    'Hi Pax8 Billing Support,',
    '',
    `Please review the following ${actionableCases.length} open credit item(s) and ${varianceAlerts.length} billing anomaly item(s) identified from our monthly Pax8 CSV audit:`,
    '',
  ];

  actionableCases.forEach((c, idx) => {
    lines.push(
      `${idx + 1}. [${c.status.toUpperCase()}] ${c.companyName} — ${c.productLabel}` +
        (c.ticketNumber ? ` (Ticket ${c.ticketNumber})` : ''),
    );
    lines.push(
      `   Target Credit: ${formatCents(c.targetAmountCents, c.currencyCode)} | Expected: ${c.expectedMonth}` +
        (c.originalInvoiceNumber ? ` | Orig Invoice: ${c.originalInvoiceNumber}` : ''),
    );
    lines.push(`   Detail: ${c.reviewSummary}`);
    if (c.rechargedLines.length > 0) {
      for (const r of c.rechargedLines) {
        lines.push(
          `   Recharged On: Invoice ${r.invoiceNumber} (${r.invoiceDate}) for ${formatCents(r.costTotalCents, r.currencyCode)}`,
        );
      }
    }
    lines.push('');
  });

  if (varianceAlerts.length > 0) {
    lines.push('--- ADDITIONAL BILLING ANOMALIES ---', '');
    varianceAlerts.forEach((v, idx) => {
      lines.push(
        `${idx + 1}. [${v.kind.toUpperCase()}] ${v.companyName} — ${v.productName} (${v.billingMonth})`,
      );
      lines.push(
        `   Invoice: ${v.currentLine.invoiceNumber} (${v.currentLine.invoiceDate}) | Impact: ${formatCents(v.deltaCents, v.currencyCode)}`,
      );
      lines.push(`   Detail: ${v.reason}`, '');
    });
  }

  lines.push(
    'Please confirm the credit memo schedule / adjustment invoice numbers for each item above.',
    '',
    'Thank you,',
    'Billing & Finance Team',
  );

  return lines.join('\n');
}
