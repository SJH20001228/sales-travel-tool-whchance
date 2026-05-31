import { v4 as uuidv4 } from 'uuid';
import { EXPENSE_TYPES } from '../domain/constants';
import type { ExpenseDraft, ExpenseRecord, ExpenseType } from '../domain/types';
import { toInputDateTime, toMonthKey } from '../utils/date';
import { parseMoney } from '../utils/money';

export function createEmptyDraft(type: ExpenseType, date = new Date()): ExpenseDraft {
  return {
    type,
    projectName: '',
    date: toInputDateTime(date),
    origin: '',
    destination: '',
    location: '',
    amount: '',
    remark: '',
    expenseCategory: type === 'replacement' ? '项目成本' : '商务费用',
    status: 'draft',
  };
}

export function validateDraft(draft: ExpenseDraft): string | null {
  if (!EXPENSE_TYPES.some((item) => item.key === draft.type)) return '请选择有效的报销类型';
  if (!draft.date || Number.isNaN(new Date(draft.date).getTime())) return '请选择有效日期';
  const amount = parseMoney(draft.amount);
  if (!Number.isFinite(amount) || amount < 0) return '请输入有效金额';
  return null;
}

export function draftToRecord(draft: ExpenseDraft, existing?: ExpenseRecord): ExpenseRecord {
  const now = new Date().toISOString();
  const date = draft.date.length === 16 ? `${draft.date}:00` : draft.date;
  return {
    id: existing?.id ?? uuidv4(),
    type: draft.type,
    projectName: draft.projectName.trim(),
    date,
    month: toMonthKey(date),
    origin: draft.origin.trim(),
    destination: draft.destination.trim(),
    location: draft.location.trim(),
    amount: parseMoney(draft.amount),
    remark: draft.remark.trim(),
    expenseCategory: draft.expenseCategory.trim(),
    status: draft.status,
    attachmentCount: existing?.attachmentCount ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

export function recordToDraft(record: ExpenseRecord): ExpenseDraft {
  return {
    type: record.type,
    projectName: record.projectName,
    date: toInputDateTime(record.date),
    origin: record.origin,
    destination: record.destination,
    location: record.location,
    amount: String(record.amount),
    remark: record.remark,
    expenseCategory: record.expenseCategory,
    status: record.status,
  };
}
