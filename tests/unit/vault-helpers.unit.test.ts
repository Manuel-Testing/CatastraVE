import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocks.createClient }));

const dataUrl = 'data:application/pdf;base64,JVBERi0xLjQKJSVFT0Y=';
const tenantId = 'tenant-a';
const actorId = 'actor-a';
const key = '11111111-1111-4111-8111-111111111111.pdf';
const property = () => ({ id: 'property-a', tenantId, recaudosPrivados: [{ storageKey: key }] } as any);
const context = (p = property()) => ({ tenantId, actorId, property: p });

function setupStorage() {
  const download = vi.fn().mockResolvedValue({ data: { arrayBuffer: async () => Buffer.from('pdf-content') }, error: null });
  const upload = vi.fn().mockResolvedValue({ data: { path: 'uploaded' }, error: null });
  const remove = vi.fn().mockResolvedValue({ data: [], error: null });
  const from = vi.fn(() => ({ download, upload, remove }));
  mocks.createClient.mockReturnValue({ storage: { from, listBuckets: vi.fn().mockResolvedValue({ data: [{ id: 'property-media' }, { id: 'property-vault' }] }), updateBucket: vi.fn().mockResolvedValue({ error: null }) } });
  process.env.SUPABASE_URL = 'https://vault-test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';
  process.env.SUPABASE_STORAGE_BUCKET = 'property-media';
  process.env.SUPABASE_VAULT_BUCKET = 'property-vault';
  return { from, download, upload, remove };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe('vault helpers structural guards', () => {
  it('reads allowed key from Storage and returns buffer', async () => {
    const storage = setupStorage();
    const { readVaultFileBufferAsync } = await import('../../server/media');
    const result = await readVaultFileBufferAsync(key, context());
    expect(storage.from).toHaveBeenCalledWith('property-vault');
    expect(storage.download).toHaveBeenCalledWith(key);
    expect(result).toEqual(Buffer.from('pdf-content'));
  });

  it.each([
    ['tenant mismatch', (p: any) => ({ ...p, tenantId: 'tenant-b' }), 'tenant-mismatch'],
    ['key not listed', (p: any) => ({ ...p, recaudosPrivados: [] }), 'key-not-owned'],
  ])('rejects read on %s without Storage access and logs safe context', async (_label, alter, reason) => {
    const storage = setupStorage();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { readVaultFileBufferAsync } = await import('../../server/media');
    expect(await readVaultFileBufferAsync(key, context((alter as (p: any) => any)(property())))).toBeNull();
    expect(storage.from).not.toHaveBeenCalled();
    const log = warn.mock.calls.flat().join(' ');
    expect(log).toContain('[vault-guard]');
    expect(log).toContain(tenantId);
    expect(log).toContain(actorId);
    expect(log).toContain('property-a');
    expect(log).toContain(reason as string);
    expect(log).not.toContain(dataUrl);
    expect(log).not.toContain('JVBERi0x');
    warn.mockRestore();
  });

  it('deletes an owned key using Storage', async () => {
    const storage = setupStorage();
    const { deleteVaultFile } = await import('../../server/media');
    deleteVaultFile(key, context());
    expect(storage.from).toHaveBeenCalledWith('property-vault');
    expect(storage.remove).toHaveBeenCalledWith([key]);
  });

  it.each([
    ['tenant mismatch', (p: any) => ({ ...p, tenantId: 'tenant-b' }), 'tenant-mismatch'],
    ['key not listed', (p: any) => ({ ...p, recaudosPrivados: [] }), 'key-not-owned'],
  ])('rejects delete on %s without Storage access', async (_label, alter, reason) => {
    const storage = setupStorage();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { deleteVaultFile } = await import('../../server/media');
    deleteVaultFile(key, context((alter as (p: any) => any)(property())));
    expect(storage.from).not.toHaveBeenCalled();
    expect(warn.mock.calls.flat().join(' ')).toContain('[vault-guard]');
    expect(warn.mock.calls.flat().join(' ')).toContain(reason as string);
    warn.mockRestore();
  });

  it('uploads valid document with allowed context', async () => {
    const storage = setupStorage();
    const { persistPrivateVaultFileAsync } = await import('../../server/media');
    const result = await persistPrivateVaultFileAsync(dataUrl, context());
    expect(result?.storageKey).toMatch(/^[a-f0-9-]{36}\.pdf$/);
    expect(storage.from).toHaveBeenCalledWith('property-vault');
    expect(storage.upload).toHaveBeenCalledWith(result?.storageKey, expect.any(Buffer), expect.objectContaining({ contentType: 'application/pdf' }));
  });

  it('rejects upload for another tenant before Storage and logs without document data', async () => {
    const storage = setupStorage();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { persistPrivateVaultFileAsync } = await import('../../server/media');
    expect(await persistPrivateVaultFileAsync(dataUrl, context({ ...property(), tenantId: 'tenant-b' }))).toBeNull();
    expect(storage.from).not.toHaveBeenCalled();
    const log = warn.mock.calls.flat().join(' ');
    expect(log).toContain('[vault-guard]');
    expect(log).toContain('tenant-mismatch');
    expect(log).toContain(tenantId);
    expect(log).toContain(actorId);
    expect(log).toContain('property-a');
    expect(log).not.toContain(dataUrl);
    expect(log).not.toContain('JVBERi0x');
    warn.mockRestore();
  });
});
