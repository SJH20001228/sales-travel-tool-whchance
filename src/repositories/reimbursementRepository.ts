import type { AttachmentMeta, BackupSnapshot, ExpenseRecord, MonthState } from '../domain/types';

export interface ReimbursementRepository {
  init(): Promise<void>;
  listRecords(month: string): Promise<ExpenseRecord[]>;
  listAllRecords(): Promise<ExpenseRecord[]>;
  saveRecord(record: ExpenseRecord): Promise<void>;
  deleteRecord(id: string): Promise<void>;
  bulkUpdateStatus(ids: string[], status: ExpenseRecord['status']): Promise<void>;
  getMonthState(month: string): Promise<MonthState>;
  setMonthArchived(month: string, archived: boolean): Promise<void>;
  listAttachments(recordId: string): Promise<AttachmentMeta[]>;
  listAllAttachments(): Promise<AttachmentMeta[]>;
  saveAttachment(attachment: AttachmentMeta): Promise<void>;
  deleteAttachment(id: string): Promise<void>;
  clearAll(): Promise<void>;
  exportSnapshot(): Promise<BackupSnapshot>;
  importSnapshot(snapshot: BackupSnapshot): Promise<void>;
}
