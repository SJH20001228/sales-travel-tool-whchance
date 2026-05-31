import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { QuickEntryDraftCandidate, QuickEntryParseResult } from '../domain/quickEntry';
import { AI_MODEL_PROVIDERS, DEFAULT_AI_PROVIDER, getDefaultModelForProvider, getModelsForProvider, type AiProviderKey } from '../services/aiModelService';
import { parseQuickEntryText } from '../services/quickEntryService';
import { normalizeAndValidateQuickEntry } from '../services/quickEntryValidator';
import { useReimbursementStore } from './reimbursementStore';

export interface QuickEntryMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  result?: QuickEntryParseResult;
}

let messageSequence = 0;

export const useQuickEntryStore = defineStore('quickEntry', () => {
  const reimbursementStore = useReimbursementStore();
  const inputText = ref('');
  const loading = ref(false);
  const configOpen = ref(false);
  const provider = ref<AiProviderKey>(DEFAULT_AI_PROVIDER);
  const model = ref(getDefaultModelForProvider(DEFAULT_AI_PROVIDER));
  const apiKey = ref('');
  const currentResult = ref<QuickEntryParseResult | null>(null);
  const messages = ref<QuickEntryMessage[]>([
    {
      id: nextMessageId(),
      role: 'assistant',
      text: '可以把报销事项像聊天一样输入。无 API Key 时使用本地规则分析；填写 API Key 后，会在规则缺字段时尝试 AI 补全。',
    },
  ]);

  const modelOptions = computed(() => getModelsForProvider(provider.value));
  const canSend = computed(() => inputText.value.trim().length > 0 && !loading.value);

  function setProvider(value: string) {
    provider.value = value as AiProviderKey;
    model.value = getDefaultModelForProvider(value);
  }

  async function sendText() {
    const rawText = inputText.value.trim();
    if (!rawText || loading.value) return;

    messages.value.push({ id: nextMessageId(), role: 'user', text: rawText });
    inputText.value = '';
    loading.value = true;

    try {
      const result = await parseQuickEntryText({
        rawText,
        currentDate: new Date().toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
        modelConfig: {
          provider: provider.value,
          model: model.value,
          apiKey: apiKey.value.trim() || undefined,
        },
      });
      currentResult.value = result;
      messages.value.push({
        id: nextMessageId(),
        role: 'assistant',
        text: buildAssistantReply(result),
        result,
      });
    } catch (error) {
      messages.value.push({
        id: nextMessageId(),
        role: 'assistant',
        text: `解析失败：${error instanceof Error ? error.message : '请稍后重试'}`,
      });
    } finally {
      loading.value = false;
    }
  }

  function fillForm(result = currentResult.value) {
    if (!result) return;
    reimbursementStore.fillDraftFromQuickEntry(result.draft);
  }

  function updateResultDraft(result: QuickEntryParseResult, patch: QuickEntryDraftCandidate) {
    const validation = normalizeAndValidateQuickEntry({
      ...result.draft,
      ...patch,
    });
    result.draft = validation.draft;
    result.missingFields = validation.missingFields;
    result.warnings = [result.parserMode === 'ai' ? '已使用 AI 补全' : '当前使用规则分析', ...validation.warnings];
    if (currentResult.value === result) currentResult.value = result;
  }

  return {
    inputText,
    loading,
    configOpen,
    provider,
    model,
    apiKey,
    currentResult,
    messages,
    modelOptions,
    canSend,
    providers: AI_MODEL_PROVIDERS,
    setProvider,
    sendText,
    fillForm,
    updateResultDraft,
  };
});

function nextMessageId(): string {
  messageSequence += 1;
  return `quick-message-${Date.now()}-${messageSequence}`;
}

function buildAssistantReply(result: QuickEntryParseResult): string {
  const modeText = result.parserMode === 'ai' ? '已使用 AI 补全生成草稿。' : result.modelError ? 'AI 补全失败，已回退规则分析。' : '已使用规则分析生成草稿。';
  return result.missingFields.length > 0 ? `${modeText}请补充缺失字段后再填入表单。` : `${modeText}请确认字段后填入表单。`;
}
