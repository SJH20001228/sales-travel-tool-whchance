<script setup lang="ts">
import { computed, onMounted, reactive } from 'vue';
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileArchive,
  FileDown,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from '@lucide/vue';
import { storeToRefs } from 'pinia';
import { ATTACHMENT_LABELS, EXPENSE_TYPES, STATUS_LABELS } from './domain/constants';
import type { AttachmentLabel, ExpenseRecord, ExpenseType } from './domain/types';
import type { QuickEntryRequiredField } from './domain/quickEntry';
import QuickEntryPage from './pages/QuickEntryPage.vue';
import { useReimbursementStore } from './stores/reimbursementStore';
import { addMonths, formatDayKey, getMonthDays, monthKeyToLabel } from './utils/date';
import { formatMoney, sumAmounts } from './utils/money';

const store = useReimbursementStore();
const {
  currentTab,
  currentMonth,
  activeType,
  activeTypeConfig,
  records,
  attachments,
  draft,
  pendingAttachments,
  editingRecordId,
  expandedRecordId,
  selectedDay,
  monthArchived,
  loading,
  toast,
  quickDraftMissingFields,
  visibleRecords,
  monthTotal,
  selectedDayRecords,
} = storeToRefs(store);

const attachmentLabels = reactive<Record<string, AttachmentLabel>>({});
const deleteDialog = reactive<{ open: boolean; record: ExpenseRecord | null }>({
  open: false,
  record: null,
});

const typeTotals = computed(() =>
  Object.fromEntries(EXPENSE_TYPES.map((type) => [type.key, sumAmounts(records.value.filter((record) => record.type === type.key))])),
);
const quickMissingFieldLabels: Record<QuickEntryRequiredField, string> = {
  type: '报销类型',
  date: '日期',
  amount: '金额',
  origin: '始发地',
  destination: '目的地',
  location: '地点',
};
const quickMissingFieldsText = computed(() => quickDraftMissingFields.value.map((field) => quickMissingFieldLabels[field]).join('、'));

const calendarCells = computed(() => getMonthDays(currentMonth.value));
const todayKey = formatDayKey(new Date());
const dayTotals = computed(() => {
  const totals = new Map<string, number>();
  for (const record of records.value) {
    const day = record.date.slice(0, 10);
    totals.set(day, (totals.get(day) ?? 0) + record.amount);
  }
  return totals;
});
const maxDayTotal = computed(() => Math.max(1, ...Array.from(dayTotals.value.values())));
const storageUsage = computed(() => attachments.value.reduce((total, item) => total + item.size, 0));

onMounted(() => {
  void store.init();
});

function typeLabel(type: ExpenseType) {
  return EXPENSE_TYPES.find((item) => item.key === type)?.label ?? type;
}

function getRecordAttachments(recordId: string) {
  return attachments.value.filter((item) => item.recordId === recordId);
}

function attachmentLabel(recordId: string): AttachmentLabel {
  return attachmentLabels[recordId] ?? 'invoice';
}

function setAttachmentLabel(recordId: string, value: string) {
  attachmentLabels[recordId] = value as AttachmentLabel;
}

async function handleAttachment(record: ExpenseRecord, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await store.addAttachment(record, file, attachmentLabel(record.id));
  input.value = '';
}

async function handlePendingAttachment(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await store.addPendingAttachment(file, attachmentLabel('draft'));
  input.value = '';
}

async function handleExport() {
  try {
    await store.exportCurrentMonth(false);
    if (records.value.length > 0 && !monthArchived.value && window.confirm('导出完成，是否将本月记录标记为已提交？')) {
      await store.markCurrentMonthSubmitted();
    }
  } catch (error) {
    window.alert(`导出失败：${error instanceof Error ? error.message : '请稍后重试'}`);
  }
}

async function handleBackup() {
  try {
    await store.backupAll();
  } catch (error) {
    window.alert(`备份失败：${error instanceof Error ? error.message : '请稍后重试'}`);
  }
}

async function handleRestore(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file && window.confirm('恢复备份会清空当前数据并导入备份，是否继续？')) {
    await store.restoreFromFile(file);
  }
  input.value = '';
}

async function handleClear() {
  if (records.value.length === 0 && attachments.value.length === 0) {
    window.alert('暂无数据可清空');
    return;
  }
  if (window.confirm('确认清空所有数据？此操作不可恢复。')) await store.clearAll();
}

function heatClass(dayKey: string) {
  const total = dayTotals.value.get(dayKey) ?? 0;
  if (!total) return '';
  const ratio = total / maxDayTotal.value;
  if (ratio > 0.75) return 'heat-4';
  if (ratio > 0.5) return 'heat-3';
  if (ratio > 0.25) return 'heat-2';
  return 'heat-1';
}

function isFutureDay(dayKey: string) {
  return dayKey > todayKey;
}

function requestDelete(record: ExpenseRecord) {
  deleteDialog.record = record;
  deleteDialog.open = true;
}

function closeDeleteDialog() {
  deleteDialog.open = false;
  deleteDialog.record = null;
}

async function confirmDelete() {
  if (!deleteDialog.record) return;
  await store.deleteRecord(deleteDialog.record);
  closeDeleteDialog();
}
</script>

<template>
  <div class="app-shell">
    <header class="topbar">
      <div>
        <h1>差旅报销</h1>
      </div>
    </header>

    <section v-if="currentTab !== 'data'" :class="['page-controls', `page-controls-${currentTab}`]">
      <div class="month-switcher">
        <button class="icon-button" title="上个月" @click="store.loadMonth(addMonths(currentMonth, -1))">
          <ChevronLeft :size="20" />
        </button>
        <strong class="month-label">{{ monthKeyToLabel(currentMonth) }}</strong>
        <button class="icon-button" title="下个月" @click="store.loadMonth(addMonths(currentMonth, 1))">
          <ChevronRight :size="20" />
        </button>
      </div>

      <section v-if="currentTab === 'record' || currentTab === 'calendar'" class="summary-panel">
        <div>
          <span>本月合计</span>
          <strong>{{ formatMoney(monthTotal) }}</strong>
        </div>
        <button :class="['archive-button', { archived: monthArchived }]" @click="store.toggleArchive">
          <ArchiveRestore v-if="monthArchived" :size="17" />
          <Archive v-else :size="17" />
          {{ monthArchived ? '取消归档' : '归档本月' }}
        </button>
      </section>

      <nav v-if="currentTab === 'record'" class="type-tabs" aria-label="报销类型">
        <button
          v-for="type in EXPENSE_TYPES"
          :key="type.key"
          :class="{ active: activeType === type.key }"
          @click="store.setActiveType(type.key)"
        >
          <span>{{ type.label }}</span>
          <small>{{ records.filter((record) => record.type === type.key).length }}</small>
        </button>
      </nav>
    </section>

    <main>
      <section v-if="currentTab === 'record'" class="page-stack">
        <div v-if="monthArchived" class="notice">
          本月已归档，只读查看。若有退回记录，需要先取消整月归档，再修改记录。
        </div>

        <form class="entry-form" @submit.prevent="store.saveDraft">
          <div class="form-header">
            <h2>{{ editingRecordId ? '编辑记录' : `新增${activeTypeConfig.label}` }}</h2>
            <button v-if="editingRecordId" type="button" class="text-button" @click="store.cancelEdit">
              <X :size="16" />取消
            </button>
          </div>

          <div v-if="quickDraftMissingFields.length" class="notice">
            速记草稿还缺少：{{ quickMissingFieldsText }}。请补充后再保存。
          </div>

          <label>
            项目名称
            <input v-model="draft.projectName" placeholder="例如：弋阳全域项目" :disabled="monthArchived" />
          </label>

          <label>
            日期
            <input v-model="draft.date" type="datetime-local" :disabled="monthArchived" />
          </label>

          <div v-if="activeTypeConfig.routeFields" class="two-column">
            <label>
              始发地
              <input v-model="draft.origin" placeholder="武汉站" :disabled="monthArchived" />
            </label>
            <label>
              目的地
              <input v-model="draft.destination" placeholder="客户现场" :disabled="monthArchived" />
            </label>
          </div>

          <label v-else>
            {{ activeTypeConfig.locationLabel }}
            <input v-model="draft.location" placeholder="地点" :disabled="monthArchived" />
          </label>

          <label>
            小计金额
            <input v-model="draft.amount" class="amount-input" inputmode="decimal" placeholder="0.00" :disabled="monthArchived" />
          </label>

          <label v-if="activeTypeConfig.hasExpenseCategory">
            费用类型
            <select v-model="draft.expenseCategory" :disabled="monthArchived">
              <option>商务费用</option>
              <option>项目成本</option>
            </select>
          </label>

          <label>
            备注
            <textarea v-model="draft.remark" rows="2" placeholder="票据说明、行程说明等" :disabled="monthArchived" />
          </label>

          <label>
            状态
            <select v-model="draft.status" :disabled="monthArchived">
              <option v-for="(label, key) in STATUS_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </label>

          <section class="form-attachments">
            <div class="section-title compact">
              <h2>附件</h2>
              <span>{{ pendingAttachments.length }}/5</span>
            </div>
            <p class="helper-text">可在第一次添加记录时直接上传发票、支付截图或订单截图。</p>
            <div class="attachment-controls">
              <select :value="attachmentLabel('draft')" :disabled="monthArchived" @change="setAttachmentLabel('draft', ($event.target as HTMLSelectElement).value)">
                <option v-for="(label, key) in ATTACHMENT_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
              <label class="secondary-button file-button">
                <Paperclip :size="16" />选择附件
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" :disabled="monthArchived" @change="handlePendingAttachment" />
              </label>
            </div>
            <div v-if="pendingAttachments.length" class="pending-list">
              <div v-for="attachment in pendingAttachments" :key="attachment.id" class="attachment-row">
                <span class="attachment-name" :title="attachment.fileName">{{ ATTACHMENT_LABELS[attachment.label] }} · {{ attachment.fileName }}</span>
                <button type="button" class="inline-danger" @click="store.deletePendingAttachment(attachment.id)">
                  <Trash2 :size="14" />
                </button>
              </div>
            </div>
          </section>

          <button class="primary-button" type="submit" :disabled="monthArchived">
            <Save :size="18" />{{ editingRecordId ? '保存修改' : '添加记录' }}
          </button>
        </form>

        <section class="list-section">
          <div class="section-title">
            <h2>{{ activeTypeConfig.label }}记录</h2>
            <span>{{ formatMoney(typeTotals[activeType]) }}</span>
          </div>

          <p v-if="visibleRecords.length === 0" class="empty">暂无记录</p>
          <article
            v-for="record in visibleRecords"
            :key="record.id"
            :class="['record-card', record.status]"
          >
            <button class="record-summary" @click="expandedRecordId = expandedRecordId === record.id ? null : record.id">
              <span>
                <strong>{{ record.projectName || typeLabel(record.type) }}</strong>
                <small>{{ record.date.slice(0, 16).replace('T', ' ') }} · {{ record.origin ? `${record.origin} → ${record.destination}` : record.location || '未填写地点' }}</small>
              </span>
              <span class="record-amount">{{ formatMoney(record.amount) }}</span>
            </button>

            <div v-if="expandedRecordId === record.id" class="record-detail">
              <div class="status-row">
                <span :class="['status-pill', record.status]">{{ STATUS_LABELS[record.status] }}</span>
                <span>附件 {{ record.attachmentCount }}/5</span>
              </div>
              <p v-if="record.remark">{{ record.remark }}</p>

              <div class="attachment-list">
                <a
                  v-for="attachment in getRecordAttachments(record.id)"
                  :key="attachment.id"
                  :href="attachment.dataUrl"
                  :download="attachment.fileName"
                  class="attachment-row"
                  target="_blank"
                >
                  <span class="attachment-name" :title="attachment.fileName">{{ ATTACHMENT_LABELS[attachment.label] }} · {{ attachment.fileName }}</span>
                  <button class="inline-danger" @click.prevent="store.deleteAttachment(attachment.id)">
                    <Trash2 :size="14" />
                  </button>
                </a>
              </div>

              <div class="attachment-controls">
                <select :value="attachmentLabel(record.id)" :disabled="monthArchived" @change="setAttachmentLabel(record.id, ($event.target as HTMLSelectElement).value)">
                  <option v-for="(label, key) in ATTACHMENT_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
                <label class="file-button">
                  <Plus :size="16" />添加附件
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" :disabled="monthArchived" @change="handleAttachment(record, $event)" />
                </label>
              </div>

              <div class="card-actions">
                <button class="secondary-button" :disabled="monthArchived" @click="store.startEdit(record)">
                  <Pencil :size="16" />编辑
                </button>
                <button class="danger-button" :disabled="monthArchived || record.status === 'paid'" @click="requestDelete(record)">
                  <Trash2 :size="16" />删除
                </button>
              </div>
            </div>
          </article>
        </section>
      </section>

      <section v-else-if="currentTab === 'calendar'" class="page-stack">
        <div v-if="monthArchived" class="notice">
          本月已归档，只读查看。若要录入或修改记录，请先取消整月归档。
        </div>

        <div class="calendar-header">
          <span v-for="day in ['一', '二', '三', '四', '五', '六', '日']" :key="day">{{ day }}</span>
        </div>
        <div class="calendar-grid">
          <button
            v-for="cell in calendarCells"
            :key="cell.dayKey"
            :class="[
              'day-cell',
              heatClass(cell.dayKey),
              {
                muted: !cell.inMonth,
                future: cell.inMonth && isFutureDay(cell.dayKey),
                today: cell.dayKey === todayKey,
                selected: selectedDay === cell.dayKey,
              },
            ]"
            @click="selectedDay = cell.dayKey"
          >
            <strong>{{ cell.date.getDate() }}</strong>
            <small v-if="dayTotals.get(cell.dayKey)">{{ formatMoney(dayTotals.get(cell.dayKey) || 0) }}</small>
          </button>
        </div>

        <section class="list-section">
          <div class="section-title">
            <h2>{{ selectedDay }} 记录</h2>
          </div>
          <p v-if="selectedDayRecords.length === 0" class="empty">当日无记录</p>
          <article
            v-for="record in selectedDayRecords"
            :key="record.id"
            :class="['compact-record', record.status, { expanded: expandedRecordId === record.id }]"
          >
            <button class="compact-record-summary" @click="expandedRecordId = expandedRecordId === record.id ? null : record.id">
              <span>
                <strong>{{ typeLabel(record.type) }} · {{ record.projectName || '未命名' }}</strong>
                <small>{{ record.origin ? `${record.origin} → ${record.destination}` : record.location || '未填写地点' }}</small>
              </span>
              <span class="compact-record-side">
                <strong>{{ formatMoney(record.amount) }}</strong>
                <span class="compact-badges">
                  <span :class="['status-pill', record.status]">{{ STATUS_LABELS[record.status] }}</span>
                  <span class="attachment-chip">附件 {{ record.attachmentCount }}</span>
                </span>
              </span>
            </button>

            <div v-if="expandedRecordId === record.id" class="record-detail compact-record-detail">
              <div class="status-row">
                <span :class="['status-pill', record.status]">{{ STATUS_LABELS[record.status] }}</span>
                <span>附件 {{ record.attachmentCount }}/5</span>
              </div>
              <p v-if="record.remark">{{ record.remark }}</p>
              <div class="attachment-list">
                <a
                  v-for="attachment in getRecordAttachments(record.id)"
                  :key="attachment.id"
                  :href="attachment.dataUrl"
                  :download="attachment.fileName"
                  class="attachment-row"
                  target="_blank"
                >
                  <span class="attachment-name" :title="attachment.fileName">{{ ATTACHMENT_LABELS[attachment.label] }} · {{ attachment.fileName }}</span>
                  <button class="inline-danger" @click.prevent="store.deleteAttachment(attachment.id)">
                    <Trash2 :size="14" />
                  </button>
                </a>
              </div>
              <div class="card-actions">
                <button class="secondary-button" :disabled="monthArchived" @click="store.startEdit(record)">
                  <Pencil :size="16" />编辑
                </button>
                <button class="danger-button" :disabled="monthArchived || record.status === 'paid'" @click="requestDelete(record)">
                  <Trash2 :size="16" />删除
                </button>
              </div>
            </div>
          </article>
        </section>

        <button class="calendar-fab" title="录入选中日期" :disabled="monthArchived" @click="store.setDraftDateFromSelectedDay">
          <Plus :size="26" />
        </button>

        <section class="stats-grid">
          <div v-for="type in EXPENSE_TYPES" :key="type.key">
            <span>{{ type.label }}</span>
            <strong>{{ formatMoney(typeTotals[type.key]) }}</strong>
          </div>
        </section>
      </section>

      <QuickEntryPage v-else-if="currentTab === 'quick'" />

      <section v-else class="page-stack">
        <div class="data-actions">
          <button class="primary-button" :disabled="loading" @click="handleExport">
            <FileDown :size="18" />导出 Excel/ZIP
          </button>
          <button class="secondary-button" :disabled="loading" @click="handleBackup">
            <FileArchive :size="18" />导出整库备份
          </button>
          <label class="secondary-button file-button">
            <RotateCcw :size="18" />恢复备份
            <input type="file" accept=".zip,.json,application/zip,application/json" @change="handleRestore" />
          </label>
          <button class="danger-button" @click="handleClear">
            <Trash2 :size="18" />清空数据
          </button>
        </div>

        <section class="info-panel">
          <h2>本地数据</h2>
          <p>结构化数据通过仓储层保存，附件以文件元数据形式管理；安卓端已预留 SQLite 与文件系统适配入口。</p>
          <div class="info-row">
            <Database :size="18" />
            <span>{{ records.length }} 条本月记录，附件约 {{ (storageUsage / 1024 / 1024).toFixed(2) }} MB</span>
          </div>
          <div class="info-row">
            <Download :size="18" />
            <span>备份会导出 ZIP，包含 backup.json 和附件文件。</span>
          </div>
        </section>
      </section>
    </main>

    <nav class="bottom-nav">
      <button :class="{ active: currentTab === 'quick' }" @click="currentTab = 'quick'">
        <MessageSquare :size="20" />速记
      </button>
      <button :class="{ active: currentTab === 'record' }" @click="currentTab = 'record'">
        <Pencil :size="20" />记录
      </button>
      <button :class="{ active: currentTab === 'calendar' }" @click="currentTab = 'calendar'">
        <CalendarDays :size="20" />日历
      </button>
      <button :class="{ active: currentTab === 'data' }" @click="currentTab = 'data'">
        <Database :size="20" />数据
      </button>
    </nav>

    <div v-if="loading" class="loading">处理中...</div>
    <div v-if="toast" class="toast">{{ toast }}</div>

    <div v-if="deleteDialog.open" class="modal-backdrop" @click.self="closeDeleteDialog">
      <section class="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title">
        <h2 id="delete-title">确认删除记录？</h2>
        <p>
          将删除「{{ deleteDialog.record?.projectName || (deleteDialog.record ? typeLabel(deleteDialog.record.type) : '该记录') }}」
          及其关联附件，此操作不可恢复。
        </p>
        <div class="modal-actions">
          <button class="secondary-button" @click="closeDeleteDialog">取消</button>
          <button class="danger-button" @click="confirmDelete">
            <Trash2 :size="16" />确认删除
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
