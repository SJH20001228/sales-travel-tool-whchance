import { describe, expect, it } from 'vitest';
import { addMonths, formatDateTime, formatDayKey, getMonthDays, monthKeyToLabel, toMonthKey } from './date';

describe('date utilities', () => {
  it('formats month keys consistently', () => {
    expect(toMonthKey('2026-05-12T08:30:00')).toBe('202605');
    expect(monthKeyToLabel('202605')).toBe('2026.05');
  });

  it('adds months across year boundaries', () => {
    expect(addMonths('202612', 1)).toBe('202701');
    expect(addMonths('202601', -1)).toBe('202512');
  });

  it('formats dates for reimbursement sheets', () => {
    expect(formatDateTime('2026-05-12T08:30:00')).toBe('05/12 08:30');
  });

  it('builds monday-first calendar cells for compact months', () => {
    const days = getMonthDays('202605');

    expect(days).toHaveLength(35);
    expect(days[0]).toMatchObject({ inMonth: false, dayKey: '2026-04-27' });
    expect(days[4]).toMatchObject({ inMonth: true, dayKey: '2026-05-01' });
    expect(days[34]).toMatchObject({ inMonth: true, dayKey: '2026-05-31' });
  });

  it('uses 42 cells when a month spills into a sixth week', () => {
    const days = getMonthDays('202603');

    expect(days).toHaveLength(42);
    expect(days[0].dayKey).toBe('2026-02-23');
    expect(days[41].dayKey).toBe('2026-04-05');
  });

  it('formats local calendar day keys', () => {
    expect(formatDayKey(new Date(2026, 4, 9, 18, 30))).toBe('2026-05-09');
  });
});
