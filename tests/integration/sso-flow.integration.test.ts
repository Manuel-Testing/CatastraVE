import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testState = vi.hoisted(() => ({
  root: '',
  createGrant: vi.fn(),
  consumeGrant: vi.fn(),
  enabled: vi.fn(),
}));

vi.mock('../../server/supabase', async () => {
  const actual = await vi.importActual<typeof import('../../server/supabase')>('../../server/supabase');
  return {
    ...actual,
    isSupabaseEnabled: testState.enabled,
    createTenantSsoGrant: testState.createGrant,
    consumeTenantSsoGrant: testState.consumeGrant,
  };
});

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>('../../server/config');
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempDir = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempDir, { recursive: true });
  testState.root = fsModule.mkdtempSync(pathModule.join(tempDir, 'sso-flow-'));
  const dataDir = pathModule.join(testState.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

process.env.TENANT_BASE_DOMAIN = 'sso.test';
const { app } = await import('../../server');
const {
  createTenantWithBroker,
  flushStoreSync,
  initStore,
  markTenantCustomDomainVerified,
  updateBrandConfig,
} = await import('../../server/store');
const { hashPassword } = await import('../../server/security');

const slug = 'sso-agency';
const targetHost = `${slug}.sso.test`;
const canonicalHost = 'canonical-agency.test';
const state = crypto.randomBytes(32).toString('base64url');
let tenantId = '';
let userId = '';
let brokerToken = '';

beforeAll(async () => {
  testState.enabled.mockReturnValue(true);
  testState.createGrant.mockResolvedValue(undefined);
  await initStore();
  const created = await createTenantWithBroker({
    slug,
    brandName: 'Agencia SSO',
    tagline: 'Prueba de SSO',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: 'Broker SSO',
    brokerEmail: 'broker.sso@example.test',
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash: await hashPassword('BrokerSsoPassword123!'),
    seedStarterProperty: false,
  });
  tenantId = created.tenant.id;
  userId = created.broker.id;
  await updateBrandConfig({ customDomain: canonicalHost }, tenantId, 'f'.repeat(64));
  expect(await markTenantCustomDomainVerified(tenantId, canonicalHost, 'f'.repeat(64))).toBe(true);

  const login = await request(app).post('/api/auth/login').set('Host', canonicalHost).send({
    email: created.broker.email,
    password: 'BrokerSsoPassword123!',
  });
  expect(login.status).toBe(200);
  brokerToken = login.body.token;
});

afterAll(() => {
  flushStoreSync();
  if (testState.root) fs.rmSync(testState.root, { recursive: true, force: true });
});

describe('flujo de grants SSO', () => {
  it('emite solo para el mismo tenant, liga grant al destino y lo canjea una vez', async () => {
    const start = await request(app).post('/api/auth/sso/start')
      .set('Host', targetHost).send({ state });
    expect(start.status).toBe(200);
    const authorize = new URL(start.body.authorizationUrl);
    expect(authorize.hostname).toBe(canonicalHost);
    expect(authorize.searchParams.get('sso_target')).toBe(targetHost);
    expect(authorize.searchParams.get('sso_state')).toBe(state);

    const issue = await request(app).post('/api/auth/sso/issue')
      .set('Host', canonicalHost)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({ targetHost, state });
    expect(issue.status).toBe(200);
    expect(issue.headers['cache-control']).toBe('no-store');
    expect(testState.createGrant).toHaveBeenCalledWith(expect.objectContaining({
      tenantId,
      userId,
      targetHost,
      stateHash: crypto.createHash('sha256').update(state).digest('hex'),
      tokenVersion: 1,
      expiresAt: expect.any(String),
    }));
    const callback = new URL(issue.body.callbackUrl);
    expect(callback.hostname).toBe(targetHost);
    expect(callback.searchParams.get('sso_state')).toBe(state);
    const grant = callback.searchParams.get('sso_grant');
    expect(grant).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const wrongHost = await request(app).post('/api/auth/sso/consume')
      .set('Host', 'other.sso.test').send({ grant, state });
    expect(wrongHost.status).toBe(401);
    expect(testState.consumeGrant).not.toHaveBeenCalled();

    testState.consumeGrant.mockResolvedValueOnce({
      tenant_id: tenantId,
      user_id: userId,
      token_version: 1,
    }).mockResolvedValue(null);
    const consumed = await request(app).post('/api/auth/sso/consume')
      .set('Host', targetHost).send({ grant, state });
    expect(consumed.status).toBe(200);
    expect(consumed.body.user.email).toBe('broker.sso@example.test');
    expect(consumed.headers['set-cookie']).toBeDefined();
    expect(testState.consumeGrant).toHaveBeenCalledWith({
      grantHash: crypto.createHash('sha256').update(grant!).digest('hex'),
      tenantId,
      targetHost,
      stateHash: crypto.createHash('sha256').update(state).digest('hex'),
    });

    const replay = await request(app).post('/api/auth/sso/consume')
      .set('Host', targetHost).send({ grant, state });
    expect(replay.status).toBe(401);
  });

  it('rechaza state inválido antes de emitir/canjear grants', async () => {
    const invalidStart = await request(app).post('/api/auth/sso/start')
      .set('Host', targetHost).send({ state: 'not-a-valid-state' });
    expect(invalidStart.status).toBe(400);

    const invalidIssue = await request(app).post('/api/auth/sso/issue')
      .set('Host', canonicalHost)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({ targetHost, state: 'not-a-valid-state' });
    expect(invalidIssue.status).toBe(400);
    expect(testState.createGrant).not.toHaveBeenCalled();

    const invalidConsume = await request(app).post('/api/auth/sso/consume')
      .set('Host', targetHost)
      .send({ grant: 'a'.repeat(43), state: 'not-a-valid-state' });
    expect(invalidConsume.status).toBe(401);
    expect(testState.consumeGrant).not.toHaveBeenCalled();
  });

  it('rechaza destino de otro tenant y falla cerrado sin Supabase', async () => {
    const crossTenant = await request(app).post('/api/auth/sso/issue')
      .set('Host', canonicalHost)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({ targetHost: 'unknown.sso.test', state });
    expect(crossTenant.status).toBe(400);

    testState.enabled.mockReturnValue(false);
    const unavailable = await request(app).post('/api/auth/sso/issue')
      .set('Host', canonicalHost)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({ targetHost, state });
    expect(unavailable.status).toBe(503);
    testState.enabled.mockReturnValue(true);
  });
});
