<script setup lang="ts">
import { storeToRefs } from 'pinia';
import ChatMessage from '../components/quick/ChatMessage.vue';
import ModelConfigPanel from '../components/quick/ModelConfigPanel.vue';
import QuickComposer from '../components/quick/QuickComposer.vue';
import { useQuickEntryStore } from '../stores/quickEntryStore';

const store = useQuickEntryStore();
const { inputText, loading, configOpen, provider, model, apiKey, configSavedMessage, messages, modelOptions, canSend } = storeToRefs(store);
</script>

<template>
  <section class="quick-page">
    <ModelConfigPanel
      v-model:open="configOpen"
      :providers="store.providers"
      :provider="provider"
      :model="model"
      :api-key="apiKey"
      :model-options="modelOptions"
      :saved-message="configSavedMessage"
      @update:provider="store.setProvider"
      @update:model="model = $event"
      @update:api-key="apiKey = $event"
      @save="store.saveModelConfig"
    />

    <section class="quick-chat-panel">
      <div class="quick-chat-window" aria-label="速记对话窗口">
        <ChatMessage
          v-for="message in messages"
          :key="message.id"
          :role="message.role"
          :text="message.text"
          :result="message.result"
          @fill="store.fillForm"
          @update-draft="store.updateResultDraft"
        />
      </div>

      <QuickComposer v-model="inputText" :loading="loading" :can-send="canSend" @send="store.sendText" />
    </section>
  </section>
</template>
