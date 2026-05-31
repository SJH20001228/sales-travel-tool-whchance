export type AiProviderKey = 'zhipu';

export interface AiModelOption {
  key: string;
  label: string;
}

export interface AiModelProvider {
  key: AiProviderKey;
  label: string;
  models: AiModelOption[];
}

export const AI_MODEL_PROVIDERS: AiModelProvider[] = [
  {
    key: 'zhipu',
    label: '智谱 AI',
    models: [
      {
        key: 'glm-4-flash',
        label: 'glm-4-flash',
      },
    ],
  },
];

export const DEFAULT_AI_PROVIDER: AiProviderKey = 'zhipu';

export function getDefaultModelForProvider(providerKey: string): string {
  return AI_MODEL_PROVIDERS.find((provider) => provider.key === providerKey)?.models[0]?.key ?? '';
}

export function getModelsForProvider(providerKey: string): AiModelOption[] {
  return AI_MODEL_PROVIDERS.find((provider) => provider.key === providerKey)?.models ?? [];
}
