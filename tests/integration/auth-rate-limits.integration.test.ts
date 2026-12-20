import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ root: '' }));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  fixture.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'auth-rate-limit-'));
  const dataDir = pathModule.join(fixture.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const { app } = await import('../../server');
const { flushStoreSync, initStore } = await import('../../server/store');
const host = 'catastrave.localhost';

beforeAll(async () => {
  await initStore();
});

afterAll(() => {
  flushStoreSync();
  if (fixture.root) fs.rmSync(fixture.root, { recursive: true, force: true });
});

describe('rate limits de rutas HTTP', () => {
  it('comparte el límite de credenciales entre login, recuperación y claim inicial', async () => {
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const login = await request(app)
        .post('/api/auth/login')
        .set('Host', host)
        .send({});
      expect(login.status).toBe(400);
    }

    const recovery = await request(app)
      .post('/api/auth/reset-password-with-code')
      .set('Host', host)
      .send({ email: 'invalido', recoveryCode: 'incorrecto' });
    expect(recovery.status).toBe(400);

    const blockedClaim = await request(app)
      .post('/api/auth/claim-broker')
      .set('Host', host)
      .send({});
    expect(blockedClaim.status).toBe(429);
    expect(blockedClaim.body.error).toMatch(/muchas|intentos|minutos/i);
  });

  it('comparte el límite SSO entre inicio y canje aunque SSO esté deshabilitado', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const start = await request(app)
        .post('/api/auth/sso/start')
        .set('Host', host)
        .send({});
      expect(start.status).toBe(503);
      const consume = await request(app)
        .post('/api/auth/sso/consume')
        .set('Host', host)
        .send({});
      expect(consume.status).toBe(503);
    }

    const blocked = await request(app)
      .post('/api/auth/sso/start')
      .set('Host', host)
      .send({});
    expect(blocked.status).toBe(429);
  });

  it('aplica el límite independiente de registro de agencias al endpoint real', async () => {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await request(app)
        .post('/api/auth/register-tenant')
        .set('Host', host)
        .send({});
      expect(response.status).toBe(403);
    }

    const blocked = await request(app)
      .post('/api/auth/register-tenant')
      .set('Host', host)
      .send({});
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/muchas|intentos|minutos/i);
  });
});
