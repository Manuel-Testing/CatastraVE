import crypto from 'crypto';
import { Router } from 'express';
import { GALLERY_PRESETS } from '../../src/data/properties';
import type {
  CanalId,
  CanalPublicacion,
  Ciudad,
  EstadoAuditoria,
  EstadoPublicacion,
  Operacion,
  Property,
  RecaudoDocumento,
  TipoExclusividad,
  TipoInmueble,
  TipoRecaudo,
} from '../../src/types/property';
import { serverEnv } from '../env';
import {
  MAX_PRICE_USD,
  VALID_EXCLUSIVIDADES,
  VALID_OPERACIONES,
  VALID_TIPOS,
} from '../config';
import {
  deleteMediaFileIfUnused,
  deleteVaultFile,
  persistImageAssetAsync,
  persistPrivateVaultFileAsync,
  readVaultFileBufferAsync,
} from '../media';
import {
  asyncHandler,
  requireAuth,
  requireBroker,
  type AuthenticatedRequest,
} from '../middleware/auth';
import {
  sanitizeExternalUrl,
  sanitizeImageUrl,
  sanitizeText,
} from '../security';
import {
  ALL_CANALES,
  DEFAULT_TENANT_ID,
  addProperty,
  buildDefaultChannels,
  deleteProperty,
  findPropertyById,
  findUserById,
  generateUniquePropertyCode,
  getAllProperties,
  getAllReferencedMediaUrls,
  getBrandConfig,
  getPublicProperties,
  getPropertyReviewsForProperty,
  queryPublicProperties,
  recordPropertyAudit,
  resolveTenantForRequest,
  updateProperty,
} from '../store';

export const propertiesRouter = Router();

// Public catalog endpoint (supports optional ?oficina=<slug> + server-side filters & pagination)
propertiesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const tenantQuery =
      typeof req.query.oficina === 'string'
        ? req.query.oficina
        : typeof req.query.tenant === 'string'
          ? req.query.tenant
          : undefined;
    // Express honors forwarded host only from proxies allowed by trust proxy.
    const tenant = resolveTenantForRequest(
      tenantQuery,
      req.hostname,
      serverEnv.allowTenantQuerySelector,
      serverEnv.tenantBaseDomain
    );
    if (!tenant) {
      res.status(421).json({ error: 'Host de agencia no autorizado.' });
      return;
    }

    const search =
      typeof req.query.search === 'string' ? req.query.search : undefined;
    const operacion = VALID_OPERACIONES.includes(req.query.operacion as Operacion)
      ? (req.query.operacion as Operacion)
      : undefined;
    const ciudad =
      typeof req.query.ciudad === 'string' && req.query.ciudad.trim()
        ? sanitizeText(req.query.ciudad, 50)
        : undefined;
    const minPrecio =
      typeof req.query.minPrecio === 'string' && req.query.minPrecio.trim()
        ? Number(req.query.minPrecio)
        : undefined;
    const maxPrecio =
      typeof req.query.maxPrecio === 'string' && req.query.maxPrecio.trim()
        ? Number(req.query.maxPrecio)
        : undefined;
    const page =
      typeof req.query.page === 'string' ? Number(req.query.page) : undefined;
    const limit =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

    const result = queryPublicProperties({
      tenantId: tenant.id,
      search,
      operacion,
      ciudad,
      minPrecio,
      maxPrecio,
      page,
      limit,
    });
    res.json(result);
  })
);

// Create Property (Authenticated Broker or Asesor)
propertiesRouter.post(
  '/',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const body = req.body ?? {};

    const titulo = sanitizeText(body.titulo, 140);
    const urbanizacion = sanitizeText(body.urbanizacion, 80);
    const descripcion = sanitizeText(body.descripcion, 2500);
    const operacionRaw = sanitizeText(body.operacion, 20) as Operacion;
    const tipoRaw = sanitizeText(body.tipoInmueble, 30) as TipoInmueble;
    const ciudadRaw = sanitizeText(body.ciudad, 40) as Ciudad;

    const precioUsd = Number(body.precioUsd);
    const habitaciones = Math.min(
      20,
      Math.max(1, Math.round(Number(body.habitaciones) || 1))
    );
    const banos = Math.min(20, Math.max(1, Math.round(Number(body.banos) || 1)));
    const metrosCuadrados = Math.min(
      10000,
      Math.max(15, Math.round(Number(body.metrosCuadrados) || 60))
    );
    const puestosEstacionamiento = Math.min(
      20,
      Math.max(0, Math.round(Number(body.puestosEstacionamiento) || 0))
    );

    if (!titulo || !urbanizacion || !descripcion) {
      res.status(400).json({
        error:
          'Completa el título, la urbanización y la descripción del inmueble.',
      });
      return;
    }
    if (!Number.isFinite(precioUsd) || precioUsd <= 0 || precioUsd > MAX_PRICE_USD) {
      res.status(400).json({ error: 'Ingresa un precio en USD válido.' });
      return;
    }

    const operacion: Operacion = VALID_OPERACIONES.includes(operacionRaw)
      ? operacionRaw
      : 'Venta';
    const tipoInmueble: TipoInmueble = VALID_TIPOS.includes(tipoRaw)
      ? tipoRaw
      : 'Apartamento';
    const ciudad: Ciudad = ciudadRaw || 'Caracas';

    const brand = getBrandConfig(user.tenantId);
    const isBroker = user.role === 'broker';
    const autoApproved = isBroker || brand.autoApproveAdvisors;

    const fichaOk = body.fichaCatastralOk === true;
    const solvenciaOk = body.solvenciaMunicipalOk === true;
    const registroOk = body.registroPublicoOk === true;

    const dbUser = findUserById(user.sub);
    const asesorNombre = isBroker
      ? sanitizeText(body.asesorNombre, 60) || dbUser?.name || user.name
      : dbUser?.name || user.name;
    const asesorTelefono = isBroker
      ? sanitizeText(body.asesorTelefono, 20).replace(/\D/g, '') ||
        dbUser?.phone ||
        ''
      : dbUser?.phone || '';

    const codigo = generateUniquePropertyCode(ciudad, user.tenantId);

    const exclusividadRaw = sanitizeText(
      body.captacionControl?.exclusividad,
      30
    ) as TipoExclusividad;
    const exclusividad: TipoExclusividad = VALID_EXCLUSIVIDADES.includes(
      exclusividadRaw
    )
      ? exclusividadRaw
      : 'Exclusiva';
    const rawCommission = Number(body.captacionControl?.porcentajeComision);
    const porcentajeComision = Math.min(
      20,
      Math.max(
        0.5,
        Number.isFinite(rawCommission) && rawCommission > 0
          ? rawCommission
          : operacion === 'Venta'
            ? 5
            : 1
      )
    );
    const propietarioNombre = sanitizeText(
      body.captacionControl?.propietarioNombre,
      80
    );
    const propietarioTelefono = sanitizeText(
      body.captacionControl?.propietarioTelefono,
      24
    ).replace(/\D/g, '');

    const requestedCanales = Array.isArray(body.captacionControl?.canalesActivos)
      ? (body.captacionControl.canalesActivos as CanalId[]).filter((c) =>
          ALL_CANALES.includes(c)
        )
      : (['facebook_marketplace', 'portal_franquicia'] as CanalId[]);

    const rawGalleryInput = Array.isArray(body.galeriaUrls)
      ? (body.galeriaUrls as unknown[]).slice(0, 12)
      : [];
    const sanitizedGallery = rawGalleryInput
      .map((item) => sanitizeImageUrl(item, ''))
      .filter(Boolean);
    const storedGalleryItems = await Promise.all(
      sanitizedGallery.map((url) => persistImageAssetAsync(url, ''))
    );
    const persistedGallery: string[] = [];
    for (const stored of storedGalleryItems) {
      if (stored && !persistedGallery.includes(stored)) {
        persistedGallery.push(stored);
      }
    }

    const sanitizedImg = sanitizeImageUrl(body.imagenUrl, GALLERY_PRESETS[0].url);
    const storedImgUrl =
      persistedGallery[0] ||
      (await persistImageAssetAsync(sanitizedImg, GALLERY_PRESETS[0].url));
    const finalGallery =
      persistedGallery.length > 0 ? persistedGallery : [storedImgUrl];

    const property: Property = {
      id: `prop-${crypto.randomUUID()}`,
      codigo,
      titulo,
      operacion,
      tipoInmueble,
      ciudad,
      urbanizacion,
      precioUsd: Math.round(precioUsd),
      habitaciones,
      banos,
      puestosEstacionamiento,
      metrosCuadrados,
      imagenUrl: storedImgUrl,
      galeriaUrls: finalGallery,
      documentosVerificados: false,
      servicios: {
        plantaElectrica: body.servicios?.plantaElectrica === true,
        pozoAgua: body.servicios?.pozoAgua === true,
        fibraOptica: body.servicios?.fibraOptica === true,
        vigilancia247: body.servicios?.vigilancia247 === true,
      },
      estadoLegal: {
        fichaCatastral: fichaOk
          ? `Declarada vigente (Municipio ${ciudad}) — pendiente de verificación Broker`
          : 'Pendiente de verificación Broker',
        solvenciaMunicipal: solvenciaOk
          ? 'Declarada al día — pendiente de verificación Broker'
          : 'Pendiente de verificación Broker',
        registroPublico: registroOk
          ? 'Declarado protocolizado — pendiente de verificación Broker'
          : 'Pendiente de verificación Broker',
        fichaCatastralVerificada: false,
        solvenciaMunicipalVerificada: false,
        registroPublicoVerificado: false,
        condominioSolvente: false,
        fechaAuditoria: 'Pendiente auditoría Broker',
      },
      descripcion,
      asesorNombre,
      asesorTelefono,
      tenantId: user.tenantId,
      ownerId: user.sub,
      estadoPublicacion: autoApproved ? 'publicada' : 'pendiente_revision',
      createdAt: new Date().toISOString(),
      captacionControl: {
        exclusividad,
        porcentajeComision,
        fechaCaptacion: new Date().toISOString().slice(0, 10),
        propietarioNombre: propietarioNombre || 'Propietario confidencial',
        propietarioTelefono: propietarioTelefono || '',
        canales: buildDefaultChannels(requestedCanales, isBroker),
      },
      auditoriaBroker: {
        estadoAuditoria: 'sin_auditar',
        observaciones: '',
        auditadoPor: '',
        fechaUltimaAuditoria: '',
      },
    };

    await addProperty(property);
    res.status(201).json({
      property,
      publicProperties: getPublicProperties(user.tenantId),
    });
  })
);

// Update Property (Broker can moderate/verify any; Asesor can edit own)
propertiesRouter.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const id = req.params.id;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }

    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Inmueble fuera de tu oficina.' });
      return;
    }

    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error: 'Solo puedes modificar tus propios inmuebles publicados.',
      });
      return;
    }

    const body = req.body ?? {};
    const patch: Partial<Property> = {};

    if (typeof body.titulo === 'string') {
      const cleanTitulo = sanitizeText(body.titulo, 140);
      if (cleanTitulo) patch.titulo = cleanTitulo;
    }
    if (
      typeof body.operacion === 'string' &&
      VALID_OPERACIONES.includes(body.operacion as Operacion)
    ) {
      patch.operacion = body.operacion as Operacion;
    }
    if (
      typeof body.tipoInmueble === 'string' &&
      VALID_TIPOS.includes(body.tipoInmueble as TipoInmueble)
    ) {
      patch.tipoInmueble = body.tipoInmueble as TipoInmueble;
    }
    if (typeof body.ciudad === 'string') {
      const cleanCiudad = sanitizeText(body.ciudad, 50);
      if (cleanCiudad) patch.ciudad = cleanCiudad;
    }
    if (typeof body.urbanizacion === 'string') {
      const cleanUrb = sanitizeText(body.urbanizacion, 80);
      if (cleanUrb) patch.urbanizacion = cleanUrb;
    }
    if (body.precioUsd !== undefined) {
      const nextPrice = Number(body.precioUsd);
      if (
        !Number.isFinite(nextPrice) ||
        nextPrice <= 0 ||
        nextPrice > MAX_PRICE_USD
      ) {
        res.status(400).json({ error: 'Precio en USD fuera de rango válido.' });
        return;
      }
      patch.precioUsd = Math.round(nextPrice);
    }
    if (body.habitaciones !== undefined) {
      patch.habitaciones = Math.min(
        20,
        Math.max(1, Math.round(Number(body.habitaciones) || 1))
      );
    }
    if (body.banos !== undefined) {
      patch.banos = Math.min(
        20,
        Math.max(1, Math.round(Number(body.banos) || 1))
      );
    }
    if (body.puestosEstacionamiento !== undefined) {
      patch.puestosEstacionamiento = Math.min(
        20,
        Math.max(0, Math.round(Number(body.puestosEstacionamiento) || 0))
      );
    }
    if (body.metrosCuadrados !== undefined) {
      patch.metrosCuadrados = Math.min(
        10000,
        Math.max(15, Math.round(Number(body.metrosCuadrados) || 60))
      );
    }
    if (typeof body.descripcion === 'string') {
      const cleanDesc = sanitizeText(body.descripcion, 2500);
      if (cleanDesc) patch.descripcion = cleanDesc;
    }
    if (body.servicios && typeof body.servicios === 'object') {
      patch.servicios = {
        plantaElectrica: body.servicios.plantaElectrica === true,
        pozoAgua: body.servicios.pozoAgua === true,
        fibraOptica: body.servicios.fibraOptica === true,
        vigilancia247: body.servicios.vigilancia247 === true,
      };
    }
    if (user.role === 'broker' && typeof body.asesorNombre === 'string') {
      const cleanAsesor = sanitizeText(body.asesorNombre, 60);
      if (cleanAsesor) patch.asesorNombre = cleanAsesor;
    }
    if (user.role === 'broker' && typeof body.asesorTelefono === 'string') {
      const cleanTel = sanitizeText(body.asesorTelefono, 20).replace(/\D/g, '');
      if (cleanTel) patch.asesorTelefono = cleanTel;
    }

    // Legal checklist status descriptions. An Advisor may declare evidence,
    // but only a Broker can produce a verified legal statement or seal.
    if (
      body.fichaCatastralOk !== undefined ||
      body.solvenciaMunicipalOk !== undefined ||
      body.registroPublicoOk !== undefined
    ) {
      const targetCity = patch.ciudad || existing.ciudad;
      const fichaDeclarada = body.fichaCatastralOk === true;
      const solvenciaDeclarada = body.solvenciaMunicipalOk === true;
      const registroDeclarado = body.registroPublicoOk === true;
      const canApplyVerified =
        user.role === 'broker' &&
        existing.documentosVerificados &&
        (existing.recaudosPrivados?.length ?? 0) > 0;
      patch.estadoLegal = {
        ...existing.estadoLegal,
        fichaCatastral:
          body.fichaCatastralOk !== undefined
            ? fichaDeclarada
              ? canApplyVerified
                ? `Vigente y verificada (Municipio ${targetCity})`
                : 'Declarada vigente — pendiente de verificación Broker'
              : 'Pendiente de verificación Broker'
            : existing.estadoLegal.fichaCatastral,
        solvenciaMunicipal:
          body.solvenciaMunicipalOk !== undefined
            ? solvenciaDeclarada
              ? canApplyVerified
                ? 'Al día — Derecho de Frente y Aseo Urbano'
                : 'Declarada al día — pendiente de verificación Broker'
              : 'Pendiente de verificación Broker'
            : existing.estadoLegal.solvenciaMunicipal,
        registroPublico:
          body.registroPublicoOk !== undefined
            ? registroDeclarado
              ? canApplyVerified
                ? 'Título protocolizado libre de gravámenes'
                : 'Declarado protocolizado — pendiente de verificación Broker'
              : 'Pendiente de verificación Broker'
            : existing.estadoLegal.registroPublico,
        fichaCatastralVerificada:
          canApplyVerified && body.fichaCatastralOk !== undefined
            ? fichaDeclarada
            : existing.estadoLegal.fichaCatastralVerificada === true,
        solvenciaMunicipalVerificada:
          canApplyVerified && body.solvenciaMunicipalOk !== undefined
            ? solvenciaDeclarada
            : existing.estadoLegal.solvenciaMunicipalVerificada === true,
        registroPublicoVerificado:
          canApplyVerified && body.registroPublicoOk !== undefined
            ? registroDeclarado
            : existing.estadoLegal.registroPublicoVerificado === true,
        condominioSolvente:
          user.role === 'broker' && typeof body.condominioSolvente === 'boolean'
            ? body.condominioSolvente &&
              existing.documentosVerificados &&
              (existing.recaudosPrivados?.length ?? 0) > 0
            : existing.estadoLegal.condominioSolvente,
      };
    }

    // Multi-photo gallery & cover update + orphan media cleanup
    const prevMediaSet = new Set(
      [existing.imagenUrl, ...(existing.galeriaUrls ?? [])].filter(Boolean)
    );
    if (Array.isArray(body.galeriaUrls)) {
      const sanitizedGallery = (body.galeriaUrls as unknown[])
        .slice(0, 12)
        .map((item) => sanitizeImageUrl(item, ''))
        .filter(Boolean);
      const storedGalleryItems = await Promise.all(
        sanitizedGallery.map((url) => persistImageAssetAsync(url, ''))
      );
      const nextGallery: string[] = [];
      for (const stored of storedGalleryItems) {
        if (stored && !nextGallery.includes(stored)) {
          nextGallery.push(stored);
        }
      }
      if (nextGallery.length > 0) {
        patch.galeriaUrls = nextGallery;
        patch.imagenUrl = nextGallery[0];
      }
    } else if (typeof body.imagenUrl === 'string' && body.imagenUrl.trim()) {
      const sanitizedImg = sanitizeImageUrl(body.imagenUrl, existing.imagenUrl);
      const stored = await persistImageAssetAsync(
        sanitizedImg,
        existing.imagenUrl
      );
      const rest = (existing.galeriaUrls ?? []).filter(
        (u) => u !== existing.imagenUrl && u !== stored
      );
      patch.imagenUrl = stored;
      patch.galeriaUrls = [stored, ...rest].slice(0, 12);
    }

    if (body.captacionControl && typeof body.captacionControl === 'object') {
      const prevCap = existing.captacionControl ?? {
        exclusividad: 'Exclusiva' as TipoExclusividad,
        porcentajeComision: existing.operacion === 'Venta' ? 5 : 1,
        fechaCaptacion: new Date().toISOString().slice(0, 10),
        propietarioNombre: 'Propietario confidencial',
        propietarioTelefono: '',
        canales: buildDefaultChannels(),
      };
      const rawExcl = sanitizeText(
        body.captacionControl.exclusividad,
        30
      ) as TipoExclusividad;
      const rawCom = Number(body.captacionControl.porcentajeComision);
      patch.captacionControl = {
        ...prevCap,
        exclusividad: VALID_EXCLUSIVIDADES.includes(rawExcl)
          ? rawExcl
          : prevCap.exclusividad,
        porcentajeComision:
          Number.isFinite(rawCom) && rawCom > 0 && rawCom <= 20
            ? rawCom
            : prevCap.porcentajeComision,
        propietarioNombre:
          typeof body.captacionControl.propietarioNombre === 'string'
            ? sanitizeText(body.captacionControl.propietarioNombre, 80) ||
              'Propietario confidencial'
            : prevCap.propietarioNombre,
        propietarioTelefono:
          typeof body.captacionControl.propietarioTelefono === 'string'
            ? sanitizeText(body.captacionControl.propietarioTelefono, 24).replace(
                /\D/g,
                ''
              )
            : prevCap.propietarioTelefono,
      };
    }

    if (user.role === 'broker') {
      if (
        body.estadoPublicacion === 'publicada' ||
        body.estadoPublicacion === 'pendiente_revision' ||
        body.estadoPublicacion === 'pausada'
      ) {
        patch.estadoPublicacion = body.estadoPublicacion as EstadoPublicacion;
      }
      if (typeof body.documentosVerificados === 'boolean') {
        if (
          body.documentosVerificados &&
          (existing.auditoriaBroker?.estadoAuditoria !== 'aprobada' ||
            (existing.recaudosPrivados?.length ?? 0) === 0)
        ) {
          res.status(400).json({
            error:
              'Para otorgar Documentos Verificados se requiere una auditoría aprobada y al menos un documento en la bóveda privada.',
          });
          return;
        }
        patch.documentosVerificados = body.documentosVerificados;
        if (body.documentosVerificados) {
          patch.estadoLegal = {
            ...(patch.estadoLegal ?? existing.estadoLegal),
            fechaAuditoria: new Intl.DateTimeFormat('es-VE', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            }).format(new Date()),
          };
        }
      }
    }

    const updated = await updateProperty(id, patch);
    if (updated && (patch.galeriaUrls || patch.imagenUrl)) {
      const allRemainingUrls = getAllReferencedMediaUrls();
      for (const oldUrl of prevMediaSet) {
        deleteMediaFileIfUnused(oldUrl, allRemainingUrls);
      }
    }

    res.json({
      property: updated,
      publicProperties: getPublicProperties(user.tenantId),
    });
  })
);

// Update Captacion Diffusion Channels (Facebook Marketplace, Franchise Portal, Instagram, etc.)
propertiesRouter.patch(
  '/:id/channels',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const id = req.params.id;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Captación no encontrada.' });
      return;
    }

    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Captación fuera de tu oficina.' });
      return;
    }

    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error:
          'Solo puedes actualizar los canales de tus propias captaciones.',
      });
      return;
    }

    const body = req.body ?? {};
    const prevCaptacion = existing.captacionControl ?? {
      exclusividad: 'Exclusiva' as TipoExclusividad,
      porcentajeComision: existing.operacion === 'Venta' ? 5 : 1,
      fechaCaptacion: new Date().toISOString().slice(0, 10),
      propietarioNombre: 'Propietario confidencial',
      propietarioTelefono: '',
      canales: buildDefaultChannels(),
    };

    const incomingCanales = Array.isArray(body.canales)
      ? (body.canales as Partial<CanalPublicacion>[])
      : [];

    const nextCanales: CanalPublicacion[] = ALL_CANALES.map((canalId) => {
      const prevCh = prevCaptacion.canales.find((c) => c.canal === canalId) ?? {
        canal: canalId,
        publicado: false,
        urlPublicacion: '',
        fechaPublicacion: '',
        consultasRecibidas: 0,
        verificadoPorBroker: false,
      };
      const inc = incomingCanales.find((c) => c.canal === canalId);
      if (!inc) return prevCh;

      const nextPublicado =
        typeof inc.publicado === 'boolean' ? inc.publicado : prevCh.publicado;
      const nextUrl =
        typeof inc.urlPublicacion === 'string'
          ? sanitizeExternalUrl(inc.urlPublicacion)
          : prevCh.urlPublicacion;
      const nextConsultas =
        typeof inc.consultasRecibidas === 'number' &&
        Number.isFinite(inc.consultasRecibidas)
          ? Math.min(99999, Math.max(0, Math.round(inc.consultasRecibidas)))
          : prevCh.consultasRecibidas;
      const nextFecha =
        typeof inc.fechaPublicacion === 'string'
          ? sanitizeText(inc.fechaPublicacion, 20)
          : nextPublicado && !prevCh.fechaPublicacion
            ? new Date().toISOString().slice(0, 10)
            : prevCh.fechaPublicacion;

      const urlOrStateChanged =
        nextPublicado !== prevCh.publicado ||
        nextUrl !== prevCh.urlPublicacion;
      const nextVerified =
        user.role === 'broker'
          ? typeof inc.verificadoPorBroker === 'boolean'
            ? inc.verificadoPorBroker
            : prevCh.verificadoPorBroker
          : urlOrStateChanged
            ? false
            : prevCh.verificadoPorBroker;

      return {
        canal: canalId,
        publicado: nextPublicado,
        urlPublicacion: nextUrl,
        fechaPublicacion: nextFecha,
        consultasRecibidas: nextConsultas,
        verificadoPorBroker: nextVerified,
      };
    });

    const exclusividad = VALID_EXCLUSIVIDADES.includes(body.exclusividad)
      ? (body.exclusividad as TipoExclusividad)
      : prevCaptacion.exclusividad;

    const rawCom = Number(body.porcentajeComision);
    const nextComision =
      Number.isFinite(rawCom) && rawCom > 0 && rawCom <= 20
        ? rawCom
        : prevCaptacion.porcentajeComision;

    const updated = await updateProperty(id, {
      captacionControl: {
        ...prevCaptacion,
        exclusividad,
        porcentajeComision: nextComision,
        propietarioNombre:
          typeof body.propietarioNombre === 'string' &&
          body.propietarioNombre.trim()
            ? sanitizeText(body.propietarioNombre, 80)
            : prevCaptacion.propietarioNombre,
        propietarioTelefono:
          typeof body.propietarioTelefono === 'string'
            ? sanitizeText(body.propietarioTelefono, 24).replace(/\D/g, '')
            : prevCaptacion.propietarioTelefono,
        canales: nextCanales,
      },
    });

    res.json({ property: updated });
  })
);

// Broker Official Audit of Captacion, Legal Docs & Diffusion Channels
propertiesRouter.post(
  '/:id/audit',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const id = req.params.id;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Captación no encontrada.' });
      return;
    }

    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Captación fuera de tu oficina.' });
      return;
    }

    const body = req.body ?? {};
    const validAuditStates: EstadoAuditoria[] = [
      'sin_auditar',
      'aprobada',
      'observaciones',
    ];
    if (
      typeof body.estadoAuditoria !== 'string' ||
      !validAuditStates.includes(body.estadoAuditoria as EstadoAuditoria)
    ) {
      res.status(400).json({
        error: 'Selecciona un estado de auditoría válido.',
      });
      return;
    }
    const estadoAuditoria: EstadoAuditoria =
      body.estadoAuditoria as EstadoAuditoria;
    const observaciones = sanitizeText(body.observaciones, 600);
    const verifiedChannels = Array.isArray(body.verifiedChannels)
      ? (body.verifiedChannels as CanalId[]).filter((c) =>
          ALL_CANALES.includes(c)
        )
      : null;

    const todayFormatted = new Intl.DateTimeFormat('es-VE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());

    const patch: Partial<Property> = {
      auditoriaBroker: {
        estadoAuditoria,
        observaciones,
        auditadoPor: user.name,
        fechaUltimaAuditoria: todayFormatted,
      },
    };

    if (typeof body.documentosVerificados === 'boolean') {
      if (
        body.documentosVerificados &&
        (estadoAuditoria !== 'aprobada' ||
          (existing.recaudosPrivados?.length ?? 0) === 0)
      ) {
        res.status(400).json({
          error:
            'Para otorgar Documentos Verificados se requiere una auditoría aprobada y al menos un documento en la bóveda privada.',
        });
        return;
      }
      patch.documentosVerificados = body.documentosVerificados;
      patch.estadoLegal = body.documentosVerificados
        ? {
            ...existing.estadoLegal,
            fichaCatastral: `Revisada por el Broker (Municipio ${existing.ciudad})`,
            solvenciaMunicipal: 'Revisada por el Broker',
            registroPublico: 'Revisado por el Broker',
            fichaCatastralVerificada: true,
            solvenciaMunicipalVerificada: true,
            registroPublicoVerificado: true,
            fechaAuditoria: todayFormatted,
          }
        : {
            ...existing.estadoLegal,
            fichaCatastralVerificada: false,
            solvenciaMunicipalVerificada: false,
            registroPublicoVerificado: false,
          };
    }

    if (
      body.estadoPublicacion === 'publicada' ||
      body.estadoPublicacion === 'pendiente_revision' ||
      body.estadoPublicacion === 'pausada'
    ) {
      patch.estadoPublicacion = body.estadoPublicacion as EstadoPublicacion;
    }

    if (verifiedChannels && existing.captacionControl) {
      patch.captacionControl = {
        ...existing.captacionControl,
        canales: existing.captacionControl.canales.map((ch) => ({
          ...ch,
          verificadoPorBroker: verifiedChannels.includes(ch.canal),
        })),
      };
    }

    if (typeof body.assignToAdvisorId === 'string' && body.assignToAdvisorId) {
      const targetAdvisor = findUserById(body.assignToAdvisorId);
      if (targetAdvisor && targetAdvisor.tenantId === user.tenantId) {
        patch.ownerId = targetAdvisor.id;
        patch.asesorNombre = targetAdvisor.name;
        patch.asesorTelefono = targetAdvisor.phone;
      }
    }

    const recorded = await recordPropertyAudit({
      propertyId: id,
      tenantId: user.tenantId,
      decision: estadoAuditoria,
      notes: observaciones || null,
      reviewerId: user.sub,
      reviewerName: user.name,
      snapshotUpdates: patch,
    });
    res.json({
      property: recorded.property,
      publicProperties: getPublicProperties(user.tenantId),
    });
  })
);

// Private Legal Document Vault: Upload document (Owner Asesor or Broker)
propertiesRouter.post(
  '/:id/vault',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const id = req.params.id;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }
    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Inmueble fuera de tu oficina.' });
      return;
    }
    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error: 'Solo puedes adjuntar recaudos en tus propias captaciones.',
      });
      return;
    }

    const currentDocs = existing.recaudosPrivados ?? [];
    if (currentDocs.length >= 8) {
      res.status(400).json({
        error: 'Máximo 8 documentos privados por captación.',
      });
      return;
    }

    const validTypes: TipoRecaudo[] = [
      'ficha_catastral',
      'solvencia_municipal',
      'documento_propiedad',
      'cedula_propietario',
      'otro',
    ];
    const tipoRaw = sanitizeText(req.body?.tipo, 40) as TipoRecaudo;
    const tipo: TipoRecaudo = validTypes.includes(tipoRaw) ? tipoRaw : 'otro';
    const nombreArchivo =
      sanitizeText(req.body?.nombreArchivo, 120) || 'recaudo-legal';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';

    const saved = await persistPrivateVaultFileAsync(dataUrl, { tenantId: user.tenantId, actorId: user.sub, property: existing });
    if (!saved) {
      res.status(400).json({
        error:
          'Archivo inválido o mayor a 5 MB. Sube un PDF, JPG, PNG o WebP auténtico.',
      });
      return;
    }

    const newDoc: RecaudoDocumento = {
      id: `doc-${crypto.randomUUID()}`,
      tipo,
      nombreArchivo,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
      storageKey: saved.storageKey,
      uploadedAt: new Date().toISOString(),
      uploadedBy: user.name,
    };

    const updated = await updateProperty(id, {
      recaudosPrivados: [newDoc, ...currentDocs],
    });

    res.status(201).json({
      document: newDoc,
      property: updated,
    });
  })
);

// Property audit history: tenant-scoped, Broker-wide or owner-Asesor access.
propertiesRouter.get(
  '/:id/reviews',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const property = findPropertyById(req.params.id);

    // Return 404 for both missing and cross-tenant properties to avoid disclosure.
    if (!property || (property.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }

    if (user.role === 'broker') {
      // Brokers may review any property within their own tenant.
    } else if (user.role === 'asesor') {
      if (property.ownerId !== user.sub) {
        res.status(403).json({ error: 'Solo puedes consultar el historial de tus propias captaciones.' });
        return;
      }
    } else {
      res.status(403).json({ error: 'No tienes permisos para consultar el historial de auditoría.' });
      return;
    }

    res.json({
      reviews: getPropertyReviewsForProperty(property.id, user.tenantId),
    });
  })
);

// Private Legal Document Vault: Authorized View/Download (Owner Asesor or Broker only)
propertiesRouter.get(
  '/:id/vault/:docId',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { id, docId } = req.params;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }
    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }
    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error:
          'Solo el asesor captador y el Broker pueden consultar la bóveda legal.',
      });
      return;
    }

    const doc = (existing.recaudosPrivados ?? []).find((d) => d.id === docId);
    if (!doc) {
      res.status(404).json({ error: 'Documento no encontrado en la bóveda.' });
      return;
    }

    const fileBuffer = await readVaultFileBufferAsync(doc.storageKey, { tenantId: user.tenantId, actorId: user.sub, property: existing });
    if (!fileBuffer) {
      res.status(404).json({ error: 'Archivo no disponible en el almacenamiento.' });
      return;
    }

    const safeFilename = doc.nombreArchivo.replace(/[^A-Za-z0-9_.-]/g, '_');
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${safeFilename || 'recaudo'}"`
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(fileBuffer);
  })
);

// Private Legal Document Vault: Delete Document
propertiesRouter.delete(
  '/:id/vault/:docId',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { id, docId } = req.params;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }
    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Inmueble fuera de tu oficina.' });
      return;
    }
    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error: 'No tienes permisos para eliminar recaudos de este inmueble.',
      });
      return;
    }

    const currentDocs = existing.recaudosPrivados ?? [];
    const target = currentDocs.find((d) => d.id === docId);
    if (!target) {
      res.status(404).json({ error: 'Documento no encontrado.' });
      return;
    }

    deleteVaultFile(target.storageKey, { tenantId: user.tenantId, actorId: user.sub, property: existing });
    const updated = await updateProperty(id, {
      recaudosPrivados: currentDocs.filter((d) => d.id !== docId),
    });

    res.json({
      deletedDocId: docId,
      property: updated,
    });
  })
);

// Delete Property (Broker or Owner) + cleanup orphaned uploaded media and private vault files
propertiesRouter.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const id = req.params.id;
    const existing = findPropertyById(id);

    if (!existing) {
      res.status(404).json({ error: 'Inmueble no encontrado.' });
      return;
    }

    if ((existing.tenantId || DEFAULT_TENANT_ID) !== user.tenantId) {
      res.status(403).json({ error: 'Inmueble fuera de tu oficina.' });
      return;
    }

    if (user.role !== 'broker' && existing.ownerId !== user.sub) {
      res.status(403).json({
        error: 'No tienes permisos para eliminar este inmueble.',
      });
      return;
    }

    const removed = await deleteProperty(id);
    if (removed) {
      const remainingUrls = getAllReferencedMediaUrls();
      const removedUrls = new Set(
        [removed.imagenUrl, ...(removed.galeriaUrls ?? [])].filter(Boolean)
      );
      for (const oldUrl of removedUrls) {
        deleteMediaFileIfUnused(oldUrl, remainingUrls);
      }
      for (const doc of removed.recaudosPrivados ?? []) {
        deleteVaultFile(doc.storageKey, { tenantId: user.tenantId, actorId: user.sub, property: removed });
      }
    }

    res.json({
      deletedId: id,
      publicProperties: getPublicProperties(user.tenantId),
    });
  })
);
