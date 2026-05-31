import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { QuickEntryDraftCandidate, QuickEntryParseResult } from '../domain/quickEntry';
import { AI_MODEL_PROVIDERS, DEFAULT_AI_PROVIDER, getDefaultModelForProvider, getModelsForProvider, type AiProviderKey } from '../services/aiModelService';
import { parseQuickEntryText } from '../services/quickEntryService';
import { normalizeAndValidateQuickEntry } from '../services/quickEntryValidator';
import { useReimbursementStore } from './reimbursementStore';
import { toInputDateTime } from '../utils/date';

export interface QuickEntryMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  result?: QuickEntryParseResult;
}

const MODEL_CONFIG_STORAGE_KEY = 'whchance.quickEntry.modelConfig.v1';
let messageSequence = 0;

export const useQuickEntryStore = defineStore('quickEntry', () => {
  const reimbursementStore = useReimbursementStore();
  const savedConfig = loadSavedModelConfig();
  const inputText = ref('');
  const loading = ref(false);
  const configOpen = ref(false);
  const provider = ref<AiProviderKey>(savedConfig.provider);
  const model = ref(savedConfig.model);
  const apiKey = ref(savedConfig.apiKey);
  const configSavedMessage = ref(savedConfig.apiKey ? '已加载本机保存的 API Key' : '');
  const currentResult = ref<QuickEntryParseResult | null>(null);
  const messages = ref<QuickEntryMessage[]>([
    {
      id: nextMessageId(),
      role: 'assistant',
      text: '可以把报销事项像聊天一样输入。无 API Key 时使用本地规则分析；填写 API Key 后直接使用 AI 解析。',
    },
  ]);

  const modelOptions = computed(() => getModelsForProvider(provider.value));
  const canSend = computed(() => inputText.value.trim().length > 0 && !loading.value);

  function setProvider(value: string) {
    provider.value = value as AiProviderKey;
    model.value = getDefaultModelForProvider(value);
    configSavedMessage.value = '';
  }

  function saveModelConfig() {
    const normalizedProvider = provider.value;
    const normalizedModel = model.value || getDefaultModelForProvider(normalizedProvider);
    localStorage.setItem(
      MODEL_CONFIG_STORAGE_KEY,
      JSON.stringify({
        provider: normalizedProvider,
        model: normalizedModel,
        apiKey: apiKey.value.trim(),
      }),
    );
    model.value = normalizedModel;
    configSavedMessage.value = '模型配置已保存到本机';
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
        currentDate: toInputDateTime(new Date()),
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
    if (result.missingFields.some((field) => field === 'type' || field === 'date' || field === 'amount')) {
      reimbursementStore.fillDraftFromQuickEntry(result.draft);
      messages.value.push({
        id: nextMessageId(),
        role: 'assistant',
        text: '缺少报销类型、日期或金额，已转到记录页补充后保存。',
      });
      return;
    }

    void reimbursementStore.saveDraftFromQuickEntry(result.draft).then((saved) => {
      messages.value.push({
        id: nextMessageId(),
        role: 'assistant',
        text: saved ? '记录已直接保存。' : '保存失败，已转到记录页检查字段。',
      });
    });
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
    configSavedMessage,
    currentResult,
    messages,
    modelOptions,
    canSend,
    providers: AI_MODEL_PROVIDERS,
    setProvider,
    saveModelConfig,
    sendText,
    fillForm,
    updateResultDraft,
  };
});

function loadSavedModelConfig(): { provider: AiProviderKey; model: string; apiKey: string } {
  const fallbackProvider = DEFAULT_AI_PROVIDER;
  const fallback = {
    provider: fallbackProvider,
    model: getDefaultModelForProvider(fallbackProvider),
    apiKey: '',
  };

  try {
    const rawValue = localStorage.getItem(MODEL_CONFIG_STORAGE_KEY);
    if (!rawValue) return fallback;
    const parsed = JSON.parse(rawValue) as Partial<{ provider: AiProviderKey; model: string; apiKey: string }>;
    const nextProvider = parsed.provider && getModelsForProvider(parsed.provider).length > 0 ? parsed.provider : fallback.provider;
    const modelOptions = getModelsForProvider(nextProvider);
    const nextModel = parsed.model && modelOptions.some((item) => item.key === parsed.model) ? parsed.model : getDefaultModelForProvider(nextProvider);
    return {
      provider: nextProvider,
      model: nextModel,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
    };
  } catch {
    return fallback;
  }
}

function nextMessageId(): string {
  messageSequence += 1;
  return `quick-message-${Date.now()}-${messageSequence}`;
}

function buildAssistantReply(result: QuickEntryParseResult): string {
  const modeText = result.parserMode === 'ai' ? '已使用 AI 补全生成草稿。' : result.modelError ? 'AI 补全失败，已回退规则分析。' : '已使用规则分析生成草稿。';
  return result.missingFields.length > 0 ? `${modeText}请补充缺失字段后再填入表单。` : `${modeText}请确认字段后填入表单。`;
}
