<script setup lang="ts">
import { Send } from '@lucide/vue';

defineProps<{
  modelValue: string;
  loading: boolean;
  canSend: boolean;
}>();

defineEmits<{
  'update:modelValue': [value: string];
  send: [];
}>();
</script>

<template>
  <div class="quick-composer">
    <textarea
      :value="modelValue"
      rows="3"
      placeholder="例如：今天商务拜访客户，弋阳项目，上饶，招待费 186.8 元"
      @input="$emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
      @keydown.ctrl.enter.prevent="$emit('send')"
    />
    <button class="primary-button" type="button" :disabled="!canSend" @click="$emit('send')">
      <Send :size="18" />{{ loading ? '分析中' : '发送' }}
    </button>
  </div>
</template>
