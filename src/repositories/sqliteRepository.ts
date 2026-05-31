import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { AttachmentMeta, BackupSnapshot, ExpenseRecord, MonthState } from '../domain/types';
import type { ReimbursementRepository } from './reimbursementRepository';

const DB_NAME = 'reimbursement_db';
const SCHEMA_VERSION = 1;

export class NativeSqliteRepository implements ReimbursementRepository {
  private sqlite = new SQLiteConnection(CapacitorSQLite);
  private db: SQLiteDBConnection | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    const existing = await this.sqlite.isConnection(DB_NAME, false);
    this.db = existing.result
      ? await this.sqlite.retrieveConnection(DB_NAME, false)
      : await this.sqlite.createConnection(DB_NAME, false, 'no-encryption', SCHEMA_VERSION, false);

    await this.db.open();
    await this.migrate(this.db);
  }

  private async migrate(db: SQLiteDBConnection): Promise<void> {
    const currentVersion = await this.getSchemaVersion(db);
    if (currentVersion >= SCHEMA_VERSION) return;

    if (currentVersion < 1) {
      await db.execute(`
      CREATE TABLE IF NOT EXISTS records (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        projectName TEXT,
        date TEXT NOT NULL,
        month TEXT NOT NULL,
        origin TEXT,
        destination TEXT,
        location TEXT,
        amount REAL NOT NULL,
        remark TEXT,
        expenseCategory TEXT,
        status TEXT NOT NULL,
        attachmentCount INTEGER NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_records_month ON records(month);
      CREATE INDEX IF NOT EXISTS idx_records_type ON records(type);
      CREATE INDEX IF NOT EXISTS idx_records_status ON records(status);
      CREATE INDEX IF NOT EXISTS idx_records_date ON records(date);

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        recordId TEXT NOT NULL,
        fileName TEXT NOT NULL,
        mimeType TEXT NOT NULL,
        label TEXT NOT NULL,
        size INTEGER NOT NULL,
        storagePath TEXT NOT NULL,
        dataUrl TEXT,
        createdAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_attachments_recordId ON attachments(recordId);

      CREATE TABLE IF NOT EXISTS months (
        month TEXT PRIMARY KEY,
        archived INTEGER NOT NULL,
        archivedAt TEXT
      );
      CREATE TABLE IF NOT EXISTS projects (
        name TEXT PRIMARY KEY,
        updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS routes (
        id TEXT PRIMARY KEY,
        origin TEXT NOT NULL,
        destination TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        payload TEXT
      );
    `);
    }

    await db.execute(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }

  private async getSchemaVersion(db: SQLiteDBConnection): Promise<number> {
    const result = await db.query('PRAGMA user_version');
    const row = result.values?.[0] as Record<string, unknown> | undefined;
    return Number(row?.user_version ?? Object.values(row ?? {})[0] ?? 0);
  }

  async listRecords(month: string): Promise<ExpenseRecord[]> {
    const db = await this.getDb();
    const result = await db.query('SELECT * FROM records WHERE month = ? ORDER BY date DESC', [month]);
    return (result.values ?? []).map(this.recordFromRow);
  }

  async listAllRecords(): Promise<ExpenseRecord[]> {
    const db = await this.getDb();
    const result = await db.query('SELECT * FROM records ORDER BY date DESC');
    return (result.values ?? []).map(this.recordFromRow);
  }

  async saveRecord(record: ExpenseRecord): Promise<void> {
    const db = await this.getDb();
    await db.run(
      `INSERT OR REPLACE INTO records
       (id, type, projectName, date, month, origin, destination, location, amount, remark, expenseCategory, status, attachmentCount, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.type,
        record.projectName,
        record.date,
        record.month,
        record.origin,
        record.destination,
        record.location,
        record.amount,
        record.remark,
        record.expenseCategory,
        record.status,
        record.attachmentCount,
        record.createdAt,
        record.updatedAt,
      ],
    );
    if (record.projectName.trim()) {
      await db.run('INSERT OR REPLACE INTO projects (name, updatedAt) VALUES (?, ?)', [record.projectName.trim(), new Date().toISOString()]);
    }
    if (record.origin.trim() && record.destination.trim()) {
      await db.run('INSERT OR REPLACE INTO routes (id, origin, destination, updatedAt) VALUES (?, ?, ?, ?)', [
        `${record.origin.trim()}->${record.destination.trim()}`,
        record.origin.trim(),
        record.destination.trim(),
        new Date().toISOString(),
      ]);
    }
  }

  async deleteRecord(id: string): Promise<void> {
    const db = await this.getDb();
    await db.run('DELETE FROM attachments WHERE recordId = ?', [id]);
    await db.run('DELETE FROM records WHERE id = ?', [id]);
  }

  async bulkUpdateStatus(ids: string[], status: ExpenseRecord['status']): Promise<void> {
    const db = await this.getDb();
    for (const id of ids) {
      await db.run('UPDATE records SET status = ?, updatedAt = ? WHERE id = ?', [status, new Date().toISOString(), id]);
    }
  }

  async getMonthState(month: string): Promise<MonthState> {
    const db = await this.getDb();
    const result = await db.query('SELECT * FROM months WHERE month = ?', [month]);
    const row = result.values?.[0];
    return row ? this.monthFromRow(row) : { month, archived: false, archivedAt: null };
  }

  async setMonthArchived(month: string, archived: boolean): Promise<void> {
    const db = await this.getDb();
    await db.run('INSERT OR REPLACE INTO months (month, archived, archivedAt) VALUES (?, ?, ?)', [
      month,
      archived ? 1 : 0,
      archived ? new Date().toISOString() : null,
    ]);
  }

  async listAttachments(recordId: string): Promise<AttachmentMeta[]> {
    const db = await this.getDb();
    const result = await db.query('SELECT * FROM attachments WHERE recordId = ? ORDER BY createdAt ASC', [recordId]);
    return (result.values ?? []).map(this.attachmentFromRow);
  }

  async listAllAttachments(): Promise<AttachmentMeta[]> {
    const db = await this.getDb();
    const result = await db.query('SELECT * FROM attachments ORDER BY createdAt ASC');
    return (result.values ?? []).map(this.attachmentFromRow);
  }

  async saveAttachment(attachment: AttachmentMeta): Promise<void> {
    const db = await this.getDb();
    await db.run(
      `INSERT OR REPLACE INTO attachments
       (id, recordId, fileName, mimeType, label, size, storagePath, dataUrl, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attachment.id,
        attachment.recordId,
        attachment.fileName,
        attachment.mimeType,
        attachment.label,
        attachment.size,
        attachment.storagePath,
        attachment.dataUrl ?? null,
        attachment.createdAt,
      ],
    );
    const count = (await this.listAttachments(attachment.recordId)).length;
    await db.run('UPDATE records SET attachmentCount = ?, updatedAt = ? WHERE id = ?', [count, new Date().toISOString(), attachment.recordId]);
  }

  async deleteAttachment(id: string): Promise<void> {
    const db = await this.getDb();
    const result = await db.query('SELECT recordId FROM attachments WHERE id = ?', [id]);
    const recordId = result.values?.[0]?.recordId as string | undefined;
    await db.run('DELETE FROM attachments WHERE id = ?', [id]);
    if (recordId) {
      const count = (await this.listAttachments(recordId)).length;
      await db.run('UPDATE records SET attachmentCount = ?, updatedAt = ? WHERE id = ?', [count, new Date().toISOString(), recordId]);
    }
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    for (const table of ['attachments', 'records', 'months', 'projects', 'routes', 'settings', 'templates']) {
      await db.run(`DELETE FROM ${table}`);
    }
  }

  async exportSnapshot(): Promise<BackupSnapshot> {
    const db = await this.getDb();
    const [records, attachments, months, projects, routes, settings, templates] = await Promise.all([
      this.listAllRecords(),
      this.listAllAttachments(),
      db.query('SELECT * FROM months'),
      db.query('SELECT * FROM projects'),
      db.query('SELECT * FROM routes'),
      db.query('SELECT * FROM settings'),
      db.query('SELECT * FROM templates'),
    ]);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      records,
      attachments,
      months: (months.values ?? []).map(this.monthFromRow),
      projects: projects.values ?? [],
      routes: routes.values ?? [],
      settings: (settings.values ?? []).map((row) => ({ key: row.key, value: row.value ? JSON.parse(row.value) : null })),
      templates: (templates.values ?? []).map((row) => ({ id: row.id, name: row.name, payload: row.payload ? JSON.parse(row.payload) : null })),
    };
  }

  async importSnapshot(snapshot: BackupSnapshot): Promise<void> {
    const db = await this.getDb();
    await this.clearAll();
    for (const record of snapshot.records ?? []) await this.saveRecord(record);
    for (const attachment of snapshot.attachments ?? []) await this.saveAttachment(attachment);
    for (const month of snapshot.months ?? []) {
      await db.run('INSERT OR REPLACE INTO months (month, archived, archivedAt) VALUES (?, ?, ?)', [
        month.month,
        month.archived ? 1 : 0,
        month.archivedAt,
      ]);
    }
    for (const project of snapshot.projects ?? []) {
      await db.run('INSERT OR REPLACE INTO projects (name, updatedAt) VALUES (?, ?)', [project.name, project.updatedAt]);
    }
    for (const route of snapshot.routes ?? []) {
      await db.run('INSERT OR REPLACE INTO routes (id, origin, destination, updatedAt) VALUES (?, ?, ?, ?)', [
        route.id,
        route.origin,
        route.destination,
        route.updatedAt,
      ]);
    }
    for (const setting of snapshot.settings ?? []) {
      await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [setting.key, JSON.stringify(setting.value)]);
    }
    for (const template of snapshot.templates ?? []) {
      await db.run('INSERT OR REPLACE INTO templates (id, name, payload) VALUES (?, ?, ?)', [
        template.id,
        template.name,
        JSON.stringify(template.payload),
      ]);
    }
  }

  private async getDb(): Promise<SQLiteDBConnection> {
    await this.init();
    if (!this.db) throw new Error('SQLite 初始化失败');
    return this.db;
  }

  private recordFromRow(row: Record<string, unknown>): ExpenseRecord {
    return {
      id: String(row.id),
      type: row.type as ExpenseRecord['type'],
      projectName: String(row.projectName ?? ''),
      date: String(row.date),
      month: String(row.month),
      origin: String(row.origin ?? ''),
      destination: String(row.destination ?? ''),
      location: String(row.location ?? ''),
      amount: Number(row.amount ?? 0),
      remark: String(row.remark ?? ''),
      expenseCategory: String(row.expenseCategory ?? ''),
      status: row.status as ExpenseRecord['status'],
      attachmentCount: Number(row.attachmentCount ?? 0),
      createdAt: String(row.createdAt),
      updatedAt: String(row.updatedAt),
    };
  }

  private attachmentFromRow(row: Record<string, unknown>): AttachmentMeta {
    return {
      id: String(row.id),
      recordId: String(row.recordId),
      fileName: String(row.fileName),
      mimeType: String(row.mimeType),
      label: row.label as AttachmentMeta['label'],
      size: Number(row.size ?? 0),
      storagePath: String(row.storagePath),
      dataUrl: row.dataUrl ? String(row.dataUrl) : undefined,
      createdAt: String(row.createdAt),
    };
  }

  private monthFromRow(row: Record<string, unknown>): MonthState {
    return {
      month: String(row.month),
      archived: Number(row.archived) === 1,
      archivedAt: row.archivedAt ? String(row.archivedAt) : null,
    };
  }
}
