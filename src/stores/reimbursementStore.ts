import { defineStore } from 'pinia';
import { v4 as uuidv4 } from 'uuid';
import { computed, ref } from 'vue';
import { EXPENSE_TYPES, MAX_ATTACHMENTS_PER_RECORD } from '../domain/constants';
import type { AttachmentLabel, AttachmentMeta, ExpenseDraft, ExpenseRecord, ExpenseType } from '../domain/types';
import { getRepository } from '../repositories/repositoryFactory';
import {
  attachmentForStorage,
  blobToDataUrl,
  clearAttachmentFiles,
  compressImageIfNeeded,
  deleteAttachmentFile,
  hydrateAttachmentFile,
  persistAttachmentFile,
  sanitizeFileName,
} from '../utils/file';
import { currentMonthKey, toMonthKey } from '../utils/date';
import { sumAmounts } from '../utils/money';
import { createEmptyDraft, draftToRecord, recordToDraft, validateDraft } from '../services/recordService';
import { exportBackup, exportPackage, readBackupSnapshot } from '../services/exportService';
import type { QuickEntryDraft, QuickEntryRequiredField } from '../domain/quickEntry';
import { quickEntryDraftToExpenseDraft } from '../domain/quickEntry';

export const useReimbursementStore = defineStore('reimbursement', () => {
  const repository = getRepository();
  const currentTab = ref<'record' | 'calendar' | 'quick' | 'data'>('quick');
  const currentMonth = ref(currentMonthKey());
  const activeType = ref<ExpenseType>('taxi');
  const records = ref<ExpenseRecord[]>([]);
  const attachments = ref<AttachmentMeta[]>([]);
  const draft = ref<ExpenseDraft>(createEmptyDraft(activeType.value));
  const pendingAttachments = ref<AttachmentMeta[]>([]);
  const editingRecordId = ref<string | null>(null);
  const expandedRecordId = ref<string | null>(null);
  const selectedDay = ref(new Date().toISOString().slice(0, 10));
  const monthArchived = ref(false);
  const loading = ref(false);
  const toast = ref('');
  const quickDraftMissingFields = ref<QuickEntryRequiredField[]>([]);

  const activeTypeConfig = computed(() => EXPENSE_TYPES.find((item) => item.key === activeType.value)!);
  const visibleRecords = computed(() => records.value.filter((record) => record.type === activeType.value));
  const monthTotal = computed(() => sumAmounts(records.value));
  const selectedDayRecords = computed(() => records.value.filter((record) => record.date.slice(0, 10) === selectedDay.value));
  const editingRecord = computed(() => records.value.find((record) => record.id === editingRecordId.value) ?? null);
  const recordById = computed(() => Object.fromEntries(records.value.map((record) => [record.id, record])));

  function showToast(message: string) {
    toast.value = message;
    window.setTimeout(() => {
      if (toast.value === message) toast.value = '';
    }, 2200);
  }

  function waitForUiPaint(): Promise<void> {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
    });
  }

  async function init() {
    await repository.init();
    await loadMonth(currentMonth.value);
  }

  async function loadMonth(month: string) {
    loading.value = true;
    try {
      currentMonth.value = month;
      const [monthRecords, monthState] = await Promise.all([
        repository.listRecords(month),
        repository.getMonthState(month),
      ]);
      const monthAttachmentLists = await Promise.all(monthRecords.map((record) => repository.listAttachments(record.id)));
      records.value = monthRecords;
      monthArchived.value = monthState.archived;
      attachments.value = await Promise.all(monthAttachmentLists.flat().map(hydrateAttachmentFile));
      selectedDay.value = `${month.slice(0, 4)}-${month.slice(4, 6)}-01`;
      cancelEdit();
    } finally {
      loading.value = false;
    }
  }

  function setActiveType(type: ExpenseType) {
    activeType.value = type;
    quickDraftMissingFields.value = [];
    cancelEdit();
    draft.value = createEmptyDraft(type);
  }

  async function saveDraft(): Promise<boolean> {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return false;
    }
    const error = validateDraft(draft.value);
    if (error) {
      showToast(error);
      return false;
    }
    const existing = editingRecord.value ?? undefined;
    const record = draftToRecord(draft.value, existing);
    await repository.saveRecord(record);
    for (const attachment of pendingAttachments.value) {
      const savedAttachment = await persistAttachmentFile({
        ...attachment,
        recordId: record.id,
        storagePath: attachmentPath(record.id, attachment.id, attachment.fileName),
      });
      await repository.saveAttachment(attachmentForStorage(savedAttachment));
    }
    pendingAttachments.value = [];
    if (record.month !== currentMonth.value) await loadMonth(record.month);
    else await loadMonth(currentMonth.value);
    activeType.value = record.type;
    draft.value = createEmptyDraft(record.type);
    quickDraftMissingFields.value = [];
    showToast(existing ? '修改已保存' : '记录已添加');
    return true;
  }

  function startEdit(record: ExpenseRecord) {
    if (monthArchived.value) {
      showToast(record.status === 'rejected' ? '退回记录所在月份已归档，请先取消整月归档' : '该月份已归档，只能查看');
      return;
    }
    editingRecordId.value = record.id;
    expandedRecordId.value = record.id;
    activeType.value = record.type;
    draft.value = recordToDraft(record);
    currentTab.value = 'record';
  }

  function cancelEdit() {
    editingRecordId.value = null;
    pendingAttachments.value = [];
    quickDraftMissingFields.value = [];
    draft.value = createEmptyDraft(activeType.value);
  }

  function fillDraftFromQuickEntry(quickDraft: QuickEntryDraft) {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return;
    }
    editingRecordId.value = null;
    expandedRecordId.value = null;
    pendingAttachments.value = [];
    activeType.value = quickDraft.type;
    draft.value = quickEntryDraftToExpenseDraft(quickDraft);
    quickDraftMissingFields.value = quickDraft.missingFields;
    currentTab.value = 'record';
    showToast(quickDraft.missingFields.length > 0 ? '已填入表单，请补充缺失字段' : '已填入表单，请确认后保存');
  }

  async function saveDraftFromQuickEntry(quickDraft: QuickEntryDraft): Promise<boolean> {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return false;
    }
    editingRecordId.value = null;
    expandedRecordId.value = null;
    pendingAttachments.value = [];
    activeType.value = quickDraft.type;
    draft.value = quickEntryDraftToExpenseDraft(quickDraft);
    quickDraftMissingFields.value = quickDraft.missingFields;
    const saved = await saveDraft();
    if (!saved) currentTab.value = 'record';
    return saved;
  }

  async function deleteRecord(record: ExpenseRecord) {
    if (monthArchived.value) {
      showToast('该月份已归档，不能删除');
      return;
    }
    if (record.status === 'paid') {
      showToast('已打款记录不可删除');
      return;
    }
    await Promise.all(attachments.value.filter((item) => item.recordId === record.id).map(deleteAttachmentFile));
    await repository.deleteRecord(record.id);
    await loadMonth(currentMonth.value);
    showToast('记录已删除');
  }

  async function toggleArchive() {
    await repository.setMonthArchived(currentMonth.value, !monthArchived.value);
    await loadMonth(currentMonth.value);
    showToast(monthArchived.value ? '月份已归档' : '月份已取消归档');
  }

  function validateAttachmentFile(file: File): string | null {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (!allowed.includes(file.type)) return '仅支持 PDF、JPG、JPEG、PNG';
    if (file.size > 10 * 1024 * 1024) return '单个附件不能超过 10MB';
    return null;
  }

  async function buildAttachment(file: File, label: AttachmentLabel, recordId: string): Promise<AttachmentMeta> {
    const id = uuidv4();
    const blob = await compressImageIfNeeded(file);
    const dataUrl = await blobToDataUrl(blob);
    const fileName = file.type.startsWith('image/') ? file.name.replace(/\.(png|jpg|jpeg)$/i, '.jpg') : file.name;
    return {
      id,
      recordId,
      fileName,
      mimeType: file.type.startsWith('image/') ? 'image/jpeg' : file.type,
      label,
      size: blob.size,
      storagePath: attachmentPath(recordId || 'pending', id, fileName),
      dataUrl,
      createdAt: new Date().toISOString(),
    };
  }

  async function addPendingAttachment(file: File, label: AttachmentLabel) {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return;
    }
    const existingCount = editingRecordId.value
      ? attachments.value.filter((item) => item.recordId === editingRecordId.value).length
      : 0;
    if (existingCount + pendingAttachments.value.length >= MAX_ATTACHMENTS_PER_RECORD) {
      showToast('每条记录最多 5 个附件');
      return;
    }
    const error = validateAttachmentFile(file);
    if (error) {
      showToast(error);
      return;
    }
    pendingAttachments.value.push(await buildAttachment(file, label, ''));
    showToast('附件已暂存，添加记录后保存');
  }

  function deletePendingAttachment(id: string) {
    pendingAttachments.value = pendingAttachments.value.filter((item) => item.id !== id);
  }

  async function addAttachment(record: ExpenseRecord, file: File, label: AttachmentLabel) {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return;
    }
    const currentAttachments = attachments.value.filter((item) => item.recordId === record.id);
    if (currentAttachments.length >= MAX_ATTACHMENTS_PER_RECORD) {
      showToast('每条记录最多 5 个附件');
      return;
    }
    const error = validateAttachmentFile(file);
    if (error) {
      showToast(error);
      return;
    }
    const attachment = await persistAttachmentFile(await buildAttachment(file, label, record.id));
    await repository.saveAttachment(attachmentForStorage(attachment));
    await loadMonth(currentMonth.value);
    showToast('附件已添加');
  }

  async function deleteAttachment(id: string) {
    if (monthArchived.value) {
      showToast('该月份已归档，不能删除附件');
      return;
    }
    const attachment = attachments.value.find((item) => item.id === id);
    if (attachment) await deleteAttachmentFile(attachment);
    await repository.deleteAttachment(id);
    await loadMonth(currentMonth.value);
    showToast('附件已删除');
  }

  async function exportCurrentMonth(markSubmitted: boolean) {
    loading.value = true;
    try {
      await waitForUiPaint();
      const monthRecordIds = records.value.map((record) => record.id);
      const monthAttachments = attachments.value.filter((item) => monthRecordIds.includes(item.recordId));
      await exportPackage(records.value, monthAttachments, currentMonth.value);
      if (markSubmitted && records.value.length > 0 && !monthArchived.value) {
        await markCurrentMonthSubmitted();
      } else {
        showToast('导出完成');
      }
    } catch (error) {
      showToast('导出失败，请减少附件后重试');
      throw error;
    } finally {
      loading.value = false;
    }
  }

  async function markCurrentMonthSubmitted() {
    if (records.value.length === 0) {
      showToast('本月暂无记录可标记');
      return;
    }
    if (monthArchived.value) {
      showToast('该月份已归档，不能标记');
      return;
    }
    await repository.bulkUpdateStatus(records.value.map((record) => record.id), 'submitted');
    await loadMonth(currentMonth.value);
    showToast('已标记为已提交');
  }

  async function backupAll() {
    loading.value = true;
    try {
      await waitForUiPaint();
      const snapshot = await repository.exportSnapshot();
      await exportBackup({
        ...snapshot,
        attachments: await Promise.all((snapshot.attachments ?? []).map(hydrateAttachmentFile)),
      });
      showToast('备份已导出');
    } catch (error) {
      showToast('备份失败，请减少附件后重试');
      throw error;
    } finally {
      loading.value = false;
    }
  }

  async function restoreFromFile(file: File) {
    const snapshot = await readBackupSnapshot(file);
    await clearAttachmentFiles();
    const attachmentsForStorage = await Promise.all((snapshot.attachments ?? []).map(async (attachment) => attachmentForStorage(await persistAttachmentFile(attachment))));
    await repository.importSnapshot({ ...snapshot, attachments: attachmentsForStorage });
    await loadMonth(currentMonth.value);
    showToast('备份已恢复');
  }

  async function clearAll() {
    await clearAttachmentFiles();
    await repository.clearAll();
    await loadMonth(currentMonth.value);
    showToast('数据已清空');
  }

  function setDraftDateFromSelectedDay() {
    if (monthArchived.value) {
      showToast('该月份已归档，请先取消归档');
      return;
    }
    draft.value.date = `${selectedDay.value}T09:00`;
    currentTab.value = 'record';
  }

  function attachmentPath(recordId: string, attachmentId: string, fileName: string) {
    return `attachments/${recordId}/${attachmentId}_${sanitizeFileName(fileName)}`;
  }

  return {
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
    recordById,
    init,
    loadMonth,
    setActiveType,
    saveDraft,
    startEdit,
    cancelEdit,
    fillDraftFromQuickEntry,
    saveDraftFromQuickEntry,
    deleteRecord,
    toggleArchive,
    addAttachment,
    addPendingAttachment,
    deletePendingAttachment,
    deleteAttachment,
    exportCurrentMonth,
    markCurrentMonthSubmitted,
    backupAll,
    restoreFromFile,
    clearAll,
    setDraftDateFromSelectedDay,
  };
});
