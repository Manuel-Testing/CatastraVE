import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

const imageDataUri =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

beforeEach(() => {
  vi.resetModules();
  process.env.SUPABASE_URL = 'https://media-upload-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'property-media';
  process.env.SUPABASE_VAULT_BUCKET = 'property-vault';
});

describe('Supabase image persistence failures', () => {
  it('throws a storage error instead of returning a success fallback after upload rejection', async () => {
    const storage = {
      listBuckets: vi.fn().mockResolvedValue({
        data: [{ id: 'property-media' }, { id: 'property-vault' }],
        error: null,
      }),
      updateBucket: vi.fn().mockResolvedValue({ data: null, error: null }),
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'simulated upload rejection' },
        }),
      })),
    };
    mocks.createClient.mockReturnValue({ storage });
    const { MediaStorageError, persistImageAssetAsync } = await import('../../server/media');

    await expect(persistImageAssetAsync(imageDataUri, '/fallback.jpg'))
      .rejects.toBeInstanceOf(MediaStorageError);
  });

  it('fails closed instead of writing locally when configured Supabase has no admin client', async () => {
    mocks.createClient.mockReturnValue(null);
    const { MediaStorageError, persistImageAssetAsync } = await import('../../server/media');

    await expect(persistImageAssetAsync(imageDataUri, '/fallback.jpg'))
      .rejects.toBeInstanceOf(MediaStorageError);
  });
});
