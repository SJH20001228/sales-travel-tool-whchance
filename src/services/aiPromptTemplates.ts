export interface QuickEntryPromptInput {
  rawText: string;
  currentDate: string;
  timezone: string;
}

export interface QuickEntryRequestInput extends QuickEntryPromptInput {
  model: string;
}

export function buildQuickEntrySystemPrompt(): string {
  return [
    '你是差旅报销记录结构化助手。',
    '你只能输出 JSON，不要输出解释、Markdown 或闲聊文本。',
    '字段必须严格来自 ExpenseRecord 草稿字段：type, projectName, date, origin, destination, location, amount, remark, expenseCategory, status, missingFields。',
    'type 只能是 taxi, train, hotel, business, allowance, replacement。',
    'status 固定为 draft。',
    'business 的 expenseCategory 默认“商务费用”，replacement 的 expenseCategory 默认“项目成本”。',
    'taxi/train 必填 type, date, amount, origin, destination；其他类型必填 type, date, amount, location。',
    '无法确定的字段使用空字符串，并把字段名放入 missingFields。',
  ].join('\n');
}

export function buildQuickEntryUserPrompt(input: QuickEntryPromptInput): string {
  return [
    `当前日期：${input.currentDate}`,
    `当前时区：${input.timezone}`,
    '请把下面这句报销描述整理为 JSON 草稿：',
    input.rawText,
  ].join('\n');
}

export function buildZhipuQuickEntryRequest(input: QuickEntryRequestInput) {
  return {
    model: input.model,
    messages: [
      {
        role: 'system',
        content: buildQuickEntrySystemPrompt(),
      },
      {
        role: 'user',
        content: buildQuickEntryUserPrompt(input),
      },
    ],
    temperature: 0.1,
    response_format: {
      type: 'json_object',
    },
  };
}
