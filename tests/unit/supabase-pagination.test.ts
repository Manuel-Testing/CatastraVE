import { beforeAll, describe, expect, it, vi } from 'vitest';

const supabaseMock = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: supabaseMock.createClient,
}));

describe('Supabase pagination', () => {
  beforeAll(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY =
      'service-role-key-that-is-not-an-anon-key';
  });

  it('fetches every property page beyond the 1000-row limit', async () => {
    const rangeCalls: Array<{ table: string; from: number; to: number }> = [];
    const client = {
      storage: {
        listBuckets: vi.fn().mockResolvedValue({
          data: [{ id: 'property-media' }, { id: 'property-vault' }],
        }),
      },
      from(table: string) {
        return {
          select() {
            return this;
          },
          order() {
            return this;
          },
          async range(from: number, to: number) {
            rangeCalls.push({ table, from, to });
            if (table !== 'properties') {
              return { data: [], error: null };
            }
            const count = from === 0 ? 1000 : 1;
            const data = Array.from({ length: count }, (_, index) => ({
              id: `prop-${from + index}`,
              imagen_url: '/api/media/photo.jpg',
            }));
            return { data, error: null };
          },
        };
      },
    };
    supabaseMock.createClient.mockReturnValue(client);

    const { fetchAllFromSupabase } = await import('../../server/supabase');
    const result = await fetchAllFromSupabase({
      brandName: 'Test',
      tagline: 'Test',
      autoApproveAdvisors: false,
      contactWhatsapp: '',
    });

    expect(result?.properties).toHaveLength(1001);
    expect(rangeCalls.filter((call) => call.table === 'properties')).toEqual([
      { table: 'properties', from: 0, to: 999 },
      { table: 'properties', from: 1000, to: 1999 },
    ]);
  });
});
