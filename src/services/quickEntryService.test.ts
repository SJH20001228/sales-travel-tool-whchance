import { describe, expect, it } from 'vitest';
import { quickEntryDraftToExpenseDraft } from '../domain/quickEntry';
import type { ExpenseType } from '../domain/types';
import { extractJsonValue, jsonToQuickEntryCandidate } from './aiStructuredParser';
import { parseAmount, parseDate, parseQuickEntryByRule } from './quickEntryRuleParser';
import { parseQuickEntryText } from './quickEntryService';

const currentDate = '2026-05-31T10:00:00';

function parseText(rawText: string, apiKey?: string) {
  return parseQuickEntryText({
    rawText,
    currentDate,
    timezone: 'Asia/Shanghai',
    modelConfig: {
      provider: 'zhipu',
      model: 'glm-4-flash',
      apiKey,
    },
  });
}

describe('quick entry rule parser', () => {
  it.each<[string, ExpenseType]>([
    ['今天打车 50 元', 'taxi'],
    ['今天高铁 50 元', 'train'],
    ['今天酒店住宿 50 元', 'hotel'],
    ['今天商务拜访客户 50 元', 'business'],
    ['今天出差补贴 50 元', 'allowance'],
    ['今天无票替票 50 元', 'replacement'],
  ])('recognizes expense type for %s', (text, type) => {
    expect(parseQuickEntryByRule({ rawText: text, currentDate, timezone: 'Asia/Shanghai', modelConfig: { provider: 'zhipu', model: 'glm-4-flash' } }).type).toBe(type);
  });

  it.each([
    ['50', 50],
    ['50元', 50],
    ['¥50', 50],
    ['招待费 186.8 元', 186.8],
  ])('extracts amount from %s', (text, amount) => {
    expect(parseAmount(text)).toBe(amount);
  });

  it('parses relative dates and month-day dates', () => {
    expect(parseDate('今天打车', currentDate)).toBe('2026-05-31T10:00');
    expect(parseDate('昨天打车', currentDate)).toBe('2026-05-30T10:00');
    expect(parseDate('前天打车', currentDate)).toBe('2026-05-29T10:00');
    expect(parseDate('5月27日打车', currentDate)).toBe('2026-05-27T10:00');
  });

  it('uses the current local time when only the date is described', () => {
    expect(parseDate('昨天打车', '2026-05-31T18:35')).toBe('2026-05-30T18:35');
    expect(jsonToQuickEntryCandidate({ type: 'business', date: '2026-05-30' }, '2026-05-31T18:35')).toMatchObject({
      date: '2026-05-30T18:35',
    });
  });

  it('extracts route and non-route location', async () => {
    const taxi = await parseText('昨天弋阳项目打车，从武汉站到客户现场，50 元');
    expect(taxi.draft.origin).toBe('武汉站');
    expect(taxi.draft.destination).toBe('客户现场');
    expect(taxi.draft.projectName).toBe('弋阳项目');

    const business = await parseText('今天商务拜访客户，弋阳项目，上饶，招待费 186.8 元');
    expect(business.draft.type).toBe('business');
    expect(business.draft.location).toBe('上饶');
    expect(business.draft.expenseCategory).toBe('商务费用');
  });

  it('calculates missing fields and keeps rule mode fallback', async () => {
    const result = await parseText('昨天打车 50 元');

    expect(result.parserMode).toBe('rule');
    expect(result.warnings).toContain('当前使用规则分析');
    expect(result.missingFields).toEqual(['origin', 'destination']);
  });

  it('maps quick entry draft into an editable expense draft', async () => {
    const result = await parseText('5月27日无票替票，弋阳项目，上饶，¥50');
    const draft = quickEntryDraftToExpenseDraft(result.draft);

    expect(draft.type).toBe('replacement');
    expect(draft.date).toBe('2026-05-27T10:00');
    expect(draft.amount).toBe('50');
    expect(draft.location).toBe('上饶');
    expect(draft.expenseCategory).toBe('项目成本');
    expect(draft.status).toBe('draft');
  });

  it('does not call AI without an API key', async () => {
    let called = false;
    const result = await parseQuickEntryText(
      {
        rawText: '昨天打车 50 元',
        currentDate,
        timezone: 'Asia/Shanghai',
        modelConfig: { provider: 'zhipu', model: 'glm-4-flash' },
      },
      {
        aiParser: async () => {
          called = true;
          return {};
        },
      },
    );

    expect(called).toBe(false);
    expect(result.parserMode).toBe('rule');
    expect(result.missingFields).toEqual(['origin', 'destination']);
  });

  it('calls AI when an API key exists even if rule parsing is complete', async () => {
    let called = false;
    const result = await parseQuickEntryText(
      {
        rawText: '昨天弋阳项目打车，从武汉站到客户现场，50 元',
        currentDate,
        timezone: 'Asia/Shanghai',
        modelConfig: { provider: 'zhipu', model: 'glm-4-flash', apiKey: 'key' },
      },
      {
        aiParser: async () => {
          called = true;
          return {
            type: 'taxi',
            projectName: '弋阳项目',
            date: '2026-05-30T09:00',
            origin: '武汉站',
            destination: '客户现场',
            amount: 50,
          };
        },
      },
    );

    expect(called).toBe(true);
    expect(result.parserMode).toBe('ai');
    expect(result.missingFields).toEqual([]);
  });

  it('uses AI when API key exists and rule parsing has missing fields', async () => {
    const result = await parseQuickEntryText(
      {
        rawText: '昨天弋阳全域项目，华为云工程师上架服务器请他们吃饭花了1180',
        currentDate,
        timezone: 'Asia/Shanghai',
        modelConfig: { provider: 'zhipu', model: 'glm-4-flash', apiKey: 'key' },
      },
      {
        aiParser: async () => ({
          type: 'business',
          projectName: '弋阳全域项目',
          date: '2026-05-30T09:00',
          location: '弋阳',
          amount: 1180,
          remark: '华为云工程师上架服务器请客吃饭',
        }),
      },
    );

    expect(result.parserMode).toBe('ai');
    expect(result.draft.type).toBe('business');
    expect(result.draft.projectName).toBe('弋阳全域项目');
    expect(result.draft.location).toBe('弋阳');
    expect(result.draft.expenseCategory).toBe('商务费用');
    expect(result.missingFields).toEqual([]);
  });

  it('falls back to rule result when AI fails', async () => {
    const result = await parseQuickEntryText(
      {
        rawText: '昨天打车 50 元',
        currentDate,
        timezone: 'Asia/Shanghai',
        modelConfig: { provider: 'zhipu', model: 'glm-4-flash', apiKey: 'key' },
      },
      {
        aiParser: async () => {
          throw new Error('bad json');
        },
      },
    );

    expect(result.parserMode).toBe('rule');
    expect(result.modelError).toBe('bad json');
    expect(result.warnings[0]).toBe('AI 补全失败，已回退规则分析');
    expect(result.missingFields).toEqual(['origin', 'destination']);
  });

  it('extracts pure and wrapped JSON objects from AI output', () => {
    const pure = extractJsonValue('{"type":"business","amount":"1180"}');
    const wrapped = extractJsonValue('结果如下：{"type":"business","remark":"请客 {测试}","amount":1180} 请确认');
    const projectObject = extractJsonValue('{"type":"business","date":"2026-05-30","amount":1180,"expenseCategory":"项目成本"}');

    expect(jsonToQuickEntryCandidate(pure)).toMatchObject({ type: 'business', amount: 1180 });
    expect(jsonToQuickEntryCandidate(wrapped)).toMatchObject({ type: 'business', remark: '请客 {测试}', amount: 1180 });
    expect(jsonToQuickEntryCandidate(projectObject, currentDate)).toMatchObject({ type: 'business', date: '2026-05-30T10:00', amount: 1180, expenseCategory: '项目成本' });
    expect(() => extractJsonValue('not json')).toThrow('AI 响应不是有效 JSON');
  });
});
