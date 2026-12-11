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

  it('normalizes public Supabase media URLs to the tenant-filtered route', async () => {
    const { mapRowToProperty } = await import('../../server/supabase');
    const mediaFilename = '11111111-1111-4111-8111-111111111111.jpg';
    const row = {
      id: 'prop-test',
      tenant_id: 'tenant-test',
      owner_id: null,
      codigo: 'TEST-001',
      titulo: 'Test',
      operacion: 'Venta',
      tipo_inmueble: 'Apartamento',
      ciudad: 'Caracas',
      urbanizacion: '',
      precio_usd: 1,
      habitaciones: 1,
      banos: 1,
      puestos_estacionamiento: 0,
      metros_cuadrados: 1,
      imagen_url: `https://example.supabase.co/storage/v1/object/public/property-media/${mediaFilename}`,
      galeria_urls: [
        `https://example.supabase.co/storage/v1/object/public/property-media/${mediaFilename}`,
      ],
      documentos_verificados: false,
      servicios: {
        plantaElectrica: false,
        pozoAgua: false,
        fibraOptica: false,
        vigilancia247: false,
      },
      estado_legal: {
        fichaCatastral: '',
        solvenciaMunicipal: '',
        registroPublico: '',
        condominioSolvente: true,
        fechaAuditoria: '',
      },
      descripcion: '',
      asesor_nombre: '',
      asesor_telefono: '',
      estado_publicacion: 'publicada',
      is_demo: false,
      captacion_control: null,
      auditoria_broker: null,
      recaudos_privados: [],
      created_at: '',
    } satisfies Parameters<typeof mapRowToProperty>[0];

    const property = mapRowToProperty(row);
    expect(property.imagenUrl).toBe(`/api/media/${mediaFilename}`);
    expect(property.galeriaUrls).toEqual([`/api/media/${mediaFilename}`]);
  });
});
