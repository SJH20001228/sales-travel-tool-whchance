import type { ExpenseDraft, ExpenseType } from './types';

export type QuickEntryParserMode = 'rule' | 'ai';

export type QuickEntryRequiredField = 'type' | 'date' | 'amount' | 'origin' | 'destination' | 'location';

export interface QuickEntryDraft {
  type: ExpenseType;
  projectName: string;
  date: string;
  origin: string;
  destination: string;
  location: string;
  amount: number | null;
  remark: string;
  expenseCategory: string;
  status: 'draft';
  missingFields: QuickEntryRequiredField[];
}

export interface QuickEntryDraftCandidate {
  type?: ExpenseType | null;
  projectName?: string;
  date?: string;
  origin?: string;
  destination?: string;
  location?: string;
  amount?: number | null;
  remark?: string;
  expenseCategory?: string;
}

export interface QuickEntryModelConfig {
  provider: 'zhipu';
  model: string;
  apiKey?: string;
}

export interface QuickEntryParseInput {
  rawText: string;
  currentDate: string;
  timezone: string;
  modelConfig: QuickEntryModelConfig;
}

export interface QuickEntryParseResult {
  rawText: string;
  parserMode: QuickEntryParserMode;
  draft: QuickEntryDraft;
  missingFields: QuickEntryRequiredField[];
  warnings: string[];
  modelError?: string;
}

export function quickEntryDraftToExpenseDraft(draft: QuickEntryDraft): ExpenseDraft {
  return {
    type: draft.type,
    projectName: draft.projectName,
    date: draft.date,
    origin: draft.origin,
    destination: draft.destination,
    location: draft.location,
    amount: draft.amount === null ? '' : String(draft.amount),
    remark: draft.remark,
    expenseCategory: draft.expenseCategory,
    status: 'draft',
  };
}
