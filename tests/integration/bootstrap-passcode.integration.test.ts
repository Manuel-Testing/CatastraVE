import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testPaths = vi.hoisted(() => ({
  root: '',
}));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const temporaryRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(temporaryRoot, { recursive: true });
  const root = fsModule.mkdtempSync(
    pathModule.join(temporaryRoot, 'catastrave-bootstrap-')
  );
  const dataDir = pathModule.join(root, '.data');

  testPaths.root = root;

  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const bootstrapPasscode = 'Bootstrap-Passcode-Only-For-Tests-2026!';
process.env.BROKER_ADMIN_PASSCODE = bootstrapPasscode;

const { app } = await import('../../server');
const { flushStoreSync, initStore } = await import('../../server/store');

const brokerEmail = 'broker.bootstrap@example.com';

beforeAll(async () => {
  await initStore();
});

afterAll(() => {
  flushStoreSync();
  if (testPaths.root) {
    fs.rmSync(testPaths.root, { recursive: true, force: true });
  }
});

describe('production bootstrap passcode', () => {
  it('creates the Broker and forces a personal password change', async () => {
    const login = await request(app).post('/api/auth/login').send({
      email: brokerEmail,
      password: bootstrapPasscode,
    });

    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({
      email: brokerEmail,
      role: 'broker',
      mustChangePassword: true,
    });
    expect(login.body.user).not.toHaveProperty('passwordHash');

    const blocked = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({
        currentPassword: bootstrapPasscode,
        newPassword: 'BrokerPersonalPassword-2026!',
      });
    expect(changed.status).toBe(200);
    expect(changed.body.user.mustChangePassword).toBe(false);

    const personalLogin = await request(app).post('/api/auth/login').send({
      email: brokerEmail,
      password: 'BrokerPersonalPassword-2026!',
    });
    expect(personalLogin.status).toBe(200);
    expect(personalLogin.body.user.mustChangePassword).toBe(false);

    const recoveryLogin = await request(app).post('/api/auth/login').send({
      email: brokerEmail,
      password: bootstrapPasscode,
    });
    expect(recoveryLogin.status).toBe(200);
    expect(recoveryLogin.body.user.mustChangePassword).toBe(true);

    const blockedRecovery = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${recoveryLogin.body.token}`);
    expect(blockedRecovery.status).toBe(403);
    expect(blockedRecovery.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const oldPersonalSession = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${personalLogin.body.token}`);
    expect(oldPersonalSession.status).toBe(401);
  });
});
