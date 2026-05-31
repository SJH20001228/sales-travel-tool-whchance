<script setup lang="ts">
import { Bot, ChevronDown, ChevronUp } from '@lucide/vue';
import type { AiModelOption, AiModelProvider } from '../../services/aiModelService';

defineProps<{
  open: boolean;
  providers: AiModelProvider[];
  provider: string;
  model: string;
  apiKey: string;
  modelOptions: AiModelOption[];
  savedMessage: string;
}>();

defineEmits<{
  'update:open': [value: boolean];
  'update:provider': [value: string];
  'update:model': [value: string];
  'update:apiKey': [value: string];
  save: [];
}>();
</script>

<template>
  <section class="quick-config-panel">
    <button class="quick-config-toggle" type="button" @click="$emit('update:open', !open)">
      <span>
        <Bot :size="20" />
        模型配置
      </span>
      <ChevronUp v-if="open" :size="18" />
      <ChevronDown v-else :size="18" />
    </button>
    <div v-if="open" class="quick-config-body">
      <label>
        模型品牌
        <select :value="provider" @change="$emit('update:provider', ($event.target as HTMLSelectElement).value)">
          <option v-for="item in providers" :key="item.key" :value="item.key">{{ item.label }}</option>
        </select>
      </label>
      <label>
        模型
        <select :value="model" @change="$emit('update:model', ($event.target as HTMLSelectElement).value)">
          <option v-for="item in modelOptions" :key="item.key" :value="item.key">{{ item.label }}</option>
        </select>
      </label>
      <label>
        API Key
        <input :value="apiKey" type="password" placeholder="填写后直接使用 AI 解析" autocomplete="off" @input="$emit('update:apiKey', ($event.target as HTMLInputElement).value)" />
      </label>
      <button class="secondary-button quick-config-save" type="button" @click="$emit('save')">保存</button>
      <p class="quick-config-note">
        无 Key 使用规则；有 Key 直接调用 AI。保存后写入本机 localStorage。
        <span v-if="savedMessage">{{ savedMessage }}</span>
      </p>
    </div>
  </section>
</template>
