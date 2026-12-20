import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';

const remote = vi.hoisted(() => ({
  root: '',
  tables: { tenants: [] as unknown[], users: [] as unknown[], properties: [] as unknown[] },
  deletedIds: [] as string[],
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    storage: {
      listBuckets: vi.fn(async () => ({
        data: [{ id: 'property-media' }, { id: 'property-vault' }], error: null,
      })),
      createBucket: vi.fn(async () => ({ error: null })),
      updateBucket: vi.fn(async () => ({ error: null })),
    },
    from(table: keyof typeof remote.tables) {
      let action = 'select';
      const ids: string[] = [];
      let tenantFilter: string | null = null;
      const builder = {
        select: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn(() => builder),
        upsert: vi.fn(async (rows: unknown) => {
          const incoming = Array.isArray(rows) ? rows : [rows];
          remote.tables[table] = [
            ...remote.tables[table].filter((row) =>
              !incoming.some((next) => (next as { id: string }).id === (row as { id: string }).id)
            ),
            ...incoming,
          ];
          return { error: null };
        }),
        delete: vi.fn(() => { action = 'delete'; return builder; }),
        eq: vi.fn((column: string, value: string) => {
          if (column === 'id') ids.push(value);
          if (column === 'tenant_id') tenantFilter = value;
          return builder;
        }),
        in: vi.fn((column: string, values: string[]) => {
          if (column === 'id') ids.push(...values);
          return builder;
        }),
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          if (action !== 'delete') return Promise.resolve({ data: remote.tables[table], error: null }).then(resolve, reject);
          remote.deletedIds.push(...ids);
          remote.tables.properties = remote.tables.properties.filter((row) => {
            const item = row as { id: string; tenant_id: string };
            return !ids.includes(item.id) || (tenantFilter !== null && item.tenant_id !== tenantFilter);
          });
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  })),
}));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  remote.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'pending-delete-migration-'));
  const dataDir = pathModule.join(remote.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const { initStore, attemptSupabaseRecovery, flushStoreSync } = await import('../../server/store');
const { STORE_PATH } = await import('../../server/config');
const { syncAllToSupabase } = await import('../../server/supabase');

const tenantA = {
  id: 'tenant-a',
  slug: 'agency-a',
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  brandConfig: { brandName: 'Agency A', tagline: 'Migration integration' },
};
const tenantARow = {
  id: tenantA.id,
  slug: tenantA.slug,
  brand_name: 'Agency A',
  tagline: 'Migration integration',
  active: true,
  created_at: tenantA.createdAt,
};

let migratedJson!: {
  tenants: typeof tenantA[];
  users: unknown[];
  properties: unknown[];
  pendingSupabaseDeletes: Array<{ id: string; tenantId: string | null }>;
  pendingSupabaseSync: boolean;
};
let migrationWarnings: string[] = [];

beforeAll(async () => {
  remote.tables.tenants = [tenantARow];
  remote.tables.users = [];
  remote.tables.properties = [];
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify({
    version: 5,
    tenants: [tenantA],
    users: [],
    properties: [],
    pendingSupabaseSync: true,
    pendingSupabaseDeletes: [
      'legacy-id-1',
      'legacy-id-2',
      { id: 'valid-property', tenantId: 'tenant-a' },
      { id: 'unknown-property', tenantId: 'tenant-missing' },
      { id: 'malformed-entry' },
      17,
    ],
  }), 'utf8');
  const warn = vi.spyOn(console, 'warn').mockImplementation((...args) => {
    migrationWarnings.push(args.join(' '));
  });
  await initStore();
  flushStoreSync();
  warn.mockRestore();
  migratedJson = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as typeof migratedJson;
});

afterAll(() => {
  flushStoreSync();
  if (remote.root) fs.rmSync(remote.root, { recursive: true, force: true });
});

describe('migración y consumo estricto de pendingSupabaseDeletes', () => {
  it('convierte JSON legacy, consume solo tenant conocido y limpia tras recuperación', async () => {
    expect(migratedJson.pendingSupabaseDeletes).toEqual([
      { id: 'legacy-id-1', tenantId: null },
      { id: 'legacy-id-2', tenantId: null },
      { id: 'valid-property', tenantId: 'tenant-a' },
      { id: 'unknown-property', tenantId: 'tenant-missing' },
    ]);
    expect(migrationWarnings.filter((message) => message.includes('detectaron 2 borrados legacy')))
      .toHaveLength(1);
    expect(migrationWarnings.filter((message) => message.includes('entry inválida')))
      .toHaveLength(2);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.env.SUPABASE_URL = 'https://queue-test.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'queue-test-service-role-key-not-real';
    await attemptSupabaseRecovery();

    expect(remote.deletedIds).toEqual(['valid-property']);
    const messages = warn.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(messages).toContain('Borrado legacy sin tenant, omitido: id=legacy-id-1');
    expect(messages).toContain('Borrado legacy sin tenant, omitido: id=legacy-id-2');
    expect(messages).toContain('reason=unknown tenant id=unknown-property');
    expect(JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')).pendingSupabaseDeletes).toEqual([]);
    warn.mockRestore();
  });

  it('omite y retira una entry con tenantId desconocido sin borrar remotamente', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const state = {
      tenants: [tenantA] as never[],
      users: [],
      properties: [],
      pendingSupabaseDeletes: [{ id: 'unknown-only', tenantId: 'tenant-ghost' }],
    };
    await syncAllToSupabase(state);
    expect(remote.deletedIds).toEqual(['valid-property']);
    expect(state.pendingSupabaseDeletes).toEqual([]);
    expect(warn.mock.calls.map((call) => call.join(' ')).join('\n'))
      .toContain('reason=unknown tenant id=unknown-only');
    warn.mockRestore();
  });

  it('limpia una cola solo legacy sin llamar al borrado remoto', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const before = [...remote.deletedIds];
    const state = {
      tenants: [tenantA] as never[],
      users: [],
      properties: [],
      pendingSupabaseDeletes: [
        { id: 'legacy-only-1', tenantId: null },
        { id: 'legacy-only-2', tenantId: null },
      ],
    };
    await syncAllToSupabase(state);
    expect(remote.deletedIds).toEqual(before);
    expect(state.pendingSupabaseDeletes).toEqual([]);
    expect(warn.mock.calls).toHaveLength(2);
    warn.mockRestore();
  });
});
