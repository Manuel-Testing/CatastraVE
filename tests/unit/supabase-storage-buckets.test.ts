import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

async function loadEnsureBuckets(existing: Array<{ id: string; public?: boolean }>) {
  const storage = {
    listBuckets: vi.fn().mockResolvedValue({ data: existing, error: null }),
    createBucket: vi.fn().mockResolvedValue({ data: null, error: null }),
    updateBucket: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
  mocks.createClient.mockReturnValue({ storage });
  const { ensureSupabaseBuckets } = await import('../../server/supabase');
  return { ensureSupabaseBuckets, storage };
}

beforeEach(() => {
  vi.resetModules();
  process.env.SUPABASE_URL = 'https://storage-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'not-an-anon-service-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'property-media';
  process.env.SUPABASE_VAULT_BUCKET = 'property-vault';
});

describe('Supabase Storage bucket privacy configuration', () => {
  it('creates both missing buckets as private with their configured limits', async () => {
    const { ensureSupabaseBuckets, storage } = await loadEnsureBuckets([]);

    await ensureSupabaseBuckets();

    expect(storage.createBucket).toHaveBeenCalledWith('property-media', {
      public: false,
      fileSizeLimit: 4 * 1024 * 1024,
    });
    expect(storage.createBucket).toHaveBeenCalledWith('property-vault', {
      public: false,
      fileSizeLimit: 6 * 1024 * 1024,
    });
    expect(storage.updateBucket).not.toHaveBeenCalled();
  });

  it('forces an existing media bucket private and creates a missing private vault bucket', async () => {
    const { ensureSupabaseBuckets, storage } = await loadEnsureBuckets([
      { id: 'property-media', public: true },
    ]);

    await ensureSupabaseBuckets();

    expect(storage.updateBucket).toHaveBeenCalledWith('property-media', {
      public: false,
      fileSizeLimit: 4 * 1024 * 1024,
    });
    expect(storage.createBucket).toHaveBeenCalledWith('property-vault', {
      public: false,
      fileSizeLimit: 6 * 1024 * 1024,
    });
    expect(storage.createBucket).not.toHaveBeenCalledWith(
      'property-media',
      expect.anything()
    );
  });
});
