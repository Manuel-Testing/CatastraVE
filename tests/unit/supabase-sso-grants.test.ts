import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMock = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: supabaseMock.createClient }));

beforeAll(() => {
  process.env.SUPABASE_URL = 'https://sso-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sso-test-service-role-key-not-a-real-secret';
});

beforeEach(() => {
  vi.resetModules();
});

describe('Supabase SSO grant adapter', () => {
  it('inserts only the hashed grant and consumes through the atomic RPC', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn().mockImplementation((name: string) => Promise.resolve({
      data: name === 'consume_tenant_sso_grant'
        ? [{ tenant_id: 'tenant-a', user_id: 'user-a', token_version: 4 }]
        : 0,
      error: null,
    }));
    supabaseMock.createClient.mockReturnValue({
      storage: {},
      from: vi.fn(() => ({ insert })),
      rpc,
    });

    const { createTenantSsoGrant, consumeTenantSsoGrant } = await import('../../server/supabase');
    await createTenantSsoGrant({
      grantHash: 'a'.repeat(64),
      tenantId: 'tenant-a',
      userId: 'user-a',
      targetHost: 'office-a.example.test',
      stateHash: 'b'.repeat(64),
      tokenVersion: 4,
      expiresAt: '2026-12-17T00:01:00.000Z',
    });
    expect(rpc).toHaveBeenCalledWith('purge_expired_tenant_sso_grants');
    expect(insert).toHaveBeenCalledWith({
      grant_hash: 'a'.repeat(64),
      tenant_id: 'tenant-a',
      user_id: 'user-a',
      target_host: 'office-a.example.test',
      state_hash: 'b'.repeat(64),
      token_version: 4,
      expires_at: '2026-12-17T00:01:00.000Z',
    });

    await expect(consumeTenantSsoGrant({
      grantHash: 'a'.repeat(64),
      tenantId: 'tenant-a',
      targetHost: 'office-a.example.test',
      stateHash: 'b'.repeat(64),
    })).resolves.toEqual({ tenant_id: 'tenant-a', user_id: 'user-a', token_version: 4 });
    expect(rpc).toHaveBeenCalledWith('consume_tenant_sso_grant', {
      p_grant_hash: 'a'.repeat(64),
      p_tenant_id: 'tenant-a',
      p_target_host: 'office-a.example.test',
      p_state_hash: 'b'.repeat(64),
    });
  });

  it('treats an already consumed or invalid grant as no result', async () => {
    supabaseMock.createClient.mockReturnValue({
      storage: {},
      from: vi.fn(),
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
    const { consumeTenantSsoGrant } = await import('../../server/supabase');
    await expect(consumeTenantSsoGrant({
      grantHash: 'c'.repeat(64),
      tenantId: 'tenant-a',
      targetHost: 'office-a.example.test',
      stateHash: 'd'.repeat(64),
    })).resolves.toBeNull();
  });
});
