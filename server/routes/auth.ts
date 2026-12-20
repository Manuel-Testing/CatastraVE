import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import type { Ciudad, CommercialMode } from '../../src/types/property';
import { serverEnv } from '../env';
import { consumeTenantSsoGrant, createTenantSsoGrant, isSupabaseEnabled } from '../supabase';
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
  verifyPasswordForUnknownAccount,
} from '../security';
import {
  DEFAULT_TENANT_ID,
  createTenantWithBroker,
  createUser,
  findTenantById,
  findTenantBySlug,
  findUserByEmail,
  findUserById,
  getBrandConfig,
  getPublicProperties,
  hasBrokerAccount,
  normalizeSlug,
  resolveTenant,
  resolveTenantForRequest,
  resolveTenantFromHost,
  toPublicUser,
  updateUser,
} from '../store';

export const authRouter = Router();

const authLimiter = createRateLimiter(15 * 60 * 1000, 30);
const credentialAttemptLimiter = createRateLimiter(15 * 60 * 1000, 10);
const ssoAttemptLimiter = createRateLimiter(15 * 60 * 1000, 10);
const SSO_GRANT_TTL_MS = 60_000;
const SSO_VALUE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

function normalizeSsoHost(host: string): string {
  return host.trim().toLowerCase().replace(/\\.$/, '');
}

function canonicalSsoHost(tenant: NonNullable<ReturnType<typeof findTenantById>>): string | null {
  if (tenant.customDomainVerified && tenant.brandConfig.customDomain) {
    return normalizeSsoHost(tenant.brandConfig.customDomain);
  }
  const baseDomain = serverEnv.tenantBaseDomain.trim().toLowerCase().replace(/^www\\./, '');
  return baseDomain ? `${tenant.slug}.${baseDomain}` : null;
}

function hashSsoValue(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function getRequestTenant(req: Request) {
  const selector =
    typeof req.query.oficina === 'string'
      ? req.query.oficina
      : typeof req.query.tenant === 'string'
        ? req.query.tenant
        : undefined;
  return resolveTenantForRequest(
    selector,
    req.hostname,
    serverEnv.allowTenantQuerySelector,
    serverEnv.tenantBaseDomain
  );
}

// First-run Broker Admin Setup for the primary tenant (locks once claimed or if BROKER_ADMIN_PASSCODE env is set)
authRouter.post(
  '/claim-broker',
  credentialAttemptLimiter,
  asyncHandler(async (req, res) => {
    const requestTenant = getRequestTenant(req);
    if (!requestTenant) {
      res.status(421).json({ error: 'Host de agencia no autorizado.' });
      return;
    }
    if (requestTenant.id !== DEFAULT_TENANT_ID) {
      res.status(403).json({ error: 'El alta inicial solo está disponible en la agencia principal.' });
      return;
    }

    const envPasscode = serverEnv.brokerAdminPasscode;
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
      sanitizeText(req.body?.phone, 24).replace(/\D/g, '');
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
    const broker = await createUser({
      tenantId: DEFAULT_TENANT_ID,
      name,
      email,
      role: 'broker',
      phone,
      city,
      passwordHash: await hashPassword(password),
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
  asyncHandler(async (req, res) => {
    if (serverEnv.deploymentMode === 'dedicated') {
      res.status(403).json({
        error:
          'El registro de agencias está deshabilitado en una instancia dedicada.',
      });
      return;
    }

    const inviteSecret = serverEnv.tenantInviteCode;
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
      sanitizeText(req.body?.phone, 24).replace(/\D/g, '');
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

    const { tenant, broker } = await createTenantWithBroker({
      slug,
      brandName,
      tagline: `${brandName} — Propiedades auditadas con servicios y catastro al día.`,
      commercialMode,
      contactWhatsapp: brokerPhone,
      brokerName,
      brokerEmail,
      brokerPhone,
      brokerCity: city,
      brokerPasswordHash: await hashPassword(password),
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
  credentialAttemptLimiter,
  asyncHandler(async (req, res) => {
    const requestTenant = getRequestTenant(req);
    if (!requestTenant) {
      res.status(421).json({ error: 'Host de agencia no autorizado.' });
      return;
    }

    const email = sanitizeText(req.body?.email, 120).toLowerCase();
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      res.status(400).json({
        error: 'Ingresa un correo electrónico válido y tu contraseña.',
      });
      return;
    }

    const envPasscode = serverEnv.brokerAdminPasscode;
    const existingUser = findUserByEmail(email);
    if (
      (existingUser && existingUser.tenantId !== requestTenant.id) ||
      (!existingUser && requestTenant.id !== DEFAULT_TENANT_ID)
    ) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    // The master passcode bootstraps only the primary tenant. It is never a
    // cross-tenant superuser in a shared deployment.
    if (envPasscode && verifyMasterPasscode(password, envPasscode)) {
      if (
        existingUser &&
        existingUser.role === 'broker' &&
        existingUser.tenantId === DEFAULT_TENANT_ID
      ) {
        const tenant = findTenantById(DEFAULT_TENANT_ID);
        if (!tenant?.active) {
          res.status(403).json({ error: 'La oficina principal está inactiva.' });
          return;
        }
        // Using the environment recovery credential always requires the Broker
        // to replace it with a personal password before continuing.
        let brokerUser = existingUser;
        if (!existingUser.mustChangePassword) {
          const updated = await updateUser(existingUser.id, {
            mustChangePassword: true,
            tokenVersion: (existingUser.tokenVersion ?? 1) + 1,
          });
          if (!updated) {
            res.status(500).json({
              error: 'No se pudo activar el cambio de contraseña del Broker.',
            });
            return;
          }
          brokerUser = updated;
        }

        const token = signSessionToken({
          sub: brokerUser.id,
          tenantId: tenant.id,
          email: brokerUser.email,
          name: brokerUser.name,
          role: 'broker',
          tv: brokerUser.tokenVersion ?? 1,
        });
        setSessionCookie(res, token);
        res.json({
          token,
          user: toPublicUser(brokerUser),
          tenant: { id: tenant.id, slug: tenant.slug },
          brandConfig: getBrandConfig(tenant.id),
          publicProperties: getPublicProperties(tenant.id),
        });
        return;
      }

      if (!existingUser && !hasBrokerAccount(DEFAULT_TENANT_ID)) {
        const created = await createUser({
          tenantId: DEFAULT_TENANT_ID,
          name: 'Broker Principal',
          email,
          role: 'broker',
          phone: '',
          city: 'Caracas',
          passwordHash: await hashPassword(password),
          // The environment passcode is only a bootstrap/recovery credential.
          // Force the Broker to replace it before using the rest of the panel.
          mustChangePassword: true,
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
      await verifyPasswordForUnknownAccount(password);
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    if (!existingUser.active) {
      await verifyPassword(password, existingUser.passwordHash);
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    if (!(await verifyPassword(password, existingUser.passwordHash))) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    const tenant = findTenantById(existingUser.tenantId || '');
    if (!tenant?.active) {
      res.status(403).json({
        error: 'Esta oficina se encuentra inactiva o ya no está disponible.',
      });
      return;
    }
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

// Starts an SSO handoff from an authorized destination host to the agency's canonical host.
authRouter.post(
  '/sso/start',
  ssoAttemptLimiter,
  asyncHandler(async (req, res) => {
    if (!serverEnv.ssoEnabled || !isSupabaseEnabled()) {
      res.status(503).json({ error: 'SSO temporalmente no disponible.' });
      return;
    }
    const tenant = resolveTenantFromHost(req.hostname, serverEnv.tenantBaseDomain);
    if (!tenant) {
      res.status(421).json({ error: 'Host de agencia no autorizado.' });
      return;
    }
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    if (!SSO_VALUE_PATTERN.test(state)) {
      res.status(400).json({ error: 'Solicitud SSO inválida.' });
      return;
    }
    const canonicalHost = canonicalSsoHost(tenant);
    if (!canonicalHost) {
      res.status(503).json({ error: 'La agencia no tiene dominio canónico configurado.' });
      return;
    }
    const targetHost = normalizeSsoHost(req.hostname);
    if (targetHost === canonicalHost) {
      res.status(409).json({ error: 'Este ya es el dominio canónico de la agencia.' });
      return;
    }

    const authorizationUrl = new URL(
      targetHost.endsWith('.localhost') || targetHost === 'localhost'
        ? `http://${canonicalHost}`
        : `https://${canonicalHost}`
    );
    authorizationUrl.searchParams.set('sso_target', targetHost);
    authorizationUrl.searchParams.set('sso_state', state);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({ authorizationUrl: authorizationUrl.toString() });
  })
);

authRouter.post(
  '/sso/issue',
  requireAuth,
  ssoAttemptLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (!serverEnv.ssoEnabled || !isSupabaseEnabled()) {
      res.status(503).json({ error: 'SSO temporalmente no disponible.' });
      return;
    }
    const user = req.authUser!;
    const tenant = findTenantById(user.tenantId);
    const currentHost = normalizeSsoHost(req.hostname);
    const targetHost = typeof req.body?.targetHost === 'string'
      ? normalizeSsoHost(req.body.targetHost)
      : '';
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    const canonicalHost = tenant ? canonicalSsoHost(tenant) : null;
    const destinationTenant = targetHost
      ? resolveTenantFromHost(targetHost, serverEnv.tenantBaseDomain)
      : null;

    if (
      !tenant?.active || !canonicalHost || currentHost !== canonicalHost ||
      destinationTenant?.id !== tenant.id || !SSO_VALUE_PATTERN.test(state)
    ) {
      res.status(400).json({ error: 'Solicitud SSO inválida.' });
      return;
    }

    const grant = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SSO_GRANT_TTL_MS).toISOString();
    try {
      await createTenantSsoGrant({
        grantHash: hashSsoValue(grant),
        tenantId: tenant.id,
        userId: user.sub,
        targetHost,
        stateHash: hashSsoValue(state),
        tokenVersion: user.tv,
        expiresAt,
      });
    } catch {
      res.status(503).json({ error: 'SSO temporalmente no disponible.' });
      return;
    }

    const callback = new URL(
      targetHost.endsWith('.localhost') || targetHost === 'localhost'
        ? `http://${targetHost}`
        : `https://${targetHost}`
    );
    callback.searchParams.set('sso_grant', grant);
    callback.searchParams.set('sso_state', state);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({ callbackUrl: callback.toString(), expiresAt });
  })
);

authRouter.post(
  '/sso/consume',
  ssoAttemptLimiter,
  asyncHandler(async (req, res) => {
    if (!serverEnv.ssoEnabled || !isSupabaseEnabled()) {
      res.status(503).json({ error: 'SSO temporalmente no disponible.' });
      return;
    }
    const tenant = resolveTenantFromHost(req.hostname, serverEnv.tenantBaseDomain);
    const grant = typeof req.body?.grant === 'string' ? req.body.grant : '';
    const state = typeof req.body?.state === 'string' ? req.body.state : '';
    if (!tenant || !SSO_VALUE_PATTERN.test(grant) || !SSO_VALUE_PATTERN.test(state)) {
      res.status(401).json({ error: 'Código SSO inválido o expirado.' });
      return;
    }

    let consumed: Awaited<ReturnType<typeof consumeTenantSsoGrant>>;
    try {
      consumed = await consumeTenantSsoGrant({
        grantHash: hashSsoValue(grant),
        tenantId: tenant.id,
        targetHost: normalizeSsoHost(req.hostname),
        stateHash: hashSsoValue(state),
      });
    } catch {
      res.status(503).json({ error: 'SSO temporalmente no disponible.' });
      return;
    }
    if (!consumed || consumed.tenant_id !== tenant.id) {
      res.status(401).json({ error: 'Código SSO inválido o expirado.' });
      return;
    }

    const user = findUserById(consumed.user_id);
    if (
      !user?.active || user.tenantId !== tenant.id || !tenant.active ||
      (user.tokenVersion ?? 1) !== consumed.token_version
    ) {
      res.status(401).json({ error: 'Código SSO inválido o expirado.' });
      return;
    }
    const token = signSessionToken({
      sub: user.id,
      tenantId: tenant.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tv: user.tokenVersion ?? 1,
    });
    setSessionCookie(res, token);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.json({
      token,
      user: toPublicUser(user),
      tenant: { id: tenant.id, slug: tenant.slug },
      brandConfig: getBrandConfig(tenant.id),
      publicProperties: getPublicProperties(tenant.id),
    });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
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
  asyncHandler(async (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

// Self-service password change (mandatory on advisor first login or anytime)
authRouter.post(
  '/change-password',
  requireAuth,
  authLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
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

    const envPasscode = serverEnv.brokerAdminPasscode;
    const currentValid =
      (await verifyPassword(currentPassword, dbUser.passwordHash)) ||
      (dbUser.role === 'broker' &&
        dbUser.tenantId === DEFAULT_TENANT_ID &&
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

    const updated = await updateUser(dbUser.id, {
      passwordHash: await hashPassword(newPassword),
      mustChangePassword: false,
      recoveryCodeHash: undefined,
      recoveryCodeExpiresAt: undefined,
      tokenVersion: (dbUser.tokenVersion ?? 1) + 1,
    });

    if (!updated) {
      res.status(500).json({ error: 'No se pudo actualizar la contraseña.' });
      return;
    }

    const tenant = findTenantById(updated.tenantId || '');
    if (!tenant?.active) {
      res.status(403).json({ error: 'Esta oficina se encuentra inactiva.' });
      return;
    }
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
  credentialAttemptLimiter,
  asyncHandler(async (req, res) => {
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
        (await verifyPassword(recoveryCode, existingUser.recoveryCodeHash))
    );

    if (!existingUser || !isCodeValid) {
      res.status(400).json({
        error:
          'Código inválido o expirado. Solicita un nuevo código temporal a tu Broker.',
      });
      return;
    }

    const updated = await updateUser(existingUser.id, {
      passwordHash: await hashPassword(newPassword),
      mustChangePassword: false,
      recoveryCodeHash: undefined,
      recoveryCodeExpiresAt: undefined,
      tokenVersion: (existingUser.tokenVersion ?? 1) + 1,
    });

    if (!updated) {
      res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
      return;
    }

    const tenant = findTenantById(updated.tenantId || '');
    if (!tenant?.active) {
      res.status(403).json({ error: 'Esta oficina se encuentra inactiva.' });
      return;
    }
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
