import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

const paths = vi.hoisted(() => ({ root: '' }));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  paths.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'property-review-read-'));
  const dataDir = pathModule.join(paths.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

const { app } = await import('../../server');
const { addProperty, createTenantWithBroker, createUser, flushStoreSync, initStore } =
  await import('../../server/store');
const { hashPassword } = await import('../../server/security');

const password = 'PropertyReviewReadTest123!';
const hostA = 'property-review-a.localhost';
const hostB = 'property-review-b.localhost';
let tenantA = '';
let propertyA = '';
let emptyPropertyA = '';
let brokerAToken = '';
let brokerBToken = '';
let ownerAdvisorToken = '';
let otherAdvisorToken = '';

function testProperty(id: string, tenantId: string, ownerId: string): Property {
  return {
    id,
    tenantId,
    ownerId,
    codigo: id,
    titulo: 'Propiedad para historial',
    operacion: 'Venta',
    tipoInmueble: 'Apartamento',
    ciudad: 'Caracas',
    urbanizacion: 'Prueba',
    precioUsd: 100000,
    habitaciones: 2,
    banos: 1,
    puestosEstacionamiento: 1,
    metrosCuadrados: 80,
    imagenUrl: '',
    estadoPublicacion: 'pendiente_revision',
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
  };
}

async function login(host: string, email: string): Promise<string> {
  const response = await request(app).post('/api/auth/login').set('Host', host).send({
    email,
    password,
  });
  expect(response.status).toBe(200);
  return response.body.token;
}

beforeAll(async () => {
  await initStore();
  const brokerPasswordHash = await hashPassword(password);
  const makeTenant = (slug: string) => createTenantWithBroker({
    slug,
    brandName: slug,
    tagline: 'Property review read tests',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: `Broker ${slug}`,
    brokerEmail: `broker@${slug}.example.test`,
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash,
    seedStarterProperty: false,
  });
  const a = await makeTenant('property-review-a');
  const b = await makeTenant('property-review-b');
  tenantA = a.tenant.id;
  const owner = await createUser({
    tenantId: tenantA,
    name: 'Asesor Propietario Reviews',
    email: 'owner.reviews@example.test',
    role: 'asesor',
    phone: '',
    city: 'Caracas',
    passwordHash: await hashPassword(password),
  });
  const other = await createUser({
    tenantId: tenantA,
    name: 'Asesor No Propietario Reviews',
    email: 'other.reviews@example.test',
    role: 'asesor',
    phone: '',
    city: 'Caracas',
    passwordHash: await hashPassword(password),
  });

  propertyA = 'property-review-read-a';
  emptyPropertyA = 'property-review-read-empty';
  await addProperty(testProperty(propertyA, tenantA, owner.id));
  await addProperty(testProperty(emptyPropertyA, tenantA, owner.id));

  brokerAToken = await login(hostA, a.broker.email);
  brokerBToken = await login(hostB, b.broker.email);
  ownerAdvisorToken = await login(hostA, owner.email);
  otherAdvisorToken = await login(hostA, other.email);

  const approved = await request(app)
    .post(`/api/properties/${propertyA}/audit`)
    .set('Host', hostA)
    .set('Authorization', `Bearer ${brokerAToken}`)
    .send({ estadoAuditoria: 'aprobada', observaciones: 'Primera revisión.' });
  expect(approved.status).toBe(200);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const observations = await request(app)
    .post(`/api/properties/${propertyA}/audit`)
    .set('Host', hostA)
    .set('Authorization', `Bearer ${brokerAToken}`)
    .send({ estadoAuditoria: 'observaciones', observaciones: 'Segunda revisión.' });
  expect(observations.status).toBe(200);
});

afterAll(() => {
  flushStoreSync();
  if (paths.root) fs.rmSync(paths.root, { recursive: true, force: true });
});

describe('GET /api/properties/:id/reviews', () => {
  it('allows a tenant Broker and the owner Asesor, denies other roles/owners, and scopes tenant and missing data', async () => {
    const broker = await request(app)
      .get(`/api/properties/${propertyA}/reviews`)
      .set('Host', hostA)
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(broker.status).toBe(200);
    expect(broker.body.reviews).toHaveLength(2);
    expect(broker.body.reviews[0].createdAt >= broker.body.reviews[1].createdAt).toBe(true);
    expect(broker.body.reviews.map((review: { decision: string }) => review.decision)).toEqual([
      'observaciones',
      'aprobada',
    ]);
    for (const review of broker.body.reviews) {
      expect(review).toEqual(expect.objectContaining({
        id: expect.any(String),
        decision: expect.any(String),
        notes: expect.any(String),
        reviewerId: expect.any(String),
        reviewerName: expect.any(String),
        createdAt: expect.any(String),
      }));
    }

    const owner = await request(app)
      .get(`/api/properties/${propertyA}/reviews`)
      .set('Host', hostA)
      .set('Authorization', `Bearer ${ownerAdvisorToken}`);
    expect(owner.status).toBe(200);
    expect(owner.body.reviews).toEqual(broker.body.reviews);

    const otherAdvisor = await request(app)
      .get(`/api/properties/${propertyA}/reviews`)
      .set('Host', hostA)
      .set('Authorization', `Bearer ${otherAdvisorToken}`);
    expect(otherAdvisor.status).toBe(403);

    const otherTenantBroker = await request(app)
      .get(`/api/properties/${propertyA}/reviews`)
      .set('Host', hostB)
      .set('Authorization', `Bearer ${brokerBToken}`);
    expect(otherTenantBroker.status).toBe(404);

    const anonymous = await request(app).get(`/api/properties/${propertyA}/reviews`).set('Host', hostA);
    expect(anonymous.status).toBe(401);

    const empty = await request(app)
      .get(`/api/properties/${emptyPropertyA}/reviews`)
      .set('Host', hostA)
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(empty.status).toBe(200);
    expect(empty.body.reviews).toEqual([]);

    const missing = await request(app)
      .get('/api/properties/property-review-does-not-exist/reviews')
      .set('Host', hostA)
      .set('Authorization', `Bearer ${brokerAToken}`);
    expect(missing.status).toBe(404);
  });
});
