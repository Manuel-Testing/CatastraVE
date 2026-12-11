import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Property } from '../src/types/property';
import type { StoredUser, TenantRecord } from '../server/storage/types';

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupDatabase {
  version: number;
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
}

export type AssetOrigin = 'local' | 'supabase';

export interface BackupFileEntry {
  path: string;
  sizeBytes: number;
  sha256: string;
  origin: AssetOrigin;
}

export interface BackupManifest {
  formatVersion: number;
  createdAt: string;
  appVersion: string;
  source: {
    mode: 'local' | 'supabase' | 'auto';
    database: AssetOrigin;
    mediaOrigins: AssetOrigin[];
    vaultOrigins: AssetOrigin[];
  };
  databaseSha256: string;
  files: BackupFileEntry[];
}

export function sha256(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  const stream = fs.createReadStream(filePath);
  for await (const chunk of stream) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

export function isSafeArchivePath(value: string): boolean {
  if (!value || value.includes('\0')) return false;
  if (value.startsWith('/') || value.startsWith('\\')) return false;
  const normalized = value.replace(/\\/g, '/');
  return normalized
    .split('/')
    .every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

export function normalizeArchivePath(value: string): string {
  if (!isSafeArchivePath(value)) {
    throw new Error('Ruta de archivo de backup inválida.');
  }
  return value.replace(/\\/g, '/');
}

export function parseBackupDatabase(raw: string): BackupDatabase {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('database.json no contiene JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('database.json no contiene un estado de base de datos válido.');
  }

  const candidate = parsed as Partial<BackupDatabase>;
  if (
    !Array.isArray(candidate.tenants) ||
    !Array.isArray(candidate.users) ||
    !Array.isArray(candidate.properties)
  ) {
    throw new Error('database.json está incompleto o tiene un formato inválido.');
  }

  return {
    version:
      typeof candidate.version === 'number' ? candidate.version : BACKUP_FORMAT_VERSION,
    tenants: candidate.tenants,
    users: candidate.users,
    properties: candidate.properties,
  };
}

export function parseBackupManifest(raw: string): BackupManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('manifest.json no contiene JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('manifest.json no contiene un manifiesto válido.');
  }

  const manifest = parsed as Partial<BackupManifest>;
  if (
    manifest.formatVersion !== BACKUP_FORMAT_VERSION ||
    typeof manifest.createdAt !== 'string' ||
    typeof manifest.appVersion !== 'string' ||
    !manifest.source ||
    typeof manifest.databaseSha256 !== 'string' ||
    !Array.isArray(manifest.files)
  ) {
    throw new Error('manifest.json está incompleto o tiene un formato inválido.');
  }

  for (const file of manifest.files) {
    if (
      !file ||
      typeof file.path !== 'string' ||
      typeof file.sizeBytes !== 'number' ||
      typeof file.sha256 !== 'string' ||
      (file.origin !== 'local' && file.origin !== 'supabase')
    ) {
      throw new Error('manifest.json contiene una entrada de archivo inválida.');
    }
    normalizeArchivePath(file.path);
  }

  return manifest as BackupManifest;
}

export function assertManifestFile(
  manifest: BackupManifest,
  archivePath: string,
  sizeBytes: number,
  digest: string
): void {
  const expected = manifest.files.find((file) => file.path === archivePath);
  if (!expected) {
    throw new Error(`El backup no declara el archivo ${archivePath}.`);
  }
  if (expected.sizeBytes !== sizeBytes) {
    throw new Error(`El tamaño de ${archivePath} no coincide con el manifiesto.`);
  }
  if (expected.sha256 !== digest) {
    throw new Error(`La integridad de ${archivePath} no coincide con el manifiesto.`);
  }
}
