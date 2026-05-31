import type { AttachmentMeta, BackupSnapshot, ExpenseRecord, MonthState } from '../domain/types';
import type { ReimbursementRepository } from './reimbursementRepository';

const DB_NAME = 'reimbursement_db';
const DB_VERSION = 1;
const STORES = ['records', 'attachments', 'months', 'projects', 'routes', 'settings', 'templates'] as const;
type StoreName = (typeof STORES)[number];

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export class BrowserIndexedDbRepository implements ReimbursementRepository {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (this.db) return;

    this.db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('records')) {
          const records = db.createObjectStore('records', { keyPath: 'id' });
          records.createIndex('month', 'month', { unique: false });
          records.createIndex('type', 'type', { unique: false });
          records.createIndex('project', 'projectName', { unique: false });
          records.createIndex('status', 'status', { unique: false });
          records.createIndex('date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('attachments')) {
          const attachments = db.createObjectStore('attachments', { keyPath: 'id' });
          attachments.createIndex('recordId', 'recordId', { unique: false });
        }
        if (!db.objectStoreNames.contains('months')) {
          db.createObjectStore('months', { keyPath: 'month' });
        }
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'name' });
        }
        if (!db.objectStoreNames.contains('routes')) {
          const routes = db.createObjectStore('routes', { keyPath: 'id' });
          routes.createIndex('origin', 'origin', { unique: false });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'id' });
        }
      };
    });
  }

  async listRecords(month: string): Promise<ExpenseRecord[]> {
    const db = await this.getDb();
    const transaction = db.transaction('records', 'readonly');
    const index = transaction.objectStore('records').index('month');
    const records = await requestToPromise(index.getAll(month));
    return records.sort((a, b) => b.date.localeCompare(a.date));
  }

  async listAllRecords(): Promise<ExpenseRecord[]> {
    return this.getAll<ExpenseRecord>('records');
  }

  async saveRecord(record: ExpenseRecord): Promise<void> {
    await this.put('records', record);
    if (record.projectName.trim()) {
      await this.put('projects', { name: record.projectName.trim(), updatedAt: new Date().toISOString() });
    }
    if (record.origin.trim() && record.destination.trim()) {
      await this.put('routes', {
        id: `${record.origin.trim()}->${record.destination.trim()}`,
        origin: record.origin.trim(),
        destination: record.destination.trim(),
        updatedAt: new Date().toISOString(),
      });
    }
  }

  async deleteRecord(id: string): Promise<void> {
    const attachments = await this.listAttachments(id);
    const db = await this.getDb();
    const transaction = db.transaction(['records', 'attachments'], 'readwrite');
    transaction.objectStore('records').delete(id);
    for (const attachment of attachments) {
      transaction.objectStore('attachments').delete(attachment.id);
    }
    await transactionDone(transaction);
  }

  async bulkUpdateStatus(ids: string[], status: ExpenseRecord['status']): Promise<void> {
    const db = await this.getDb();
    const transaction = db.transaction('records', 'readwrite');
    const store = transaction.objectStore('records');
    for (const id of ids) {
      const record = await requestToPromise<ExpenseRecord | undefined>(store.get(id));
      if (record) {
        store.put({ ...record, status, updatedAt: new Date().toISOString() });
      }
    }
    await transactionDone(transaction);
  }

  async getMonthState(month: string): Promise<MonthState> {
    const db = await this.getDb();
    const transaction = db.transaction('months', 'readonly');
    const value = await requestToPromise<MonthState | undefined>(transaction.objectStore('months').get(month));
    return value ?? { month, archived: false, archivedAt: null };
  }

  async setMonthArchived(month: string, archived: boolean): Promise<void> {
    await this.put('months', {
      month,
      archived,
      archivedAt: archived ? new Date().toISOString() : null,
    });
  }

  async listAttachments(recordId: string): Promise<AttachmentMeta[]> {
    const db = await this.getDb();
    const transaction = db.transaction('attachments', 'readonly');
    const index = transaction.objectStore('attachments').index('recordId');
    const attachments = await requestToPromise(index.getAll(recordId));
    return attachments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async listAllAttachments(): Promise<AttachmentMeta[]> {
    return this.getAll<AttachmentMeta>('attachments');
  }

  async saveAttachment(attachment: AttachmentMeta): Promise<void> {
    await this.put('attachments', attachment);
    const attachments = await this.listAttachments(attachment.recordId);
    const db = await this.getDb();
    const transaction = db.transaction('records', 'readwrite');
    const store = transaction.objectStore('records');
    const record = await requestToPromise<ExpenseRecord | undefined>(store.get(attachment.recordId));
    if (record) store.put({ ...record, attachmentCount: attachments.length, updatedAt: new Date().toISOString() });
    await transactionDone(transaction);
  }

  async deleteAttachment(id: string): Promise<void> {
    const attachments = await this.listAllAttachments();
    const attachment = attachments.find((item) => item.id === id);
    const db = await this.getDb();
    const transaction = db.transaction(['attachments', 'records'], 'readwrite');
    transaction.objectStore('attachments').delete(id);
    if (attachment) {
      const recordStore = transaction.objectStore('records');
      const record = await requestToPromise<ExpenseRecord | undefined>(recordStore.get(attachment.recordId));
      if (record) {
        const nextCount = Math.max(0, record.attachmentCount - 1);
        recordStore.put({ ...record, attachmentCount: nextCount, updatedAt: new Date().toISOString() });
      }
    }
    await transactionDone(transaction);
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    const transaction = db.transaction([...STORES], 'readwrite');
    for (const storeName of STORES) transaction.objectStore(storeName).clear();
    await transactionDone(transaction);
  }

  async exportSnapshot(): Promise<BackupSnapshot> {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      records: await this.getAll('records'),
      attachments: await this.getAll('attachments'),
      months: await this.getAll('months'),
      projects: await this.getAll('projects'),
      routes: await this.getAll('routes'),
      settings: await this.getAll('settings'),
      templates: await this.getAll('templates'),
    };
  }

  async importSnapshot(snapshot: BackupSnapshot): Promise<void> {
    await this.clearAll();
    await this.bulkPut('records', snapshot.records ?? []);
    await this.bulkPut('attachments', snapshot.attachments ?? []);
    await this.bulkPut('months', snapshot.months ?? []);
    await this.bulkPut('projects', snapshot.projects ?? []);
    await this.bulkPut('routes', snapshot.routes ?? []);
    await this.bulkPut('settings', snapshot.settings ?? []);
    await this.bulkPut('templates', snapshot.templates ?? []);
  }

  private async getDb(): Promise<IDBDatabase> {
    await this.init();
    if (!this.db) throw new Error('数据库初始化失败');
    return this.db;
  }

  private async getAll<T>(storeName: StoreName): Promise<T[]> {
    const db = await this.getDb();
    const transaction = db.transaction(storeName, 'readonly');
    return requestToPromise<T[]>(transaction.objectStore(storeName).getAll());
  }

  private async put<T>(storeName: StoreName, value: T): Promise<void> {
    const db = await this.getDb();
    const transaction = db.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(value);
    await transactionDone(transaction);
  }

  private async bulkPut<T>(storeName: StoreName, values: T[]): Promise<void> {
    const db = await this.getDb();
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    for (const value of values) store.put(value);
    await transactionDone(transaction);
  }
}
