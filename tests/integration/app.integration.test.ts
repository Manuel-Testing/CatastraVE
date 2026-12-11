import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const testPaths = vi.hoisted(() => ({
  root: '',
  dataDir: '',
  storePath: '',
  uploadsDir: '',
  vaultDir: '',
}));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const osModule = await import('node:os');
  const pathModule = await import('node:path');
  const root = fsModule.mkdtempSync(
    pathModule.join(osModule.tmpdir(), 'catastrave-integration-')
  );
  const dataDir = pathModule.join(root, '.data');

  testPaths.root = root;
  testPaths.dataDir = dataDir;
  testPaths.storePath = pathModule.join(dataDir, 'store.json');
  testPaths.uploadsDir = pathModule.join(dataDir, 'uploads');
  testPaths.vaultDir = pathModule.join(dataDir, 'vault');

  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: testPaths.storePath,
    UPLOADS_DIR: testPaths.uploadsDir,
    VAULT_DIR: testPaths.vaultDir,
  };
});

const { app } = await import('../../server');
const { createTenantWithBroker, flushStoreSync, initStore } = await import(
  '../../server/store'
);
const { hashPassword } = await import('../../server/security');

const broker = {
  name: 'Broker Integración',
  email: 'broker.integration@example.com',
  phone: '584120000001',
  city: 'Caracas' as const,
  password: 'BrokerPassword123!',
};

const advisor = {
  name: 'Asesor Integración',
  email: 'advisor.integration@example.com',
  phone: '584120000002',
  city: 'Caracas' as const,
  password: 'AdvisorPassword123!',
};

let brokerToken = '';
let advisorToken = '';
let propertyId = '';

function bearer(token: string): [string, string] {
  return ['Authorization', `Bearer ${token}`];
}

beforeAll(async () => {
  await initStore();
});

afterAll(() => {
  flushStoreSync();
  if (testPaths.root) {
    fs.rmSync(testPaths.root, { recursive: true, force: true });
  }
});

describe('health and readiness', () => {
  it('reports liveness and durable-storage readiness', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toMatchObject({ ok: true, status: 'ok' });
    expect(health.body.storage.mode).toBe('local');

    const ready = await request(app).get('/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.body).toMatchObject({ ok: true, status: 'ready' });
  });
});

describe('broker claim and advisor onboarding', () => {
  it('claims the broker once and rejects a duplicate claim', async () => {
    const claim = await request(app).post('/api/auth/claim-broker').send(broker);
    expect(claim.status).toBe(201);
    expect(claim.body.user).toMatchObject({
      email: broker.email,
      role: 'broker',
    });
    expect(claim.body.token).toEqual(expect.any(String));
    brokerToken = claim.body.token;

    const duplicate = await request(app).post('/api/auth/claim-broker').send({
      ...broker,
      email: 'another.broker@example.com',
    });
    expect(duplicate.status).toBe(409);
  });

  it('blocks an advisor until the temporary password is changed', async () => {
    const created = await request(app)
      .post('/api/admin/advisors')
      .set(...bearer(brokerToken))
      .send(advisor);
    expect(created.status).toBe(201);
    expect(created.body.advisor).toMatchObject({
      email: advisor.email,
      role: 'asesor',
      mustChangePassword: true,
    });
    expect(created.body.advisor).not.toHaveProperty('passwordHash');

    const login = await request(app).post('/api/auth/login').send({
      email: advisor.email,
      password: advisor.password,
    });
    expect(login.status).toBe(200);
    advisorToken = login.body.token;

    const blocked = await request(app)
      .post('/api/properties')
      .set(...bearer(advisorToken))
      .send({ titulo: 'No debe crearse' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const profile = await request(app)
      .get('/api/auth/me')
      .set(...bearer(advisorToken));
    expect(profile.status).toBe(200);
    expect(profile.body.user.mustChangePassword).toBe(true);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set(...bearer(advisorToken))
      .send({
        currentPassword: advisor.password,
        newPassword: 'AdvisorPersonalPassword456!',
      });
    expect(changed.status).toBe(200);
    expect(changed.body.user.mustChangePassword).toBe(false);
    advisorToken = changed.body.token;

    const oldSession = await request(app)
      .get('/api/auth/me')
      .set(
        'Authorization',
        `Bearer ${login.body.token}`
      );
    expect(oldSession.status).toBe(401);
  });
});

describe('property creation, review and publication', () => {
  it('uses strict booleans, requires review and publishes after a valid audit', async () => {
    const created = await request(app)
      .post('/api/properties')
      .set(...bearer(advisorToken))
      .send({
        titulo: 'Apartamento de integración',
        urbanizacion: 'Urbanización Prueba',
        descripcion: 'Inmueble creado por la suite de integración.',
        operacion: 'Venta',
        tipoInmueble: 'Apartamento',
        ciudad: 'Caracas',
        precioUsd: 125000,
        habitaciones: 3,
        banos: 2,
        metrosCuadrados: 120,
        imagenUrl:
          '/src/assets/images/prop_caracas_altamira_1795565726784.jpg',
        fichaCatastralOk: 'true',
        solvenciaMunicipalOk: 'true',
        registroPublicoOk: 'true',
        servicios: {
          plantaElectrica: 'true',
          pozoAgua: false,
          fibraOptica: true,
          vigilancia247: false,
        },
        captacionControl: {
          exclusividad: 'Exclusiva',
          porcentajeComision: 5,
          propietarioNombre: 'Propietario Confidencial Integración',
          propietarioTelefono: '584199999999',
        },
      });

    expect(created.status).toBe(201);
    expect(created.body.property).toMatchObject({
      estadoPublicacion: 'pendiente_revision',
      documentosVerificados: false,
    });
    expect(created.body.property.servicios).toEqual({
      plantaElectrica: false,
      pozoAgua: false,
      fibraOptica: true,
      vigilancia247: false,
    });
    propertyId = created.body.property.id;

    const beforeReview = await request(app).get('/api/properties');
    expect(beforeReview.status).toBe(200);
    expect(
      beforeReview.body.properties.some(
        (property: { id: string }) => property.id === propertyId
      )
    ).toBe(false);

    const invalidAudit = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({ estadoAuditoria: 'aprobado-por-error' });
    expect(invalidAudit.status).toBe(400);

    const sealWithoutEvidence = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({
        estadoAuditoria: 'aprobada',
        estadoPublicacion: 'publicada',
        documentosVerificados: true,
      });
    expect(sealWithoutEvidence.status).toBe(400);

    const vaultUpload = await request(app)
      .post(`/api/properties/${propertyId}/vault`)
      .set(...bearer(advisorToken))
      .send({
        tipo: 'ficha_catastral',
        nombreArchivo: 'ficha-catastral-integracion.pdf',
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0Y=',
      });
    expect(vaultUpload.status).toBe(201);
    expect(vaultUpload.body.property.recaudosPrivados).toHaveLength(1);

    const audit = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({
        estadoAuditoria: 'aprobada',
        observaciones: 'Auditoría válida para la prueba de integración.',
        estadoPublicacion: 'publicada',
        documentosVerificados: true,
      });
    expect(audit.status).toBe(200);
    expect(audit.body.property.estadoPublicacion).toBe('publicada');

    const publicCatalog = await request(app).get('/api/properties');
    const published = publicCatalog.body.properties.find(
      (property: { id: string }) => property.id === propertyId
    );
    expect(published).toBeDefined();
    expect(published).not.toHaveProperty('ownerId');
    expect(published).not.toHaveProperty('captacionControl');
    expect(published).not.toHaveProperty('auditoriaBroker');
    expect(published).not.toHaveProperty('recaudosPrivados');
    expect(JSON.stringify(published)).not.toContain(
      'Propietario Confidencial Integración'
    );
    expect(JSON.stringify(published)).not.toContain('584199999999');
  });
});

describe('tenant isolation', () => {
  it('prevents a broker from reading or modifying another tenant property', async () => {
    const { tenant, broker: secondBroker } = await createTenantWithBroker({
      slug: 'segunda-oficina',
      brandName: 'Segunda Oficina',
      tagline: 'Tenant aislado',
      commercialMode: 'marca_blanca',
      contactWhatsapp: '584130000000',
      brokerName: 'Broker Segundo',
      brokerEmail: 'broker.second@example.com',
      brokerPhone: '584130000000',
      brokerCity: 'Valencia',
      brokerPasswordHash: hashPassword('SecondBrokerPassword123!'),
      seedStarterProperty: false,
    });

    const login = await request(app).post('/api/auth/login').send({
      email: secondBroker.email,
      password: 'SecondBrokerPassword123!',
    });
    expect(login.status).toBe(200);

    const crossTenantRead = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(login.body.token))
      .send({ estadoAuditoria: 'aprobada' });
    expect(crossTenantRead.status).toBe(403);

    const crossTenantWrite = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(login.body.token))
      .send({ titulo: 'Intrusión entre tenants' });
    expect(crossTenantWrite.status).toBe(403);

    const isolatedCatalog = await request(app).get(
      `/api/properties?oficina=${tenant.slug}`
    );
    expect(isolatedCatalog.status).toBe(200);
    expect(
      isolatedCatalog.body.properties.some(
        (property: { id: string }) => property.id === propertyId
      )
    ).toBe(false);
  });
});
