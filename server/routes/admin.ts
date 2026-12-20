import crypto from 'crypto';
import { resolveTxt } from 'node:dns/promises';
import { Router } from 'express';
import type { Ciudad, UserRole } from '../../src/types/property';
import {
  asyncHandler,
  requireAuth,
  requireBroker,
  type AuthenticatedRequest,
} from '../middleware/auth';
import {
  deleteMediaFileIfUnused,
  deleteVaultFile,
  persistImageAssetAsync,
} from '../media';
import {
  createRateLimiter,
  hashPassword,
  isValidEmail,
  sanitizeDomain,
  sanitizeExternalUrl,
  sanitizeHexColor,
  sanitizeLogoUrl,
  sanitizeText,
} from '../security';
import {
  clearDemoProperties,
  createUser,
  exportTenantSnapshot,
  findTenantByDomain,
  findUserByEmail,
  findUserById,
  getAllProperties,
  getAllReferencedMediaUrls,
  getBrandConfig,
  getPublicProperties,
  getUsers,
  getTenantDomainVerification,
  loadDemoProperties,
  markTenantCustomDomainVerified,
  rotateTenantDomainVerification,
  resolveTenant,
  toPublicUser,
  updateBrandConfig,
  updateUser,
} from '../store';

export const adminRouter = Router();
const domainVerificationLimiter = createRateLimiter(15 * 60 * 1000, 10);

// Admin & Advisor Overview (strictly scoped to caller's tenantId)
adminRouter.get(
  '/overview',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const tenant = resolveTenant(user.tenantId);
    const allProps = getAllProperties(tenant.id);
    const brandConfig = getBrandConfig(tenant.id);

    if (user.role === 'broker') {
      const team = getUsers(tenant.id).map(toPublicUser);
      res.json({
        tenant: { id: tenant.id, slug: tenant.slug },
        properties: allProps,
        team,
        brandConfig,
      });
      return;
    }

    const ownProperties = allProps.filter((p) => p.ownerId === user.sub);
    res.json({
      tenant: { id: tenant.id, slug: tenant.slug },
      properties: ownProperties,
      team: [],
      brandConfig,
    });
  })
);

// Broker Team Management: Create Advisor within caller's tenant
adminRouter.post(
  '/advisors',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const phone =
      sanitizeText(req.body?.phone, 24).replace(/\D/g, '');
    const cityRaw = sanitizeText(req.body?.city, 40) as Ciudad;
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    const roleRaw: UserRole = req.body?.role === 'broker' ? 'broker' : 'asesor';

    if (!name || !isValidEmail(email)) {
      res.status(400).json({ error: 'Ingresa un nombre y correo válidos.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'La contraseña asignada debe tener entre 8 y 128 caracteres.',
      });
      return;
    }
    if (findUserByEmail(email)) {
      res.status(409).json({
        error: 'Ya existe un usuario registrado con ese correo electrónico.',
      });
      return;
    }

    const city: Ciudad = cityRaw || 'Caracas';
    const created = await createUser({
      tenantId: caller.tenantId,
      name,
      email,
      role: roleRaw,
      phone,
      city,
      passwordHash: await hashPassword(password),
      mustChangePassword: roleRaw === 'asesor',
    });

    res.status(201).json({
      advisor: toPublicUser(created),
    });
  })
);

// Broker Team Management: Activate/Suspend/Update Advisor (tenant-isolated)
adminRouter.patch(
  '/advisors/:id',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const id = req.params.id;
    const target = findUserById(id);
    if (!target || target.tenantId !== caller.tenantId) {
      res.status(404).json({ error: 'Usuario no encontrado en tu oficina.' });
      return;
    }

    if (id === caller.sub && req.body?.active === false) {
      res.status(400).json({
        error: 'No puedes desactivar tu propia sesión de Broker.',
      });
      return;
    }

    const patch: Parameters<typeof updateUser>[1] = {};
    let revokeSessions = false;

    if (typeof req.body?.active === 'boolean') {
      patch.active = req.body.active;
      if (req.body.active === false) {
        revokeSessions = true;
        patch.recoveryCodeHash = undefined;
        patch.recoveryCodeExpiresAt = undefined;
      }
    }
    if (
      typeof req.body?.newPassword === 'string' &&
      req.body.newPassword.length >= 8 &&
      req.body.newPassword.length <= 128
    ) {
      patch.passwordHash = await hashPassword(req.body.newPassword);
      patch.mustChangePassword = target.role === 'asesor';
      patch.recoveryCodeHash = undefined;
      patch.recoveryCodeExpiresAt = undefined;
      revokeSessions = true;
    }

    if (revokeSessions) {
      patch.tokenVersion = (target.tokenVersion ?? 1) + 1;
    }

    const updated = await updateUser(id, patch);
    res.json({
      advisor: updated ? toPublicUser(updated) : null,
    });
  })
);

// Broker Team Management: Issue single-use 30-min recovery code for an Advisor
adminRouter.post(
  '/advisors/:id/recovery-code',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const id = req.params.id;
    const target = findUserById(id);

    if (!target || target.tenantId !== caller.tenantId) {
      res.status(404).json({ error: 'Usuario no encontrado en tu oficina.' });
      return;
    }

    if (!target.active) {
      res.status(400).json({
        error: 'Reactiva la cuenta antes de generar un código de recuperación.',
      });
      return;
    }

    const recoveryCode = crypto.randomBytes(8).toString('hex').toUpperCase();
    const expiresAt = Date.now() + 30 * 60 * 1000;

    const updated = await updateUser(id, {
      recoveryCodeHash: await hashPassword(recoveryCode),
      recoveryCodeExpiresAt: expiresAt,
    });

    res.json({
      recoveryCode,
      expiresAt,
      advisor: updated ? toPublicUser(updated) : null,
    });
  })
);

// Broker White-Label Branding Configuration (tenant-scoped)
adminRouter.put(
  '/brand',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const currentBrand = getBrandConfig(caller.tenantId);
    let domainVerificationToken: string | undefined;

    const brandName = sanitizeText(req.body?.brandName, 50);
    const tagline = sanitizeText(req.body?.tagline, 180);
    const heroDescription =
      typeof req.body?.heroDescription === 'string'
        ? sanitizeText(req.body.heroDescription, 300)
        : undefined;
    const autoApproveAdvisors =
      typeof req.body?.autoApproveAdvisors === 'boolean'
        ? req.body.autoApproveAdvisors
        : undefined;
    const contactWhatsappRaw =
      typeof req.body?.contactWhatsapp === 'string'
        ? sanitizeText(req.body.contactWhatsapp, 24).replace(/\D/g, '')
        : undefined;

    const patch: Partial<ReturnType<typeof getBrandConfig>> = {
      commercialMode: 'marca_blanca',
    };
    if (brandName) patch.brandName = brandName;
    if (tagline) patch.tagline = tagline;
    if (heroDescription !== undefined) patch.heroDescription = heroDescription;
    if (autoApproveAdvisors !== undefined) {
      patch.autoApproveAdvisors = autoApproveAdvisors;
    }
    if (contactWhatsappRaw) {
      patch.contactWhatsapp = contactWhatsappRaw;
    }

    if (typeof req.body?.primaryColor === 'string') {
      patch.primaryColor = sanitizeHexColor(
        req.body.primaryColor,
        currentBrand.primaryColor || '#0A192F'
      );
    }
    if (typeof req.body?.accentColor === 'string') {
      patch.accentColor = sanitizeHexColor(
        req.body.accentColor,
        currentBrand.accentColor || '#059669'
      );
    }

    if (typeof req.body?.logoUrl === 'string') {
      const sanitizedLogo = sanitizeLogoUrl(req.body.logoUrl);
      const nextLogo = sanitizedLogo
        ? await persistImageAssetAsync(sanitizedLogo, '')
        : '';
      patch.logoUrl = nextLogo;
    }

    if (typeof req.body?.contactEmail === 'string') {
      const emailClean = sanitizeText(req.body.contactEmail, 120).toLowerCase();
      if (!emailClean) {
        patch.contactEmail = '';
      } else if (isValidEmail(emailClean)) {
        patch.contactEmail = emailClean;
      } else {
        res.status(400).json({
          error: 'El correo corporativo de la agencia no tiene un formato válido.',
        });
        return;
      }
    }

    if (typeof req.body?.websiteUrl === 'string') {
      const webClean = sanitizeText(req.body.websiteUrl, 200);
      patch.websiteUrl = webClean ? sanitizeExternalUrl(webClean) : '';
    }

    if (typeof req.body?.instagramHandle === 'string') {
      const igClean = sanitizeText(req.body.instagramHandle, 50)
        .replace(/^@+/, '')
        .replace(/[^a-zA-Z0-9._]/g, '');
      patch.instagramHandle = igClean ? `@${igClean}` : '';
    }

    if (typeof req.body?.officeAddress === 'string') {
      patch.officeAddress = sanitizeText(req.body.officeAddress, 160);
    }

    if (typeof req.body?.footerNote === 'string') {
      patch.footerNote = sanitizeText(req.body.footerNote, 180);
    }

    if (typeof req.body?.customDomain === 'string') {
      const rawDom = sanitizeText(req.body.customDomain, 120);
      if (!rawDom) {
        patch.customDomain = '';
      } else {
        const cleanDom = sanitizeDomain(rawDom);
        if (!cleanDom) {
          res.status(400).json({
            error:
              'El dominio propio debe tener un formato válido (ej. catalogo.miagencia.com).',
          });
          return;
        }
        const domainOwner = findTenantByDomain(cleanDom);
        if (domainOwner && domainOwner.id !== caller.tenantId) {
          res.status(409).json({
            error: 'Ese dominio ya está asignado a otra agencia.',
          });
          return;
        }
        patch.customDomain = cleanDom;
        if (cleanDom !== (currentBrand.customDomain ?? '').toLowerCase()) {
          domainVerificationToken = crypto.randomBytes(32).toString('hex');
        }
      }
    }

    if (req.body?.exchangeRate !== undefined) {
      const parsedRate = Number(req.body.exchangeRate);
      if (!Number.isFinite(parsedRate) || parsedRate < 1 || parsedRate > 100000) {
        res.status(400).json({
          error: 'La tasa Bs/USD debe ser un número válido entre 1 y 100.000.',
        });
        return;
      }
      patch.exchangeRate = Math.round(parsedRate * 100) / 100;
    }

    if (typeof req.body?.exchangeRateLabel === 'string') {
      const cleanLabel = sanitizeText(req.body.exchangeRateLabel, 40);
      patch.exchangeRateLabel = cleanLabel || 'Referencial Bs/USD';
    }

    const updated = await updateBrandConfig(
      patch,
      caller.tenantId,
      domainVerificationToken
    );
    if (
      currentBrand.logoUrl &&
      currentBrand.logoUrl !== updated.logoUrl
    ) {
      deleteMediaFileIfUnused(
        currentBrand.logoUrl,
        getAllReferencedMediaUrls()
      );
    }
    if (domainVerificationToken) res.setHeader('Cache-Control', 'no-store');
    res.json({
      brandConfig: updated,
      ...(domainVerificationToken
        ? {
            domainVerification: {
              txtName: `_catastrave-verification.${updated.customDomain}`,
              txtValue: domainVerificationToken,
            },
          }
        : {}),
    });
  })
);

// Broker-only DNS TXT ownership verification for the configured custom domain.
adminRouter.get(
  '/domain-verification',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const verification = getTenantDomainVerification(req.authUser!.tenantId);
    if (!verification) {
      res.status(404).json({ error: 'No hay un dominio propio configurado.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      domain: verification.domain,
      verified: verification.verified,
      txtName: verification.txtName,
    });
  })
);

adminRouter.post(
  '/domain-verification/rotate',
  requireAuth,
  requireBroker,
  domainVerificationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const current = getTenantDomainVerification(req.authUser!.tenantId);
    if (!current) {
      res.status(404).json({ error: 'No hay un dominio propio configurado.' });
      return;
    }
    if (current.verified) {
      res.status(409).json({ error: 'El dominio ya está verificado.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    const rotated = await rotateTenantDomainVerification(req.authUser!.tenantId, token);
    if (!rotated) {
      res.status(409).json({ error: 'No se pudo renovar el reto de verificación.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({ txtName: current.txtName, txtValue: token });
  })
);

adminRouter.post(
  '/domain-verification/verify',
  requireAuth,
  requireBroker,
  domainVerificationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const verification = getTenantDomainVerification(req.authUser!.tenantId);
    if (!verification) {
      res.status(404).json({ error: 'No hay un dominio propio configurado.' });
      return;
    }
    if (verification.verified) {
      res.json({ verified: true });
      return;
    }
    if (!verification.verificationTokenHash) {
      res.status(409).json({ error: 'Solicita una nueva configuración de verificación.' });
      return;
    }

    let records: string[][];
    try {
      records = await resolveTxt(verification.txtName);
    } catch {
      res.status(400).json({ error: 'No se encontró el registro de verificación requerido.' });
      return;
    }
    const values = records.map((parts) => parts.join(''));
    let verified = false;
    for (const value of values) {
      if (await markTenantCustomDomainVerified(req.authUser!.tenantId, verification.domain, value)) {
        verified = true;
        break;
      }
    }
    if (!verified) {
      const current = getTenantDomainVerification(req.authUser!.tenantId);
      if (
        !current || current.domain !== verification.domain ||
        current.verificationTokenHash !== verification.verificationTokenHash
      ) {
        res.status(409).json({ error: 'La configuración cambió; vuelve a consultar el registro requerido.' });
      } else {
        res.status(400).json({ error: 'No se encontró el registro de verificación requerido.' });
      }
      return;
    }
    res.json({ verified: true });
  })
);

// Broker On-Demand Demo Portfolio Tool (load or clear demo listings without touching real listings)
adminRouter.post(
  '/demo-data',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const action = req.body?.action;
    const actor = findUserById(caller.sub);

    if (action === 'load') {
      const updatedProps = await loadDemoProperties(caller.tenantId, actor);
      res.json({
        properties: updatedProps,
        publicProperties: getPublicProperties(caller.tenantId),
        message:
          'Portafolio de demostración cargado (6 propiedades listas para mostrar a clientes).',
      });
      return;
    }

    if (action === 'clear' || action === 'clear_all') {
      const includeAll = action === 'clear_all';
      const beforeProps = getAllProperties(caller.tenantId);
      const { remaining, removedCount } = await clearDemoProperties(
        caller.tenantId,
        includeAll
      );

      // Clean up any orphaned uploaded media and private vault files if all properties were cleared
      if (includeAll) {
        const remainingUrls = getAllReferencedMediaUrls();
        beforeProps.forEach((p) => {
          const urls = [p.imagenUrl, ...(p.galeriaUrls ?? [])].filter(Boolean);
          for (const u of urls) {
            deleteMediaFileIfUnused(u, remainingUrls);
          }
          for (const doc of p.recaudosPrivados ?? []) {
            deleteVaultFile(doc.storageKey, { tenantId: caller.tenantId, actorId: caller.sub, property: p });
          }
        });
      }

      res.json({
        properties: remaining,
        publicProperties: getPublicProperties(caller.tenantId),
        removedCount,
        message: includeAll
          ? 'Se vació todo el catálogo de la oficina.'
          : removedCount > 0
            ? `Se retiraron ${removedCount} propiedades de demostración. Tu vitrina quedó limpia.`
            : 'No había propiedades de demostración activas.',
      });
      return;
    }

    res.status(400).json({
      error: 'Acción inválida. Usa "load", "clear" o "clear_all".',
    });
  })
);

// Broker Portable JSON Export for Supabase Migration (excludes password hashes & tokens)
adminRouter.get(
  '/export-snapshot',
  requireAuth,
  requireBroker,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const caller = req.authUser!;
    const snapshot = exportTenantSnapshot(caller.tenantId);
    if (!snapshot) {
      res.status(404).json({ error: 'Oficina no encontrada.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(snapshot);
  })
);
