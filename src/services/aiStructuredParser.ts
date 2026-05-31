import type { QuickEntryDraftCandidate, QuickEntryParseInput } from '../domain/quickEntry';
import { requestZhipuQuickEntry } from './aiProviders/zhipuProvider';

export interface AiStructuredParserOptions {
  requestContent?: typeof requestZhipuQuickEntry;
}

export async function parseQuickEntryWithAi(input: QuickEntryParseInput, options: AiStructuredParserOptions = {}): Promise<QuickEntryDraftCandidate> {
  const apiKey = input.modelConfig.apiKey?.trim();
  if (!apiKey) throw new Error('缺少智谱 API Key');

  const content = await (options.requestContent ?? requestZhipuQuickEntry)({
    rawText: input.rawText,
    currentDate: input.currentDate,
    timezone: input.timezone,
    model: input.modelConfig.model,
    apiKey,
  });

  return jsonToQuickEntryCandidate(extractJsonObject(content));
}

export function extractJsonObject(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    const jsonText = findFirstJsonObject(content);
    if (!jsonText) throw new Error('AI 响应不是有效 JSON');
    return JSON.parse(jsonText);
  }
}

export function jsonToQuickEntryCandidate(value: unknown): QuickEntryDraftCandidate {
  if (!value || typeof value !== 'object') throw new Error('AI JSON 不是对象');
  const source = value as Record<string, unknown>;
  return {
    type: typeof source.type === 'string' ? (source.type as QuickEntryDraftCandidate['type']) : null,
    projectName: stringValue(source.projectName),
    date: stringValue(source.date),
    origin: stringValue(source.origin),
    destination: stringValue(source.destination),
    location: stringValue(source.location),
    amount: numberValue(source.amount),
    remark: stringValue(source.remark),
    expenseCategory: stringValue(source.expenseCategory),
  };
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const amount = Number(value.trim().replace(/[¥￥,，\s]/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function findFirstJsonObject(content: string): string | null {
  const start = content.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < content.length; index += 1) {
    const char = content[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return content.slice(start, index + 1);
    }
  }

  return null;
}
