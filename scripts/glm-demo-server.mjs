import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const PORT = Number(process.env.DEMO_PORT ?? 8787);
const API_KEY = process.env.ZHIPU_API_KEY ?? '';
const MODEL = process.env.ZHIPU_MODEL ?? 'glm-4-flash';
const HTML_PATH = resolve(process.cwd(), 'demo/glm-demo.html');
const API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';

const TYPE_SPECS = {
  taxi: {
    required: ['type', 'date', 'amount', 'origin', 'destination'],
    outputFields: ['type', 'projectName', 'date', 'origin', 'destination', 'amount', 'remark', 'status', 'missingFields'],
  },
  train: {
    required: ['type', 'date', 'amount', 'origin', 'destination'],
    outputFields: ['type', 'projectName', 'date', 'origin', 'destination', 'amount', 'remark', 'status', 'missingFields'],
  },
  hotel: {
    required: ['type', 'date', 'amount', 'location'],
    outputFields: ['type', 'projectName', 'date', 'location', 'amount', 'remark', 'status', 'missingFields'],
  },
  allowance: {
    required: ['type', 'date', 'amount', 'location'],
    outputFields: ['type', 'projectName', 'date', 'location', 'amount', 'remark', 'status', 'missingFields'],
  },
  business: {
    required: ['type', 'date', 'amount', 'location'],
    outputFields: ['type', 'projectName', 'date', 'location', 'amount', 'remark', 'expenseCategory', 'status', 'missingFields'],
  },
  replacement: {
    required: ['type', 'date', 'amount', 'location'],
    outputFields: ['type', 'projectName', 'date', 'location', 'amount', 'remark', 'expenseCategory', 'status', 'missingFields'],
  },
};

const ALLOWED_TYPES = new Set(Object.keys(TYPE_SPECS));

const SYSTEM_PROMPT = [
  '你是差旅报销结构化助手。',
  '只输出一个 JSON 对象，不要输出 Markdown，不要输出额外解释。',
  '字段只能来自：type, projectName, date, origin, destination, location, amount, remark, expenseCategory, status, missingFields。',
  'type 只能是 taxi, train, hotel, business, allowance, replacement。',
  'status 固定输出 draft。',
  '如果用户未说明时间，或时间不明确，date 使用当前时间。',
  'date 使用 ISO 格式，如 2026-05-27T09:30:00。',
  'amount 输出数字。',
  'taxi/train 必填：type,date,amount,origin,destination。',
  'hotel/business/allowance/replacement 必填：type,date,amount,location。',
  'expenseCategory 仅 business/replacement 需要；business 默认商务费用，replacement 默认项目成本。',
  'missingFields 必须是数组，列出缺失必填字段。',
].join('\n');

createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/') {
      const html = await readFile(HTML_PATH, 'utf-8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (req.method === 'POST' && req.url === '/api/parse') {
      const tStart = Date.now();
      if (!API_KEY) {
        sendJson(res, 400, { error: 'Missing ZHIPU_API_KEY environment variable.' });
        return;
      }

      const body = await readJson(req);
      const inputText = String(body?.text ?? '').trim();
      if (!inputText) {
        sendJson(res, 400, { error: 'text is required.' });
        return;
      }

      const requestBody = {
        model: MODEL,
        temperature: 0,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: inputText },
        ],
      };

      const tUpstreamStart = Date.now();
      const upstream = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify(requestBody),
      });
      const tUpstreamEnd = Date.now();

      const upstreamText = await upstream.text();
      if (!upstream.ok) {
        sendJson(res, upstream.status, { error: 'Upstream API error', detail: upstreamText });
        return;
      }

      const tLocalStart = Date.now();
      const upstreamJson = safeJsonParse(upstreamText);
      const rawContent = upstreamJson?.choices?.[0]?.message?.content;
      const contentText = normalizeContent(rawContent);
      const parsedRecord = normalizeParsedRecord(parseModelJson(contentText));
      const typedOutput = parsedRecord ? buildTypedOutput(parsedRecord) : null;
      const tLocalEnd = Date.now();

      sendJson(res, 200, {
        ok: true,
        model: MODEL,
        input: inputText,
        raw: contentText,
        parsedRecord,
        typedOutput,
        timings: {
          totalMs: Date.now() - tStart,
          upstreamMs: tUpstreamEnd - tUpstreamStart,
          localMs: tLocalEnd - tLocalStart,
        },
      });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (error) {
    sendJson(res, 500, { error: 'Server error', detail: String(error) });
  }
}).listen(PORT, '127.0.0.1', () => {
  // eslint-disable-next-line no-console
  console.log(`GLM demo server running at http://127.0.0.1:${PORT}`);
});

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload, null, 2));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf-8');
  return safeJsonParse(text);
}

function safeJsonParse(text) {
  try {
    return JSON.parse(String(text ?? ''));
  } catch {
    return null;
  }
}

function parseModelJson(text) {
  const direct = safeJsonParse(text);
  if (direct) return direct;

  const fenced = String(text ?? '').match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) {
    const inside = safeJsonParse(fenced[1]);
    if (inside) return inside;
  }

  const first = String(text ?? '').indexOf('{');
  const last = String(text ?? '').lastIndexOf('}');
  if (first !== -1 && last !== -1 && last > first) {
    const slice = safeJsonParse(String(text).slice(first, last + 1));
    if (slice) return slice;
  }

  return null;
}

function normalizeParsedRecord(value) {
  if (!value || typeof value !== 'object') return null;
  const row = value;
  const type = ALLOWED_TYPES.has(String(row.type)) ? String(row.type) : '';
  const amount = Number(row.amount);
  const record = {
    type,
    projectName: str(row.projectName),
    date: normalizeDate(str(row.date)),
    origin: str(row.origin),
    destination: str(row.destination),
    location: str(row.location),
    amount: Number.isFinite(amount) ? amount : 0,
    remark: str(row.remark),
    expenseCategory: str(row.expenseCategory),
    status: 'draft',
    missingFields: [],
  };

  applyTypeDefaults(record);
  record.missingFields = computeMissingFields(record);
  return record;
}

function applyTypeDefaults(record) {
  if (record.type !== 'business' && record.type !== 'replacement') {
    record.expenseCategory = '';
  } else if (!record.expenseCategory) {
    record.expenseCategory = record.type === 'business' ? '商务费用' : '项目成本';
  }

  if (record.type === 'taxi' || record.type === 'train') {
    record.location = '';
  }
  if (record.type === 'hotel' || record.type === 'allowance' || record.type === 'business' || record.type === 'replacement') {
    record.origin = '';
    record.destination = '';
  }
}

function computeMissingFields(record) {
  const required = TYPE_SPECS[record.type]?.required ?? ['type', 'date', 'amount'];
  return required.filter((key) => {
    const value = record[key];
    if (key === 'amount') return !(typeof value === 'number' && Number.isFinite(value) && value >= 0);
    return String(value ?? '').trim() === '';
  });
}

function buildTypedOutput(record) {
  const spec = TYPE_SPECS[record.type];
  if (!spec) {
    return {
      schema: 'unknown',
      fields: {
        type: record.type,
        date: record.date,
        amount: record.amount,
        status: record.status,
        missingFields: record.missingFields,
      },
    };
  }

  const fields = {};
  for (const key of spec.outputFields) fields[key] = record[key];
  return {
    schema: record.type,
    fields,
  };
}

function str(v) {
  return String(v ?? '').trim();
}

function normalizeDate(rawDate) {
  const now = currentLocalIsoSeconds();
  if (!rawDate) return now;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return now;
  if (/^\d{4}-\d{2}-\d{2}T?$/.test(rawDate)) return now;

  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return now;
  if (/T00:00(?::00)?(?:\.000)?(?:Z)?$/.test(rawDate)) return now;

  return toIsoSeconds(parsed);
}

function toIsoSeconds(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return currentLocalIsoSeconds();
  return d.toISOString().slice(0, 19);
}

function currentLocalIsoSeconds() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function normalizeContent(content) {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && typeof item.text === 'string') return item.text;
        return '';
      })
      .join('')
      .trim();
  }
  return String(content ?? '').trim();
}
