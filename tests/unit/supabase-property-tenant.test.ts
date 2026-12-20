import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

function property(id: string, tenantId: string): Property {
  return {
    id, tenantId, ownerId: 'owner-1', codigo: id, titulo: 'Test', operacion: 'Venta',
    tipoInmueble: 'Apartamento', ciudad: 'Caracas', urbanizacion: 'Centro', precioUsd: 100,
    habitaciones: 1, banos: 1, puestosEstacionamiento: 0, metrosCuadrados: 50,
    imagenUrl: '/test.jpg', galeriaUrls: [], documentosVerificados: false,
    servicios: {} as Property['servicios'], estadoLegal: {} as Property['estadoLegal'],
    descripcion: 'Test description', asesorNombre: 'Asesor', asesorTelefono: '000',
    estadoPublicacion: 'publicada',
  } as Property;
}

function setupClient(updateResults: unknown[], insertResults: unknown[] = [], deleteResults: unknown[] = []) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const updateQueue = [...updateResults];
  const insertQueue = [...insertResults];
  const deleteQueue = [...deleteResults];
  const from = vi.fn((table: string) => {
    const builder: any = {
      update: vi.fn((value: unknown) => { calls.push({ method: 'update', args: [table, value] }); return builder; }),
      insert: vi.fn((value: unknown) => { calls.push({ method: 'insert', args: [table, value] }); return Promise.resolve(insertQueue.shift() ?? { error: null }); }),
      delete: vi.fn(() => { calls.push({ method: 'delete', args: [table] }); return builder; }),
      eq: vi.fn((...args: unknown[]) => { calls.push({ method: 'eq', args }); return builder; }),
      in: vi.fn((...args: unknown[]) => { calls.push({ method: 'in', args }); return builder; }),
      select: vi.fn((...args: unknown[]) => {
        calls.push({ method: 'select', args });
        return Promise.resolve(updateQueue.shift() ?? { data: [], error: null });
      }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve(deleteQueue.shift() ?? { data: null, error: null }).then(resolve, reject),
    };
    return builder;
  });
  mocks.createClient.mockReturnValue({ storage: {}, from });
  process.env.SUPABASE_URL = 'https://property-tenant-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-property-tenant-test';
  return { calls, from };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe('tenant-scoped property persistence', () => {
  it('updates an existing property only in its tenant and does not insert', async () => {
    const client = setupClient([{ data: [{ id: 'p-1' }], error: null }]);
    const { syncSupabasePropertyUpsert } = await import('../../server/supabase');
    await syncSupabasePropertyUpsert(property('p-1', 'tenant-a'), 'tenant-a');
    expect(client.calls.filter((call) => call.method === 'eq')).toEqual([
      { method: 'eq', args: ['id', 'p-1'] },
      { method: 'eq', args: ['tenant_id', 'tenant-a'] },
    ]);
    expect(client.calls.some((call) => call.method === 'insert')).toBe(false);
    expect(client.calls.some((call) => call.method === 'update')).toBe(true);
  });

  it('inserts when tenant-scoped update returns no rows', async () => {
    const client = setupClient([{ data: [], error: null }]);
    const { syncSupabasePropertyUpsert } = await import('../../server/supabase');
    await syncSupabasePropertyUpsert(property('p-new', 'tenant-a'), 'tenant-a');
    const inserted = client.calls.find((call) => call.method === 'insert')?.args[1] as any;
    expect(inserted.id).toBe('p-new');
    expect(inserted.tenant_id).toBe('tenant-a');
  });

  it('propagates cross-tenant primary-key insert conflict without retrying update', async () => {
    const conflict = { error: { code: '23505', message: 'duplicate key value violates unique constraint' } };
    const client = setupClient([{ data: [], error: null }], [conflict]);
    const { syncSupabasePropertyUpsert } = await import('../../server/supabase');
    await expect(syncSupabasePropertyUpsert(property('occupied-id', 'tenant-b'), 'tenant-b'))
      .rejects.toThrow('duplicate key value violates unique constraint');
    expect(client.calls.filter((call) => call.method === 'update')).toHaveLength(1);
    expect(client.calls.filter((call) => call.method === 'insert')).toHaveLength(1);
  });

  it('bulk-updates grouped rows with tenant filters and inserts only missing rows', async () => {
    const client = setupClient([
      { data: [{ id: 'a-existing' }], error: null },
      { data: [], error: null },
      { data: [], error: null },
    ]);
    const { syncSupabasePropertiesBulkUpsert } = await import('../../server/supabase');
    await syncSupabasePropertiesBulkUpsert([
      property('a-existing', 'tenant-a'), property('a-new', 'tenant-a'), property('b-new', 'tenant-b'),
    ], 'tenant-fallback');
    const inserted = client.calls.filter((call) => call.method === 'insert').map((call) => call.args[1] as any[]);
    expect(inserted).toHaveLength(2);
    expect(inserted[0].map((row) => row.id)).toEqual(['a-new']);
    expect(inserted[0].map((row) => row.tenant_id)).toEqual(['tenant-a']);
    expect(inserted[1].map((row) => row.id)).toEqual(['b-new']);
    expect(inserted[1].map((row) => row.tenant_id)).toEqual(['tenant-b']);
    expect(client.calls.filter((call) => call.method === 'eq' && call.args[0] === 'tenant_id').map((call) => call.args[1]))
      .toEqual(['tenant-a', 'tenant-a', 'tenant-b']);
  });

  it('propagates bulk insert primary-key conflicts without an overwrite retry', async () => {
    const client = setupClient([{ data: [], error: null }], [{ error: { code: '23505', message: 'duplicate key' } }]);
    const { syncSupabasePropertiesBulkUpsert } = await import('../../server/supabase');
    await expect(syncSupabasePropertiesBulkUpsert([property('taken', 'tenant-a')], 'tenant-a'))
      .rejects.toThrow('duplicate key');
    expect(client.calls.filter((call) => call.method === 'update')).toHaveLength(1);
    expect(client.calls.filter((call) => call.method === 'insert')).toHaveLength(1);
  });

  it('scopes single delete by both id and tenant', async () => {
    const client = setupClient([], [], [{ data: null, error: null }]);
    const { syncSupabasePropertyDelete } = await import('../../server/supabase');
    await syncSupabasePropertyDelete('p-1', 'tenant-a');
    expect(client.calls.filter((call) => call.method === 'eq')).toEqual([
      { method: 'eq', args: ['id', 'p-1'] },
      { method: 'eq', args: ['tenant_id', 'tenant-a'] },
    ]);
  });

  it('scopes bulk deletes independently for each tenant', async () => {
    const client = setupClient([], [], [{ data: null, error: null }, { data: null, error: null }]);
    const { syncSupabasePropertiesDeleteIds } = await import('../../server/supabase');
    await syncSupabasePropertiesDeleteIds(new Map([
      ['tenant-a', ['a-1', 'a-2']], ['tenant-b', ['b-1']],
    ]));
    expect(client.calls.filter((call) => call.method === 'in')).toEqual([
      { method: 'in', args: ['id', ['a-1', 'a-2']] },
      { method: 'in', args: ['id', ['b-1']] },
    ]);
    expect(client.calls.filter((call) => call.method === 'eq')).toEqual([
      { method: 'eq', args: ['tenant_id', 'tenant-a'] },
      { method: 'eq', args: ['tenant_id', 'tenant-b'] },
    ]);
  });
});
