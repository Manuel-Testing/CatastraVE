import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Property, PropertyReview } from '../src/types/property';
import type { StoredUser, TenantRecord } from '../server/storage/types';

export const BACKUP_FORMAT_VERSION = 1;
const ENCRYPTED_BACKUP_MAGIC = Buffer.from(
  'CATASTRAVE-BACKUP-ENC1\n',
  'ascii'
);
const AES_GCM_IV_LENGTH = 12;
const AES_GCM_TAG_LENGTH = 16;

export interface BackupDatabase {
  version: number;
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
  propertyReviews: PropertyReview[];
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

export function parseBackupEncryptionKey(raw?: string): Buffer | null {
  if (!raw?.trim()) return null;
  const value = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(value)) {
    return Buffer.from(value, 'hex');
  }

  try {
    const decoded = Buffer.from(value, 'base64');
    if (
      decoded.length === 32 &&
      decoded.toString('base64').replace(/=+$/g, '') ===
        value.replace(/=+$/g, '')
    ) {
      return decoded;
    }
  } catch {
    // Fall through to the error below.
  }

  throw new Error(
    'BACKUP_ENCRYPTION_KEY debe ser 32 bytes en hexadecimal o base64.'
  );
}

export function encryptBackupBuffer(data: Buffer, key: Buffer): Buffer {
  const iv = crypto.randomBytes(AES_GCM_IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([
    ENCRYPTED_BACKUP_MAGIC,
    iv,
    tag,
    ciphertext,
  ]);
}

export function decryptBackupBuffer(data: Buffer, key: Buffer | null): Buffer {
  if (!data.subarray(0, ENCRYPTED_BACKUP_MAGIC.length).equals(
    ENCRYPTED_BACKUP_MAGIC
  )) {
    return data;
  }
  if (!key) {
    throw new Error('El backup está cifrado; falta BACKUP_ENCRYPTION_KEY.');
  }

  const ivStart = ENCRYPTED_BACKUP_MAGIC.length;
  const tagStart = ivStart + AES_GCM_IV_LENGTH;
  const ciphertextStart = tagStart + AES_GCM_TAG_LENGTH;
  if (data.length < ciphertextStart) {
    throw new Error('El backup cifrado está incompleto.');
  }

  const iv = data.subarray(ivStart, tagStart);
  const tag = data.subarray(tagStart, ciphertextStart);
  const ciphertext = data.subarray(ciphertextStart);
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error('No se pudo descifrar el backup; la clave no es válida.');
  }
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
    !Array.isArray(candidate.properties) ||
    (candidate.propertyReviews !== undefined && !Array.isArray(candidate.propertyReviews))
  ) {
    throw new Error('database.json está incompleto o tiene un formato inválido.');
  }

  if (candidate.propertyReviews === undefined) {
    console.warn(
      '[Restore] Backup legacy sin propertyReviews; el historial de auditoría no se restaurará.'
    );
  }

  return {
    version:
      typeof candidate.version === 'number' ? candidate.version : BACKUP_FORMAT_VERSION,
    tenants: candidate.tenants,
    users: candidate.users,
    properties: candidate.properties,
    propertyReviews: candidate.propertyReviews ?? [],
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
