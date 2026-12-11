import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createRateLimiter,
  extractBearerToken,
  extractSessionToken,
  hashPassword,
  isValidEmail,
  parseCookieHeader,
  sanitizeDomain,
  sanitizeExternalUrl,
  sanitizeHexColor,
  sanitizeImageUrl,
  sanitizeLogoUrl,
  sanitizeText,
  setSessionCookie,
  signSessionToken,
  verifyMasterPasscode,
  verifyPassword,
  verifyPasswordForUnknownAccount,
  verifySessionToken,
} from '../../server/security';
import { requireAuth } from '../../server/middleware/auth';

const baseSession = {
  sub: 'usr-test',
  tenantId: 'tenant-test',
  email: 'broker@example.com',
  name: 'Broker Test',
  role: 'broker' as const,
  tv: 1,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('password security', () => {
  it('hashes with a random salt and verifies only the original password', async () => {
    const first = await hashPassword('correct horse battery staple');
    const second = await hashPassword('correct horse battery staple');

    expect(first).not.toBe(second);
    expect(first).not.toContain('correct horse battery staple');
    expect(await verifyPassword('correct horse battery staple', first)).toBe(true);
    expect(await verifyPassword('correct horse battery staple', second)).toBe(true);
    expect(await verifyPassword('incorrect password', first)).toBe(false);
  });

  it('rejects malformed password records without throwing', async () => {
    expect(await verifyPassword('secret', '')).toBe(false);
    expect(await verifyPassword('secret', 'not-a-valid-record')).toBe(false);
    expect(await verifyPassword('secret', 'salt:not-hex')).toBe(false);
    expect(await verifyPassword('secret', 'salt:00')).toBe(false);
  });

  it('runs a dummy scrypt verification for unknown accounts', async () => {
    expect(await verifyPasswordForUnknownAccount('secret')).toBe(false);
  });

  it('compares the master passcode without accepting length mismatches', () => {
    expect(verifyMasterPasscode('master-pass', 'master-pass')).toBe(true);
    expect(verifyMasterPasscode('master-pass', 'master-pas')).toBe(false);
    expect(verifyMasterPasscode('', '')).toBe(false);
  });
});

describe('session tokens', () => {
  it('signs and verifies a scoped session', () => {
    const token = signSessionToken(baseSession);
    const payload = verifySessionToken(token);

    expect(payload).toMatchObject({
      sub: 'usr-test',
      tenantId: 'tenant-test',
      email: 'broker@example.com',
      role: 'broker',
      tv: 1,
    });
    expect(payload?.exp).toBeGreaterThan(Date.now());
  });

  it('rejects tampered, malformed and expired tokens', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const token = signSessionToken(baseSession);
    const [header, body, signature] = token.split('.');

    expect(
      verifySessionToken(`${header}.${body}.${signature.slice(0, -1)}x`)
    ).toBeNull();
    expect(verifySessionToken('not-a-token')).toBeNull();
    expect(verifySessionToken('')).toBeNull();

    vi.advanceTimersByTime(13 * 60 * 60 * 1000);
    expect(verifySessionToken(token)).toBeNull();
  });

  it('extracts bearer and cookie sessions and parses cookies safely', () => {
    const bearerRequest = {
      headers: { authorization: 'Bearer abc.def.ghi' },
    } as unknown as Request;
    expect(extractBearerToken(bearerRequest)).toBe('abc.def.ghi');
    expect(extractSessionToken(bearerRequest)).toEqual({
      token: 'abc.def.ghi',
      source: 'bearer',
    });

    const cookieRequest = {
      headers: { cookie: `${SESSION_COOKIE_NAME}=abc%2Fdef; empty=; malformed` },
    } as unknown as Request;
    expect(extractSessionToken(cookieRequest)).toEqual({
      token: 'abc/def',
      source: 'cookie',
    });
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('a=1; b=two')).toEqual({ a: '1', b: 'two' });
  });

  it('sets and clears an HTTP-only session cookie', () => {
    const response = {
      setHeader: vi.fn(),
    } as unknown as Response;

    setSessionCookie(response, 'signed-token');
    expect(response.setHeader).toHaveBeenCalledWith(
      'Set-Cookie',
      expect.stringMatching(/HttpOnly.*SameSite=Lax/)
    );

    clearSessionCookie(response);
    expect(response.setHeader).toHaveBeenLastCalledWith(
      'Set-Cookie',
      expect.stringContaining('Max-Age=0')
    );
  });

  it('ignores a spoofed forwarded host during cookie CSRF validation', () => {
    const status = vi.fn().mockReturnThis();
    const json = vi.fn();
    const next = vi.fn();
    const request = {
      method: 'PATCH',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=invalid`,
        origin: 'https://evil.example',
        'x-forwarded-host': 'example.com',
      },
      hostname: 'example.com',
      protocol: 'https',
    } as unknown as Request;
    const response = { status, json } as unknown as Response;

    requireAuth(request, response, next);

    expect(status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('input sanitization', () => {
  it('removes control characters and enforces a maximum length', () => {
    expect(sanitizeText('  Hola\u0000\nMundo  ', 20)).toBe('HolaMundo');
    expect(sanitizeText('x'.repeat(30), 10)).toHaveLength(10);
    expect(sanitizeText(42)).toBe('');
  });

  it('validates email addresses', () => {
    expect(isValidEmail('broker@example.com')).toBe(true);
    expect(isValidEmail('broken@example')).toBe(false);
    expect(isValidEmail('contains spaces@example.com')).toBe(false);
    expect(isValidEmail(`${'a'.repeat(115)}@example.com`)).toBe(false);
  });

  it('accepts only safe image, logo, color, domain and external URL values', () => {
    const fallback = '/fallback.jpg';
    expect(sanitizeImageUrl('/api/media/example.jpg', fallback)).toBe(fallback);
    expect(
      sanitizeImageUrl('data:image/png;base64,iVBORw0KGgo=', fallback)
    ).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(sanitizeImageUrl('javascript:alert(1)', fallback)).toBe(fallback);
    expect(sanitizeImageUrl('https://example.com/image.png', fallback)).toBe(
      'https://example.com/image.png'
    );

    expect(sanitizeLogoUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo='
    );
    expect(sanitizeLogoUrl('javascript:alert(1)')).toBe('');

    expect(sanitizeHexColor('#aabbcc', '#000000')).toBe('#AABBCC');
    expect(sanitizeHexColor('red', '#000000')).toBe('#000000');

    expect(sanitizeDomain('HTTPS://Catalogo.MiAgencia.com/path')).toBe(
      'catalogo.miagencia.com'
    );
    expect(sanitizeDomain('not a domain')).toBe('');

    expect(sanitizeExternalUrl('catalogo.miagencia.com')).toBe(
      'https://catalogo.miagencia.com/'
    );
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBe('');
  });
});

describe('rate limiter', () => {
  it('blocks requests after the configured threshold', () => {
    const limiter = createRateLimiter(60_000, 2, 10);
    const request = { ip: '127.0.0.1' } as Request;
    const response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;

    limiter(request, response, next);
    limiter(request, response, next);
    limiter(request, response, next);

    expect(next).toHaveBeenCalledTimes(2);
    expect(response.status).toHaveBeenCalledWith(429);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.any(String) })
    );
  });
});
