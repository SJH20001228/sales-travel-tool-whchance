import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { AttachmentMeta, BackupSnapshot, ExpenseRecord } from '../domain/types';
import { buildBackupZip, buildReimbursementZip, buildWorkbook, readBackupSnapshot } from './exportService';

function record(partial: Partial<ExpenseRecord>): ExpenseRecord {
  return {
    id: partial.id ?? '1',
    type: partial.type ?? 'taxi',
    projectName: partial.projectName ?? '弋阳全域项目',
    date: partial.date ?? '2026-05-12T08:30:00',
    month: partial.month ?? '202605',
    origin: partial.origin ?? '武汉站',
    destination: partial.destination ?? '客户现场',
    location: partial.location ?? '',
    amount: partial.amount ?? 50,
    remark: partial.remark ?? '',
    expenseCategory: partial.expenseCategory ?? '',
    status: partial.status ?? 'draft',
    attachmentCount: partial.attachmentCount ?? 0,
    createdAt: partial.createdAt ?? '2026-05-12T08:30:00',
    updatedAt: partial.updatedAt ?? '2026-05-12T08:30:00',
  };
}

function rows(workbook: XLSX.WorkBook, sheetName: string): Array<Array<string | number>> {
  return XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, blankrows: true }) as Array<Array<string | number>>;
}

function attachment(partial: Partial<AttachmentMeta> = {}): AttachmentMeta {
  return {
    id: partial.id ?? 'attachment-1',
    recordId: partial.recordId ?? '1',
    fileName: partial.fileName ?? 'invoice.png',
    mimeType: partial.mimeType ?? 'image/png',
    label: partial.label ?? 'invoice',
    size: partial.size ?? 4,
    storagePath: partial.storagePath ?? 'attachments/1/invoice.png',
    dataUrl: partial.dataUrl ?? 'data:image/png;base64,dGVzdA==',
    createdAt: partial.createdAt ?? '2026-05-12T08:30:00',
  };
}

function snapshot(partial: Partial<BackupSnapshot> = {}): BackupSnapshot {
  return {
    version: 1,
    exportedAt: '2026-05-12T08:30:00',
    records: [record({ id: '1' })],
    attachments: [attachment()],
    months: [{ month: '202605', archived: false, archivedAt: null }],
    projects: [{ name: '弋阳全域项目', updatedAt: '2026-05-12T08:30:00' }],
    routes: [{ id: '武汉站->客户现场', origin: '武汉站', destination: '客户现场', updatedAt: '2026-05-12T08:30:00' }],
    settings: [{ key: 'defaultOrigin', value: '武汉' }],
    templates: [],
    ...partial,
  };
}

describe('export workbook', () => {
  it('creates the required reimbursement sheets', () => {
    const workbook = buildWorkbook([
      record({ type: 'taxi', amount: 50 }),
      record({ id: '2', type: 'business', location: '上饶', amount: 120, expenseCategory: '商务费用' }),
      record({ id: '3', type: 'replacement', location: '武汉', amount: 80, expenseCategory: '项目成本' }),
    ]);

    expect(workbook.SheetNames).toEqual(['差旅清单', '业务清单', '无票清单（无票+替票）']);
  });

  it('renders travel sections with PRD headers, date format, subtotals, and grand total', () => {
    const workbook = buildWorkbook([
      record({ id: 'taxi-2', type: 'taxi', projectName: '后录入', date: '2026-05-13T09:00:00', amount: 70 }),
      record({ id: 'taxi-1', type: 'taxi', projectName: '先录入', date: '2026-05-12T08:30:00', amount: 50 }),
      record({ id: 'train-1', type: 'train', projectName: '火车项目', date: '2026-05-14T10:10:00', amount: 88 }),
      record({ id: 'business-1', type: 'business', amount: 999 }),
    ]);

    const travelRows = rows(workbook, '差旅清单');

    expect(travelRows[0]).toEqual(['打车行程单']);
    expect(travelRows[1]).toEqual(['序号', '项目名称', '日期', '始发地', '目的地', '小计金额', '备注']);
    expect(travelRows[2]).toEqual([1, '先录入', '05/12 08:30', '武汉站', '客户现场', 50, '']);
    expect(travelRows[3]).toEqual([2, '后录入', '05/13 09:00', '武汉站', '客户现场', 70, '']);
    expect(travelRows[4]).toEqual(['合计', '', '', '', '', 120, '']);
    expect(travelRows).toContainEqual(['火车汽车行程单']);
    expect(travelRows).toContainEqual([1, '火车项目', '05/14 10:10', '武汉站', '客户现场', 88, '']);
    expect(travelRows).toContainEqual(['差旅总计金额', '', '', '', '', 208, '']);
  });

  it('renders business and replacement sheets with totals', () => {
    const workbook = buildWorkbook([
      record({ id: 'business-1', type: 'business', location: '上饶', amount: 120, expenseCategory: '商务费用', remark: '客户拜访' }),
      record({ id: 'replacement-1', type: 'replacement', location: '武汉', amount: 80, expenseCategory: '项目成本' }),
    ]);

    expect(rows(workbook, '业务清单')).toEqual([
      ['业务清单'],
      ['序号', '项目名称', '日期', '地点', '小计金额', '备注', '费用类型'],
      [1, '弋阳全域项目', '05/12 08:30', '上饶', 120, '客户拜访', '商务费用'],
      ['合计', '', '', '', 120, '', ''],
    ]);
    expect(rows(workbook, '无票清单（无票+替票）')).toEqual([
      ['替票报销'],
      ['业务清单'],
      ['项目名称', '日期', '地点', '小计金额', '备注', '商务费用/项目成本'],
      ['弋阳全域项目', '05/12 08:30', '武汉', 80, '', '项目成本'],
      ['合计', '', '', 80, '', ''],
    ]);
  });

  it('exports empty workbook templates without throwing away totals', () => {
    const workbook = buildWorkbook([]);

    expect(rows(workbook, '差旅清单')).toContainEqual(['差旅总计金额', '', '', '', '', 0, '']);
    expect(rows(workbook, '业务清单')).toEqual([
      ['业务清单'],
      ['序号', '项目名称', '日期', '地点', '小计金额', '备注', '费用类型'],
      ['合计', '', '', '', 0, '', ''],
    ]);
    expect(rows(workbook, '无票清单（无票+替票）')).toEqual([
      ['替票报销'],
      ['业务清单'],
      ['项目名称', '日期', '地点', '小计金额', '备注', '商务费用/项目成本'],
      ['合计', '', '', 0, '', ''],
    ]);
  });
});

describe('backup package', () => {
  it('exports backup json and attachment files into a zip', async () => {
    const zip = await JSZip.loadAsync(await (await buildBackupZip(snapshot())).arrayBuffer());
    const backupJson = zip.file('backup.json');

    expect(backupJson).toBeTruthy();
    expect(zip.file('attachments/attachment-1_invoice.png')).toBeTruthy();

    const parsed = JSON.parse(await backupJson!.async('string')) as BackupSnapshot;
    expect(parsed.records).toHaveLength(1);
    expect(parsed.attachments[0].dataUrl).toBeUndefined();
  });

  it('restores backup zips and reconstructs attachment data URLs', async () => {
    const restored = await readBackupSnapshot(await buildBackupZip(snapshot()));

    expect(restored.records[0].projectName).toBe('弋阳全域项目');
    expect(restored.attachments[0].dataUrl).toBe('data:image/png;base64,dGVzdA==');
  });

  it('keeps compatibility with legacy json backups', async () => {
    const legacy = snapshot();
    const restored = await readBackupSnapshot(new Blob([JSON.stringify(legacy)], { type: 'application/json' }));

    expect(restored.attachments[0].dataUrl).toBe('data:image/png;base64,dGVzdA==');
  });
});

describe('reimbursement attachment zip', () => {
  it('puts attachments under PRD reimbursement type folders and deduplicates names', async () => {
    const records = [
      record({ id: 'taxi-1', type: 'taxi', amount: 50, remark: '同名' }),
      record({ id: 'business-1', type: 'business', amount: 120, remark: '同名' }),
      record({ id: 'replacement-1', type: 'replacement', amount: 80, remark: '替票说明' }),
    ];
    const attachments = [
      attachment({ id: 'a1', recordId: 'taxi-1', fileName: 'receipt.png' }),
      attachment({ id: 'a2', recordId: 'taxi-1', fileName: 'receipt.png' }),
      attachment({ id: 'a3', recordId: 'business-1', fileName: 'business.pdf', mimeType: 'application/pdf', dataUrl: 'data:application/pdf;base64,dGVzdA==' }),
      attachment({ id: 'a4', recordId: 'replacement-1', fileName: 'replace.jpg', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,dGVzdA==' }),
    ];

    const zip = await JSZip.loadAsync(await (await buildReimbursementZip(records, attachments, '202605')).arrayBuffer());
    const fileNames = Object.keys(zip.files);

    expect(fileNames).toContain('差旅报销202605/差旅报销明细单202605.xlsx');
    expect(fileNames).toContain('差旅报销202605/打车行程单/0512_同名_50_发票.png');
    expect(fileNames).toContain('差旅报销202605/打车行程单/0512_同名_50_发票_2.png');
    expect(fileNames).toContain('差旅报销202605/业务清单/0512_同名_120_发票.pdf');
    expect(fileNames).toContain('差旅报销202605/替票/0512_替票说明_80_发票.jpg');
  });
});
