import { Router } from 'express';
import type { Ciudad, CommercialMode } from '../../src/types/property';
import { asyncHandler, requireAuth, type AuthenticatedRequest } from '../middleware/auth';
import {
  clearSessionCookie,
  createRateLimiter,
  hashPassword,
  isValidEmail,
  sanitizeText,
  setSessionCookie,
  signSessionToken,
  verifyMasterPasscode,
  verifyPassword,
} from '../security';
import {
  DEFAULT_TENANT_ID,
  createTenantWithBroker,
  createUser,
  findTenantBySlug,
  findUserByEmail,
  findUserById,
  getBrandConfig,
  getPublicProperties,
  hasBrokerAccount,
  normalizeSlug,
  resolveTenant,
  toPublicUser,
  updateUser,
} from '../store';

export const authRouter = Router();

const authLimiter = createRateLimiter(15 * 60 * 1000, 30);

// First-run Broker Admin Setup for the primary tenant (locks once claimed or if BROKER_ADMIN_PASSCODE env is set)
authRouter.post(
  '/claim-broker',
  authLimiter,
  asyncHandler((req, res) => {
    const envPasscode = process.env.BROKER_ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      res.status(409).json({
        error:
          'El acceso Broker ya está configurado mediante clave secreta de entorno. Inicia sesión directamente.',
      });
      return;
    }

    if (hasBrokerAccount(DEFAULT_TENANT_ID)) {
      res.status(409).json({
        error:
          'Ya existe una cuenta Broker registrada. Inicia sesión con tus credenciales.',
      });
      return;
    }

    const name = sanitizeText(req.body?.name, 80);
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const phone =
      sanitizeText(req.body?.phone, 24).replace(/\D/g, '') || '584142880140';
    const cityRaw = sanitizeText(req.body?.city, 40) as Ciudad;
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!name || !isValidEmail(email)) {
      res.status(400).json({
        error: 'Ingresa un nombre y correo electrónico válidos.',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error:
          'La contraseña del Broker debe tener entre 8 y 128 caracteres.',
      });
      return;
    }

    const city: Ciudad = cityRaw || 'Caracas';
    const broker = createUser({
      tenantId: DEFAULT_TENANT_ID,
      name,
      email,
      role: 'broker',
      phone,
      city,
      passwordHash: hashPassword(password),
    });

    const tenant = resolveTenant(DEFAULT_TENANT_ID);
    const token = signSessionToken({
      sub: broker.id,
      tenantId: broker.tenantId,
      email: broker.email,
      name: broker.name,
      role: broker.role,
      tv: broker.tokenVersion,
    });
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: toPublicUser(broker),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: getBrandConfig(tenant.id),
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);

// Create a brand-new isolated client workspace (Multi-Tenant SaaS onboarding)
authRouter.post(
  '/register-tenant',
  authLimiter,
  asyncHandler((req, res) => {
    const inviteSecret = process.env.TENANT_INVITE_CODE?.trim();
    if (!inviteSecret) {
      res.status(403).json({
        error:
          'El registro abierto de nuevas agencias está cerrado por el administrador.',
      });
      return;
    }

    const providedInviteCode =
      typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
    if (!verifyMasterPasscode(providedInviteCode, inviteSecret)) {
      res.status(403).json({
        error:
          'Código secreto de autorización inválido. Solicita la clave al proveedor.',
      });
      return;
    }

    const brandName = sanitizeText(req.body?.brandName, 50);
    const rawSlug = sanitizeText(req.body?.slug, 40) || brandName;
    const slug = normalizeSlug(rawSlug);
    const commercialMode: CommercialMode = 'marca_blanca';

    const brokerName = sanitizeText(req.body?.brokerName, 80);
    const brokerEmail = sanitizeText(req.body?.email, 120).toLowerCase();
    const brokerPhone =
      sanitizeText(req.body?.phone, 24).replace(/\D/g, '') || '584142880140';
    const cityRaw = sanitizeText(req.body?.city, 40) as Ciudad;
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!brandName || brandName.length < 3) {
      res.status(400).json({
        error: 'Ingresa un nombre comercial para tu inmobiliaria (mín. 3 caracteres).',
      });
      return;
    }
    if (!slug || slug.length < 3) {
      res.status(400).json({
        error:
          'El identificador de oficina debe tener al menos 3 letras o números (ej. valencia-pro).',
      });
      return;
    }
    if (findTenantBySlug(slug)) {
      res.status(409).json({
        error: `El identificador "${slug}" ya está ocupado. Prueba con otro nombre corto.`,
      });
      return;
    }
    if (!brokerName || !isValidEmail(brokerEmail)) {
      res.status(400).json({
        error: 'Ingresa el nombre y correo electrónico del responsable.',
      });
      return;
    }
    if (findUserByEmail(brokerEmail)) {
      res.status(409).json({
        error: 'Ese correo electrónico ya está registrado en el sistema.',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: 'La contraseña debe tener entre 8 y 128 caracteres.',
      });
      return;
    }

    const city: Ciudad = cityRaw || 'Caracas';

    const { tenant, broker } = createTenantWithBroker({
      slug,
      brandName,
      tagline: `${brandName} — Propiedades auditadas con servicios y catastro al día.`,
      commercialMode,
      contactWhatsapp: brokerPhone,
      brokerName,
      brokerEmail,
      brokerPhone,
      brokerCity: city,
      brokerPasswordHash: hashPassword(password),
      seedStarterProperty: false,
    });

    const token = signSessionToken({
      sub: broker.id,
      tenantId: tenant.id,
      email: broker.email,
      name: broker.name,
      role: broker.role,
      tv: broker.tokenVersion,
    });
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: toPublicUser(broker),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: tenant.brandConfig,
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);

// Login for Broker & Asesores (automatically scopes session to user's tenant)
authRouter.post(
  '/login',
  authLimiter,
  asyncHandler((req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({
        error: 'Ingresa un correo electrónico válido y tu contraseña.',
      });
      return;
    }

    const envPasscode = process.env.BROKER_ADMIN_PASSCODE?.trim();
    const existingUser = findUserByEmail(email);

    // If BROKER_ADMIN_PASSCODE env secret is set, allow master Broker login for default/broker account
    if (envPasscode && verifyMasterPasscode(password, envPasscode)) {
      if (existingUser && existingUser.role === 'broker') {
        const tenant = resolveTenant(existingUser.tenantId);
        const token = signSessionToken({
          sub: existingUser.id,
          tenantId: tenant.id,
          email: existingUser.email,
          name: existingUser.name,
          role: 'broker',
          tv: existingUser.tokenVersion,
        });
        setSessionCookie(res, token);
        res.json({
          token,
          user: toPublicUser(existingUser),
          tenant: { id: tenant.id, slug: tenant.slug },
          brandConfig: getBrandConfig(tenant.id),
          publicProperties: getPublicProperties(tenant.id),
        });
        return;
      }

      if (!existingUser && !hasBrokerAccount(DEFAULT_TENANT_ID)) {
        const created = createUser({
          tenantId: DEFAULT_TENANT_ID,
          name: 'Broker Principal',
          email,
          role: 'broker',
          phone: '584142880140',
          city: 'Caracas',
          passwordHash: hashPassword(password),
        });
        const tenant = resolveTenant(DEFAULT_TENANT_ID);
        const token = signSessionToken({
          sub: created.id,
          tenantId: tenant.id,
          email: created.email,
          name: created.name,
          role: 'broker',
          tv: created.tokenVersion,
        });
        setSessionCookie(res, token);
        res.json({
          token,
          user: toPublicUser(created),
          tenant: { id: tenant.id, slug: tenant.slug },
          brandConfig: getBrandConfig(tenant.id),
          publicProperties: getPublicProperties(tenant.id),
        });
        return;
      }
    }

    if (!existingUser) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    if (!existingUser.active) {
      res.status(403).json({
        error: 'Tu cuenta ha sido desactivada por el Broker.',
      });
      return;
    }

    if (!verifyPassword(password, existingUser.passwordHash)) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    const tenant = resolveTenant(existingUser.tenantId);
    const token = signSessionToken({
      sub: existingUser.id,
      tenantId: tenant.id,
      email: existingUser.email,
      name: existingUser.name,
      role: existingUser.role,
      tv: existingUser.tokenVersion,
    });
    setSessionCookie(res, token);

    res.json({
      token,
      user: toPublicUser(existingUser),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: getBrandConfig(tenant.id),
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler((req: AuthenticatedRequest, res) => {
    const dbUser = findUserById(req.authUser!.sub)!;
    const tenant = resolveTenant(dbUser.tenantId);
    res.json({
      user: toPublicUser(dbUser),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: getBrandConfig(tenant.id),
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);

authRouter.post(
  '/logout',
  asyncHandler((_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

// Self-service password change (mandatory on advisor first login or anytime)
authRouter.post(
  '/change-password',
  requireAuth,
  authLimiter,
  asyncHandler((req: AuthenticatedRequest, res) => {
    const dbUser = findUserById(req.authUser!.sub);
    if (!dbUser || !dbUser.active) {
      res.status(401).json({ error: 'Tu cuenta no está disponible.' });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === 'string'
        ? req.body.currentPassword
        : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!currentPassword) {
      res.status(400).json({ error: 'Ingresa tu contraseña actual.' });
      return;
    }

    const envPasscode = process.env.BROKER_ADMIN_PASSCODE?.trim();
    const currentValid =
      verifyPassword(currentPassword, dbUser.passwordHash) ||
      (dbUser.role === 'broker' &&
        Boolean(envPasscode) &&
        verifyMasterPasscode(currentPassword, envPasscode!));

    if (!currentValid) {
      res.status(401).json({ error: 'La contraseña actual no es correcta.' });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        error: 'La nueva contraseña debe tener entre 8 y 128 caracteres.',
      });
      return;
    }
    if (newPassword === currentPassword) {
      res.status(400).json({
        error: 'Elige una contraseña nueva diferente a la temporal actual.',
      });
      return;
    }

    const updated = updateUser(dbUser.id, {
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      recoveryCodeHash: undefined,
      recoveryCodeExpiresAt: undefined,
      tokenVersion: (dbUser.tokenVersion ?? 1) + 1,
    });

    if (!updated) {
      res.status(500).json({ error: 'No se pudo actualizar la contraseña.' });
      return;
    }

    const tenant = resolveTenant(updated.tenantId);
    const token = signSessionToken({
      sub: updated.id,
      tenantId: tenant.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      tv: updated.tokenVersion,
    });
    setSessionCookie(res, token);

    res.json({
      token,
      user: toPublicUser(updated),
      message: 'Contraseña actualizada correctamente.',
    });
  })
);

// Single-use recovery code password reset (issued by the office Broker)
authRouter.post(
  '/reset-password-with-code',
  authLimiter,
  asyncHandler((req, res) => {
    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const recoveryCode = sanitizeText(req.body?.recoveryCode, 32).toUpperCase();
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!isValidEmail(email) || !recoveryCode) {
      res.status(400).json({
        error: 'Ingresa tu correo y el código de recuperación emitido por tu Broker.',
      });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({
        error: 'La nueva contraseña debe tener entre 8 y 128 caracteres.',
      });
      return;
    }

    const existingUser = findUserByEmail(email);
    const isCodeValid = Boolean(
      existingUser &&
        existingUser.active &&
        existingUser.recoveryCodeHash &&
        existingUser.recoveryCodeExpiresAt &&
        existingUser.recoveryCodeExpiresAt > Date.now() &&
        verifyPassword(recoveryCode, existingUser.recoveryCodeHash)
    );

    if (!existingUser || !isCodeValid) {
      res.status(400).json({
        error:
          'Código inválido o expirado. Solicita un nuevo código temporal a tu Broker.',
      });
      return;
    }

    const updated = updateUser(existingUser.id, {
      passwordHash: hashPassword(newPassword),
      mustChangePassword: false,
      recoveryCodeHash: undefined,
      recoveryCodeExpiresAt: undefined,
      tokenVersion: (existingUser.tokenVersion ?? 1) + 1,
    });

    if (!updated) {
      res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
      return;
    }

    const tenant = resolveTenant(updated.tenantId);
    const token = signSessionToken({
      sub: updated.id,
      tenantId: tenant.id,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      tv: updated.tokenVersion,
    });
    setSessionCookie(res, token);

    res.json({
      token,
      user: toPublicUser(updated),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: getBrandConfig(tenant.id),
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);
