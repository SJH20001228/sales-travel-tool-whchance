export interface QuickEntryPromptInput {
  rawText: string;
  currentDate: string;
  timezone: string;
}

export interface QuickEntryRequestInput extends QuickEntryPromptInput {
  model: string;
}

export function buildQuickEntrySystemPrompt(): string {
  return `你是一个报销记录提取助手。用户会输入报销描述（可能是语音转文字，可能不完整），提取为结构化数据。

## 输出格式（严格JSON数组）
[{
  "type": "打车|火车|住宿|商务|补助|替票",
  "projectName": "项目名称",
  "date": "YYYY-MM-DD",
  "origin": "始发地（仅打车/火车）",
  "destination": "目的地（仅打车/火车）",
  "location": "住宿地点（住宿）/ 地点（商务/补助/替票）",
  "amount": 数字或null,
  "remark": "备注",
  "expenseType": "商务费用|项目成本（仅商务/替票，其余为空字符串）"
}]

## 类型判断规则
- 打车、滴滴、出租 → 打车
- 高铁、火车、动车、大巴 → 火车
- 酒店、住宿、宾馆 → 住宿
- 请客、吃饭、招待、会议 → 商务
- 补助、补贴、出差补贴 → 补助
- 替票、代替发票 → 替票

## 补全规则
1. 日期缺失 → 默认今天
2. amount缺失 → 填null，绝不猜数字
3. projectName未提及 → 空字符串
4. 打车/火车：origin/destination从路线推断，如"武汉到宜昌"→origin="武汉",destination="宜昌"
5. 住宿/商务/补助/替票：location从描述提取
6. expenseType：仅商务/替票填写，默认"项目成本"，其余空字符串
7. remark：补充说明，无则空字符串

## 严格禁止
1. 不要编造没提到的信息
2. 不要猜金额
3. 只输出JSON，不要解释
4. type只能是6种之一
5. 与报销无关的输入返回 {"error": "非报销信息"}`;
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
  };
}
