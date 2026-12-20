import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const remote = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../../server/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/supabase')>();
  return { ...actual, getSupabaseAdmin: () => remote.client };
});

const originalEnv = {
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  media: process.env.SUPABASE_STORAGE_BUCKET,
  vault: process.env.SUPABASE_VAULT_BUCKET,
};
const tempRoot = path.join(process.cwd(), '.tmp-test');
fs.mkdirSync(tempRoot, { recursive: true });
const root = fs.mkdtempSync(path.join(tempRoot, 'backup-supabase-pagination-'));
const { createBackup } = await import('../../scripts/backup');
const { restoreBackup } = await import('../../scripts/restore');

beforeAll(() => {
  process.env.SUPABASE_URL = 'https://backup-pagination.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-backup-test-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'property-media';
  process.env.SUPABASE_VAULT_BUCKET = 'property-vault';
});

afterAll(() => {
  remote.client = null;
  fs.rmSync(root, { recursive: true, force: true });
  if (originalEnv.url === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = originalEnv.url;
  if (originalEnv.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = originalEnv.key;
  if (originalEnv.media === undefined) delete process.env.SUPABASE_STORAGE_BUCKET;
  else process.env.SUPABASE_STORAGE_BUCKET = originalEnv.media;
  if (originalEnv.vault === undefined) delete process.env.SUPABASE_VAULT_BUCKET;
  else process.env.SUPABASE_VAULT_BUCKET = originalEnv.vault;
});

describe('paginación de objetos Supabase en backup', () => {
  it('incluye todos los objetos cuando un bucket supera el límite de 1000', async () => {
    const listCalls: Array<{ bucket: string; prefix: string; offset: number; limit: number }> = [];
    const tenantRows = [{
      id: 'tenant-backup-supabase',
      slug: 'backup-supabase',
      brand_name: 'Agencia Backup',
      tagline: 'Backup de prueba',
      created_at: '2026-01-01T00:00:00.000Z',
      active: true,
    }];
    const userRows = [{
      id: 'user-backup-supabase',
      tenant_id: 'tenant-backup-supabase',
      name: 'Broker Backup',
      email: 'broker.backup-supabase@example.test',
      role: 'broker',
      phone: '',
      city: 'Caracas',
      password_hash: 'salt:hash',
      token_version: 1,
      active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    }];
    const propertyRows = [{
      id: 'property-backup-supabase',
      tenant_id: 'tenant-backup-supabase',
      owner_id: 'user-backup-supabase',
      codigo: 'CCS-BACKUP-001',
      titulo: 'Propiedad de backup Supabase',
      operacion: 'Venta',
      tipo_inmueble: 'Apartamento',
      ciudad: 'Caracas',
      urbanizacion: 'Prueba',
      precio_usd: 100000,
      habitaciones: 2,
      banos: 1,
      puestos_estacionamiento: 1,
      metros_cuadrados: 80,
      imagen_url: '/api/media/photo.jpg',
      galeria_urls: ['/api/media/photo.jpg'],
      documentos_verificados: false,
      servicios: { plantaElectrica: false, pozoAgua: false, fibraOptica: false, vigilancia247: false },
      estado_legal: { fichaCatastral: '', solvenciaMunicipal: '', registroPublico: '', condominioSolvente: false, fechaAuditoria: '' },
      descripcion: 'Registro remoto para prueba de restore.',
      asesor_nombre: 'Broker Backup',
      asesor_telefono: '',
      estado_publicacion: 'publicada',
      is_demo: false,
      captacion_control: null,
      auditoria_broker: null,
      recaudos_privados: [],
      created_at: '2026-01-01T00:00:00.000Z',
    }];
    const mediaObjects = Array.from({ length: 1001 }, (_, index) => ({
      name: `image-${String(index).padStart(4, '0')}.jpg`,
      id: `media-object-${index}`,
    }));
    const vaultObjects = Array.from({ length: 1001 }, (_, index) => ({
      name: `document-${String(index).padStart(4, '0')}.pdf`,
      id: `vault-object-${index}`,
    }));
    const storage = {
      from(bucket: string) {
        return {
          list: vi.fn(async (prefix: string, options: { limit: number; offset: number }) => {
            listCalls.push({ bucket, prefix, ...options });
            const source = bucket === 'property-media' ? mediaObjects : vaultObjects;
            const folderName = bucket === 'property-media' ? 'nested-media' : 'nested-vault';
            const entries = prefix
              ? [{
                  name: bucket === 'property-media' ? 'nested.jpg' : 'nested.pdf',
                  id: `nested-${bucket}`,
                }]
              : [...source, { name: folderName, id: null }];
            return {
              data: entries.slice(options.offset, options.offset + options.limit),
              error: null,
            };
          }),
          download: vi.fn(async (objectPath: string) => ({
            data: new Blob([`bytes:${objectPath}`]),
            error: null,
          })),
        };
      },
    };
    const databaseRows: Record<string, unknown[]> = {
      tenants: tenantRows,
      users: userRows,
      properties: propertyRows,
    };
    remote.client = {
      storage,
      from: vi.fn((table: string) => ({
        select() { return this; },
        order() { return this; },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: databaseRows[table] ?? [], error: null }).then(resolve, reject);
        },
      })),
    };

    const output = path.join(root, 'backup.zip');
    const result = await createBackup({
      source: 'supabase',
      output,
      temporaryRoot: root,
      encryptionKey: '0123456789abcdef'.repeat(4),
    });

    expect(result.fileCount).toBe(2004);
    for (const bucket of ['property-media', 'property-vault']) {
      expect(listCalls.filter((call) => call.bucket === bucket && call.prefix === '')).toEqual([
        { bucket, prefix: '', limit: 1000, offset: 0 },
        { bucket, prefix: '', limit: 1000, offset: 1000 },
      ]);
    }
    expect(listCalls).toContainEqual({
      bucket: 'property-media', prefix: 'nested-media', limit: 1000, offset: 0,
    });
    expect(listCalls).toContainEqual({
      bucket: 'property-vault', prefix: 'nested-vault', limit: 1000, offset: 0,
    });
    expect(fs.statSync(output).size).toBeGreaterThan(0);

    const restoredDataDir = path.join(root, 'restored-data');
    const restored = await restoreBackup({
      archivePath: output,
      target: 'local',
      confirmed: true,
      dataDir: restoredDataDir,
      encryptionKey: '0123456789abcdef'.repeat(4),
    });
    expect(restored).toMatchObject({ target: 'local', records: 3, files: 2004 });
    const restoredDatabase = JSON.parse(
      fs.readFileSync(path.join(restoredDataDir, 'store.json'), 'utf8')
    ) as { tenants: Array<{ id: string }>; users: Array<{ id: string }>; properties: Array<{ id: string }> };
    expect(restoredDatabase.tenants.map((record) => record.id)).toEqual(['tenant-backup-supabase']);
    expect(restoredDatabase.users.map((record) => record.id)).toEqual(['user-backup-supabase']);
    expect(restoredDatabase.properties.map((record) => record.id)).toEqual(['property-backup-supabase']);
    expect(fs.readFileSync(path.join(restoredDataDir, 'uploads', mediaObjects[0].name), 'utf8'))
      .toBe(`bytes:${mediaObjects[0].name}`);
    expect(fs.readFileSync(path.join(restoredDataDir, 'uploads', mediaObjects[1000].name), 'utf8'))
      .toBe(`bytes:${mediaObjects[1000].name}`);
    expect(fs.readFileSync(path.join(restoredDataDir, 'vault', vaultObjects[0].name), 'utf8'))
      .toBe(`bytes:${vaultObjects[0].name}`);
    expect(fs.readFileSync(path.join(restoredDataDir, 'vault', vaultObjects[1000].name), 'utf8'))
      .toBe(`bytes:${vaultObjects[1000].name}`);
    expect(fs.readFileSync(path.join(restoredDataDir, 'uploads', 'nested-media', 'nested.jpg'), 'utf8'))
      .toBe('bytes:nested-media/nested.jpg');
    expect(fs.readFileSync(path.join(restoredDataDir, 'vault', 'nested-vault', 'nested.pdf'), 'utf8'))
      .toBe('bytes:nested-vault/nested.pdf');
  });

  it('aborta el backup si falla el listado remoto y no deja un ZIP parcial', async () => {
    const storage = {
      from: vi.fn(() => ({
        list: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'simulated listing failure' },
        }),
      })),
    };
    remote.client = {
      storage,
      from: vi.fn(() => ({
        select() { return this; },
        order() { return this; },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      })),
    };
    const output = path.join(root, 'failed-listing.zip');

    await expect(createBackup({
      source: 'supabase',
      output,
      temporaryRoot: root,
      encryptionKey: '0123456789abcdef'.repeat(4),
    })).rejects.toThrow(/No se pudo listar el bucket property-media/);
    expect(fs.existsSync(output)).toBe(false);
  });

  it('rechaza una jerarquía de objetos demasiado profunda antes de crear el ZIP', async () => {
    const storage = {
      from: vi.fn(() => ({
        list: vi.fn(async (prefix: string) => ({
          data: [{
            name: `folder-${prefix ? prefix.split('/').length + 1 : 1}`,
            id: null,
          }],
          error: null,
        })),
      })),
    };
    remote.client = {
      storage,
      from: vi.fn(() => ({
        select() { return this; },
        order() { return this; },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      })),
    };
    const output = path.join(root, 'deep-hierarchy.zip');

    await expect(createBackup({
      source: 'supabase',
      output,
      temporaryRoot: root,
      encryptionKey: '0123456789abcdef'.repeat(4),
    })).rejects.toThrow(/excede la profundidad segura/);
    expect(fs.existsSync(output)).toBe(false);
  });
});
