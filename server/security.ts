import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { SESSION_TTL_MS } from './config';
import { serverEnv } from './env';
import type { UserRole } from '../src/types/property';

const SESSION_SECRET = serverEnv.sessionSecret;

export interface SessionPayload {
  sub: string;
  tenantId: string;
  email: string;
  name: string;
  role: UserRole;
  tv: number;
  exp: number;
}

function deriveScrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = (await deriveScrypt(password, salt)).toString('hex');
  return `${salt}:${derived}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    if (typeof password !== 'string' || typeof storedHash !== 'string') {
      return false;
    }
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    if (!salt || !/^[a-f0-9]+$/i.test(expectedHex)) return false;

    const actualBuf = await deriveScrypt(password, salt);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

const dummyPasswordHashPromise = hashPassword(
  crypto.randomBytes(32).toString('hex')
);

export async function verifyPasswordForUnknownAccount(
  password: string
): Promise<boolean> {
  const dummyHash = await dummyPasswordHashPromise;
  return verifyPassword(password, dummyHash);
}

export function verifyMasterPasscode(
  inputPasscode: string,
  envPasscode: string
): boolean {
  try {
    const a = Buffer.from(inputPasscode, 'utf8');
    const b = Buffer.from(envPasscode, 'utf8');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signSessionToken(
  user: Omit<SessionPayload, 'exp'>
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: SessionPayload = {
    ...user,
    tv: typeof user.tv === 'number' ? user.tv : 1,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(signature)}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    if (typeof token !== 'string' || token.length > 4096) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    if (!header || !body || !sig) return null;

    const expectedSig = base64UrlEncode(
      crypto
        .createHmac('sha256', SESSION_SECRET)
        .update(`${header}.${body}`)
        .digest()
    );
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    const payload = JSON.parse(base64UrlDecode(body)) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      (payload.role !== 'broker' && payload.role !== 'asesor') ||
      typeof payload.exp !== 'number' ||
      !Number.isFinite(payload.exp)
    ) {
      return null;
    }
    if (Date.now() > payload.exp) return null;

    return {
      sub: payload.sub,
      tenantId:
        typeof payload.tenantId === 'string' && payload.tenantId
          ? payload.tenantId
          : 'tenant-catastrave-hq',
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : '',
      role: payload.role,
      tv: typeof payload.tv === 'number' ? payload.tv : 1,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_NAME = 'catastrave_session';

export function parseCookieHeader(
  cookieHeader: string | undefined
): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function sessionCookieAttributes(): string {
  return serverEnv.isProduction
    ? 'HttpOnly; Secure; SameSite=Lax'
    : 'HttpOnly; SameSite=Lax';
}

export function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSec}; ${sessionCookieAttributes()}`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; ${sessionCookieAttributes()}`
  );
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7).trim() || null;
}

export function extractSessionToken(
  req: Request
): { token: string; source: 'bearer' | 'cookie' } | null {
  const bearer = extractBearerToken(req);
  if (bearer) return { token: bearer, source: 'bearer' };
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim()) {
    return { token: cookieToken.trim(), source: 'cookie' };
  }
  return null;
}

export function sanitizeText(value: unknown, maxLength = 200): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120;
}

export function sanitizeImageUrl(url: unknown, fallbackUrl: string): string {
  if (typeof url !== 'string') return fallbackUrl;
  const trimmed = url.trim();
  if (!trimmed) return fallbackUrl;

  if (/^\/src\/assets\/images\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/api\/media\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed.length <= 5_000_000 ? trimmed : fallbackUrl;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 600);
    }
  } catch {
    // Invalid URL
  }
  return fallbackUrl;
}

export function sanitizeExternalUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    // Invalid URL
  }
  return '';
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed.toUpperCase() : fallback;
}

export function sanitizeLogoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^\/api\/media\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(trimmed)) {
    return trimmed;
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed.length <= 5_000_000 ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 600);
    }
  } catch {
    // Invalid URL
  }
  return '';
}

export function sanitizeDomain(value: unknown): string {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .trim();
  if (!cleaned) return '';
  if (
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(
      cleaned
    )
  ) {
    return cleaned.slice(0, 120);
  }
  return '';
}

/**
 * Memory-bounded sliding window rate limiter with periodic cleanup
 * so the IP map cannot grow unbounded over long uptimes.
 */
export function createRateLimiter(
  windowMs: number,
  maxRequests: number,
  maxEntries = 5000
) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits.entries()) {
      if (now > v.resetAt) {
        hits.delete(k);
      }
    }
  }, Math.min(windowMs, 5 * 60 * 1000));
  sweepTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      if (hits.size >= maxEntries) {
        // Evict oldest key to keep memory strictly bounded
        const firstKey = hits.keys().next().value;
        if (firstKey !== undefined) {
          hits.delete(firstKey);
        }
      }
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (entry.count >= maxRequests) {
      res.status(429).json({
        error:
          'Demasiadas solicitudes seguidas. Por favor espera unos minutos e intenta nuevamente.',
      });
      return;
    }

    entry.count += 1;
    next();
  };
}
