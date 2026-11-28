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

const SAFE_MEDIA_FILENAME = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
const SAFE_VAULT_FILENAME = /^[a-f0-9-]{36}\.(pdf|jpg|png|webp)$/;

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

/**
 * Converts a validated base64 image data URI into a disk-backed media URL
 * (`/api/media/<uuid>.<ext>`) so store.json and /api/bootstrap stay tiny and fast.
 */
export function persistDataUriImageIfNeeded(
  imageUrl: string,
  fallbackUrl: string
): string {
  const match = imageUrl.match(
    /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) {
    return imageUrl;
  }

  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return fallbackUrl;
    }

    const detectedExt = detectImageExtension(buffer);
    if (!detectedExt) {
      return fallbackUrl;
    }

    ensureDir(UPLOADS_DIR);
    const filename = `${crypto.randomUUID()}.${detectedExt}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);

    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return fallbackUrl;
    }

    fs.writeFileSync(targetPath, buffer);
    return `/api/media/${filename}`;
  } catch (err) {
    console.error('Error guardando imagen multimedia:', err);
    return fallbackUrl;
  }
}

export function deleteMediaFileIfUnused(
  mediaUrl: string,
  remainingUrls: string[]
): void {
  const prefix = '/api/media/';
  if (!mediaUrl.startsWith(prefix)) return;
  if (remainingUrls.includes(mediaUrl)) return;

  const filename = mediaUrl.slice(prefix.length);
  if (!SAFE_MEDIA_FILENAME.test(filename)) return;

  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return;

  fs.promises.unlink(resolved).catch(() => {
    // Ignore if file already removed
  });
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
    res.status(404).json({ error: 'Imagen no encontrada.' });
    return;
  }

  const ext = filename.split('.').pop() ?? 'jpg';
  res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
}

/**
 * Private Vault Storage (PDF/Images strictly isolated outside public /api/media).
 */
export function persistPrivateVaultFile(dataUrl: string): {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
} | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(
    /^data:(application\/pdf|image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (!match) return null;

  try {
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_VAULT_BYTES) {
      return null;
    }

    const detectedExt = detectVaultExtension(buffer);
    if (!detectedExt) return null;

    ensureDir(VAULT_DIR);
    const storageKey = `${crypto.randomUUID()}.${detectedExt}`;
    const targetPath = path.resolve(VAULT_DIR, storageKey);
    if (!targetPath.startsWith(VAULT_DIR + path.sep)) {
      return null;
    }

    fs.writeFileSync(targetPath, buffer);
    return {
      storageKey,
      mimeType: MIME_MAP[detectedExt] || 'application/octet-stream',
      sizeBytes: buffer.length,
    };
  } catch (err) {
    console.error('Error guardando documento privado en bóveda:', err);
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

export function deleteVaultFile(storageKey: string): void {
  if (!SAFE_VAULT_FILENAME.test(storageKey)) return;
  const resolved = path.resolve(VAULT_DIR, storageKey);
  if (!resolved.startsWith(VAULT_DIR + path.sep)) return;
  fs.promises.unlink(resolved).catch(() => {
    // Ignore if already deleted
  });
}
