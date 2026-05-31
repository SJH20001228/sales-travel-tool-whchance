import type { QuickEntryDraftCandidate, QuickEntryParseInput } from '../domain/quickEntry';
import type { ExpenseType } from '../domain/types';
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

  return jsonToQuickEntryCandidate(extractJsonValue(content), input.currentDate);
}

export function extractJsonValue(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    const jsonText = findFirstJsonBlock(content);
    if (!jsonText) throw new Error('AI 响应不是有效 JSON');
    return JSON.parse(jsonText);
  }
}

export const extractJsonObject = extractJsonValue;

export function jsonToQuickEntryCandidate(value: unknown, currentDate?: string): QuickEntryDraftCandidate {
  if (Array.isArray(value)) {
    if (value.length === 0) throw new Error('AI JSON 数组为空');
    return jsonToQuickEntryCandidate(value[0], currentDate);
  }

  if (!value || typeof value !== 'object') throw new Error('AI JSON 不是对象');
  const source = value as Record<string, unknown>;
  if (source.error) throw new Error(String(source.error));

  return {
    type: typeValue(source.type),
    projectName: stringValue(source.projectName),
    date: dateValue(source.date, currentDate),
    origin: stringValue(source.origin),
    destination: stringValue(source.destination),
    location: stringValue(source.location),
    amount: numberValue(source.amount),
    remark: stringValue(source.remark),
    expenseCategory: stringValue(source.expenseCategory) || stringValue(source.expenseType),
  };
}

function typeValue(value: unknown): ExpenseType | null {
  if (typeof value !== 'string') return null;
  const typeMap: Record<string, ExpenseType> = {
    taxi: 'taxi',
    train: 'train',
    hotel: 'hotel',
    business: 'business',
    allowance: 'allowance',
    replacement: 'replacement',
    打车: 'taxi',
    火车: 'train',
    住宿: 'hotel',
    商务: 'business',
    补助: 'allowance',
    替票: 'replacement',
  };
  return typeMap[value.trim()] ?? null;
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function dateValue(value: unknown, currentDate?: string): string {
  const text = stringValue(value).trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text}T${currentTime(currentDate)}`;
  return text;
}

function currentTime(currentDate?: string): string {
  const date = currentDate ? new Date(currentDate) : new Date();
  if (Number.isNaN(date.getTime())) return '09:00';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function numberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const amount = Number(value.trim().replace(/[¥￥,，\s]/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function findFirstJsonBlock(content: string): string | null {
  const objectStart = content.indexOf('{');
  const arrayStart = content.indexOf('[');
  const starts = [objectStart, arrayStart].filter((index) => index >= 0);
  if (starts.length === 0) return null;
  const start = Math.min(...starts);
  const open = content[start];
  const close = open === '[' ? ']' : '}';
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
    else if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return content.slice(start, index + 1);
    }
  }

  return null;
}
