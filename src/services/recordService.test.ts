import { describe, expect, it } from 'vitest';
import { EXPENSE_TYPES } from '../domain/constants';
import type { ExpenseDraft, ExpenseRecord } from '../domain/types';
import { createEmptyDraft, draftToRecord, recordToDraft, validateDraft } from './recordService';

function validDraft(partial: Partial<ExpenseDraft> = {}): ExpenseDraft {
  return {
    type: 'taxi',
    projectName: '',
    date: '2026-05-12T08:30',
    origin: '',
    destination: '',
    location: '',
    amount: '128.50',
    remark: '',
    expenseCategory: '商务费用',
    status: 'draft',
    ...partial,
  };
}

function existingRecord(partial: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    id: 'record-1',
    type: 'taxi',
    projectName: '弋阳全域项目',
    date: '2026-05-12T08:30:00',
    month: '202605',
    origin: '武汉站',
    destination: '上饶站',
    location: '',
    amount: 128.5,
    remark: '',
    expenseCategory: '商务费用',
    status: 'draft',
    attachmentCount: 2,
    createdAt: '2026-05-12T08:30:00',
    updatedAt: '2026-05-12T08:30:00',
    ...partial,
  };
}

describe('record service', () => {
  it('creates drafts for every reimbursement type', () => {
    const date = new Date(2026, 4, 12, 8, 30);

    for (const type of EXPENSE_TYPES) {
      const draft = createEmptyDraft(type.key, date);

      expect(draft.type).toBe(type.key);
      expect(draft.date).toBe('2026-05-12T08:30');
      expect(draft.expenseCategory).toBe(type.key === 'replacement' ? '项目成本' : '商务费用');
      expect(validateDraft({ ...draft, amount: '1' })).toBeNull();
    }
  });

  it('validates type, date, and amount while allowing empty optional fields', () => {
    expect(validateDraft(validDraft())).toBeNull();
    expect(validateDraft(validDraft({ type: 'invalid' as ExpenseDraft['type'] }))).toBe('请选择有效的报销类型');
    expect(validateDraft(validDraft({ date: '' }))).toBe('请选择有效日期');
    expect(validateDraft(validDraft({ amount: '' }))).toBe('请输入有效金额');
    expect(validateDraft(validDraft({ amount: '-1' }))).toBe('请输入有效金额');
  });

  it('converts drafts to records and preserves identity while editing', () => {
    const existing = existingRecord();
    const record = draftToRecord(
      validDraft({
        projectName: '弋阳全域项目 ',
        amount: '¥233.00',
        origin: ' 武汉站 ',
        destination: ' 上饶站 ',
      }),
      existing,
    );

    expect(record.id).toBe(existing.id);
    expect(record.createdAt).toBe(existing.createdAt);
    expect(record.attachmentCount).toBe(2);
    expect(record.month).toBe('202605');
    expect(record.amount).toBe(233);
    expect(record.origin).toBe('武汉站');
    expect(record.destination).toBe('上饶站');
  });

  it('converts saved records back to editable drafts', () => {
    const draft = recordToDraft(existingRecord({ amount: 233, status: 'submitted' }));

    expect(draft.date).toBe('2026-05-12T08:30');
    expect(draft.amount).toBe('233');
    expect(draft.status).toBe('submitted');
  });
});
