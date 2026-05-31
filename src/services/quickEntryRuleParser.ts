import type { QuickEntryDraftCandidate, QuickEntryParseInput } from '../domain/quickEntry';
import type { ExpenseType } from '../domain/types';

const TYPE_KEYWORDS: Array<{ type: ExpenseType; patterns: RegExp[] }> = [
  { type: 'replacement', patterns: [/替票/, /无票/] },
  { type: 'allowance', patterns: [/补助/, /餐补/, /出差补贴/] },
  { type: 'business', patterns: [/招待/, /商务/, /拜访/] },
  { type: 'hotel', patterns: [/酒店/, /住宿/] },
  { type: 'train', patterns: [/火车/, /高铁/, /动车/] },
  { type: 'taxi', patterns: [/打车/, /出租/, /滴滴/] },
];

const TYPE_WORDS = ['替票', '无票', '补助', '餐补', '出差补贴', '招待', '商务', '拜访', '酒店', '住宿', '火车', '高铁', '动车', '打车', '出租', '滴滴'];

export function parseQuickEntryByRule(input: QuickEntryParseInput): QuickEntryDraftCandidate {
  const rawText = input.rawText.trim();
  const type = parseExpenseType(rawText);
  const route = parseRoute(rawText);

  return {
    type,
    projectName: parseProjectName(rawText),
    date: parseDate(rawText, input.currentDate),
    amount: parseAmount(rawText),
    origin: route.origin,
    destination: route.destination,
    location: type && type !== 'taxi' && type !== 'train' ? parseLocation(rawText) : '',
    remark: rawText,
    expenseCategory: type === 'replacement' ? '项目成本' : type === 'business' ? '商务费用' : '',
  };
}

export function parseExpenseType(text: string): ExpenseType | null {
  return TYPE_KEYWORDS.find((item) => item.patterns.some((pattern) => pattern.test(text)))?.type ?? null;
}

export function parseAmount(text: string): number | null {
  const patterns = [
    /[¥￥]\s*(\d+(?:\.\d+)?)/,
    /(?:金额|费用|小计|花了|花费|报销|招待费|打车费|车费|住宿费|房费|补助|餐补)\s*(\d+(?:\.\d+)?)\s*(?:元|块)?/,
    /(\d+(?:\.\d+)?)\s*(?:元|块)/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    const amount = match ? Number(match[1]) : Number.NaN;
    if (Number.isFinite(amount)) return amount;
  }

  const textWithoutDates = text
    .replace(/\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?/g, ' ')
    .replace(/\d{1,2}月\d{1,2}日/g, ' ');
  const numbers = Array.from(textWithoutDates.matchAll(/\d+(?:\.\d+)?/g)).map((match) => Number(match[0]));
  const amount = numbers.at(-1);
  return typeof amount === 'number' && Number.isFinite(amount) ? amount : null;
}

export function parseDate(text: string, currentDate: string): string {
  const base = parseBaseDate(currentDate);

  if (/前天/.test(text)) return toInputDate(addDays(base, -2));
  if (/昨天/.test(text)) return toInputDate(addDays(base, -1));
  if (/今天/.test(text)) return toInputDate(base);

  const monthDay = text.match(/(\d{1,2})月(\d{1,2})日/);
  if (monthDay) {
    const date = new Date(base.getFullYear(), Number(monthDay[1]) - 1, Number(monthDay[2]), base.getHours(), base.getMinutes(), 0, 0);
    if (date.getMonth() === Number(monthDay[1]) - 1 && date.getDate() === Number(monthDay[2])) return toInputDate(date);
  }

  return '';
}

export function parseRoute(text: string): { origin: string; destination: string } {
  const direct = text.match(/从\s*([^，。,；;\n]+?)\s*到\s*([^，。,；;\n]+)/);
  if (direct) {
    return {
      origin: cleanPlace(direct[1]),
      destination: cleanPlace(direct[2]),
    };
  }

  const fallback = text.match(/([^，。,；;\n]+?)\s*到\s*([^，。,；;\n]+)/);
  if (!fallback) return { origin: '', destination: '' };

  return {
    origin: cleanPlace(fallback[1]),
    destination: cleanPlace(fallback[2]),
  };
}

export function parseLocation(text: string): string {
  const explicit = text.match(/(?:在|于|到)\s*([^，。,；;\n]+?)(?:招待|商务|拜访|住宿|酒店|补助|餐补|替票|无票|，|,|。|；|;|$)/);
  if (explicit) return cleanPlace(explicit[1]);

  const segments = text.split(/[，。,；;\n]/).map((segment) => cleanPlace(segment)).filter(Boolean);
  const candidates = segments
    .map((segment) => removeKnownNoise(segment))
    .map((segment) => cleanPlace(segment))
    .filter(Boolean)
    .filter((segment) => !/项目|客户|金额|费用|^费$|小计|花了|花费|报销|\d/.test(segment));

  return candidates.at(-1) ?? '';
}

function parseProjectName(text: string): string {
  return text.match(/([^，。,；;\s]+项目)/)?.[1]?.replace(/^(今天|昨天|前天)/, '').trim() ?? '';
}

function removeKnownNoise(value: string): string {
  let next = value;
  for (const word of TYPE_WORDS) next = next.replaceAll(word, '');
  return next
    .replace(/今天|昨天|前天/g, '')
    .replace(/\d{1,2}月\d{1,2}日/g, '')
    .replace(/[¥￥]?\s*\d+(?:\.\d+)?\s*(?:元|块)?/g, '')
    .trim();
}

function cleanPlace(value: string): string {
  return value
    .replace(/^从/, '')
    .replace(/^(今天|昨天|前天)/, '')
    .replace(/[。；;，,\s]+$/g, '')
    .trim();
}

function parseBaseDate(currentDate: string): Date {
  const date = new Date(currentDate);
  if (Number.isNaN(date.getTime())) return new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), 0, 0);
}

function addDays(date: Date, offset: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + offset);
  return next;
}

function toInputDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
