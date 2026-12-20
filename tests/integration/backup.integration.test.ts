import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Property, PropertyReview } from '../../src/types/property';
import type { StoredUser, TenantRecord } from '../../server/storage/types';
import { createBackup } from '../../scripts/backup';
import { restoreBackup } from '../../scripts/restore';
import { sha256 } from '../../scripts/backup-common';

const temporaryRoots: string[] = [];
const originalBackupDir = process.env.BACKUP_DIR;
const testEncryptionKey = '0123456789abcdef'.repeat(4);

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (originalBackupDir === undefined) {
    delete process.env.BACKUP_DIR;
  } else {
    process.env.BACKUP_DIR = originalBackupDir;
  }
});

function makeTemporaryRoot(): string {
  const temporaryRoot = path.join(process.cwd(), '.tmp-test');
  fs.mkdirSync(temporaryRoot, { recursive: true });
  const root = fs.mkdtempSync(
    path.join(temporaryRoot, 'catastrave-backup-test-')
  );
  temporaryRoots.push(root);
  return root;
}

describe('backup and restore', () => {
  it('round-trips the database, public media and private vault locally', async () => {
    const root = makeTemporaryRoot();
    const sourceDataDir = path.join(root, 'source-data');
    const restoredDataDir = path.join(root, 'restored-data');
    const archivePath = path.join(root, 'backup.zip');

    const tenant: TenantRecord = {
      id: 'tenant-backup',
      slug: 'agencia-backup',
      active: true,
      createdAt: new Date().toISOString(),
      brandConfig: {
        brandName: 'Agencia Backup',
        tagline: 'Respaldo verificable',
        autoApproveAdvisors: false,
        commercialMode: 'marca_blanca',
      },
    };

    const user: StoredUser = {
      id: 'user-backup',
      tenantId: tenant.id,
      name: 'Broker Backup',
      email: 'broker.backup@example.com',
      role: 'broker',
      phone: '584120000000',
      city: 'Caracas',
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: 'salt:hash',
      tokenVersion: 1,
    };

    const property = {
      id: 'property-backup',
      tenantId: tenant.id,
      ownerId: user.id,
      codigo: 'CCS-BACKUP-001',
      titulo: 'Propiedad de respaldo',
      operacion: 'Venta',
      tipoInmueble: 'Apartamento',
      ciudad: 'Caracas',
      urbanizacion: 'Prueba',
      descripcion: 'Propiedad creada para probar el ciclo de backup.',
      precioUsd: 100000,
      estadoPublicacion: 'pendiente_revision',
      documentosVerificados: false,
      servicios: {
        plantaElectrica: false,
        pozoAgua: false,
        fibraOptica: true,
        vigilancia247: false,
      },
      imagenUrl: '/api/media/photo.jpg',
      galeriaUrls: [],
      recaudosPrivados: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as unknown as Property;

    fs.mkdirSync(path.join(sourceDataDir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(sourceDataDir, 'vault'), { recursive: true });
    const propertyReview: PropertyReview = {
      id: 'review-backup',
      tenantId: tenant.id,
      propertyId: property.id,
      decision: 'aprobada',
      notes: 'Auditoría de respaldo',
      reviewerId: user.id,
      reviewerName: user.name,
      createdAt: '2026-01-02T00:00:00.000Z',
    };

    fs.writeFileSync(
      path.join(sourceDataDir, 'store.json'),
      JSON.stringify({
        version: 5,
        tenants: [tenant],
        users: [user],
        properties: [property],
        propertyReviews: [propertyReview],
      })
    );
    fs.writeFileSync(path.join(sourceDataDir, 'uploads', 'photo.jpg'), 'media-bytes');
    fs.writeFileSync(path.join(sourceDataDir, 'vault', 'document.pdf'), 'vault-bytes');

    const created = await createBackup({
      source: 'local',
      output: archivePath,
      dataDir: sourceDataDir,
      temporaryRoot: root,
      encryptionKey: testEncryptionKey,
    });
    expect(created.fileCount).toBe(2);
    expect(fs.existsSync(archivePath)).toBe(true);

    const restored = await restoreBackup({
      archivePath,
      target: 'local',
      confirmed: true,
      dataDir: restoredDataDir,
      encryptionKey: testEncryptionKey,
    });
    expect(restored).toMatchObject({ target: 'local', records: 4, files: 2 });

    const restoredStore = JSON.parse(
      fs.readFileSync(path.join(restoredDataDir, 'store.json'), 'utf8')
    ) as {
      tenants: TenantRecord[];
      users: StoredUser[];
      properties: Property[];
      propertyReviews: PropertyReview[];
    };
    expect(restoredStore.tenants).toHaveLength(1);
    expect(restoredStore.users).toHaveLength(1);
    expect(restoredStore.properties).toHaveLength(1);
    expect(restoredStore.propertyReviews).toEqual([propertyReview]);
    expect(fs.readFileSync(path.join(restoredDataDir, 'uploads', 'photo.jpg'), 'utf8')).toBe(
      'media-bytes'
    );
    expect(
      fs.readFileSync(path.join(restoredDataDir, 'vault', 'document.pdf'), 'utf8')
    ).toBe('vault-bytes');

    await expect(
      restoreBackup({
        archivePath,
        target: 'local',
        confirmed: true,
        dataDir: path.join(root, 'wrong-key-restored-data'),
        encryptionKey: 'fedcba9876543210'.repeat(4),
      })
    ).rejects.toThrow(/descifrar/i);
  });

  it('uses BACKUP_DIR for the default output path', async () => {
    const root = makeTemporaryRoot();
    const sourceDataDir = path.join(root, 'source-data');
    const backupDir = path.join(root, 'persistent-backups');
    process.env.BACKUP_DIR = backupDir;

    fs.mkdirSync(path.join(sourceDataDir, 'uploads'), { recursive: true });
    fs.writeFileSync(
      path.join(sourceDataDir, 'store.json'),
      JSON.stringify({ version: 5, tenants: [], users: [], properties: [] })
    );

    const created = await createBackup({
      source: 'local',
      dataDir: sourceDataDir,
      temporaryRoot: root,
    });

    expect(created.outputPath.startsWith(backupDir)).toBe(true);
    expect(fs.existsSync(created.outputPath)).toBe(true);
  });

  it('restores legacy backups without propertyReviews with an explicit warning', async () => {
    const root = makeTemporaryRoot();
    const sourceDataDir = path.join(root, 'source-data');
    const archivePath = path.join(root, 'legacy-backup.zip');
    fs.mkdirSync(path.join(sourceDataDir, 'uploads'), { recursive: true });
    fs.writeFileSync(
      path.join(sourceDataDir, 'store.json'),
      JSON.stringify({ version: 5, tenants: [], users: [], properties: [] })
    );
    await createBackup({
      source: 'local',
      output: archivePath,
      dataDir: sourceDataDir,
      temporaryRoot: root,
    });

    const AdmZip = (await import('adm-zip')).default;
    const zip = new AdmZip(archivePath);
    const databaseEntry = zip.getEntry('database.json');
    const manifestEntry = zip.getEntry('manifest.json');
    expect(databaseEntry).not.toBeNull();
    expect(manifestEntry).not.toBeNull();
    const database = JSON.parse(databaseEntry!.getData().toString('utf8')) as Record<string, unknown>;
    delete database.propertyReviews;
    const databaseBuffer = Buffer.from(`${JSON.stringify(database, null, 2)}\n`);
    const manifest = JSON.parse(manifestEntry!.getData().toString('utf8')) as {
      databaseSha256: string;
    };
    manifest.databaseSha256 = sha256(databaseBuffer);
    zip.updateFile('database.json', databaseBuffer);
    zip.updateFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
    zip.writeZip(archivePath);

    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const restoredDataDir = path.join(root, 'legacy-restored-data');
    const restored = await restoreBackup({
      archivePath,
      target: 'local',
      confirmed: true,
      dataDir: restoredDataDir,
    });
    expect(restored).toMatchObject({ target: 'local', records: 0, files: 0 });
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('Backup legacy sin propertyReviews')
    );
    const restoredStore = JSON.parse(
      fs.readFileSync(path.join(restoredDataDir, 'store.json'), 'utf8')
    ) as { propertyReviews: unknown[] };
    expect(restoredStore.propertyReviews).toEqual([]);
    warning.mockRestore();
  });

  it('rejects a backup whose file hash was modified', async () => {
    const root = makeTemporaryRoot();
    const sourceDataDir = path.join(root, 'source-data');
    const archivePath = path.join(root, 'backup.zip');

    fs.mkdirSync(path.join(sourceDataDir, 'uploads'), { recursive: true });
    fs.writeFileSync(
      path.join(sourceDataDir, 'store.json'),
      JSON.stringify({ version: 5, tenants: [], users: [], properties: [] })
    );
    fs.writeFileSync(path.join(sourceDataDir, 'uploads', 'photo.jpg'), 'original');

    await createBackup({
      source: 'local',
      output: archivePath,
      dataDir: sourceDataDir,
      temporaryRoot: root,
    });

    const AdmZip = (await import('adm-zip')).default;
    const zip = new AdmZip(archivePath);
    const manifestEntry = zip.getEntry('manifest.json');
    expect(manifestEntry).not.toBeNull();
    const manifest = JSON.parse(manifestEntry!.getData().toString('utf8')) as {
      files: Array<{ path: string; sha256: string }>;
    };
    manifest.files[0].sha256 = '0'.repeat(64);
    zip.updateFile('manifest.json', Buffer.from(JSON.stringify(manifest)));
    zip.writeZip(archivePath);

    const restoredDataDir = path.join(root, 'restored-data');
    await expect(
      restoreBackup({
        archivePath,
        target: 'local',
        confirmed: true,
        dataDir: restoredDataDir,
      })
    ).rejects.toThrow(/integridad/i);
    expect(fs.existsSync(path.join(restoredDataDir, 'store.json'))).toBe(false);
    expect(fs.existsSync(path.join(restoredDataDir, 'uploads'))).toBe(false);
    expect(fs.existsSync(path.join(restoredDataDir, 'vault'))).toBe(false);
  });
});
