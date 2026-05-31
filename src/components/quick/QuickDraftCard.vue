<script setup lang="ts">
import { computed } from 'vue';
import { EXPENSE_TYPES } from '../../domain/constants';
import type { QuickEntryDraftCandidate, QuickEntryParseResult, QuickEntryRequiredField } from '../../domain/quickEntry';
import type { ExpenseType } from '../../domain/types';

const props = defineProps<{
  result: QuickEntryParseResult;
}>();

defineEmits<{
  fill: [result: QuickEntryParseResult];
  updateDraft: [result: QuickEntryParseResult, patch: QuickEntryDraftCandidate];
}>();

const fieldLabels: Record<QuickEntryRequiredField, string> = {
  type: '报销类型',
  date: '日期',
  amount: '金额',
  origin: '始发地',
  destination: '目的地',
  location: '地点',
};

const routeFields = computed(() => props.result.draft.type === 'taxi' || props.result.draft.type === 'train');
const amountValue = computed(() => (props.result.draft.amount === null ? '' : String(props.result.draft.amount)));
const missingText = computed(() => props.result.missingFields.map((field) => fieldLabels[field]).join('、'));

function parseAmountInput(value: string): number | null {
  const normalized = value.trim().replace(/[¥￥,，\s]/g, '');
  if (!normalized) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}
</script>

<template>
  <div class="quick-draft-card">
    <label>
      报销类型
      <select :value="result.draft.type" @change="$emit('updateDraft', result, { type: ($event.target as HTMLSelectElement).value as ExpenseType })">
        <option v-for="type in EXPENSE_TYPES" :key="type.key" :value="type.key">{{ type.label }}</option>
      </select>
    </label>
    <label>
      日期
      <input :value="result.draft.date" type="datetime-local" @input="$emit('updateDraft', result, { date: ($event.target as HTMLInputElement).value })" />
    </label>
    <label>
      金额
      <input :value="amountValue" inputmode="decimal" placeholder="0.00" @input="$emit('updateDraft', result, { amount: parseAmountInput(($event.target as HTMLInputElement).value) })" />
    </label>
    <label>
      项目名称
      <input :value="result.draft.projectName" placeholder="例如：弋阳项目" @input="$emit('updateDraft', result, { projectName: ($event.target as HTMLInputElement).value })" />
    </label>
    <template v-if="routeFields">
      <label>
        始发地
        <input :value="result.draft.origin" placeholder="武汉站" @input="$emit('updateDraft', result, { origin: ($event.target as HTMLInputElement).value })" />
      </label>
      <label>
        目的地
        <input :value="result.draft.destination" placeholder="客户现场" @input="$emit('updateDraft', result, { destination: ($event.target as HTMLInputElement).value })" />
      </label>
    </template>
    <label v-else>
      地点
      <input :value="result.draft.location" placeholder="上饶" @input="$emit('updateDraft', result, { location: ($event.target as HTMLInputElement).value })" />
    </label>
    <label class="quick-draft-wide">
      备注
      <textarea :value="result.draft.remark" rows="2" @input="$emit('updateDraft', result, { remark: ($event.target as HTMLTextAreaElement).value })" />
    </label>
    <div v-if="result.warnings.length" class="quick-draft-wide quick-warning-list">
      <span>提示</span>
      <strong>{{ result.warnings.join('；') }}</strong>
    </div>
    <div v-if="result.missingFields.length" class="quick-draft-wide quick-missing-list">
      <span>缺失字段</span>
      <strong>{{ missingText }}</strong>
    </div>
    <div class="quick-draft-actions">
      <button class="secondary-button" type="button" @click="$emit('fill', result)">填入表单</button>
    </div>
  </div>
</template>
