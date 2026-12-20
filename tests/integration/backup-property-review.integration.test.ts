import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  writes: [] as Array<{ table: string; operation: string; options?: unknown; value?: unknown }>,
  reads: [] as string[],
  root: '',
  originalEnv: {} as Record<string, string | undefined>,
  createClient: vi.fn(),
}));

const supabaseClient = {
  from(table: string) {
    let operation = 'select';
    let value: unknown;
    let options: unknown;
    const query = {
      select() {
        return query;
      },
      order() {
        return query;
      },
      update(row: unknown) {
        operation = 'update';
        value = row;
        fake.writes.push({ table, operation, value });
        return query;
      },
      upsert(row: unknown, upsertOptions?: unknown) {
        operation = 'upsert';
        value = row;
        options = upsertOptions;
        fake.writes.push({ table, operation, options, value });
        return Promise.resolve({ error: null });
      },
      insert(row: unknown) {
        operation = 'insert';
        value = row;
        fake.writes.push({ table, operation, value });
        return Promise.resolve({ error: null });
      },
      eq() {
        return query;
      },
      then(resolve: (result: unknown) => unknown, reject?: (error: unknown) => unknown) {
        if (operation === 'select') fake.reads.push(table);
        const result = operation === 'select'
          ? { data: fake.rows[table] ?? [], error: null }
          : { data: [{ id: table === 'properties' ? 'property-backup-review' : 'updated' }], error: null };
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return query;
  },
  storage: {
    from() {
      return {
        list: async () => ({ data: [], error: null }),
        download: async () => ({ data: null, error: null }),
        upload: async () => ({ error: null }),
      };
    },
  },
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: fake.createClient,
}));

const { createBackup } = await import('../../scripts/backup');
const { restoreBackup } = await import('../../scripts/restore');

beforeAll(() => {
  fake.originalEnv = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
    media: process.env.SUPABASE_STORAGE_BUCKET,
    vault: process.env.SUPABASE_VAULT_BUCKET,
  };
  process.env.SUPABASE_URL = 'https://backup-property-review.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-property-review-test-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'property-media';
  process.env.SUPABASE_VAULT_BUCKET = 'property-vault';
  fake.createClient.mockReturnValue(supabaseClient);
  fake.rows = {
    tenants: [{
      id: 'tenant-backup-review',
      slug: 'backup-review',
      brand_name: 'Backup Review',
      tagline: 'Audit history backup',
      active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    }],
    users: [{
      id: 'broker-backup-review',
      tenant_id: 'tenant-backup-review',
      name: 'Broker Backup Review',
      email: 'broker-backup-review@example.test',
      role: 'broker',
      city: 'Caracas',
      password_hash: 'salt:hash',
      active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    }],
    properties: [{
      id: 'property-backup-review',
      tenant_id: 'tenant-backup-review',
      owner_id: 'broker-backup-review',
      codigo: 'BACKUP-REVIEW-1',
      titulo: 'Property with review history',
      operacion: 'Venta',
      tipo_inmueble: 'Apartamento',
      ciudad: 'Caracas',
      urbanizacion: 'Test',
      precio_usd: 100000,
      habitaciones: 2,
      banos: 1,
      puestos_estacionamiento: 1,
      metros_cuadrados: 80,
      imagen_url: '',
      galeria_urls: [],
      documentos_verificados: false,
      servicios: {},
      estado_legal: {},
      descripcion: '',
      asesor_nombre: '',
      asesor_telefono: '',
      estado_publicacion: 'pendiente_revision',
      created_at: '2026-01-01T00:00:00.000Z',
    }],
    property_review: [{
      id: 'review-backup-review',
      tenant_id: 'tenant-backup-review',
      property_id: 'property-backup-review',
      decision: 'aprobada',
      notes: 'Audit history must survive backup',
      reviewer_id: 'broker-backup-review',
      reviewer_name: 'Broker Backup Review',
      created_at: '2026-01-02T00:00:00.000Z',
    }],
  };
});

afterAll(() => {
  if (fake.root) fs.rmSync(fake.root, { recursive: true, force: true });
  const restoreEnv = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  restoreEnv('SUPABASE_URL', fake.originalEnv.url);
  restoreEnv('SUPABASE_SERVICE_ROLE_KEY', fake.originalEnv.key);
  restoreEnv('SUPABASE_STORAGE_BUCKET', fake.originalEnv.media);
  restoreEnv('SUPABASE_VAULT_BUCKET', fake.originalEnv.vault);
});

describe('Supabase backup and restore of property_review', () => {
  it('exports property_review rows and restores them after their FK records using idempotent upsert', async () => {
    const tempRoot = path.join(process.cwd(), '.tmp-test');
    fs.mkdirSync(tempRoot, { recursive: true });
    fake.root = fs.mkdtempSync(path.join(tempRoot, 'backup-property-review-'));
    fake.reads = [];
    fake.writes = [];
    const archivePath = path.join(fake.root, 'review-backup.zip');

    const backup = await createBackup({
      source: 'supabase',
      output: archivePath,
      temporaryRoot: fake.root,
    });
    expect(backup.fileCount).toBe(0);
    expect(fake.reads).toContain('property_review');

    const restored = await restoreBackup({
      archivePath,
      target: 'supabase',
      confirmed: true,
    });
    expect(restored).toMatchObject({ target: 'supabase', records: 4, files: 0 });
    expect(fake.writes.map((write) => write.table)).toEqual([
      'tenants',
      'users',
      'properties',
      'property_review',
    ]);
    const reviewUpsert = fake.writes.at(-1)!;
    expect(reviewUpsert).toMatchObject({
      table: 'property_review',
      operation: 'upsert',
      options: { onConflict: 'id' },
      value: {
        id: 'review-backup-review',
        tenant_id: 'tenant-backup-review',
        property_id: 'property-backup-review',
        reviewer_id: 'broker-backup-review',
      },
    });
  });
});
