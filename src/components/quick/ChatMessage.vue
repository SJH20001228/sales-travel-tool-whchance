<script setup lang="ts">
import { Bot } from '@lucide/vue';
import type { QuickEntryDraftCandidate, QuickEntryParseResult } from '../../domain/quickEntry';
import QuickDraftCard from './QuickDraftCard.vue';

defineProps<{
  role: 'assistant' | 'user';
  text: string;
  result?: QuickEntryParseResult;
}>();

defineEmits<{
  fill: [result: QuickEntryParseResult];
  updateDraft: [result: QuickEntryParseResult, patch: QuickEntryDraftCandidate];
}>();
</script>

<template>
  <article :class="['chat-message', role]">
    <div v-if="role === 'assistant'" class="chat-avatar">
      <Bot :size="17" />
    </div>
    <div class="chat-bubble">
      <p>{{ text }}</p>
      <QuickDraftCard v-if="result" :result="result" @fill="$emit('fill', $event)" @update-draft="(draftResult, patch) => $emit('updateDraft', draftResult, patch)" />
    </div>
  </article>
</template>
