import Papa from 'papaparse';
import { sha256Hex } from './hash';
import { parseCurrencyToCents } from './money';
import type {
  CanonicalColumnKey,
  ColumnMapping,
  CsvParseInspection,
  CsvParseResult,
  DeduplicationResult,
  InvoiceStatus,
  NormalizedBillingLine,
  Pax8ItemType,
  RequiredColumnKey,
} from './types';

export const REQUIRED_COLUMNS: RequiredColumnKey[] = [
  'invoiceNumber',
  'invoiceDate',
  'companyName',
  'costTotalCents',
];

export const HEADER_ALIASES: Record<CanonicalColumnKey, string[]> = {
  invoiceNumber: [
    'invoice number',
    'invoice #',
    'invoice_number',
    'invoicenumber',
    'invoice id',
    'document number',
    'invoice no',
    'inv #',
  ],
  invoiceDate: [
    'invoice date',
    'date',
    'billing date',
    'invoice_date',
    'invoicedate',
    'bill date',
  ],
  invoiceStatus: ['status', 'invoice status', 'invoice_status', 'invoicestatus'],
  companyName: [
    'company',
    'company name',
    'company_name',
    'companyname',
    'customer',
    'customer name',
    'account name',
    'client',
    'client name',
  ],
  companyId: ['company id', 'company_id', 'companyid', 'customer id'],
  productName: [
    'product',
    'product name',
    'product_name',
    'productname',
    'item',
    'sku',
    'service',
    'subscription name',
  ],
  productId: ['product id', 'product_id', 'productid', 'sku id'],
  vendorName: ['vendor', 'vendor name', 'vendor_name', 'vendorname'],
  subscriptionId: [
    'subscription id',
    'subscription_id',
    'subscriptionid',
    'sub id',
    'sub_id',
  ],
  itemType: [
    'type',
    'item type',
    'item_type',
    'itemtype',
    'charge type',
    'line type',
    'billing type',
  ],
  startPeriod: [
    'start period',
    'start date',
    'service start',
    'startperiod',
    'start_period',
    'billing start',
  ],
  endPeriod: [
    'end period',
    'end date',
    'service end',
    'endperiod',
    'end_period',
    'billing end',
  ],
  term: ['term', 'billing term', 'commitment term'],
  quantity: ['quantity', 'qty', 'seats', 'units'],
  unitCostCents: ['unit cost', 'unit_cost', 'unitcost', 'partner cost'],
  costTotalCents: [
    'cost total',
    'cost_total',
    'partner total',
    'cost',
    'extended cost',
    'costtotal',
    'amount due',
    'subtotal',
    'sub total',
    'total',
  ],
  unitPriceCents: ['unit price', 'unit_price', 'price', 'customer price'],
  totalCents: ['customer total', 'retail total', 'line total'],
  salesTaxCents: ['sales tax', 'sales_tax', 'salestax', 'tax'],
  currencyCode: ['currency', 'currency code', 'currency_code', 'currencycode'],
  description: ['description', 'memo', 'notes', 'line description', 'details'],
};

function normalizeHeaderName(header: string): string {
  return header.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function detectColumnMapping(
  headers: string[],
  savedMapping?: ColumnMapping,
): { mapping: ColumnMapping; missingRequired: RequiredColumnKey[] } {
  const mapping: ColumnMapping = {};
  const headerByNorm = new Map<string, string>();
  const rawHeaderSet = new Set(headers);

  for (const h of headers) {
    headerByNorm.set(normalizeHeaderName(h), h);
  }

  // 1. Honor saved user mapping first if column exists in this file
  if (savedMapping) {
    for (const [key, headerName] of Object.entries(savedMapping) as [
      CanonicalColumnKey,
      string | undefined,
    ][]) {
      if (headerName && rawHeaderSet.has(headerName)) {
        mapping[key] = headerName;
      }
    }
  }

  // 2. Auto-detect remaining columns via alias priority list
  const usedHeaders = new Set(Object.values(mapping).filter(Boolean));
  for (const key of Object.keys(HEADER_ALIASES) as CanonicalColumnKey[]) {
    if (mapping[key]) continue;
    for (const alias of HEADER_ALIASES[key]) {
      const matched = headerByNorm.get(alias);
      if (matched && !usedHeaders.has(matched)) {
        mapping[key] = matched;
        usedHeaders.add(matched);
        break;
      }
    }
  }

  const missingRequired = REQUIRED_COLUMNS.filter((req) => !mapping[req]);
  return { mapping, missingRequired };
}

export function normalizeDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or ISO timestamp
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // YYYY/MM/DD
  const slashIso = /^(\d{4})\/(\d{1,2})\/(\d{1,2})/.exec(trimmed);
  if (slashIso) {
    const [, y, m, d] = slashIso;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // MM/DD/YYYY or M/D/YYYY (US Pax8 portal export)
  const usMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(trimmed);
  if (usMatch) {
    const [, m, d, y] = usMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Fallback native Date parse
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return null;
}

export function normalizeInvoiceStatus(raw: string | undefined): InvoiceStatus {
  const val = (raw ?? '').trim().toLowerCase();
  if (!val) return 'approved';
  if (val.includes('credit')) return 'credited';
  if (val.includes('draft') || val.includes('pending')) return 'draft';
  if (val.includes('approv') || val.includes('paid') || val.includes('posted') || val.includes('open')) {
    return 'approved';
  }
  return 'unknown';
}

export function normalizeItemType(raw: string | undefined, costTotalCents: number): Pax8ItemType {
  const val = (raw ?? '').trim().toLowerCase().replace(/[_\s]+/g, '-');
  switch (val) {
    case 'subscription':
    case 'recurring':
    case 'charge':
      return 'subscription';
    case 'prorate':
    case 'proration':
    case 'prorated':
      return 'prorate';
    case 'one-time':
    case 'onetime':
      return 'one-time';
    case 'service-charge':
    case 'fee':
    case 'late-fee':
      return 'service-charge';
    case 'service-credit':
      return 'service-credit';
    case 'invoice-credit':
    case 'credit-memo':
    case 'credit':
      return 'invoice-credit';
    case 'payment-credit':
      return 'payment-credit';
    case 'rebate':
      return 'rebate';
    default:
      if (val.includes('credit')) return 'service-credit';
      if (val.includes('prorat')) return 'prorate';
      if (val.includes('service') && val.includes('charge')) return 'service-charge';
      if (val.includes('sub')) return 'subscription';
      if (!val && costTotalCents < 0) return 'service-credit';
      return 'unknown';
  }
}

export function extractReferencedInvoiceNumber(
  description: string,
  ownInvoiceNumber: string,
): string | undefined {
  if (!description) return undefined;
  const ownNorm = ownInvoiceNumber.trim().toUpperCase();

  // 1. Pax8 standard format: YYYY-BU-SEQ e.g. 2026-102-004110
  const pax8Pattern = /\b(20\d{2}-\d{2,5}-\d{4,10})\b/g;
  for (const match of description.matchAll(pax8Pattern)) {
    const candidate = match[1].trim();
    if (candidate.toUpperCase() !== ownNorm) {
      return candidate;
    }
  }

  // 2. Explicit reference cue e.g. "Credit for Invoice #INV-99812" or "Ref: 10023456"
  const explicitPattern =
    /(?:ref(?:erence)?|orig(?:inal)?\s*inv(?:oice)?|credit(?:ing|ed)?\s*(?:for\s*)?inv(?:oice)?|rebill(?:ing)?\s*(?:of\s*)?inv(?:oice)?|inv(?:oice)?)\s*(?:#|no\.?|num(?:ber)?|:)?\s*([A-Z0-9][A-Z0-9-]{4,})/gi;
  for (const match of description.matchAll(explicitPattern)) {
    const candidate = match[1].trim().replace(/[.,;)]+$/, '');
    if (candidate.toUpperCase() !== ownNorm && /\d/.test(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

const PARTNER_PLACEHOLDER_RE = /(partner\s*account|\(partner\)|msp\s*master|master\s*account)/i;

function resolveCompanyName(
  rawCompany: string,
  description: string,
): { companyName: string; companyNameSource: 'column' | 'description' } {
  const trimmed = rawCompany.trim();
  const needsFallback = !trimmed || PARTNER_PLACEHOLDER_RE.test(trimmed);

  if (needsFallback && description) {
    const descMatch =
      /(?:end\s*customer|customer|client|company|tenant)\s*[:\-]\s*([^|;\n\]()]+)/i.exec(
        description,
      );
    if (descMatch && descMatch[1].trim()) {
      return {
        companyName: descMatch[1].trim(),
        companyNameSource: 'description',
      };
    }
  }

  return {
    companyName: trimmed || 'Unknown Company',
    companyNameSource: 'column',
  };
}

export function computeRowFingerprint(
  line: {
    invoiceNumber: string;
    companyName: string;
    productName: string;
    subscriptionId?: string | null;
    itemType: Pax8ItemType;
    startPeriod?: string;
    endPeriod?: string;
    costTotalCents: number;
    description: string;
  },
  occurrenceIndexWithinSameInvoice: number,
): string {
  const payload = [
    line.invoiceNumber.trim(),
    line.companyName.trim().toLowerCase(),
    line.productName.trim().toLowerCase(),
    (line.subscriptionId ?? '').trim().toLowerCase(),
    line.itemType,
    line.startPeriod ?? '',
    line.endPeriod ?? '',
    String(line.costTotalCents),
    line.description.trim().toLowerCase(),
    String(occurrenceIndexWithinSameInvoice),
  ].join('|');

  return sha256Hex(payload);
}

export function inspectCsvText(
  csvText: string,
  fileName: string,
  savedMapping?: ColumnMapping,
): CsvParseInspection {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^\uFEFF/, '').trim(),
  });

  const headers = parsed.meta.fields ?? [];
  const { mapping, missingRequired } = detectColumnMapping(headers, savedMapping);
  const parseErrors = parsed.errors.map(
    (e) => `Row ${e.row ?? '?'}: ${e.message}`,
  );

  return {
    fileName,
    headers,
    rawRows: parsed.data,
    detectedMapping: mapping,
    missingRequired,
    parseErrors,
  };
}

export function normalizeCsvRows(
  rawRows: Record<string, string>[],
  fileName: string,
  mapping: ColumnMapping,
): CsvParseResult {
  const lines: NormalizedBillingLine[] = [];
  const warnings: string[] = [];
  let skippedRows = 0;

  // Track identical base-keys within the same invoice so legitimate duplicate rows stay distinct
  const occurrenceCounters = new Map<string, number>();

  const getField = (row: Record<string, string>, key: CanonicalColumnKey): string => {
    const col = mapping[key];
    if (!col) return '';
    return (row[col] ?? '').trim();
  };

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const sourceRowIndex = i + 2; // 1-based CSV row index including header

    const invoiceNumber = getField(row, 'invoiceNumber');
    const rawDate = getField(row, 'invoiceDate');
    const rawCost = getField(row, 'costTotalCents');

    if (!invoiceNumber && !rawDate && !rawCost) {
      skippedRows += 1;
      continue;
    }

    const invoiceDate = normalizeDate(rawDate);
    if (!invoiceDate) {
      warnings.push(`${fileName} row ${sourceRowIndex}: invalid invoice date "${rawDate}", skipped.`);
      skippedRows += 1;
      continue;
    }

    const costTotalCents = parseCurrencyToCents(rawCost);
    if (costTotalCents === null) {
      warnings.push(`${fileName} row ${sourceRowIndex}: invalid cost amount "${rawCost}", skipped.`);
      skippedRows += 1;
      continue;
    }

    if (!invoiceNumber) {
      warnings.push(`${fileName} row ${sourceRowIndex}: missing invoice number, skipped.`);
      skippedRows += 1;
      continue;
    }

    const description = getField(row, 'description');
    const rawCompany = getField(row, 'companyName');
    const { companyName, companyNameSource } = resolveCompanyName(rawCompany, description);
    const productName = getField(row, 'productName') || description || 'Unspecified Product';
    const rawSubId = getField(row, 'subscriptionId');
    const subscriptionId = rawSubId && rawSubId.toLowerCase() !== 'null' ? rawSubId : null;
    const itemType = normalizeItemType(getField(row, 'itemType'), costTotalCents);
    const invoiceStatus = normalizeInvoiceStatus(getField(row, 'invoiceStatus'));
    const currencyCode = (getField(row, 'currencyCode') || 'USD').toUpperCase();

    const startPeriod = normalizeDate(getField(row, 'startPeriod')) ?? undefined;
    const endPeriod = normalizeDate(getField(row, 'endPeriod')) ?? undefined;
    const term = getField(row, 'term') || undefined;
    const rawQty = getField(row, 'quantity');
    const parsedQty = rawQty ? Number.parseFloat(rawQty.replace(/,/g, '')) : 1;
    const quantity = Number.isFinite(parsedQty) ? parsedQty : 1;

    const unitCostCents = parseCurrencyToCents(getField(row, 'unitCostCents')) ?? undefined;
    const unitPriceCents = parseCurrencyToCents(getField(row, 'unitPriceCents')) ?? undefined;
    const totalCents = parseCurrencyToCents(getField(row, 'totalCents')) ?? undefined;
    const salesTaxCents = parseCurrencyToCents(getField(row, 'salesTaxCents')) ?? undefined;

    const referencedInvoiceNumber = extractReferencedInvoiceNumber(description, invoiceNumber);

    const baseKey = [
      invoiceNumber.trim(),
      companyName.trim().toLowerCase(),
      productName.trim().toLowerCase(),
      (subscriptionId ?? '').trim().toLowerCase(),
      itemType,
      startPeriod ?? '',
      endPeriod ?? '',
      String(costTotalCents),
      description.trim().toLowerCase(),
    ].join('|');

    const occIdx = occurrenceCounters.get(baseKey) ?? 0;
    occurrenceCounters.set(baseKey, occIdx + 1);

    const rowFingerprint = computeRowFingerprint(
      {
        invoiceNumber,
        companyName,
        productName,
        subscriptionId,
        itemType,
        startPeriod,
        endPeriod,
        costTotalCents,
        description,
      },
      occIdx,
    );

    lines.push({
      rowFingerprint,
      sourceFileName: fileName,
      sourceRowIndex,
      invoiceNumber,
      invoiceDate,
      billingMonth: invoiceDate.slice(0, 7),
      invoiceStatus,
      currencyCode,
      companyName,
      companyNameSource,
      companyId: getField(row, 'companyId') || undefined,
      productName,
      productId: getField(row, 'productId') || undefined,
      vendorName: getField(row, 'vendorName') || undefined,
      subscriptionId,
      itemType,
      startPeriod,
      endPeriod,
      term,
      quantity,
      unitCostCents,
      costTotalCents,
      unitPriceCents,
      totalCents,
      salesTaxCents,
      description,
      referencedInvoiceNumber,
      rawRow: row,
    });
  }

  return {
    fileName,
    lines,
    skippedRows,
    warnings,
    mappingUsed: mapping,
  };
}

export function parseCsvText(
  csvText: string,
  fileName: string,
  overrideMapping?: ColumnMapping,
): { inspection: CsvParseInspection; result: CsvParseResult | null } {
  const inspection = inspectCsvText(csvText, fileName, overrideMapping);
  if (inspection.missingRequired.length > 0) {
    return { inspection, result: null };
  }
  const result = normalizeCsvRows(inspection.rawRows, fileName, inspection.detectedMapping);
  return { inspection, result };
}

export function mergeAndDeduplicateLines(
  existing: NormalizedBillingLine[],
  incoming: NormalizedBillingLine[],
): DeduplicationResult {
  const seen = new Set(existing.map((l) => l.rowFingerprint));
  const mergedLines = [...existing];
  let addedCount = 0;
  let duplicateCount = 0;

  for (const line of incoming) {
    if (seen.has(line.rowFingerprint)) {
      duplicateCount += 1;
    } else {
      seen.add(line.rowFingerprint);
      mergedLines.push(line);
      addedCount += 1;
    }
  }

  return { mergedLines, addedCount, duplicateCount };
}
