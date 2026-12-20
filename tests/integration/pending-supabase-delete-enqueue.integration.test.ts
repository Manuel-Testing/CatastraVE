import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

process.env.SUPABASE_URL = 'https://queue-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'queue-test-service-role-key-not-real';

const remote = vi.hoisted(() => ({
  root: '',
  tables: { tenants: [] as unknown[], users: [] as unknown[], properties: [] as unknown[] },
  deletedIds: [] as string[],
  failNextSingleDelete: false,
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
      const deleteByIds = (ids: string[]) => {
        remote.deletedIds.push(...ids);
        if (action === 'single-delete' && remote.failNextSingleDelete) {
          remote.failNextSingleDelete = false;
          return Promise.resolve({ error: { message: 'simulated one-shot delete failure' } });
        }
        remote.tables.properties = remote.tables.properties.filter(
          (row) => !ids.includes((row as { id: string }).id)
        );
        return Promise.resolve({ error: null });
      };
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
        delete: vi.fn(() => { action = 'single-delete'; return builder; }),
        eq: vi.fn((_column: string, id: string) => deleteByIds([id])),
        in: vi.fn((_column: string, ids: string[]) => deleteByIds(ids)),
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: remote.tables[table], error: null }).then(resolve, reject);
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
  remote.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'pending-delete-enqueue-'));
  const dataDir = pathModule.join(remote.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const { initStore, deleteProperty, attemptSupabaseRecovery, flushStoreSync } =
  await import('../../server/store');
const { STORE_PATH } = await import('../../server/config');
const { mapPropertyToRow } = await import('../../server/supabase');

const tenantRow = {
  id: 'tenant-a',
  slug: 'agency-a',
  brand_name: 'Agency A',
  tagline: 'Queue integration',
  active: true,
  created_at: '2026-01-01T00:00:00.000Z',
};
const property: Property = {
  id: 'property-a', tenantId: tenantRow.id, ownerId: 'broker-a', codigo: 'A-1',
  titulo: 'Propiedad A', operacion: 'Venta', tipoInmueble: 'Apartamento', ciudad: 'Caracas',
  urbanizacion: 'Centro', precioUsd: 100000, habitaciones: 2, banos: 1,
  puestosEstacionamiento: 1, metrosCuadrados: 80, imagenUrl: '', estadoPublicacion: 'publicada',
  documentosVerificados: false,
  servicios: { plantaElectrica: false, pozoAgua: false, fibraOptica: false, vigilancia247: false },
  estadoLegal: { fichaCatastral: '', solvenciaMunicipal: '', registroPublico: '', condominioSolvente: false, fechaAuditoria: '' },
  descripcion: '', asesorNombre: 'Broker A', asesorTelefono: '',
};

beforeAll(async () => {
  remote.tables.tenants = [tenantRow];
  remote.tables.users = [];
  remote.tables.properties = [mapPropertyToRow(property, tenantRow.id)];
  await initStore();
});

afterAll(() => {
  flushStoreSync();
  if (remote.root) fs.rmSync(remote.root, { recursive: true, force: true });
});

describe('cola persistida de borrados Supabase', () => {
  it('encola el tenant de la propiedad y reintenta solo tras fallo remoto', async () => {
    remote.failNextSingleDelete = true;
    await deleteProperty(property.id);

    const queued = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as {
      pendingSupabaseDeletes: Array<{ id: string; tenantId: string | null }>;
    };
    expect(queued.pendingSupabaseDeletes).toEqual([{ id: property.id, tenantId: tenantRow.id }]);

    remote.deletedIds = [];
    await attemptSupabaseRecovery();
    expect(remote.deletedIds).toEqual([property.id]);
    const recovered = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as {
      pendingSupabaseDeletes: unknown[];
    };
    expect(recovered.pendingSupabaseDeletes).toEqual([]);
  });
});
