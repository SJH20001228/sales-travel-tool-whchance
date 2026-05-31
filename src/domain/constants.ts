import type { AttachmentLabel, ExpenseTypeConfig, RecordStatus } from './types';

export const EXPENSE_TYPES: ExpenseTypeConfig[] = [
  { key: 'taxi', label: '打车', icon: 'Taxi', routeFields: true, locationLabel: '地点', hasExpenseCategory: false },
  { key: 'train', label: '火车', icon: 'Train', routeFields: true, locationLabel: '地点', hasExpenseCategory: false },
  { key: 'hotel', label: '住宿', icon: 'Hotel', routeFields: false, locationLabel: '住宿地点', hasExpenseCategory: false },
  { key: 'business', label: '商务', icon: 'Briefcase', routeFields: false, locationLabel: '地点', hasExpenseCategory: true },
  { key: 'allowance', label: '补助', icon: 'Wallet', routeFields: false, locationLabel: '地点', hasExpenseCategory: false },
  { key: 'replacement', label: '替票', icon: 'RefreshCcw', routeFields: false, locationLabel: '地点', hasExpenseCategory: true },
];

export const STATUS_LABELS: Record<RecordStatus, string> = {
  draft: '待提交',
  submitted: '已提交',
  paid: '已打款',
  rejected: '被退回',
};

export const ATTACHMENT_LABELS: Record<AttachmentLabel, string> = {
  invoice: '发票',
  payment: '支付截图',
  order: '订单截图',
};

export const MAX_ATTACHMENTS_PER_RECORD = 5;
