import { buildZhipuQuickEntryRequest, type QuickEntryRequestInput } from '../aiPromptTemplates';

const ZHIPU_CHAT_COMPLETIONS_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
export const ZHIPU_QUICK_ENTRY_TIMEOUT_MS = 8000;

export interface ZhipuQuickEntryInput extends QuickEntryRequestInput {
  apiKey: string;
  timeoutMs?: number;
}

export interface ZhipuChatMessage {
  role: string;
  content: string;
}

export interface ZhipuChatChoice {
  message?: ZhipuChatMessage;
}

export interface ZhipuChatResponse {
  choices?: ZhipuChatChoice[];
  error?: {
    message?: string;
  };
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function requestZhipuQuickEntry(input: ZhipuQuickEntryInput, fetcher: FetchLike = fetch): Promise<string> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), input.timeoutMs ?? ZHIPU_QUICK_ENTRY_TIMEOUT_MS);

  try {
    const response = await fetcher(ZHIPU_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildZhipuQuickEntryRequest(input)),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => null)) as ZhipuChatResponse | null;
    if (!response.ok) {
      throw new Error(payload?.error?.message || `智谱请求失败：${response.status}`);
    }

    const content = payload?.choices?.[0]?.message?.content;
    if (!content) throw new Error('智谱响应缺少结构化内容');
    return content;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new Error('智谱请求超时');
    throw error;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}
