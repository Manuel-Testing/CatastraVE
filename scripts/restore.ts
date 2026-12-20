import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { getSupabaseAdmin, syncAllToSupabase } from '../server/supabase';
import { readSupabaseEnv } from '../server/supabaseEnv';
import {
  assertManifestFile,
  decryptBackupBuffer,
  normalizeArchivePath,
  parseBackupDatabase,
  parseBackupManifest,
  parseBackupEncryptionKey,
  sha256,
  type BackupDatabase,
  type BackupManifest,
} from './backup-common';

type RestoreTarget = 'local' | 'supabase' | 'auto';

export interface CliOptions {
  archivePath: string;
  target: RestoreTarget;
  confirmed: boolean;
  /** Test-only override; CLI restores always use the project .data directory. */
  dataDir?: string;
  /** Test-only override for the backup encryption key. */
  encryptionKey?: string;
}

interface VerifiedAsset {
  archivePath: string;
  data: Buffer;
}

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const localDataDir = path.join(projectRoot, '.data');

function parseCliOptions(argv: string[]): CliOptions {
  let archivePath = '';
  let target: RestoreTarget = 'auto';
  let confirmed = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--confirm') {
      confirmed = true;
      continue;
    }
    if (argument === '--target') {
      const value = argv[index + 1];
      if (value !== 'local' && value !== 'supabase' && value !== 'auto') {
        throw new Error('--target debe ser local, supabase o auto.');
      }
      target = value;
      index += 1;
      continue;
    }
    if (argument === '--help' || argument === '-h') {
      console.log(
        'Uso: bun scripts/restore.ts <archivo.zip> --confirm [--target local|supabase|auto]'
      );
      process.exit(0);
    }
    if (!argument.startsWith('-') && !archivePath) {
      archivePath = argument;
      continue;
    }
    throw new Error(`Argumento no reconocido: ${argument}`);
  }

  if (!archivePath) {
    throw new Error('Debes indicar el archivo ZIP de backup.');
  }
  if (!confirmed) {
    throw new Error(
      'El restore exige --confirm para evitar una restauración accidental.'
    );
  }
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_RESTORE !== 'true'
  ) {
    throw new Error(
      'En producción el restore exige además ALLOW_RESTORE=true.'
    );
  }

  return {
    archivePath: path.resolve(projectRoot, archivePath),
    target,
    confirmed,
  };
}

function readRequiredEntry(zip: AdmZip, entryName: string): Buffer {
  const entry = zip.getEntry(entryName);
  if (!entry) {
    throw new Error(`El backup no contiene ${entryName}.`);
  }
  return entry.getData();
}

function verifyArchive(
  archivePath: string,
  encryptionKey?: string
): {
  database: BackupDatabase;
  manifest: BackupManifest;
  assets: VerifiedAsset[];
} {
  if (!fs.existsSync(archivePath)) {
    throw new Error('El archivo de backup no existe.');
  }

  const archiveData = fs.readFileSync(archivePath);
  const key = parseBackupEncryptionKey(
    encryptionKey ?? process.env.BACKUP_ENCRYPTION_KEY
  );
  const zip = new AdmZip(decryptBackupBuffer(archiveData, key));
  const manifest = parseBackupManifest(
    readRequiredEntry(zip, 'manifest.json').toString('utf8')
  );
  const databaseBuffer = readRequiredEntry(zip, 'database.json');
  const databaseDigest = sha256(databaseBuffer);
  if (databaseDigest !== manifest.databaseSha256) {
    throw new Error('La integridad de database.json no coincide con el manifiesto.');
  }
  const database = parseBackupDatabase(databaseBuffer.toString('utf8'));

  const assets: VerifiedAsset[] = [];
  for (const expected of manifest.files) {
    const archivePathInZip = normalizeArchivePath(expected.path);
    const data = readRequiredEntry(zip, archivePathInZip);
    assertManifestFile(
      manifest,
      archivePathInZip,
      data.length,
      sha256(data)
    );
    assets.push({ archivePath: archivePathInZip, data });
  }

  return { database, manifest, assets };
}

function writeFileAtomic(targetPath: string, data: Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const temporaryPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporaryPath, data, { mode: 0o600 });
  fs.renameSync(temporaryPath, targetPath);
}

function restoreLocal(
  database: BackupDatabase,
  assets: VerifiedAsset[],
  dataDir: string
): { records: number; files: number } {
  fs.mkdirSync(dataDir, { recursive: true });
  const databaseJson = `${JSON.stringify(database, null, 2)}\n`;
  writeFileAtomic(path.join(dataDir, 'store.json'), Buffer.from(databaseJson));

  for (const asset of assets) {
    const normalized = normalizeArchivePath(asset.archivePath);
    if (normalized.startsWith('media/')) {
      const relative = normalized.slice('media/'.length);
      writeFileAtomic(
        path.join(dataDir, 'uploads', ...relative.split('/')),
        asset.data
      );
    } else if (normalized.startsWith('vault/')) {
      const relative = normalized.slice('vault/'.length);
      writeFileAtomic(
        path.join(dataDir, 'vault', ...relative.split('/')),
        asset.data
      );
    } else {
      throw new Error(`Ruta de asset de backup no reconocida: ${normalized}`);
    }
  }

  return {
    records:
      database.tenants.length +
      database.users.length +
      database.properties.length +
      database.propertyReviews.length,
    files: assets.length,
  };
}

function contentTypeForPath(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.png') return 'image/png';
  if (extension === '.webp') return 'image/webp';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

async function restoreSupabase(
  database: BackupDatabase,
  assets: VerifiedAsset[]
): Promise<{ records: number; files: number }> {
  const client = getSupabaseAdmin();
  if (!client) {
    throw new Error(
      'Supabase no está configurado; usa --target local o define las variables requeridas.'
    );
  }

  await syncAllToSupabase(database);

  const env = readSupabaseEnv();
  for (const asset of assets) {
    const normalized = normalizeArchivePath(asset.archivePath);
    let bucket: string;
    let objectPath: string;
    if (normalized.startsWith('media/')) {
      bucket = env.storageBucket;
      objectPath = normalized.slice('media/'.length);
    } else if (normalized.startsWith('vault/')) {
      bucket = env.vaultBucket;
      objectPath = normalized.slice('vault/'.length);
    } else {
      throw new Error(`Ruta de asset de backup no reconocida: ${normalized}`);
    }

    const upload = await client.storage
      .from(bucket)
      .upload(objectPath, asset.data, {
        upsert: true,
        contentType: contentTypeForPath(objectPath),
      });
    if (upload.error) {
      throw new Error(`No se pudo restaurar ${objectPath}: ${upload.error.message}`);
    }
  }

  return {
    records:
      database.tenants.length +
      database.users.length +
      database.properties.length +
      database.propertyReviews.length,
    files: assets.length,
  };
}

export async function restoreBackup(options: CliOptions): Promise<{
  target: 'local' | 'supabase';
  records: number;
  files: number;
}> {
  if (!options.confirmed) {
    throw new Error('El restore exige --confirm.');
  }
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_RESTORE !== 'true'
  ) {
    throw new Error('En producción el restore exige ALLOW_RESTORE=true.');
  }

  const verified = verifyArchive(options.archivePath, options.encryptionKey);
  const supabaseAvailable = Boolean(
    readSupabaseEnv().url && readSupabaseEnv().serviceRoleKey
  );
  const target =
    options.target === 'auto'
      ? supabaseAvailable
        ? 'supabase'
        : 'local'
      : options.target;

  const result =
    target === 'supabase'
      ? await restoreSupabase(verified.database, verified.assets)
      : restoreLocal(
          verified.database,
          verified.assets,
          options.dataDir ?? localDataDir
        );

  return { target, ...result };
}

async function main(): Promise<void> {
  const options = parseCliOptions(process.argv.slice(2));
  const result = await restoreBackup(options);
  console.log(
    `Restore completado en ${result.target}: ${result.records} registros y ${result.files} archivos restaurados.`
  );
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((error) => {
    console.error(
      `No se pudo restaurar el backup: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  });
}
