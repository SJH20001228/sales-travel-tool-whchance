export type ExpenseType = 'taxi' | 'train' | 'hotel' | 'business' | 'allowance' | 'replacement';

export type RecordStatus = 'draft' | 'submitted' | 'paid' | 'rejected';

export type AttachmentLabel = 'invoice' | 'payment' | 'order';

export interface ExpenseTypeConfig {
  key: ExpenseType;
  label: string;
  icon: string;
  routeFields: boolean;
  locationLabel: string;
  hasExpenseCategory: boolean;
}

export interface ExpenseRecord {
  id: string;
  type: ExpenseType;
  projectName: string;
  date: string;
  month: string;
  origin: string;
  destination: string;
  location: string;
  amount: number;
  remark: string;
  expenseCategory: string;
  status: RecordStatus;
  attachmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentMeta {
  id: string;
  recordId: string;
  fileName: string;
  mimeType: string;
  label: AttachmentLabel;
  size: number;
  storagePath: string;
  dataUrl?: string;
  createdAt: string;
}

export interface MonthState {
  month: string;
  archived: boolean;
  archivedAt: string | null;
}

export interface ExpenseDraft {
  type: ExpenseType;
  projectName: string;
  date: string;
  origin: string;
  destination: string;
  location: string;
  amount: string;
  remark: string;
  expenseCategory: string;
  status: RecordStatus;
}

export interface BackupSnapshot {
  version: number;
  exportedAt: string;
  records: ExpenseRecord[];
  attachments: AttachmentMeta[];
  months: MonthState[];
  projects: Array<{ name: string; updatedAt: string }>;
  routes: Array<{ id: string; origin: string; destination: string; updatedAt: string }>;
  settings: Array<{ key: string; value: unknown }>;
  templates: Array<{ id: string; name: string; payload: unknown }>;
}
