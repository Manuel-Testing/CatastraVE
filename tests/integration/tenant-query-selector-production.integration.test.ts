import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

process.env.NODE_ENV = 'production';
process.env.SESSION_SECRET = 'production-test-session-secret-at-least-32-characters';
process.env.BROKER_ADMIN_PASSCODE = 'production-test-passcode-long';
process.env.DEPLOYMENT_MODE = 'dedicated';
process.env.TENANT_BASE_DOMAIN = 'selector-test.invalid';
process.env.ALLOW_TENANT_QUERY_SELECTOR = 'true';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';

const paths = vi.hoisted(() => ({ root: '' }));
vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  paths.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'tenant-query-production-'));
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
const { serverEnv } = await import('../../server/env');
const { addProperty, createTenantWithBroker, flushStoreSync, initStore } =
  await import('../../server/store');
const { hashPassword } = await import('../../server/security');

function publishedProperty(id: string, tenantId: string, ownerId: string): Property {
  return {
    id,
    tenantId,
    ownerId,
    codigo: id,
    titulo: id,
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
    estadoPublicacion: 'publicada',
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
      propietarioNombre: 'Prueba',
      propietarioTelefono: '',
      canales: [],
    },
  };
}

let tenantA = '';
let tenantB = '';
let hostA = '';
let hostB = '';
let emailB = '';

beforeAll(async () => {
  expect(serverEnv.isProduction).toBe(true);
  expect(serverEnv.allowTenantQuerySelector).toBe(false);
  await initStore();
  const makeTenant = async (slug: string) => createTenantWithBroker({
    slug,
    brandName: slug,
    tagline: 'Tenant selector production test',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: `Broker ${slug}`,
    brokerEmail: `${slug}@example.test`,
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash: await hashPassword('ProductionSelectorTest123!'),
    seedStarterProperty: false,
  });
  const a = await makeTenant('selector-a');
  const b = await makeTenant('selector-b');
  tenantA = a.tenant.id;
  tenantB = b.tenant.id;
  emailB = b.broker.email;
  hostA = 'selector-a.selector-test.invalid';
  hostB = 'selector-b.selector-test.invalid';
  await addProperty(publishedProperty('property-a-selector', tenantA, a.broker.id));
  await addProperty(publishedProperty('property-b-selector', tenantB, b.broker.id));
});

afterAll(() => {
  flushStoreSync();
  if (paths.root) fs.rmSync(paths.root, { recursive: true, force: true });
});

describe('tenant selector nunca sustituye al host en producción', () => {
  it('ignora ALLOW_TENANT_QUERY_SELECTOR=true y no entrega el catálogo de B en el host de A', async () => {
    const bootstrap = await request(app)
      .get('/api/bootstrap?tenant=selector-b')
      .set('Host', hostA);
    expect(bootstrap.status).toBe(200);
    expect(bootstrap.body.tenant.id).toBe(tenantA);
    expect(bootstrap.body.properties.map((property: Property) => property.id))
      .toEqual(['property-a-selector']);

    const catalog = await request(app)
      .get('/api/properties?tenant=selector-b')
      .set('Host', hostA);
    expect(catalog.status).toBe(200);
    expect(catalog.body.properties.map((property: Property) => property.id))
      .toEqual(['property-a-selector']);
  });

  it('rechaza sesión de B en host A aunque el query también seleccione B', async () => {
    const login = await request(app).post('/api/auth/login').set('Host', hostB).send({
      email: emailB,
      password: 'ProductionSelectorTest123!',
    });
    expect(login.status).toBe(200);

    const response = await request(app)
      .get('/api/admin/overview?tenant=selector-b')
      .set('Host', hostA)
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(response.status).toBe(403);
  });
});
