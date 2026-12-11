import { afterEach, describe, expect, it } from 'vitest';
import {
  getSupabaseConfigDiagnostic,
  isLikelyAnonSupabaseKey,
  isSupabaseConfigured,
  normalizeSupabaseUrl,
  readSupabaseEnv,
  stripWrappingQuotes,
} from '../../server/supabaseEnv';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('Supabase environment adapter', () => {
  it('normalizes supported Supabase URL formats', () => {
    expect(normalizeSupabaseUrl('abcdefghijklmnopqrst')).toBe(
      'https://abcdefghijklmnopqrst.supabase.co'
    );
    expect(
      normalizeSupabaseUrl('https://abcdefghijklmnopqrst.supabase.co/')
    ).toBe('https://abcdefghijklmnopqrst.supabase.co');
    expect(
      normalizeSupabaseUrl(
        'https://app.supabase.com/dashboard/project/abcdefghijklmnopqrst'
      )
    ).toBe('https://abcdefghijklmnopqrst.supabase.co');
    expect(normalizeSupabaseUrl('not a url')).toBe('');
  });

  it('removes wrapping quotes without exposing the configured value', () => {
    expect(stripWrappingQuotes('"quoted"')).toBe('quoted');
    expect(stripWrappingQuotes("'quoted'")).toBe('quoted');
    expect(stripWrappingQuotes(undefined)).toBe('');
  });

  it('recognizes publishable and anon JWT keys', () => {
    const payload = Buffer.from(JSON.stringify({ role: 'anon' })).toString(
      'base64url'
    );
    expect(isLikelyAnonSupabaseKey(`header.${payload}.signature`)).toBe(true);
    expect(isLikelyAnonSupabaseKey('sb_publishable_example')).toBe(true);
    expect(isLikelyAnonSupabaseKey('opaque-service-key')).toBe(false);
  });

  it('reads Supabase configuration independently from session settings', () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
    process.env.SUPABASE_STORAGE_BUCKET = 'media-test';
    process.env.SUPABASE_VAULT_BUCKET = 'vault-test';

    expect(readSupabaseEnv()).toEqual({
      url: 'https://example.supabase.co',
      serviceRoleKey: 'service-key',
      storageBucket: 'media-test',
      vaultBucket: 'vault-test',
    });
    expect(isSupabaseConfigured()).toBe(true);
    expect(getSupabaseConfigDiagnostic()).toEqual({
      hasRawUrl: true,
      hasNormalizedUrl: true,
      hasKey: true,
      isAnonKey: false,
    });
  });
});
