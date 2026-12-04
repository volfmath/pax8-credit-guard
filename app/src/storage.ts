import type {
  ColumnMapping,
  CreditPromise,
  ManualResolution,
  NormalizedBillingLine,
  VarianceThresholds,
} from './core/types';
import { DEFAULT_VARIANCE_THRESHOLDS } from './core/variance';

const STORAGE_KEYS = {
  lines: 'pax8_cg_v1_lines',
  files: 'pax8_cg_v1_files',
  promises: 'pax8_cg_v1_promises',
  resolutions: 'pax8_cg_v1_resolutions',
  columnMapping: 'pax8_cg_v1_column_mapping',
  thresholds: 'pax8_cg_v1_thresholds',
  earlyAccess: 'pax8_cg_v1_early_access',
} as const;

export interface ImportedFileMeta {
  fileName: string;
  addedRows: number;
  duplicateRows: number;
  months: string[];
  importedAt: string;
  isDemo?: boolean;
}

export interface EarlyAccessSubmission {
  email: string;
  monthlyHours: string;
  willingness: string;
  submittedAt: string;
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully; in-memory state remains active
  }
}

export function loadStoredLines(): NormalizedBillingLine[] {
  return safeRead<NormalizedBillingLine[]>(STORAGE_KEYS.lines, []);
}

export function saveStoredLines(lines: NormalizedBillingLine[]): void {
  safeWrite(STORAGE_KEYS.lines, lines);
}

export function loadStoredFiles(): ImportedFileMeta[] {
  return safeRead<ImportedFileMeta[]>(STORAGE_KEYS.files, []);
}

export function saveStoredFiles(files: ImportedFileMeta[]): void {
  safeWrite(STORAGE_KEYS.files, files);
}

export function loadStoredPromises(): CreditPromise[] {
  return safeRead<CreditPromise[]>(STORAGE_KEYS.promises, []);
}

export function saveStoredPromises(promises: CreditPromise[]): void {
  safeWrite(STORAGE_KEYS.promises, promises);
}

export function loadStoredResolutions(): Record<string, ManualResolution> {
  return safeRead<Record<string, ManualResolution>>(STORAGE_KEYS.resolutions, {});
}

export function saveStoredResolutions(res: Record<string, ManualResolution>): void {
  safeWrite(STORAGE_KEYS.resolutions, res);
}

export function loadSavedColumnMapping(): ColumnMapping {
  return safeRead<ColumnMapping>(STORAGE_KEYS.columnMapping, {});
}

export function saveColumnMapping(mapping: ColumnMapping): void {
  safeWrite(STORAGE_KEYS.columnMapping, mapping);
}

export function loadStoredThresholds(): VarianceThresholds {
  return {
    ...DEFAULT_VARIANCE_THRESHOLDS,
    ...safeRead<Partial<VarianceThresholds>>(STORAGE_KEYS.thresholds, {}),
  };
}

export function saveStoredThresholds(thresholds: VarianceThresholds): void {
  safeWrite(STORAGE_KEYS.thresholds, thresholds);
}

export function loadEarlyAccess(): EarlyAccessSubmission | null {
  return safeRead<EarlyAccessSubmission | null>(STORAGE_KEYS.earlyAccess, null);
}

export function saveEarlyAccess(entry: EarlyAccessSubmission): void {
  safeWrite(STORAGE_KEYS.earlyAccess, entry);
}

export function clearAllLocalData(): void {
  for (const key of Object.values(STORAGE_KEYS)) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
}
