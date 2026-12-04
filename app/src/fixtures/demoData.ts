import demoSepRaw from './demo-2026-09.csv?raw';
import demoOctRaw from './demo-2026-10.csv?raw';
import demoNovRaw from './demo-2026-11.csv?raw';
import type { CreditPromise } from '../core/types';

export interface DemoCsvFile {
  fileName: string;
  monthLabel: string;
  content: string;
}

export const DEMO_CSV_FILES: DemoCsvFile[] = [
  { fileName: 'demo-2026-09.csv', monthLabel: '2026-09', content: demoSepRaw },
  { fileName: 'demo-2026-10.csv', monthLabel: '2026-10', content: demoOctRaw },
  { fileName: 'demo-2026-11.csv', monthLabel: '2026-11', content: demoNovRaw },
];

export const DEMO_PROMISES: CreditPromise[] = [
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
    note: 'Promised 12-month free Microsoft 365 Copilot promo cohort; billed $360 in Sep.',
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
    note: 'Duplicate NCE E5 renewal charge confirmed by Pax8 support; promised on Oct bill.',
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
    note: 'Cancelled 50 migration seats ($500); support promised full credit on Oct invoice.',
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
    note: 'One-month backup billing adjustment ($85) — invoice reference omitted on credit memo.',
  },
];
