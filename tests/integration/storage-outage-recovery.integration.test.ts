import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const remote = vi.hoisted(() => ({
  root: '',
  data: { tenants: [] as unknown[], users: [] as unknown[], properties: [] as unknown[] },
  failUserUpsert: false,
}));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  const root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'storage-recovery-'));
  remote.root = root;
  const dataDir = pathModule.join(root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

vi.mock('../../server/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/supabase')>();
  const replaceRemote = (state: { tenants: unknown[]; users: unknown[]; properties: unknown[] }) => {
    remote.data = {
      tenants: structuredClone(state.tenants),
      users: structuredClone(state.users),
      properties: structuredClone(state.properties),
    };
  };
  return {
    ...actual,
    isSupabaseEnabled: () => true,
    getSupabaseConfigDiagnostic: () => ({
      hasRawUrl: true,
      hasNormalizedUrl: true,
      hasKey: true,
      isAnonKey: false,
    }),
    fetchAllFromSupabase: vi.fn(async () => structuredClone(remote.data)),
    syncSupabaseTenantUpsert: vi.fn(async (tenant: unknown) => {
      const row = tenant as { id: string };
      remote.data.tenants = [
        ...remote.data.tenants.filter((item) => (item as { id: string }).id !== row.id),
        structuredClone(tenant),
      ];
    }),
    syncSupabaseUserUpsert: vi.fn(async (user: unknown) => {
      if (remote.failUserUpsert) throw new Error('simulated Supabase outage');
      const row = user as { id: string };
      remote.data.users = [
        ...remote.data.users.filter((item) => (item as { id: string }).id !== row.id),
        structuredClone(user),
      ];
    }),
    syncAllToSupabase: vi.fn(async (state: { tenants: unknown[]; users: unknown[]; properties: unknown[] }) => {
      replaceRemote(state);
    }),
  };
});

const { initStore, createUser, findUserByEmail, getStorageDiagnostic, flushStoreSync, attemptSupabaseRecovery } =
  await import('../../server/store');
const { app } = await import('../../server');
const { hashPassword } = await import('../../server/security');

beforeAll(async () => {
  await initStore();
});

afterAll(() => {
  vi.useRealTimers();
  flushStoreSync();
  if (remote.root) fs.rmSync(remote.root, { recursive: true, force: true });
});

describe('recuperación de persistencia tras caída de Supabase', () => {
  it('marca readiness degradada, conserva la mutación local y la reconcilia al recuperarse', async () => {
    remote.failUserUpsert = true;

    const user = await createUser({
      tenantId: 'tenant-catastrave-hq',
      name: 'Usuario durante caída',
      email: 'storage-recovery@example.test',
      role: 'broker',
      phone: '',
      city: 'Caracas',
      passwordHash: await hashPassword('RecoveryTestPassword123!'),
    });

    expect(getStorageDiagnostic()).toMatchObject({
      mode: 'local',
      status: 'supabase_degraded',
      degraded: true,
      pendingSync: true,
    });
    expect(findUserByEmail(user.email)?.id).toBe(user.id);
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('degraded');
    const notReady = await request(app).get('/api/ready');
    expect(notReady.status).toBe(503);
    expect(notReady.body.status).toBe('not_ready');

    remote.failUserUpsert = false;
    await attemptSupabaseRecovery();
    const readyAgain = await request(app).get('/api/ready');
    expect(readyAgain.status).toBe(200);
    expect(readyAgain.body.status).toBe('ready');

    expect(getStorageDiagnostic()).toMatchObject({
      mode: 'supabase',
      status: 'reconnected',
      degraded: false,
      pendingSync: false,
      lastError: null,
    });
    expect(remote.data.users).toContainEqual(expect.objectContaining({
      id: user.id,
      email: user.email,
    }));
    expect(remote.data.users.filter((item) =>
      (item as { email: string }).email === user.email
    )).toHaveLength(1);
  });
});
