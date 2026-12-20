import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ root: '', failImageUpload: false }));

vi.mock('../../server/config', async () => {
  const actual = await vi.importActual<typeof import('../../server/config')>(
    '../../server/config'
  );
  const fsModule = await import('node:fs');
  const pathModule = await import('node:path');
  const tempRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(tempRoot, { recursive: true });
  fixture.root = fsModule.mkdtempSync(pathModule.join(tempRoot, 'media-failure-'));
  const dataDir = pathModule.join(fixture.root, '.data');
  return {
    ...actual,
    DATA_DIR: dataDir,
    STORE_PATH: pathModule.join(dataDir, 'store.json'),
    UPLOADS_DIR: pathModule.join(dataDir, 'uploads'),
    VAULT_DIR: pathModule.join(dataDir, 'vault'),
  };
});

vi.mock('../../server/media', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../server/media')>();
  return {
    ...actual,
    persistImageAssetAsync: vi.fn(async (imageUrl: string, fallbackUrl: string) => {
      if (fixture.failImageUpload && imageUrl.startsWith('data:image/')) {
        throw Object.assign(new Error('simulated storage outage'), {
          code: 'MEDIA_STORAGE_UNAVAILABLE',
          status: 503,
        });
      }
      return actual.persistImageAssetAsync(imageUrl, fallbackUrl);
    }),
  };
});

const { app } = await import('../../server');
const { createTenantWithBroker, flushStoreSync, getAllProperties, initStore } =
  await import('../../server/store');
const { hashPassword } = await import('../../server/security');

let tenantId = '';
let brokerToken = '';
const host = 'media-failure.localhost';

beforeAll(async () => {
  await initStore();
  const password = 'MediaFailureBroker123!';
  const { tenant, broker } = await createTenantWithBroker({
    slug: 'media-failure',
    brandName: 'Agencia fallo de media',
    tagline: 'Prueba de error de Storage',
    commercialMode: 'marca_blanca',
    contactWhatsapp: '',
    brokerName: 'Broker de prueba',
    brokerEmail: 'broker.media-failure@example.test',
    brokerPhone: '',
    brokerCity: 'Caracas',
    brokerPasswordHash: await hashPassword(password),
    seedStarterProperty: false,
  });
  tenantId = tenant.id;
  const login = await request(app).post('/api/auth/login').set('Host', host).send({
    email: broker.email,
    password,
  });
  expect(login.status).toBe(200);
  brokerToken = login.body.token;
});

afterAll(() => {
  fixture.failImageUpload = false;
  flushStoreSync();
  if (fixture.root) fs.rmSync(fixture.root, { recursive: true, force: true });
});

describe('fallo al persistir imagen', () => {
  it('devuelve error visible y no crea la propiedad con una imagen de respaldo', async () => {
    fixture.failImageUpload = true;
    const response = await request(app)
      .post('/api/properties')
      .set('Host', host)
      .set('Authorization', `Bearer ${brokerToken}`)
      .send({
        titulo: 'Propiedad no persistida',
        urbanizacion: 'Sector de prueba',
        descripcion: 'La subida de imagen simula una falla de Storage.',
        operacion: 'Venta',
        tipoInmueble: 'Apartamento',
        ciudad: 'Caracas',
        precioUsd: 100000,
        imagenUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      });

    fixture.failImageUpload = false;
    expect(response.status).toBe(503);
    expect(response.body.error).toContain('No se pudo guardar la imagen');
    expect(response.body).not.toHaveProperty('property');
    expect(getAllProperties(tenantId)).toHaveLength(0);
  });
});
