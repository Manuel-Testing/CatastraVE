import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createBackup } from '../../scripts/backup';
import { restoreBackup } from '../../scripts/restore';
import { encryptBackupBuffer, parseBackupEncryptionKey, sha256 } from '../../scripts/backup-common';

const mocks = vi.hoisted(() => ({
  client: null as unknown,
  url: '',
  key: '',
  rows: {} as Record<string, unknown[]>,
  buckets: [] as Array<{ id: string; name: string; public: boolean }>,
  objects: {} as Record<string, Map<string, Buffer>>,
  originalEncryptionKey: undefined as string | undefined,
}));

vi.mock('../../server/supabase', () => ({
  getSupabaseAdmin: () => mocks.client,
}));
vi.mock('../../server/supabaseEnv', () => ({
  readSupabaseEnv: () => ({
    url: mocks.url,
    serviceRoleKey: mocks.key,
    storageBucket: 'verify-media',
    vaultBucket: 'verify-vault',
  }),
}));

const { verifyRestore } = await import('../../scripts/verify-restore');
const roots: string[] = [];
const encryptionKey = 'abcdef0123456789'.repeat(4);

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-restore-'));
  roots.push(root);
  return root;
}

function makeSupabaseClient() {
  return {
    from(table: string) {
      return {
        select: async () => ({ data: mocks.rows[table] ?? [], error: null }),
      };
    },
    storage: {
      listBuckets: async () => ({ data: mocks.buckets, error: null }),
      from(bucket: string) {
        return {
          list: async (prefix: string) => ({
            data: [...(mocks.objects[bucket] ?? new Map()).keys()]
              .filter((name) => !prefix || name.startsWith(`${prefix}/`) || name === prefix)
              .map((name) => ({ name: name.slice(prefix ? prefix.length + 1 : 0), id: 'object-id' })),
            error: null,
          }),
          download: async (name: string) => {
            const bytes = mocks.objects[bucket]?.get(name);
            return bytes
              ? { data: new Blob([Uint8Array.from(bytes)]), error: null }
              : { data: null, error: { message: 'Object not found' } };
          },
        };
      },
    },
  };
}

function createSupabaseArchive(output: string): void {
  const database = {
    version: 1,
    tenants: [{ id: 'tenant-1' }],
    users: [{ id: 'user-1' }],
    properties: [{ id: 'property-1', tenantId: 'tenant-1' }],
    propertyReviews: [{ id: 'review-1', tenantId: 'tenant-1', propertyId: 'property-1', reviewerId: 'user-1' }],
  };
  const asset = Buffer.from('supabase media bytes');
  mocks.rows = {
    tenants: [{ id: 'tenant-1' }],
    users: [{ id: 'user-1' }],
    properties: [{ id: 'property-1' }],
    property_review: [{ id: 'review-1' }],
  };
  mocks.objects = {
    'verify-media': new Map([['photo.jpg', asset]]),
    'verify-vault': new Map(),
  };
  mocks.buckets = [
    { id: 'verify-media', name: 'verify-media', public: false },
    { id: 'verify-vault', name: 'verify-vault', public: false },
  ];
  const databaseBytes = Buffer.from(`${JSON.stringify(database, null, 2)}\n`);
  const zip = new AdmZip();
  zip.addFile('database.json', databaseBytes);
  zip.addFile('media/photo.jpg', asset);
  zip.addFile('manifest.json', Buffer.from(JSON.stringify({
    formatVersion: 1,
    createdAt: new Date().toISOString(),
    appVersion: 'test',
    source: { mode: 'local', database: 'local', mediaOrigins: ['local'], vaultOrigins: [] },
    databaseSha256: sha256(databaseBytes),
    files: [{ path: 'media/photo.jpg', sizeBytes: asset.length, sha256: sha256(asset), origin: 'local' }],
  })));
  zip.writeZip(output);
}

beforeAll(() => {
  mocks.originalEncryptionKey = process.env.BACKUP_ENCRYPTION_KEY;
  process.env.BACKUP_ENCRYPTION_KEY = encryptionKey;
  mocks.url = 'https://isolated-verify.supabase.co';
  mocks.key = 'test-service-role-key';
  mocks.client = makeSupabaseClient();
});

afterAll(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true });
  if (mocks.originalEncryptionKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
  else process.env.BACKUP_ENCRYPTION_KEY = mocks.originalEncryptionKey;
});

describe('verify restore integration', () => {
  it('verifies a complete local backup after restoring to a fresh data directory', async () => {
    const root = tempRoot();
    const source = path.join(root, 'source');
    const destination = path.join(root, 'destination');
    const zipPath = path.join(root, 'backup.zip');
    fs.mkdirSync(path.join(source, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(source, 'vault'), { recursive: true });
    fs.writeFileSync(path.join(source, 'store.json'), JSON.stringify({
      version: 1,
      tenants: [{ id: 'tenant-1' }],
      users: [{ id: 'user-1' }],
      properties: [{ id: 'property-1', tenantId: 'tenant-1' }],
      propertyReviews: [{ id: 'review-1', tenantId: 'tenant-1', propertyId: 'property-1', reviewerId: 'user-1' }],
    }));
    fs.writeFileSync(path.join(source, 'uploads', 'photo.jpg'), 'local media bytes');
    fs.writeFileSync(path.join(source, 'vault', 'contract.pdf'), 'local vault bytes');
    await createBackup({ source: 'local', output: zipPath, dataDir: source, encryptionKey: encryptionKey });
    await restoreBackup({ archivePath: zipPath, target: 'local', confirmed: true, dataDir: destination, encryptionKey });

    const result = await verifyRestore({ zipPath, target: 'local', dataDir: destination });
    expect(result.summary.failed, JSON.stringify(result.checks)).toBe(0);
    expect(result.checks.every((check) => check.pass)).toBe(true);
    expect(result.checks.find((check) => check.name === 'Assets locales')?.pass).toBe(true);
  });

  it('fails when a restored local asset is missing', async () => {
    const root = tempRoot();
    const dataDir = path.join(root, 'data');
    const zipPath = path.join(root, 'backup.zip');
    fs.mkdirSync(path.join(dataDir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(dataDir, 'vault'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'store.json'), JSON.stringify({ version: 1, tenants: [], users: [], properties: [], propertyReviews: [] }));
    fs.writeFileSync(path.join(dataDir, 'uploads', 'gone.jpg'), 'must be missing');
    await createBackup({ source: 'local', output: zipPath, dataDir });
    await restoreBackup({ archivePath: zipPath, target: 'local', confirmed: true, dataDir: path.join(root, 'restored') });
    fs.unlinkSync(path.join(root, 'restored', 'uploads', 'gone.jpg'));

    const result = await verifyRestore({ zipPath, target: 'local', dataDir: path.join(root, 'restored') });
    expect(result.summary.failed).toBe(1);
    expect(result.checks.find((check) => check.name === 'Assets locales')?.detail).toContain('gone.jpg');
  });

  it('fails clearly for a corrupt ZIP and for an encrypted ZIP without its key', async () => {
    const root = tempRoot();
    const source = path.join(root, 'source');
    fs.mkdirSync(path.join(source, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(source, 'vault'), { recursive: true });
    fs.writeFileSync(path.join(source, 'store.json'), JSON.stringify({ version: 1, tenants: [], users: [], properties: [], propertyReviews: [] }));
    const plainZip = path.join(root, 'plain.zip');
    await createBackup({ source: 'local', output: plainZip, dataDir: source });
    const corruptZip = path.join(root, 'corrupt.zip');
    const corrupt = fs.readFileSync(plainZip);
    corrupt[0] ^= 0xff;
    fs.writeFileSync(corruptZip, corrupt);
    const corruptResult = await verifyRestore({ zipPath: corruptZip, target: 'local', dataDir: source });
    expect(corruptResult.summary.failed).toBe(1);
    expect(corruptResult.checks[0].name).toBe('Integridad del ZIP');
    expect(corruptResult.checks[0].detail).toBeTruthy();

    const key = parseBackupEncryptionKey(encryptionKey)!;
    const encryptedZip = path.join(root, 'encrypted.zip');
    fs.writeFileSync(encryptedZip, encryptBackupBuffer(fs.readFileSync(plainZip), key));
    const previousKey = process.env.BACKUP_ENCRYPTION_KEY;
    delete process.env.BACKUP_ENCRYPTION_KEY;
    try {
      const encryptedResult = await verifyRestore({ zipPath: encryptedZip, target: 'local', dataDir: source });
      expect(encryptedResult.summary.failed).toBe(1);
      expect(encryptedResult.checks[0].detail).toContain('falta BACKUP_ENCRYPTION_KEY');
    } finally {
      if (previousKey === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
      else process.env.BACKUP_ENCRYPTION_KEY = previousKey;
    }
  });

  it('checks Supabase counts, referential integrity, private buckets, and complete asset hashes', async () => {
    const root = tempRoot();
    const zipPath = path.join(root, 'supabase.zip');
    createSupabaseArchive(zipPath);
    const result = await verifyRestore({ zipPath, target: 'supabase' });
    expect(result.summary.failed).toBe(0);
    expect(result.checks.find((check) => check.name === 'Conteos de registros')?.pass).toBe(true);
    expect(result.checks.find((check) => check.name === 'Integridad referencial del backup')?.pass).toBe(true);
    expect(result.checks.find((check) => check.name === 'Buckets Supabase privados')?.pass).toBe(true);
    expect(result.checks.find((check) => check.name === 'Assets Supabase')?.pass).toBe(true);
  });
});
