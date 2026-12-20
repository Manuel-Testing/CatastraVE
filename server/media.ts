import type { Property } from '../src/types/property';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import {
  MAX_IMAGE_BYTES,
  MAX_VAULT_BYTES,
  UPLOADS_DIR,
  VAULT_DIR,
} from './config';
import {
  SUPABASE_MEDIA_BUCKET,
  SUPABASE_VAULT_BUCKET,
  ensureSupabaseBuckets,
  getSupabaseAdmin,
  isSupabaseEnabled,
} from './supabase';

const SAFE_MEDIA_FILENAME = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
const SAFE_VAULT_FILENAME = /^[a-f0-9-]{36}\.(pdf|jpg|png|webp)$/;

export class MediaStorageError extends Error {
  readonly code = 'MEDIA_STORAGE_UNAVAILABLE';
  readonly status = 503;

  constructor() {
    super('No se pudo guardar la imagen en el almacenamiento. Intenta nuevamente.');
    this.name = 'MediaStorageError';
  }
}

const MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

function detectImageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function detectVaultExtension(
  buf: Buffer
): 'pdf' | 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  return detectImageExtension(buf);
}

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function parseValidatedImageDataUri(imageUrl: string): {
  buffer: Buffer;
  ext: 'jpg' | 'png' | 'webp';
} | null {
  const match = imageUrl.match(
    /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    return null;
  }

  const detectedExt = detectImageExtension(buffer);
  if (!detectedExt) return null;

  return { buffer, ext: detectedExt };
}

function extractSupabaseMediaObjectKey(mediaUrl: string): string | null {
  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const idx = mediaUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawKey = mediaUrl.slice(idx + marker.length).split('?')[0];
  return SAFE_MEDIA_FILENAME.test(rawKey) ? rawKey : null;
}

/**
 * Synchronous local disk persistence for local fallback / store migration.
 */
export function persistDataUriImageIfNeeded(
  imageUrl: string,
  fallbackUrl: string
): string {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/')) {
    return imageUrl;
  }

  try {
    const parsed = parseValidatedImageDataUri(imageUrl);
    if (!parsed) return fallbackUrl;

    ensureDir(UPLOADS_DIR);
    const filename = `${crypto.randomUUID()}.${parsed.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);

    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return fallbackUrl;
    }

    fs.writeFileSync(targetPath, parsed.buffer);
    return `/api/media/${filename}`;
  } catch (err) {
    console.error('Error guardando imagen multimedia:', err);
    return fallbackUrl;
  }
}

/**
 * Persists a validated image data URI to Supabase Storage (when enabled) or local disk.
 */
export async function persistImageAssetAsync(
  imageUrl: string,
  fallbackUrl: string
): Promise<string> {
  if (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/')) {
    return imageUrl;
  }

  if (!isSupabaseEnabled()) {
    return persistDataUriImageIfNeeded(imageUrl, fallbackUrl);
  }

  try {
    const parsed = parseValidatedImageDataUri(imageUrl);
    if (!parsed) return fallbackUrl;

    const client = getSupabaseAdmin();
    if (!client) throw new MediaStorageError();

    await ensureSupabaseBuckets();
    const filename = `${crypto.randomUUID()}.${parsed.ext}`;
    const { error } = await client.storage
      .from(SUPABASE_MEDIA_BUCKET)
      .upload(filename, parsed.buffer, {
        contentType: MIME_MAP[parsed.ext] || 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });

    if (error) {
      console.error('[Supabase Storage] Error subiendo imagen:', error.message);
      throw new MediaStorageError();
    }

    return `/api/media/${filename}`;
  } catch (err) {
    if (err instanceof MediaStorageError) throw err;
    console.error('[Supabase Storage] Excepción subiendo imagen:', err);
    throw new MediaStorageError();
  }
}

export function deleteMediaFileIfUnused(
  mediaUrl: string,
  remainingUrls: string[]
): void {
  if (!mediaUrl || remainingUrls.includes(mediaUrl)) return;

  const prefix = '/api/media/';
  if (mediaUrl.startsWith(prefix)) {
    const filename = mediaUrl.slice(prefix.length);
    if (!SAFE_MEDIA_FILENAME.test(filename)) return;

    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;

    fs.promises.unlink(resolved).catch(() => {
      // Ignore if file already removed
    });
    if (isSupabaseEnabled()) {
      const client = getSupabaseAdmin();
      if (client) {
        void client.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .remove([filename])
          .catch(() => {
            // Ignore cleanup failure
          });
      }
    }
    return;
  }

  if (isSupabaseEnabled()) {
    const objectKey = extractSupabaseMediaObjectKey(mediaUrl);
    if (!objectKey) return;
    const client = getSupabaseAdmin();
    if (!client) return;
    void client.storage
      .from(SUPABASE_MEDIA_BUCKET)
      .remove([objectKey])
      .catch(() => {
        // Ignore cleanup failure
      });
  }
}

export function serveMediaFile(req: Request, res: Response): void {
  const filename = String(req.params.filename || '');
  if (!SAFE_MEDIA_FILENAME.test(filename)) {
    res.status(400).json({ error: 'Nombre de archivo multimedia inválido.' });
    return;
  }

  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(403).json({ error: 'Ruta de archivo denegada.' });
    return;
  }

  if (!fs.existsSync(resolved)) {
    if (isSupabaseEnabled()) {
      const client = getSupabaseAdmin();
      if (client) {
        void client.storage
          .from(SUPABASE_MEDIA_BUCKET)
          .download(filename)
          .then(({ data, error }) => {
            if (error || !data) {
              res.status(404).json({ error: 'Imagen no encontrada.' });
              return;
            }
            void data.arrayBuffer().then((buffer) => {
              const ext = filename.split('.').pop() ?? 'jpg';
              res.setHeader(
                'Content-Type',
                MIME_MAP[ext] || 'application/octet-stream'
              );
              res.setHeader(
                'Cache-Control',
                'private, no-store'
              );
              res.setHeader('X-Content-Type-Options', 'nosniff');
              res.send(Buffer.from(buffer));
            });
          })
          .catch((error) => {
            console.error('[Supabase Storage] Error descargando imagen:', error);
            res.status(500).json({ error: 'No se pudo cargar la imagen.' });
          });
        return;
      }
    }
    res.status(404).json({ error: 'Imagen no encontrada.' });
    return;
  }

  const ext = filename.split('.').pop() ?? 'jpg';
  res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
  res.setHeader(
    'Cache-Control',
    'private, no-store'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
}

function parseValidatedVaultDataUri(dataUrl: string): {
  buffer: Buffer;
  ext: 'pdf' | 'jpg' | 'png' | 'webp';
  mimeType: string;
} | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(
    /^data:(application\/pdf|image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) return null;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_VAULT_BYTES) {
    return null;
  }

  const detectedExt = detectVaultExtension(buffer);
  if (!detectedExt) return null;

  return {
    buffer,
    ext: detectedExt,
    mimeType: MIME_MAP[detectedExt] || 'application/octet-stream',
  };
}

/**
 * Private Vault Storage (PDF/Images strictly isolated outside public /api/media).
 */
export function persistPrivateVaultFile(dataUrl: string): {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
} | null {
  try {
    const parsed = parseValidatedVaultDataUri(dataUrl);
    if (!parsed) return null;

    ensureDir(VAULT_DIR);
    const storageKey = `${crypto.randomUUID()}.${parsed.ext}`;
    const targetPath = path.resolve(VAULT_DIR, storageKey);
    if (!targetPath.startsWith(VAULT_DIR + path.sep)) {
      return null;
    }

    fs.writeFileSync(targetPath, parsed.buffer);
    return {
      storageKey,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.buffer.length,
    };
  } catch (err) {
    console.error('Error guardando documento privado en bóveda:', err);
    return null;
  }
}

type VaultContext = { tenantId: string; actorId: string; property: Property };

function vaultGuard(context: VaultContext, storageKey?: string): boolean {
  const propertyTenantId = context.property.tenantId;
  const reason = !context.tenantId || !context.actorId || !context.property.id ? 'missing-context'
    : propertyTenantId !== context.tenantId ? 'tenant-mismatch'
    : storageKey && !(context.property.recaudosPrivados ?? []).some((doc) => doc.storageKey === storageKey) ? 'key-not-owned' : null;
  if (!reason) return true;
  console.warn('[vault-guard]', JSON.stringify({ tenantId: context.tenantId, actorId: context.actorId, propertyId: context.property.id, storageKey, reason }));
  return false;
}

export async function persistPrivateVaultFileAsync(dataUrl: string, context: VaultContext): Promise<{
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
} | null> {
  if (!vaultGuard(context)) return null;
  if (!isSupabaseEnabled()) {
    return persistPrivateVaultFile(dataUrl);
  }

  try {
    const parsed = parseValidatedVaultDataUri(dataUrl);
    if (!parsed) return null;

    const client = getSupabaseAdmin();
    if (!client) return persistPrivateVaultFile(dataUrl);

    await ensureSupabaseBuckets();
    const storageKey = `${crypto.randomUUID()}.${parsed.ext}`;
    const { error } = await client.storage
      .from(SUPABASE_VAULT_BUCKET)
      .upload(storageKey, parsed.buffer, {
        contentType: parsed.mimeType,
        upsert: false,
      });

    if (error) {
      console.error('[Supabase Vault] Error subiendo documento:', error.message);
      return null;
    }

    return {
      storageKey,
      mimeType: parsed.mimeType,
      sizeBytes: parsed.buffer.length,
    };
  } catch (err) {
    console.error('[Supabase Vault] Excepción subiendo documento:', err);
    return null;
  }
}

export function resolveVaultFilePath(storageKey: string): string | null {
  if (!SAFE_VAULT_FILENAME.test(storageKey)) return null;
  const resolved = path.resolve(VAULT_DIR, storageKey);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

export async function readVaultFileBufferAsync(
  storageKey: string,
  context: VaultContext
): Promise<Buffer | null> {
  if (!vaultGuard(context, storageKey)) return null;
  if (!SAFE_VAULT_FILENAME.test(storageKey)) return null;

  if (isSupabaseEnabled()) {
    const client = getSupabaseAdmin();
    if (!client) return null;
    const { data, error } = await client.storage
      .from(SUPABASE_VAULT_BUCKET)
      .download(storageKey);
    if (error || !data) return null;
    const arrBuf = await data.arrayBuffer();
    return Buffer.from(arrBuf);
  }

  const resolved = resolveVaultFilePath(storageKey);
  if (!resolved) return null;
  try {
    return await fs.promises.readFile(resolved);
  } catch {
    return null;
  }
}

export function deleteVaultFile(storageKey: string, context: VaultContext): void {
  if (!vaultGuard(context, storageKey)) return;
  if (!SAFE_VAULT_FILENAME.test(storageKey)) return;

  if (isSupabaseEnabled()) {
    const client = getSupabaseAdmin();
    if (client) {
      void client.storage
        .from(SUPABASE_VAULT_BUCKET)
        .remove([storageKey])
        .catch(() => {
          // Ignore if already deleted
        });
    }
    return;
  }

  const resolved = path.resolve(VAULT_DIR, storageKey);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) return;
  fs.promises.unlink(resolved).catch(() => {
    // Ignore if already deleted
  });
}
