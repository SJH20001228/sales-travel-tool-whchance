import { EXPENSE_TYPES } from '../domain/constants';
import type { QuickEntryDraft, QuickEntryDraftCandidate, QuickEntryRequiredField } from '../domain/quickEntry';
import type { ExpenseType } from '../domain/types';

const expenseTypeKeys = new Set<ExpenseType>(EXPENSE_TYPES.map((item) => item.key));

export interface QuickEntryValidationResult {
  draft: QuickEntryDraft;
  missingFields: QuickEntryRequiredField[];
  warnings: string[];
}

export function normalizeAndValidateQuickEntry(candidate: QuickEntryDraftCandidate): QuickEntryValidationResult {
  const warnings: string[] = [];
  const type = expenseTypeKeys.has(candidate.type as ExpenseType) ? (candidate.type as ExpenseType) : 'taxi';
  const hasValidType = Boolean(candidate.type && expenseTypeKeys.has(candidate.type));
  const amount = typeof candidate.amount === 'number' && Number.isFinite(candidate.amount) && candidate.amount >= 0 ? candidate.amount : null;
  const date = isValidDate(candidate.date) ? String(candidate.date) : '';
  const expenseCategory = defaultExpenseCategory(type, candidate.expenseCategory);

  const draft: QuickEntryDraft = {
    type,
    projectName: clean(candidate.projectName),
    date,
    origin: clean(candidate.origin),
    destination: clean(candidate.destination),
    location: clean(candidate.location),
    amount,
    remark: clean(candidate.remark),
    expenseCategory,
    status: 'draft',
    missingFields: [],
  };

  const missingFields = getMissingFields(draft, hasValidType);
  if (!hasValidType) warnings.push('未识别报销类型，已暂按打车归类');
  draft.missingFields = missingFields;

  return {
    draft,
    missingFields,
    warnings,
  };
}

export function getMissingFields(draft: QuickEntryDraft, hasValidType = true): QuickEntryRequiredField[] {
  const missing = new Set<QuickEntryRequiredField>();
  if (!hasValidType) missing.add('type');
  if (!isValidDate(draft.date)) missing.add('date');
  if (draft.amount === null || !Number.isFinite(draft.amount) || draft.amount < 0) missing.add('amount');

  if (draft.type === 'taxi' || draft.type === 'train') {
    if (!draft.origin.trim()) missing.add('origin');
    if (!draft.destination.trim()) missing.add('destination');
  } else if (!draft.location.trim()) {
    missing.add('location');
  }

  return Array.from(missing);
}

export function defaultExpenseCategory(type: ExpenseType, value?: string): string {
  const normalized = clean(value);
  if (normalized) return normalized;
  return type === 'replacement' ? '项目成本' : '商务费用';
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isValidDate(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && !Number.isNaN(new Date(value).getTime());
}
