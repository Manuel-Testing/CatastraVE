import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

const paths = vi.hoisted(() => ({ root: '', uploads: '', vault: '' }));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempDir = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempDir, { recursive: true });
  paths.root = fsModule.mkdtempSync(pathModule.join(tempDir, 'isolation-review-'));
  const dataDir = pathModule.join(paths.root, '.data');
  paths.uploads = pathModule.join(dataDir, 'uploads');
  paths.vault = pathModule.join(dataDir, 'vault');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: paths.uploads,
    VAULT_DIR: paths.vault,
  };
});

process.env.NODE_ENV = 'development';
process.env.ALLOW_TENANT_QUERY_SELECTOR = 'true';
process.env.SESSION_SECRET = 'development-test-session-secret-at-least-32-characters';

const { app } = await import('../../server');
const { serverEnv } = await import('../../server/env');
const {
  addProperty,
  createTenantWithBroker,
  createUser,
  flushStoreSync,
  initStore,
  markTenantCustomDomainVerified,
  resolveTenantForRequest,
  updateBrandConfig,
} = await import('../../server/store');
const { hashPassword } = await import('../../server/security');

const hostA = 'diagnostico-a.localhost';
const hostB = 'diagnostico-b.localhost';
const publicImage = '44444444-4444-4444-8444-444444444444.jpg';
const pendingImage = '11111111-1111-4111-8111-111111111111.jpg';
const pausedImage = '22222222-2222-4222-8222-222222222222.jpg';
const vaultFile = '33333333-3333-4333-8333-333333333333.pdf';
let tenantA = '';
let tenantB = '';
let cookieA = '';
let tokenB = '';
let ownerAdvisorTokenB = '';
let otherAdvisorTokenB = '';

function property(
  id: string,
  tenantId: string,
  ownerId: string,
  status: 'publicada' | 'pausada' | 'pendiente_revision',
  image: string
): Property {
  return {
    id,
    tenantId,
    ownerId,
    codigo: id,
    titulo: `Inmueble ${id}`,
    operacion: 'Venta',
    tipoInmueble: 'Apartamento',
    ciudad: 'Caracas',
    urbanizacion: 'Prueba',
    precioUsd: 100000,
    habitaciones: 2,
    banos: 1,
    puestosEstacionamiento: 1,
    metrosCuadrados: 80,
    imagenUrl: `/api/media/${image}`,
    estadoPublicacion: status,
    documentosVerificados: false,
    servicios: {
      plantaElectrica: false,
      pozoAgua: false,
      fibraOptica: false,
      vigilancia247: false,
    },
    estadoLegal: {
      fichaCatastral: '',
      solvenciaMunicipal: '',
      registroPublico: '',
      condominioSolvente: false,
      fechaAuditoria: '',
    },
    descripcion: '',
    asesorNombre: '',
    asesorTelefono: '',
    captacionControl: {
      exclusividad: 'Exclusiva',
      porcentajeComision: 5,
      fechaCaptacion: '2026-12-17',
      propietarioNombre: 'Dato privado de prueba',
      propietarioTelefono: '584120000000',
      canales: [],
    },
    recaudosPrivados: [{
      id: 'documento-b',
      tipo: 'otro',
      nombreArchivo: 'prueba.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 9,
      storageKey: vaultFile,
      uploadedAt: '2026-12-17T00:00:00.000Z',
      uploadedBy: 'Prueba',
    }],
  };
}

beforeAll(async () => {
  expect(serverEnv.nodeEnv).toBe('development');
  expect(serverEnv.allowTenantQuerySelector).toBe(true);
  await initStore();
  const password = 'DiagnosticoPassword123!';
  const passwordHash = await hashPassword(password);
  const makeTenant = (slug: string, email: string) => createTenantWithBroker({
    slug,
    brandName: slug,
    tagline: 'Pruebas aisladas',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: slug,
    brokerEmail: email,
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash: passwordHash,
    seedStarterProperty: false,
  });
  const a = await makeTenant('diagnostico-a', 'diagnostico-a@example.com');
  const b = await makeTenant('diagnostico-b', 'diagnostico-b@example.com');
  tenantA = a.tenant.id;
  tenantB = b.tenant.id;
  const ownerAdvisor = await createUser({
    tenantId: tenantB,
    name: 'Asesor propietario B',
    email: 'owner-b@diagnostico.test',
    role: 'asesor',
    phone: '',
    city: 'Caracas',
    passwordHash: await hashPassword('OwnerAdvisorPassword123!'),
  });
  const otherAdvisor = await createUser({
    tenantId: tenantB,
    name: 'Asesor ajeno B',
    email: 'other-b@diagnostico.test',
    role: 'asesor',
    phone: '',
    city: 'Caracas',
    passwordHash: await hashPassword('OtherAdvisorPassword123!'),
  });

  fs.mkdirSync(paths.uploads, { recursive: true });
  fs.mkdirSync(paths.vault, { recursive: true });
  fs.writeFileSync(path.join(paths.uploads, publicImage), 'imagen publica de prueba');
  fs.writeFileSync(path.join(paths.uploads, pendingImage), 'imagen pendiente de prueba');
  fs.writeFileSync(path.join(paths.uploads, pausedImage), 'imagen pausada de prueba');
  fs.writeFileSync(path.join(paths.vault, vaultFile), '%PDF-test');
  await addProperty(property('publicada-a', tenantA, a.broker.id, 'publicada', publicImage));
  await addProperty(property('pendiente-b', tenantB, ownerAdvisor.id, 'pendiente_revision', pendingImage));
  await addProperty(property('pausada-b', tenantB, b.broker.id, 'pausada', pausedImage));

  const login = await request(app).post('/api/auth/login').set('Host', hostA).send({
    email: a.broker.email,
    password,
  });
  expect(login.status).toBe(200);
  const headers = login.headers['set-cookie'];
  const cookies = Array.isArray(headers) ? headers : [headers];
  const session = cookies.find((value) => typeof value === 'string' && value.startsWith('catastrave_session='));
  expect(session).toBeDefined();
  cookieA = String(session).split(';')[0];

  const loginB = await request(app).post('/api/auth/login').set('Host', hostB).send({
    email: b.broker.email,
    password,
  });
  expect(loginB.status).toBe(200);
  tokenB = loginB.body.token;

  const ownerLogin = await request(app).post('/api/auth/login').set('Host', hostB).send({
    email: ownerAdvisor.email,
    password: 'OwnerAdvisorPassword123!',
  });
  expect(ownerLogin.status).toBe(200);
  ownerAdvisorTokenB = ownerLogin.body.token;

  const otherLogin = await request(app).post('/api/auth/login').set('Host', hostB).send({
    email: otherAdvisor.email,
    password: 'OtherAdvisorPassword123!',
  });
  expect(otherLogin.status).toBe(200);
  otherAdvisorTokenB = otherLogin.body.token;
});

afterAll(() => {
  flushStoreSync();
  if (paths.root) fs.rmSync(paths.root, { recursive: true, force: true });
});

describe('aislamiento: protecciones existentes', () => {
  it('limita el catálogo al tenant resuelto y omite datos privados', async () => {
    const response = await request(app).get('/api/properties').set('Host', hostA);
    expect(response.status).toBe(200);
    expect(response.body.properties).toHaveLength(1);
    expect(response.body.properties[0].id).toBe('publicada-a');
    expect(response.body.properties[0]).not.toHaveProperty('captacionControl');
    expect(response.body.properties[0]).not.toHaveProperty('recaudosPrivados');
    expect(response.body.properties[0]).not.toHaveProperty('ownerId');
    expect(JSON.stringify(response.body)).not.toContain('Dato privado de prueba');
    expect(JSON.stringify(response.body)).not.toContain('584120000000');

    const bootstrap = await request(app).get('/api/bootstrap').set('Host', hostA);
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.body.properties).toHaveLength(1);
    expect(bootstrap.body.properties[0]).not.toHaveProperty('captacionControl');
    expect(bootstrap.body.properties[0]).not.toHaveProperty('recaudosPrivados');
    expect(bootstrap.body.properties[0]).not.toHaveProperty('ownerId');
    expect(JSON.stringify(bootstrap.body)).not.toContain('Dato privado de prueba');
    expect(JSON.stringify(bootstrap.body)).not.toContain('584120000000');
  });

  it('rechaza acceso cruzado a propiedades y bóveda en ambas direcciones', async () => {
    const patchBFromA = await request(app).patch('/api/properties/pendiente-b')
      .set('Host', hostA).set('Cookie', cookieA)
      .set('X-Requested-With', 'XMLHttpRequest').send({ titulo: 'Cambio indebido' });
    expect(patchBFromA.status).toBe(403);
    const vaultBFromA = await request(app).get('/api/properties/pendiente-b/vault/documento-b')
      .set('Host', hostA).set('Cookie', cookieA);
    expect(vaultBFromA.status).toBe(403);

    const patchAFromB = await request(app).patch('/api/properties/publicada-a')
      .set('Host', hostB).set('Authorization', `Bearer ${tokenB}`)
      .set('X-Requested-With', 'XMLHttpRequest').send({ titulo: 'Cambio indebido' });
    expect(patchAFromB.status).toBe(403);
    const vaultAFromB = await request(app).get('/api/properties/publicada-a/vault/documento-b')
      .set('Host', hostB).set('Authorization', `Bearer ${tokenB}`);
    expect(vaultAFromB.status).toBe(403);
  });
});

// Comprobaciones automatizadas locales. No sustituyen validación en despliegue/Supabase.
describe('aislamiento: controles de host, sesión y media verificados localmente', () => {
  it('rechaza hosts no mapeados en endpoints de agencia', async () => {
    const response = await request(app).get('/api/bootstrap').set('Host', 'desconocido.localhost');
    expect(response.status).toBe(421);
  });

  it('solo permite selector por query cuando el modo de pruebas/migración está habilitado', async () => {
    const selected = await request(app).get('/api/bootstrap?oficina=diagnostico-b').set('Host', hostA);
    expect(selected.status).toBe(200);
    expect(selected.body.tenant.id).toBe(tenantB);
    const crossTenantSession = await request(app)
      .get('/api/admin/overview?oficina=diagnostico-b')
      .set('Host', hostA)
      .set('Cookie', cookieA);
    expect(crossTenantSession.status).toBe(403);
    expect(resolveTenantForRequest('diagnostico-b', hostA, false)?.id).toBe(tenantA);
    expect(resolveTenantForRequest(undefined, 'diagnostico-b.dominio-ajeno.test', false, 'catastrave.com')).toBeNull();
    expect(resolveTenantForRequest(undefined, 'diagnostico-b.catastrave.com', false, 'catastrave.com')?.id).toBe(tenantB);
  });

  it('rechaza selector distinto al host verificado y conserva las excepciones localhost/dev', async () => {
    const verifiedDomainA = 'agency-a.selector-check.test';
    await updateBrandConfig({ customDomain: verifiedDomainA }, tenantA, 'f'.repeat(64));
    expect(await markTenantCustomDomainVerified(tenantA, verifiedDomainA, 'f'.repeat(64))).toBe(true);

    const crossTenantBootstrap = await request(app)
      .get('/api/bootstrap?tenant=diagnostico-b')
      .set('Host', verifiedDomainA);
    expect(crossTenantBootstrap.status).toBe(403);

    const authenticatedBOnHostA = await request(app)
      .get('/api/admin/overview?tenant=diagnostico-b')
      .set('Host', verifiedDomainA)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(authenticatedBOnHostA.status).toBe(403);

    const devHostSelection = await request(app)
      .get('/api/bootstrap?tenant=diagnostico-b')
      .set('Host', hostA);
    expect(devHostSelection.status).toBe(200);
    expect(devHostSelection.body.tenant.id).toBe(tenantB);

    // With the selector disabled, query input is ignored and host resolution wins.
    expect(resolveTenantForRequest('diagnostico-b', verifiedDomainA, false)?.id).toBe(tenantA);
  });

  it('ignora X-Forwarded-Host en bootstrap y catálogo sin proxy confiable', async () => {
    const bootstrap = await request(app).get('/api/bootstrap')
      .set('Host', hostA).set('X-Forwarded-Host', hostB);
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.body.tenant.id).toBe(tenantA);

    const catalog = await request(app).get('/api/properties')
      .set('Host', hostA).set('X-Forwarded-Host', hostB);
    expect(catalog.status).toBe(200);
    expect(catalog.body.properties.map((item: Property) => item.id)).toContain('publicada-a');
    expect(catalog.body.properties.map((item: Property) => item.id)).not.toContain('pendiente-b');
  });

  it('rechaza login y sesión de A en el host de B', async () => {
    const wrongHostLogin = await request(app).post('/api/auth/login').set('Host', hostB).send({
      email: 'diagnostico-a@example.com',
      password: 'DiagnosticoPassword123!',
    });
    expect(wrongHostLogin.status).toBe(401);

    const response = await request(app).get('/api/admin/overview')
      .set('Host', hostB).set('Cookie', cookieA);
    expect(response.status).toBe(403);
    expect(response.body.error).toContain('no pertenece a esta agencia');
  });

  it('protege imágenes pendientes/pausadas y permite al Broker de la agencia', async () => {
    const published = await request(app).get(`/api/media/${publicImage}`).set('Host', hostA);
    expect(published.status).toBe(200);
    expect(published.headers['cache-control']).toBe('private, no-store');

    for (const image of [pendingImage, pausedImage]) {
      const anonymous = await request(app).get(`/api/media/${image}`).set('Host', hostB);
      expect(anonymous.status).toBe(401);

      const authorized = await request(app).get(`/api/media/${image}`)
        .set('Host', hostB).set('Authorization', `Bearer ${tokenB}`);
      expect(authorized.status).toBe(200);
      expect(authorized.headers['cache-control']).toBe('private, no-store');

      const unrelatedAdvisorAccess = await request(app).get(`/api/media/${image}`)
        .set('Host', hostB)
        .set('Authorization', `Bearer ${otherAdvisorTokenB}`);
      expect(unrelatedAdvisorAccess.status).toBe(404);

      if (image === pendingImage) {
        const ownerAccess = await request(app).get(`/api/media/${image}`)
          .set('Host', hostB)
          .set('Authorization', `Bearer ${ownerAdvisorTokenB}`);
        expect(ownerAccess.status).toBe(200);

        const ownerVault = await request(app)
          .get('/api/properties/pendiente-b/vault/documento-b')
          .set('Host', hostB)
          .set('Authorization', `Bearer ${ownerAdvisorTokenB}`);
        expect(ownerVault.status).toBe(200);
        expect(ownerVault.headers['cache-control']).toContain('no-store');
        const unrelatedVault = await request(app)
          .get('/api/properties/pendiente-b/vault/documento-b')
          .set('Host', hostB)
          .set('Authorization', `Bearer ${otherAdvisorTokenB}`);
        expect(unrelatedVault.status).toBe(403);
        const unrelatedVaultDelete = await request(app)
          .delete('/api/properties/pendiente-b/vault/documento-b')
          .set('Host', hostB)
          .set('Authorization', `Bearer ${otherAdvisorTokenB}`);
        expect(unrelatedVaultDelete.status).toBe(403);
      }

      const crossTenant = await request(app).get(`/api/media/${image}`)
        .set('Host', hostB).set('Cookie', cookieA);
      expect(crossTenant.status).toBe(403);
    }
  });
});
