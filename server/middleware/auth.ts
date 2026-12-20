import type { NextFunction, Request, RequestHandler, Response } from 'express';
import {
  extractSessionToken,
  verifySessionToken,
  type SessionPayload,
} from '../security';
import { serverEnv } from '../env';
import { findTenantById, findUserById, resolveTenantForRequest } from '../store';

export interface AuthenticatedRequest extends Request {
  authUser?: SessionPayload;
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function passesCookieCsrfCheck(req: Request): boolean {
  if (!MUTATION_METHODS.has(req.method.toUpperCase())) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (
        originUrl.hostname.toLowerCase() === req.hostname.toLowerCase() &&
        originUrl.protocol === `${req.protocol}:`
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const extracted = extractSessionToken(req);
  if (!extracted) {
    res.status(401).json({ error: 'Acceso no autorizado. Inicia sesión primero.' });
    return;
  }

  if (extracted.source === 'cookie' && !passesCookieCsrfCheck(req)) {
    res.status(403).json({
      error: 'Validación de origen de sesión requerida. Recarga la aplicación.',
    });
    return;
  }

  const payload = verifySessionToken(extracted.token);
  if (!payload) {
    res.status(401).json({
      error: 'Tu sesión expiró o no es válida. Vuelve a ingresar.',
    });
    return;
  }

  const dbUser = findUserById(payload.sub);
  if (!dbUser) {
    res.status(401).json({
      error: 'Tu cuenta ya no se encuentra activa en el servidor.',
    });
    return;
  }

  if (!dbUser.active) {
    res.status(403).json({
      error: 'Esta cuenta se encuentra desactivada por el Broker.',
    });
    return;
  }

  const tenant = findTenantById(dbUser.tenantId || '');
  if (!tenant?.active) {
    res.status(403).json({
      error: 'Esta oficina se encuentra inactiva o ya no está disponible.',
    });
    return;
  }

  const tenantQuery =
    typeof req.query.oficina === 'string'
      ? req.query.oficina
      : typeof req.query.tenant === 'string'
        ? req.query.tenant
        : undefined;
  const requestTenant = resolveTenantForRequest(
    tenantQuery,
    req.hostname,
    serverEnv.allowTenantQuerySelector,
    serverEnv.tenantBaseDomain
  );
  if (!requestTenant) {
    res.status(421).json({ error: 'Host de agencia no autorizado.' });
    return;
  }
  if (requestTenant.id !== tenant.id) {
    res.status(403).json({ error: 'La sesión no pertenece a esta agencia.' });
    return;
  }

  const passwordChangeAllowed = new Set([
    '/api/auth/me',
    '/api/auth/change-password',
  ]);
  if (
    dbUser.mustChangePassword &&
    !passwordChangeAllowed.has(req.originalUrl.split('?')[0])
  ) {
    res.status(403).json({
      error: 'Debes actualizar tu contraseña temporal antes de continuar.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
    return;
  }

  const currentVersion = dbUser.tokenVersion ?? 1;
  if (currentVersion !== payload.tv) {
    res.status(401).json({
      error: 'Tu sesión fue renovada por seguridad. Inicia sesión nuevamente.',
    });
    return;
  }

  req.authUser = {
    sub: dbUser.id,
    tenantId: dbUser.tenantId,
    email: dbUser.email,
    name: dbUser.name,
    role: dbUser.role,
    tv: currentVersion,
    exp: payload.exp,
  };
  next();
}

export function requireBroker(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.authUser || req.authUser.role !== 'broker') {
    res.status(403).json({
      error: 'Acción reservada exclusivamente para el Broker Administrador.',
    });
    return;
  }
  next();
}

export function asyncHandler(
  fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void> | void
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
}

export function apiNotFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: 'Endpoint de API no encontrado.' });
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const errObj = err as { type?: string; status?: number; message?: string; code?: string };

  if (errObj?.code === 'TENANT_QUERY_SELECTOR_MISMATCH') {
    res.status(403).json({ error: 'El tenant solicitado no coincide con el host de la agencia.' });
    return;
  }

  if (errObj?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'El cuerpo JSON enviado no es válido.' });
    return;
  }

  if (errObj?.code === 'MEDIA_STORAGE_UNAVAILABLE') {
    res.status(503).json({
      error: 'No se pudo guardar la imagen. Intenta nuevamente más tarde.',
    });
    return;
  }

  if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
    res.status(413).json({
      error: 'La solicitud supera el tamaño máximo permitido (15 MB).',
    });
    return;
  }

  console.error(`[API Error] ${req.method} ${req.path}:`, err);

  if (req.path.startsWith('/api/')) {
    res.status(500).json({
      error: 'Error interno del servidor. Por favor intenta nuevamente.',
    });
    return;
  }

  res.status(500).send('Error interno del servidor.');
}
