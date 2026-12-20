import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Property, PropertyReview } from '../../src/types/property';

const state = vi.hoisted(() => ({
  root: '',
  createReview: vi.fn(),
  deleteReview: vi.fn(),
  propertyUpsert: vi.fn(),
}));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>('../../server/config');
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  state.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'property-review-store-'));
  const dataDir = pathModule.join(state.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

vi.mock('../../server/supabase', () => ({
  getSupabaseConfigDiagnostic: () => ({ hasRawUrl: true, hasNormalizedUrl: true, hasKey: true, isAnonKey: false }),
  isSupabaseEnabled: () => true,
  fetchAllFromSupabase: vi.fn(async () => ({ tenants: [tenant], users: [], properties: [property], propertyReviews: [] })),
  createPropertyReview: state.createReview,
  deletePropertyReviewById: state.deleteReview,
  syncSupabasePropertyUpsert: state.propertyUpsert,
  syncSupabaseTenantUpsert: vi.fn(async () => {}),
  syncSupabaseUserUpsert: vi.fn(async () => {}),
  syncSupabasePropertiesBulkUpsert: vi.fn(async () => {}),
  syncSupabasePropertiesDeleteIds: vi.fn(async () => {}),
  syncAllToSupabase: vi.fn(async () => {}),
  syncSupabasePropertyDelete: vi.fn(async () => {}),
}));

const tenant = {
  id: 'tenant-review-a', slug: 'review-a', active: true, createdAt: '2026-01-01T00:00:00.000Z',
  brandConfig: { brandName: 'Review A', tagline: 'Review tests' },
};
const property: Property = {
  id: 'prop-review-1', tenantId: tenant.id, ownerId: 'usr-advisor', codigo: 'R-1', titulo: 'Test',
  operacion: 'Venta', tipoInmueble: 'Apartamento', ciudad: 'Caracas', urbanizacion: 'Centro', precioUsd: 100,
  habitaciones: 1, banos: 1, puestosEstacionamiento: 0, metrosCuadrados: 50, imagenUrl: '',
  documentosVerificados: false,
  servicios: { plantaElectrica: false, pozoAgua: false, fibraOptica: false, vigilancia247: false },
  estadoLegal: { fichaCatastral: '', solvenciaMunicipal: '', registroPublico: '', condominioSolvente: false, fechaAuditoria: '' },
  descripcion: 'Test', asesorNombre: 'Asesor', asesorTelefono: '', estadoPublicacion: 'pendiente_revision',
};

let store: typeof import('../../server/store');
let config: typeof import('../../server/config');
let event: PropertyReview;

async function initializeStore() {
  vi.resetModules();
  state.createReview.mockReset();
  state.deleteReview.mockReset().mockResolvedValue(undefined);
  state.propertyUpsert.mockReset().mockResolvedValue(undefined);
  store = await import('../../server/store');
  config = await import('../../server/config');
  await store.initStore();
  event = {
    id: '', tenantId: tenant.id, propertyId: property.id, decision: 'aprobada', notes: 'Reviewed',
    reviewerId: 'usr-broker', reviewerName: 'Broker Snapshot', createdAt: new Date().toISOString(),
  };
  state.createReview.mockImplementation(async (input: { id: string }) => ({ ...event, id: input.id }));
}

beforeEach(async () => {
  process.env.SUPABASE_URL = 'https://property-review-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'review-test-service-role-key';
  await initializeStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  store?.flushStoreSync();
  if (state.root) fs.rmSync(state.root, { recursive: true, force: true });
});

describe('recordPropertyAudit persistence and compensation', () => {
  it('creates the event before updating the property snapshot and returns both', async () => {
    const order: string[] = [];
    state.createReview.mockImplementation(async (input: { id: string }) => {
      order.push('review');
      return { ...event, id: input.id };
    });
    state.propertyUpsert.mockImplementation(async () => { order.push('snapshot'); });
    const result = await store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'aprobada', notes: 'Reviewed',
      reviewerId: 'usr-broker', reviewerName: 'Broker Snapshot',
      snapshotUpdates: { auditoriaBroker: { estadoAuditoria: 'aprobada', observaciones: 'Reviewed', auditadoPor: 'Broker Snapshot', fechaUltimaAuditoria: '17 Dec 2026' } },
    });
    expect(order).toEqual(['review', 'snapshot']);
    expect(result.event.id).toMatch(/^rev-/);
    expect(result.property.auditoriaBroker?.estadoAuditoria).toBe('aprobada');
  });

  it('does not update the snapshot when event insertion fails', async () => {
    state.createReview.mockRejectedValueOnce(new Error('review insert failed'));
    await expect(store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'aprobada', reviewerId: 'usr-broker', reviewerName: 'Broker', snapshotUpdates: { estadoPublicacion: 'publicada' },
    })).rejects.toThrow('review insert failed');
    expect(state.propertyUpsert).not.toHaveBeenCalled();
    expect(store.getPropertyReviewsForProperty(property.id, tenant.id)).toEqual([]);
  });

  it('compensates the inserted event when snapshot persistence fails and preserves the original error', async () => {
    const original = new Error('snapshot disk write failed');
    const originalRename = fs.promises.rename;
    let renameCalls = 0;
    const renameSpy = vi.spyOn(fs.promises, 'rename').mockImplementation(async (...args) => {
      renameCalls += 1;
      if (renameCalls === 2) throw original;
      return originalRename(...args);
    });
    await expect(store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'aprobada', reviewerId: 'usr-broker', reviewerName: 'Broker', snapshotUpdates: { estadoPublicacion: 'publicada' },
    })).rejects.toBe(original);
    expect(state.deleteReview).toHaveBeenCalledWith(expect.stringMatching(/^rev-/), tenant.id);
    expect(store.getPropertyReviewsForProperty(property.id, tenant.id)).toEqual([]);
    renameSpy.mockRestore();
  });

  it('preserves original snapshot error and logs when remote compensation also fails', async () => {
    const original = new Error('snapshot disk write failed');
    state.deleteReview.mockRejectedValueOnce(new Error('compensation unavailable'));
    const originalRename = fs.promises.rename;
    let renameCalls = 0;
    const renameSpy = vi.spyOn(fs.promises, 'rename').mockImplementation(async (...args) => {
      renameCalls += 1;
      if (renameCalls === 2) throw original;
      return originalRename(...args);
    });
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'aprobada', reviewerId: 'usr-broker', reviewerName: 'Broker', snapshotUpdates: { estadoPublicacion: 'publicada' },
    })).rejects.toBe(original);
    expect(errorLog.mock.calls.flat().join(' ')).toContain('[property-review-compensate]');
    expect(store.getPropertyReviewsForProperty(property.id, tenant.id)).toEqual([]);
    renameSpy.mockRestore();
    errorLog.mockRestore();
  });

  it('rejects an invalid decision before calling Supabase', async () => {
    await expect(store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'rechazada' as any, reviewerId: 'usr-broker', reviewerName: 'Broker', snapshotUpdates: {},
    })).rejects.toThrow('Invalid property review decision');
    expect(state.createReview).not.toHaveBeenCalled();
  });

  it('filters local review records by both property and tenant', async () => {
    await store.recordPropertyAudit({
      propertyId: property.id, tenantId: tenant.id, decision: 'aprobada', reviewerId: 'usr-broker', reviewerName: 'Broker', snapshotUpdates: {},
    });
    expect(store.getPropertyReviewsForProperty(property.id, tenant.id)).toHaveLength(1);
    expect(store.getPropertyReviewsForProperty(property.id, 'tenant-other')).toEqual([]);
  });
});
