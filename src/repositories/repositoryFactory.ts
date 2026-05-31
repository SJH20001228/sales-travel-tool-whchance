import { Capacitor } from '@capacitor/core';
import { BrowserIndexedDbRepository } from './browserIndexedDbRepository';
import type { ReimbursementRepository } from './reimbursementRepository';
import { NativeSqliteRepository } from './sqliteRepository';

let repository: ReimbursementRepository | null = null;

export function getRepository(): ReimbursementRepository {
  if (!repository) {
    repository = Capacitor.isNativePlatform() ? new NativeSqliteRepository() : new BrowserIndexedDbRepository();
  }
  return repository;
}
