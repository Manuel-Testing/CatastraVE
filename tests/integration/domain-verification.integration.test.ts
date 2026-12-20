import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testState = vi.hoisted(() => ({ root: '', resolveTxt: vi.fn() }));

vi.mock('node:dns/promises', () => ({ resolveTxt: testState.resolveTxt }));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempDir = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempDir, { recursive: true });
  testState.root = fsModule.mkdtempSync(pathModule.join(tempDir, 'domain-verify-'));
  const dataDir = pathModule.join(testState.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const { app } = await import('../../server');
const { createTenantWithBroker, createUser, flushStoreSync, initStore } = await import('../../server/store');
const { hashPassword } = await import('../../server/security');

const slug = 'dominio-prueba';
const host = `${slug}.localhost`;
const domain = 'broker-example.test';
let tenantId = '';
let brokerToken = '';
let advisorToken = '';
let verificationValue = '';

beforeAll(async () => {
  await initStore();
  const password = 'BrokerDomainTest123!';
  const created = await createTenantWithBroker({
    slug,
    brandName: 'Agencia Dominio Prueba',
    tagline: 'Verificación DNS',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: 'Broker Dominio',
    brokerEmail: 'broker.domain@example.test',
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash: await hashPassword(password),
    seedStarterProperty: false,
  });
  tenantId = created.tenant.id;
  const advisor = await createUser({
    tenantId,
    name: 'Asesora de prueba',
    email: 'advisor.domain@example.test',
    role: 'asesor',
    phone: '',
    city: 'Caracas',
    passwordHash: await hashPassword('AdvisorDomainTest123!'),
  });

  const advisorLogin = await request(app).post('/api/auth/login').set('Host', host).send({
    email: advisor.email,
    password: 'AdvisorDomainTest123!',
  });
  expect(advisorLogin.status).toBe(200);
  advisorToken = advisorLogin.body.token;

  const login = await request(app).post('/api/auth/login').set('Host', host).send({
    email: created.broker.email,
    password,
  });
  expect(login.status).toBe(200);
  brokerToken = login.body.token;
});

afterAll(() => {
  flushStoreSync();
  if (testState.root) fs.rmSync(testState.root, { recursive: true, force: true });
});

describe('verificación DNS del dominio propio', () => {
  it('no enruta un dominio hasta verificar su TXT y lo habilita después del canje', async () => {
    const unauthenticatedStatus = await request(app)
      .get('/api/admin/domain-verification')
      .set('Host', host);
    expect(unauthenticatedStatus.status).toBe(401);

    const advisorStatus = await request(app)
      .get('/api/admin/domain-verification')
      .set('Host', host)
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(advisorStatus.status).toBe(403);
    const advisorRotate = await request(app)
      .post('/api/admin/domain-verification/rotate')
      .set('Host', host)
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(advisorRotate.status).toBe(403);

    const configured = await request(app)
      .put('/api/admin/brand')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({ customDomain: domain });
    expect(configured.status).toBe(200);
    expect(configured.body.brandConfig.customDomain).toBe(domain);
    expect(configured.body.domainVerification.txtName).toBe(`_catastrave-verification.${domain}`);
    expect(configured.body.domainVerification.txtValue).toMatch(/^[a-f0-9]{64}$/);

    const beforeVerification = await request(app)
      .get('/api/bootstrap')
      .set('Host', domain);
    expect(beforeVerification.status).toBe(421);

    const challenge = await request(app)
      .get('/api/admin/domain-verification')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(challenge.status).toBe(200);
    expect(challenge.body).toMatchObject({
      domain,
      verified: false,
      txtName: `_catastrave-verification.${domain}`,
    });
    expect(challenge.body).not.toHaveProperty('txtValue');

    const rotated = await request(app)
      .post('/api/admin/domain-verification/rotate')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(rotated.status).toBe(200);
    expect(rotated.headers['cache-control']).toBe('no-store');
    expect(rotated.headers['referrer-policy']).toBe('no-referrer');
    expect(rotated.body.txtName).toBe(`_catastrave-verification.${domain}`);
    verificationValue = rotated.body.txtValue;
    expect(verificationValue).toMatch(/^[a-f0-9]{64}$/);

    testState.resolveTxt.mockResolvedValueOnce([['wrong-value']]);
    const wrongRecord = await request(app)
      .post('/api/admin/domain-verification/verify')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(wrongRecord.status).toBe(400);

    testState.resolveTxt.mockResolvedValueOnce([[verificationValue]]);
    const verified = await request(app)
      .post('/api/admin/domain-verification/verify')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(verified.status).toBe(200);
    expect(verified.body.verified).toBe(true);

    const afterVerification = await request(app)
      .get('/api/bootstrap')
      .set('Host', domain);
    expect(afterVerification.status).toBe(200);
    expect(afterVerification.body.tenant.id).toBe(tenantId);

    const status = await request(app)
      .get('/api/admin/domain-verification')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(status.body.verified).toBe(true);
    expect(status.body).not.toHaveProperty('txtValue');

    const cannotRotateVerified = await request(app)
      .post('/api/admin/domain-verification/rotate')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(cannotRotateVerified.status).toBe(409);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const allowedCheck = await request(app)
        .post('/api/admin/domain-verification/verify')
        .set('Host', host)
        .set('Authorization', `Bearer ${brokerToken}`);
      expect(allowedCheck.status).toBe(200);
    }
    const blockedCheck = await request(app)
      .post('/api/admin/domain-verification/verify')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`);
    expect(blockedCheck.status).toBe(429);
  });
});
