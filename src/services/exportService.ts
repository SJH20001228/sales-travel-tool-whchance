import { Capacitor } from '@capacitor/core';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { ATTACHMENT_LABELS, EXPENSE_TYPES } from '../domain/constants';
import type { AttachmentMeta, BackupSnapshot, ExpenseRecord, ExpenseType } from '../domain/types';
import { formatDateTime } from '../utils/date';
import { downloadBase64File, downloadBlob, sanitizeFileName } from '../utils/file';
import { formatMoney, sumAmounts } from '../utils/money';

const TYPE_LABEL = Object.fromEntries(EXPENSE_TYPES.map((item) => [item.key, item.label])) as Record<ExpenseType, string>;
const ATTACHMENT_FOLDER_LABEL: Record<ExpenseType, string> = {
  taxi: '打车行程单',
  train: '火车汽车行程单',
  hotel: '住宿行程单',
  business: '业务清单',
  allowance: '补助清单',
  replacement: '替票',
};
const BACKUP_JSON = 'backup.json';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ZIP_MIME = 'application/zip';

function rowsForTravelType(title: string, type: ExpenseType, records: ExpenseRecord[]) {
  const filtered = records.filter((record) => record.type === type).sort((a, b) => a.date.localeCompare(b.date));
  const rows: Array<Array<string | number>> = [
    [title],
    ['序号', '项目名称', '日期', type === 'hotel' ? '住宿地点' : '始发地', '目的地', '小计金额', '备注'],
  ];

  filtered.forEach((record, index) => {
    rows.push([
      index + 1,
      record.projectName,
      formatDateTime(record.date),
      type === 'hotel' ? record.location : record.origin,
      type === 'hotel' ? '' : record.destination,
      record.amount,
      record.remark,
    ]);
  });

  rows.push(['合计', '', '', '', '', sumAmounts(filtered), '']);
  rows.push([]);
  return rows;
}

export function buildWorkbook(records: ExpenseRecord[]) {
  const workbook = XLSX.utils.book_new();
  const travelTypes: Array<[string, ExpenseType]> = [
    ['打车行程单', 'taxi'],
    ['火车汽车行程单', 'train'],
    ['住宿行程单', 'hotel'],
    ['补助清单', 'allowance'],
  ];
  const travelRows = travelTypes.flatMap(([title, type]) => rowsForTravelType(title, type, records));
  travelRows.push(['差旅总计金额', '', '', '', '', sumAmounts(records.filter((record) => ['taxi', 'train', 'hotel', 'allowance'].includes(record.type))), '']);
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(travelRows), '差旅清单');

  const business = records.filter((record) => record.type === 'business').sort((a, b) => a.date.localeCompare(b.date));
  const businessRows: Array<Array<string | number>> = [
    ['业务清单'],
    ['序号', '项目名称', '日期', '地点', '小计金额', '备注', '费用类型'],
    ...business.map((record, index) => [
      index + 1,
      record.projectName,
      formatDateTime(record.date),
      record.location,
      record.amount,
      record.remark,
      record.expenseCategory || '商务费用',
    ]),
    ['合计', '', '', '', sumAmounts(business), '', ''],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(businessRows), '业务清单');

  const replacements = records.filter((record) => record.type === 'replacement').sort((a, b) => a.date.localeCompare(b.date));
  const replacementRows: Array<Array<string | number>> = [
    ['替票报销'],
    ['业务清单'],
    ['项目名称', '日期', '地点', '小计金额', '备注', '商务费用/项目成本'],
    ...replacements.map((record) => [
      record.projectName,
      formatDateTime(record.date),
      record.location,
      record.amount,
      record.remark,
      record.expenseCategory || '项目成本',
    ]),
    ['合计', '', '', sumAmounts(replacements), '', ''],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(replacementRows), '无票清单（无票+替票）');

  return workbook;
}

export async function exportExcel(records: ExpenseRecord[], month: string): Promise<void> {
  const workbook = buildWorkbook(records);
  if (Capacitor.isNativePlatform()) {
    const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
    await downloadBase64File(data, `差旅报销明细单${month}.xlsx`, XLSX_MIME);
    return;
  }

  const data = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  await downloadBlob(new Blob([data], { type: XLSX_MIME }), `差旅报销明细单${month}.xlsx`);
}

export async function exportPackage(records: ExpenseRecord[], attachments: AttachmentMeta[], month: string): Promise<void> {
  if (attachments.length === 0) {
    await exportExcel(records, month);
    return;
  }

  if (Capacitor.isNativePlatform()) {
    await downloadBase64File(await buildReimbursementZipBase64(records, attachments, month), `差旅报销${month}.zip`, ZIP_MIME);
    return;
  }

  await downloadBlob(await buildReimbursementZip(records, attachments, month), `差旅报销${month}.zip`);
}

export async function buildReimbursementZip(records: ExpenseRecord[], attachments: AttachmentMeta[], month: string): Promise<Blob> {
  const zip = new JSZip();
  const root = zip.folder(`差旅报销${month}`)!;
  addWorkbookToZip(root, records, month, 'array');
  addAttachmentsToZip(root, records, attachments);

  return zip.generateAsync({ type: 'blob' });
}

async function buildReimbursementZipBase64(records: ExpenseRecord[], attachments: AttachmentMeta[], month: string): Promise<string> {
  const zip = new JSZip();
  const root = zip.folder(`差旅报销${month}`)!;
  addWorkbookToZip(root, records, month, 'base64');
  addAttachmentsToZip(root, records, attachments);

  return zip.generateAsync({ type: 'base64' });
}

function addWorkbookToZip(root: JSZip, records: ExpenseRecord[], month: string, type: 'array' | 'base64') {
  const workbook = buildWorkbook(records);
  const workbookData = XLSX.write(workbook, { bookType: 'xlsx', type });
  if (type === 'base64') {
    root.file(`差旅报销明细单${month}.xlsx`, workbookData, { base64: true });
    return;
  }

  root.file(`差旅报销明细单${month}.xlsx`, workbookData);
}

function addAttachmentsToZip(root: JSZip, records: ExpenseRecord[], attachments: AttachmentMeta[]) {
  const usedNames = new Map<string, number>();
  for (const attachment of attachments) {
    const record = records.find((item) => item.id === attachment.recordId);
    if (!record || !attachment.dataUrl) continue;
    const folder = root.folder(ATTACHMENT_FOLDER_LABEL[record.type])!;
    const extension = attachment.fileName.split('.').pop() || 'jpg';
    const datePart = record.date.slice(5, 10).replace('-', '');
    const baseName = sanitizeFileName(`${datePart}_${record.remark || record.projectName || TYPE_LABEL[record.type]}_${record.amount}_${ATTACHMENT_LABELS[attachment.label]}`);
    const count = usedNames.get(baseName) ?? 0;
    usedNames.set(baseName, count + 1);
    const fileName = count === 0 ? `${baseName}.${extension}` : `${baseName}_${count + 1}.${extension}`;
    folder.file(fileName, attachment.dataUrl.split(',')[1] ?? '', { base64: true });
  }
}

export async function exportBackup(snapshot: BackupSnapshot): Promise<void> {
  const month = new Date().toISOString().slice(0, 7).replace('-', '');
  if (Capacitor.isNativePlatform()) {
    await downloadBase64File(await buildBackupZipBase64(snapshot), `差旅报销备份${month}.zip`, ZIP_MIME);
    return;
  }

  const blob = await buildBackupZip(snapshot);
  await downloadBlob(blob, `差旅报销备份${month}.zip`);
}

export async function buildBackupZip(snapshot: BackupSnapshot): Promise<Blob> {
  const zip = buildBackupZipContainer(snapshot);
  return zip.generateAsync({ type: 'blob' });
}

async function buildBackupZipBase64(snapshot: BackupSnapshot): Promise<string> {
  const zip = buildBackupZipContainer(snapshot);
  return zip.generateAsync({ type: 'base64' });
}

function buildBackupZipContainer(snapshot: BackupSnapshot): JSZip {
  const zip = new JSZip();
  const snapshotForJson: BackupSnapshot = {
    ...snapshot,
    attachments: snapshot.attachments.map(({ dataUrl: _dataUrl, ...attachment }) => attachment),
  };

  zip.file(BACKUP_JSON, JSON.stringify(snapshotForJson, null, 2));

  for (const attachment of snapshot.attachments) {
    if (!attachment.dataUrl) continue;
    zip.file(backupAttachmentPath(attachment), attachment.dataUrl.split(',')[1] ?? '', { base64: true });
  }

  return zip;
}

export async function readBackupSnapshot(file: Blob): Promise<BackupSnapshot> {
  if (isJsonBackup(file)) {
    return JSON.parse(await file.text()) as BackupSnapshot;
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const jsonFile = zip.file(BACKUP_JSON);
  if (!jsonFile) throw new Error('备份文件缺少 backup.json');

  const snapshot = JSON.parse(await jsonFile.async('string')) as BackupSnapshot;
  const attachments = await Promise.all(
    (snapshot.attachments ?? []).map(async (attachment) => {
      const attachmentFile = zip.file(backupAttachmentPath(attachment));
      if (!attachmentFile || attachment.dataUrl) return attachment;
      const base64 = await attachmentFile.async('base64');
      return {
        ...attachment,
        dataUrl: `data:${attachment.mimeType};base64,${base64}`,
      };
    }),
  );

  return { ...snapshot, attachments };
}

function isJsonBackup(file: Blob): boolean {
  const name = 'name' in file ? String((file as File).name).toLowerCase() : '';
  return file.type.includes('json') || name.endsWith('.json');
}

function backupAttachmentPath(attachment: Pick<AttachmentMeta, 'id' | 'fileName'>): string {
  return `attachments/${attachment.id}_${sanitizeFileName(attachment.fileName)}`;
}
