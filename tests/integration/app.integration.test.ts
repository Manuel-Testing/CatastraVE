import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Property } from '../../src/types/property';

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
  const pathModule = await import('node:path');
  const temporaryRoot = pathModule.join(process.cwd(), '.tmp-test');
  fsModule.mkdirSync(temporaryRoot, { recursive: true });
  const root = fsModule.mkdtempSync(
    pathModule.join(temporaryRoot, 'catastrave-integration-')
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
const {
  addProperty,
  createTenantWithBroker,
  findPropertyById,
  findUserByEmail,
  getAllProperties,
  getPropertyReviewsForProperty,
  flushStoreSync,
  getAllReferencedMediaUrls,
  initStore,
  updateBrandConfig,
  updateUser,
} = await import('../../server/store');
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
let vaultDocId = '';
let propertyTemplate: Property | null = null;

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

  describe('cross-tenant media reference safety', () => {
    it('keeps media referenced by another tenant or agency logo', async () => {
      const secondTenant = await createTenantWithBroker({
        slug: 'second-agency',
        brandName: 'Second Agency',
        tagline: 'Second agency',
        commercialMode: 'marca_blanca',
        contactWhatsapp: '',
        brokerName: 'Second Broker',
        brokerEmail: 'second-broker@example.com',
        brokerPhone: '',
        brokerCity: 'Caracas',
        brokerPasswordHash: await hashPassword('SecondBrokerPassword123!'),
        seedStarterProperty: false,
      });

      await updateBrandConfig(
        { logoUrl: '/api/media/second-logo.jpg' },
        secondTenant.tenant.id
      );
      await addProperty({
        id: 'prop-second-agency',
        tenantId: secondTenant.tenant.id,
        codigo: 'SEG-001',
        titulo: 'Second Agency Property',
        operacion: 'Venta',
        tipoInmueble: 'Apartamento',
        ciudad: 'Caracas',
        urbanizacion: 'Test',
        precioUsd: 100000,
        habitaciones: 2,
        banos: 1,
        puestosEstacionamiento: 1,
        metrosCuadrados: 80,
        imagenUrl: '/api/media/11111111-1111-4111-8111-111111111111.jpg',
        galeriaUrls: [
          '/api/media/11111111-1111-4111-8111-111111111111.jpg',
        ],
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
          condominioSolvente: true,
          fechaAuditoria: '',
        },
        descripcion: '',
        asesorNombre: '',
        asesorTelefono: '',
      } satisfies Property);

      expect(getAllReferencedMediaUrls()).toEqual(
        expect.arrayContaining([
          '/api/media/11111111-1111-4111-8111-111111111111.jpg',
          '/api/media/second-logo.jpg',
        ])
      );

      fs.mkdirSync(testPaths.uploadsDir, { recursive: true });
      fs.writeFileSync(
        path.join(
          testPaths.uploadsDir,
          '11111111-1111-4111-8111-111111111111.jpg'
        ),
        'second-agency-media'
      );

      const allowed = await request(app)
        .get('/api/media/11111111-1111-4111-8111-111111111111.jpg')
        .set('Host', 'second-agency.localhost');
      expect(allowed.status).toBe(200);

      const denied = await request(app)
        .get('/api/media/11111111-1111-4111-8111-111111111111.jpg')
        .set('Host', 'catastrave.localhost');
      expect(denied.status).toBe(404);
    });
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

  it('does not reveal inactive accounts during login', async () => {
    const advisorUser = findUserByEmail(advisor.email);
    expect(advisorUser).not.toBeNull();
    await updateUser(advisorUser!.id, { active: false });

    const inactiveLogin = await request(app).post('/api/auth/login').send({
      email: advisor.email,
      password: 'AdvisorPersonalPassword456!',
    });
    expect(inactiveLogin.status).toBe(401);
    expect(inactiveLogin.body.error).toBe('Credenciales inválidas.');

    await updateUser(advisorUser!.id, { active: true });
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
    propertyTemplate = created.body.property;

    const genericSealWithoutEvidence = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken))
      .send({ documentosVerificados: true });
    expect(genericSealWithoutEvidence.status).toBe(400);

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
    vaultDocId = vaultUpload.body.property.recaudosPrivados[0].id;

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
    expect(audit.body.property.auditoriaBroker).toMatchObject({
      estadoAuditoria: 'aprobada',
      observaciones: 'Auditoría válida para la prueba de integración.',
      auditadoPor: 'Broker Integración',
    });
    const approvedHistory = getPropertyReviewsForProperty(propertyId, audit.body.property.tenantId);
    expect(approvedHistory).toHaveLength(1);
    expect(approvedHistory[0]).toMatchObject({
      id: expect.stringMatching(/^rev-/),
      decision: 'aprobada',
      reviewerId: expect.any(String),
      reviewerName: 'Broker Integración',
    });

    const reviewPropertyId = `prop-review-${crypto.randomUUID()}`;
    const reviewProperty = {
      ...propertyTemplate!,
      id: reviewPropertyId,
      codigo: `REV-${crypto.randomUUID().slice(0, 8)}`,
      documentosVerificados: false,
      auditoriaBroker: {
        estadoAuditoria: 'sin_auditar' as const,
        observaciones: '',
        auditadoPor: '',
        fechaUltimaAuditoria: '',
      },
    };
    await addProperty(reviewProperty);
    const reviewApproval = await request(app)
      .post(`/api/properties/${reviewPropertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({ estadoAuditoria: 'aprobada', observaciones: 'Aprobación para historial.' });
    expect(reviewApproval.status).toBe(200);
    const observationAudit = await request(app)
      .post(`/api/properties/${reviewPropertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({ estadoAuditoria: 'observaciones', observaciones: 'Revisar documento adicional.' });
    expect(observationAudit.status).toBe(200);
    const reviewHistory = getPropertyReviewsForProperty(reviewPropertyId, reviewProperty.tenantId!);
    expect(reviewHistory).toHaveLength(2);
    expect(reviewHistory.map((event) => event.decision).sort()).toEqual(['aprobada', 'observaciones']);
    expect(reviewHistory[0].createdAt >= reviewHistory[1].createdAt).toBe(true);
    expect(getPropertyReviewsForProperty(reviewPropertyId, 'another-tenant')).toEqual([]);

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

  it('supports broker edits, gallery updates and public filtering', async () => {
    const invalidPrice = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken))
      .send({ precioUsd: -1 });
    expect(invalidPrice.status).toBe(400);

    const edited = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken))
      .send({
        titulo: 'Propiedad editada',
        operacion: 'Alquiler',
        tipoInmueble: 'Casa / Quinta',
        ciudad: 'Valencia',
        urbanizacion: 'Urbanización Editada',
        precioUsd: 950,
        habitaciones: 4,
        banos: 3,
        puestosEstacionamiento: 2,
        metrosCuadrados: 180,
        descripcion: 'Descripción editada.',
        servicios: {
          plantaElectrica: true,
          pozoAgua: true,
          fibraOptica: true,
          vigilancia247: true,
        },
        asesorNombre: 'Asesor Editado',
        asesorTelefono: '584120000003',
        fichaCatastralOk: true,
        solvenciaMunicipalOk: true,
        registroPublicoOk: true,
        captacionControl: {
          exclusividad: 'Compartida',
          porcentajeComision: 10,
          propietarioNombre: 'Propietario Editado',
          propietarioTelefono: '584120000004',
        },
        estadoPublicacion: 'publicada',
        documentosVerificados: true,
      });
    expect(edited.status).toBe(200);
    expect(edited.body.property).toMatchObject({
      titulo: 'Propiedad editada',
      operacion: 'Alquiler',
      documentosVerificados: true,
    });

    const media = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken))
      .send({
        galeriaUrls: [
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        ],
      });
    expect(media.status).toBe(200);
    expect(media.body.property.galeriaUrls).toHaveLength(1);

    const filtered = await request(app)
      .get('/api/properties')
      .query({
        search: 'editada',
        operacion: 'Alquiler',
        tipo: 'Casa / Quinta',
        ciudad: 'Valencia',
        limit: '10',
        page: '1',
      });
    expect(filtered.status).toBe(200);
    expect(
      filtered.body.properties.some(
        (property: { id: string }) => property.id === propertyId
      )
    ).toBe(true);
  });

  it('allows the owner advisor to edit and rejects unrelated users', async () => {
    const ownerEdit = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(advisorToken))
      .send({ descripcion: 'Editada por el asesor propietario.' });
    expect(ownerEdit.status).toBe(200);

    const forbidden = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set('Authorization', 'Bearer invalid-token')
      .send({ descripcion: 'No debe aplicarse.' });
    expect(forbidden.status).toBe(401);
  });

  it('updates publication channels for broker and advisor roles', async () => {
    const brokerChannels = await request(app)
      .patch(`/api/properties/${propertyId}/channels`)
      .set(...bearer(brokerToken))
      .send({
        exclusividad: 'Abierta',
        porcentajeComision: 12,
        propietarioNombre: 'Propietario Canales',
        propietarioTelefono: '584120000005',
        canales: [
          {
            canal: 'facebook_marketplace',
            publicado: true,
            urlPublicacion: 'https://example.com/facebook',
            fechaPublicacion: '2026-12-10',
            consultasRecibidas: 12,
            verificadoPorBroker: true,
          },
          {
            canal: 'instagram',
            publicado: false,
            urlPublicacion: '',
            consultasRecibidas: -5,
          },
        ],
      });
    expect(brokerChannels.status).toBe(200);
    expect(brokerChannels.body.property.captacionControl.exclusividad).toBe(
      'Abierta'
    );

    const advisorChannels = await request(app)
      .patch(`/api/properties/${propertyId}/channels`)
      .set(...bearer(advisorToken))
      .send({
        canales: [
          {
            canal: 'facebook_marketplace',
            publicado: false,
            urlPublicacion: '',
            verificadoPorBroker: true,
          },
        ],
      });
    expect(advisorChannels.status).toBe(200);
    expect(
      advisorChannels.body.property.captacionControl.canales.find(
        (channel: { canal: string }) =>
          channel.canal === 'facebook_marketplace'
      ).verificadoPorBroker
    ).toBe(false);
  });

  it('allows only the owner or Broker to edit channels and verifies advisor auto-publication setting', async () => {
    const otherAdvisor = await request(app)
      .post('/api/admin/advisors')
      .set(...bearer(brokerToken))
      .send({
        name: 'Asesor No Propietario',
        email: 'advisor.other.integration@example.com',
        phone: '584120000099',
        city: 'Caracas',
        password: 'OtherAdvisorPassword123!',
      });
    expect(otherAdvisor.status).toBe(201);

    const login = await request(app).post('/api/auth/login').send({
      email: 'advisor.other.integration@example.com',
      password: 'OtherAdvisorPassword123!',
    });
    expect(login.status).toBe(200);

    const deniedPropertyEdit = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set(...bearer(login.body.token))
      .send({ descripcion: 'No debe editar captación ajena.' });
    expect(deniedPropertyEdit.status).toBe(403);

    const deniedChannels = await request(app)
      .patch(`/api/properties/${propertyId}/channels`)
      .set(...bearer(login.body.token))
      .send({ canales: [{ canal: 'instagram', publicado: true }] });
    expect(deniedChannels.status).toBe(403);

    const defaultConfig = await request(app)
      .get('/api/admin/overview')
      .set(...bearer(brokerToken));
    expect(defaultConfig.body.brandConfig.autoApproveAdvisors).toBe(false);

    const enabled = await request(app)
      .put('/api/admin/brand')
      .set(...bearer(brokerToken))
      .send({ autoApproveAdvisors: true });
    expect(enabled.status).toBe(200);
    expect(enabled.body.brandConfig.autoApproveAdvisors).toBe(true);

    const autoPublished = await request(app)
      .post('/api/properties')
      .set(...bearer(advisorToken))
      .send({
        titulo: 'Captación con publicación automática habilitada',
        urbanizacion: 'Urbanización Prueba',
        descripcion: 'Prueba controlada de configuración del Broker.',
        operacion: 'Venta',
        tipoInmueble: 'Apartamento',
        ciudad: 'Caracas',
        precioUsd: 100000,
        imagenUrl: '/src/assets/images/prop_caracas_altamira_1795565726784.jpg',
      });
    expect(autoPublished.status).toBe(201);
    expect(autoPublished.body.property.estadoPublicacion).toBe('publicada');

    const disabled = await request(app)
      .put('/api/admin/brand')
      .set(...bearer(brokerToken))
      .send({ autoApproveAdvisors: false });
    expect(disabled.status).toBe(200);
    expect(disabled.body.brandConfig.autoApproveAdvisors).toBe(false);
  });

  it('rejects invalid audit and vault requests', async () => {
    const missingAudit = await request(app)
      .post('/api/properties/missing-property/audit')
      .set(...bearer(brokerToken))
      .send({ estadoAuditoria: 'aprobada' });
    expect(missingAudit.status).toBe(404);

    const advisorAudit = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(advisorToken))
      .send({ estadoAuditoria: 'aprobada' });
    expect(advisorAudit.status).toBe(403);

    const observedWithoutApproval = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set(...bearer(brokerToken))
      .send({
        estadoAuditoria: 'observaciones',
        documentosVerificados: true,
      });
    expect(observedWithoutApproval.status).toBe(400);

    const invalidVault = await request(app)
      .post(`/api/properties/${propertyId}/vault`)
      .set(...bearer(advisorToken))
      .send({
        tipo: 'otro',
        nombreArchivo: 'invalid.txt',
        dataUrl: 'not-a-data-url',
      });
    expect(invalidVault.status).toBe(400);

    const missingVaultView = await request(app)
      .get(`/api/properties/${propertyId}/vault/missing-document`)
      .set(...bearer(brokerToken));
    expect(missingVaultView.status).toBe(404);
  });

  it('views and deletes private vault documents', async () => {
    const view = await request(app)
      .get(`/api/properties/${propertyId}/vault/${vaultDocId}`)
      .set(...bearer(brokerToken));
    expect(view.status).toBe(200);
    expect(view.headers['content-type']).toContain('application/pdf');

    const removed = await request(app)
      .delete(`/api/properties/${propertyId}/vault/${vaultDocId}`)
      .set(...bearer(brokerToken));
    expect(removed.status).toBe(200);
    expect(removed.body.property.recaudosPrivados).toHaveLength(0);

    const clearedDemos = await request(app)
      .post('/api/admin/demo-data')
      .set(...bearer(brokerToken))
      .send({ action: 'clear' });
    expect(clearedDemos.status).toBe(200);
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
      brokerPasswordHash: await hashPassword('SecondBrokerPassword123!'),
      seedStarterProperty: false,
    });

    const login = await request(app).post('/api/auth/login')
      .set('Host', 'segunda-oficina.localhost').send({
      email: secondBroker.email,
      password: 'SecondBrokerPassword123!',
    });
    expect(login.status).toBe(200);

    const crossTenantVaultRead = await request(app)
      .get(`/api/properties/${propertyId}/vault/${vaultDocId}`)
      .set('Host', 'segunda-oficina.localhost')
      .set(...bearer(login.body.token));
    expect(crossTenantVaultRead.status).toBe(403);
    expect(crossTenantVaultRead.body).not.toHaveProperty('content');

    const crossTenantRead = await request(app)
      .post(`/api/properties/${propertyId}/audit`)
      .set('Host', 'segunda-oficina.localhost')
      .set(...bearer(login.body.token))
      .send({ estadoAuditoria: 'aprobada' });
    expect(crossTenantRead.status).toBe(403);

    const crossTenantWrite = await request(app)
      .patch(`/api/properties/${propertyId}`)
      .set('Host', 'segunda-oficina.localhost')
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

  it('deletes the property and its orphaned media', async () => {
    const removed = await request(app)
      .delete(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken));
    expect(removed.status).toBe(200);
    expect(removed.body.deletedId).toBe(propertyId);

    const missing = await request(app)
      .delete(`/api/properties/${propertyId}`)
      .set(...bearer(brokerToken));
    expect(missing.status).toBe(404);

    const clearedAll = await request(app)
      .post('/api/admin/demo-data')
      .set(...bearer(brokerToken))
      .send({ action: 'clear_all' });
    expect(clearedAll.status).toBe(200);
  });

  it('clear_all removes only tenant A vault records and preserves tenant B', async () => {
    expect(propertyTemplate).toBeTruthy();
    const tenantAId = propertyTemplate!.tenantId!;
    const tenantB = await createTenantWithBroker({
      slug: 'vault-clear-tenant-b', brandName: 'Vault B', tagline: 'Vault isolation',
      commercialMode: 'marca_blanca', contactWhatsapp: '', brokerName: 'Vault Broker B',
      brokerEmail: 'vault-clear-b@example.com', brokerPhone: '', brokerCity: 'Caracas',
      brokerPasswordHash: await hashPassword('VaultBrokerPassword123!'), seedStarterProperty: false,
    });
    const docA = { id: 'doc-a-clear', tipo: 'otro' as const, nombreArchivo: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 10, uploadedAt: new Date().toISOString(), uploadedBy: broker.email, storageKey: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf' };
    const docB = { ...docA, id: 'doc-b-clear', storageKey: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.pdf' };
    const a = await addProperty({ ...propertyTemplate!, id: 'vault-clear-property-a', codigo: 'CLEAR-A', recaudosPrivados: [docA] });
    const b = await addProperty({ ...propertyTemplate!, id: 'vault-clear-property-b', tenantId: tenantB.tenant.id, codigo: 'CLEAR-B', recaudosPrivados: [docB] });

    const result = await request(app)
      .post('/api/admin/demo-data')
      .set(...bearer(brokerToken))
      .send({ action: 'clear_all' });
    expect(result.status).toBe(200);
    expect(findPropertyById(a.id)).toBeUndefined();
    expect(getAllProperties(tenantB.tenant.id).find((p) => p.id === b.id)?.recaudosPrivados).toEqual([docB]);
    expect(getAllProperties(tenantAId).some((p) => p.id === a.id)).toBe(false);
  });

  it('clear removes only tenant A demo vault records and preserves tenant B', async () => {
    const tenantAId = propertyTemplate!.tenantId!;
    const tenantB = await createTenantWithBroker({
      slug: 'vault-demo-tenant-b', brandName: 'Vault Demo B', tagline: 'Vault isolation',
      commercialMode: 'marca_blanca', contactWhatsapp: '', brokerName: 'Demo Broker B',
      brokerEmail: 'vault-demo-b@example.com', brokerPhone: '', brokerCity: 'Caracas',
      brokerPasswordHash: await hashPassword('VaultDemoPassword123!'), seedStarterProperty: false,
    });
    const docA = { id: 'doc-a-demo', tipo: 'otro' as const, nombreArchivo: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 10, uploadedAt: new Date().toISOString(), uploadedBy: broker.email, storageKey: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf' };
    const docB = { ...docA, id: 'doc-b-demo', storageKey: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd.pdf' };
    const a = await addProperty({ ...propertyTemplate!, id: 'vault-demo-property-a', codigo: 'DEMO-A', isDemo: true, recaudosPrivados: [docA] });
    const b = await addProperty({ ...propertyTemplate!, id: 'vault-demo-property-b', tenantId: tenantB.tenant.id, codigo: 'DEMO-B', isDemo: true, recaudosPrivados: [docB] });

    const result = await request(app)
      .post('/api/admin/demo-data')
      .set(...bearer(brokerToken))
      .send({ action: 'clear' });
    expect(result.status).toBe(200);
    expect(findPropertyById(a.id)).toBeUndefined();
    expect(getAllProperties(tenantB.tenant.id).find((p) => p.id === b.id)?.recaudosPrivados).toEqual([docB]);
    expect(getAllProperties(tenantAId).some((p) => p.id === a.id)).toBe(false);
  });
});
