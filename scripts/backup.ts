import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipArchive } from 'archiver';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { BrandConfig, PropertyReview } from '../src/types/property';
import {
  getSupabaseAdmin,
  mapRowToProperty,
  mapRowToTenant,
  mapRowToUser,
} from '../server/supabase';
import {
  isLikelyAnonSupabaseKey,
  readSupabaseEnv,
} from '../server/supabaseEnv';
import {
  BACKUP_FORMAT_VERSION,
  type AssetOrigin,
  type BackupDatabase,
  type BackupFileEntry,
  type BackupManifest,
  encryptBackupBuffer,
  normalizeArchivePath,
  parseBackupEncryptionKey,
  sha256,
  sha256File,
} from './backup-common';

type BackupSource = 'local' | 'supabase' | 'auto';

export interface CliOptions {
  source: BackupSource;
  output?: string;
  /** Test-only override; CLI backups always use the project .data directory. */
  dataDir?: string;
  /** Test-only override for the staging directory root. */
  temporaryRoot?: string;
  /** Test-only override for the backup encryption key. */
  encryptionKey?: string;
}

interface Asset {
  archivePath: string;
  absolutePath: string;
  origin: AssetOrigin;
}

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const localDataDir = path.join(projectRoot, '.data');
const fixedZipDate = new Date('1980-01-01T00:00:00.000Z');

const defaultBrand: BrandConfig = {
  brandName: 'CatastraVE',
  tagline: 'Propiedades organizadas en Venezuela.',
  heroDescription: '',
  autoApproveAdvisors: false,
  commercialMode: 'marca_blanca' as BrandConfig['commercialMode'],
  contactWhatsapp: '',
  tenantSlug: 'catastrave',
  customDomain: '',
  logoUrl: '',
  primaryColor: '#0A192F',
  accentColor: '#059669',
  contactEmail: '',
  websiteUrl: '',
  instagramHandle: '',
  officeAddress: '',
  footerNote: '',
  exchangeRate: 46.5,
  exchangeRateLabel: 'Referencial Bs/USD',
};

function parseCliOptions(argv: string[]): CliOptions {
  let source: BackupSource = 'auto';
  let output: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--source') {
      const value = argv[index + 1];
      if (value !== 'local' && value !== 'supabase' && value !== 'auto') {
        throw new Error('--source debe ser local, supabase o auto.');
      }
      source = value;
      index += 1;
      continue;
    }
    if (argument === '--output') {
      output = argv[index + 1];
      if (!output) throw new Error('--output requiere una ruta de archivo.');
      index += 1;
      continue;
    }
    if (argument === '--help' || argument === '-h') {
      console.log(
        'Uso: bun scripts/backup.ts [--source local|supabase|auto] [--output archivo.zip]'
      );
      process.exit(0);
    }
    throw new Error(`Argumento no reconocido: ${argument}`);
  }

  return { source, output };
}

async function readLocalDatabase(dataDir: string): Promise<BackupDatabase> {
  const storePath = path.join(dataDir, 'store.json');
  if (!fs.existsSync(storePath)) {
    throw new Error(
      'No existe el almacén local .data/store.json. Usa --source supabase o inicializa el datastore.'
    );
  }

  const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<BackupDatabase>;
  if (
    !Array.isArray(parsed.tenants) ||
    !Array.isArray(parsed.users) ||
    !Array.isArray(parsed.properties)
  ) {
    throw new Error('El almacén local .data/store.json tiene un formato inválido.');
  }

  if (parsed.propertyReviews !== undefined && !Array.isArray(parsed.propertyReviews)) {
    throw new Error('El almacén local .data/store.json tiene propertyReviews inválido.');
  }
  if (parsed.propertyReviews === undefined) {
    console.warn(
      '[Backup] .data/store.json no contiene propertyReviews; se incluirá historial vacío.'
    );
  }

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 4,
    tenants: parsed.tenants,
    users: parsed.users,
    properties: parsed.properties,
    propertyReviews: parsed.propertyReviews ?? [],
  };
}

async function readSupabaseDatabase(
  client: SupabaseClient
): Promise<BackupDatabase> {
  const [tenantsResult, usersResult, propertiesResult, reviewsResult] = await Promise.all([
    client.from('tenants').select('*').order('created_at', { ascending: true }),
    client.from('users').select('*').order('created_at', { ascending: false }),
    client
      .from('properties')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('property_review')
      .select('*')
      .order('created_at', { ascending: true }),
  ]);

  if (tenantsResult.error) {
    throw new Error(`No se pudo exportar tenants: ${tenantsResult.error.message}`);
  }
  if (usersResult.error) {
    throw new Error(`No se pudo exportar users: ${usersResult.error.message}`);
  }
  if (propertiesResult.error) {
    throw new Error(
      `No se pudo exportar properties: ${propertiesResult.error.message}`
    );
  }
  if (reviewsResult.error) {
    throw new Error(
      `No se pudo exportar property_review: ${reviewsResult.error.message}`
    );
  }

  const propertyReviews: PropertyReview[] = ((reviewsResult.data ?? []) as Array<{
    id: string;
    tenant_id: string;
    property_id: string;
    decision: PropertyReview['decision'];
    notes: string | null;
    reviewer_id: string;
    reviewer_name: string;
    created_at: string;
  }>).map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    propertyId: row.property_id,
    decision: row.decision,
    notes: row.notes,
    reviewerId: row.reviewer_id,
    reviewerName: row.reviewer_name,
    createdAt: row.created_at,
  }));

  return {
    version: 4,
    tenants: (tenantsResult.data ?? []).map((row) =>
      mapRowToTenant(row as Parameters<typeof mapRowToTenant>[0], defaultBrand)
    ),
    users: (usersResult.data ?? []).map((row) =>
      mapRowToUser(row as Parameters<typeof mapRowToUser>[0])
    ),
    properties: (propertiesResult.data ?? []).map((row) =>
      mapRowToProperty(row as Parameters<typeof mapRowToProperty>[0])
    ),
    propertyReviews,
  };
}

function collectLocalAssets(dataDir: string): Asset[] {
  const assets: Asset[] = [];
  const roots: Array<{ directory: string; prefix: string }> = [
    { directory: path.join(dataDir, 'uploads'), prefix: 'media' },
    { directory: path.join(dataDir, 'vault'), prefix: 'vault' },
  ];

  function walk(directory: string, prefix: string): void {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolutePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(absolutePath, prefix);
        continue;
      }
      if (!entry.isFile()) continue;
      const relativePath = path
        .relative(roots.find((root) => absolutePath.startsWith(root.directory))!.directory, absolutePath)
        .split(path.sep)
        .join('/');
      assets.push({
        archivePath: normalizeArchivePath(`${prefix}/${relativePath}`),
        absolutePath,
        origin: 'local',
      });
    }
  }

  for (const root of roots) walk(root.directory, root.prefix);
  return assets;
}

async function listBucketObjects(
  client: SupabaseClient,
  bucket: string
): Promise<string[]> {
  const objects: string[] = [];

  async function walk(prefix: string, depth: number): Promise<void> {
    if (depth > 20) {
      throw new Error('La jerarquía del bucket Supabase excede la profundidad segura.');
    }
    const pageSize = 1000;
    const entries: Array<{ name: string; id?: string | null }> = [];
    let offset = 0;
    while (true) {
      const { data, error } = await client.storage
        .from(bucket)
        .list(prefix, { limit: pageSize, offset });
      if (error) {
        throw new Error(`No se pudo listar el bucket ${bucket}: ${error.message}`);
      }
      const page = data ?? [];
      entries.push(...page);
      if (page.length < pageSize) break;
      offset += page.length;
    }

    for (const item of entries) {
      const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id) {
        await walk(objectPath, depth + 1);
      } else {
        objects.push(objectPath);
      }
    }
  }

  await walk('', 0);
  return objects;
}

async function downloadSupabaseAssets(
  client: SupabaseClient,
  stagingDir: string
): Promise<Asset[]> {
  const env = readSupabaseEnv();
  const buckets: Array<{ bucket: string; prefix: string }> = [
    { bucket: env.storageBucket, prefix: 'media' },
    { bucket: env.vaultBucket, prefix: 'vault' },
  ];
  const assets: Asset[] = [];

  for (const target of buckets) {
    const objects = await listBucketObjects(client, target.bucket);
    for (const objectPath of objects) {
      const archivePath = normalizeArchivePath(`${target.prefix}/${objectPath}`);
      const download = await client.storage
        .from(target.bucket)
        .download(objectPath);
      if (download.error || !download.data) {
        throw new Error(
          `No se pudo descargar ${objectPath} del bucket ${target.bucket}.`
        );
      }
      const absolutePath = path.join(stagingDir, archivePath);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(
        absolutePath,
        Buffer.from(await download.data.arrayBuffer())
      );
      assets.push({ archivePath, absolutePath, origin: 'supabase' });
    }
  }

  return assets;
}

function mergeAssets(...groups: Asset[][]): Asset[] {
  const merged = new Map<string, Asset>();
  for (const group of groups) {
    for (const asset of group) merged.set(asset.archivePath, asset);
  }
  return [...merged.values()].sort((left, right) =>
    left.archivePath.localeCompare(right.archivePath)
  );
}

function buildOutputPath(requested?: string): string {
  if (requested) return path.resolve(projectRoot, requested);
  const timestamp = new Date()
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('Z', '');
  const backupDir = process.env.BACKUP_DIR
    ? path.resolve(projectRoot, process.env.BACKUP_DIR)
    : path.join(projectRoot, 'backups');
  return path.join(backupDir, `catastrave-${timestamp}.zip`);
}

function readAppVersion(): string {
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')
    ) as { version?: string };
    return packageJson.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export async function createBackup(
  options: CliOptions = { source: 'auto' }
): Promise<{ outputPath: string; fileCount: number }> {
  const encryptionKey = parseBackupEncryptionKey(
    options.encryptionKey ?? process.env.BACKUP_ENCRYPTION_KEY
  );
  if (process.env.NODE_ENV === 'production' && !encryptionKey) {
    throw new Error(
      'BACKUP_ENCRYPTION_KEY es obligatorio para crear backups en producción.'
    );
  }
  if (
    process.env.NODE_ENV === 'production' &&
    !options.output &&
    !process.env.BACKUP_DIR
  ) {
    throw new Error(
      'BACKUP_DIR es obligatorio para crear backups en producción.'
    );
  }

  const stagingRoot = options.temporaryRoot ?? os.tmpdir();
  fs.mkdirSync(stagingRoot, { recursive: true });
  const stagingDir = fs.mkdtempSync(
    path.join(stagingRoot, 'catastrave-backup-')
  );
  let temporaryOutput = '';

  try {
    const supabaseEnv = readSupabaseEnv();
    const canUseSupabase = Boolean(
      supabaseEnv.url && supabaseEnv.serviceRoleKey
    );
    if (
      (options.source === 'supabase' || (options.source === 'auto' && canUseSupabase)) &&
      isLikelyAnonSupabaseKey(supabaseEnv.serviceRoleKey)
    ) {
      throw new Error(
        'SUPABASE_SERVICE_ROLE_KEY no es una credencial service_role válida para backup.'
      );
    }

    const client = canUseSupabase ? getSupabaseAdmin() : null;
    if ((options.source === 'supabase' || (options.source === 'auto' && canUseSupabase)) && !client) {
      throw new Error('No se pudo inicializar el cliente Supabase.');
    }

    const dataDir = options.dataDir ?? localDataDir;
    const useRemoteDatabase =
      options.source === 'supabase' ||
      (options.source === 'auto' && Boolean(client));
    const database = useRemoteDatabase
      ? await readSupabaseDatabase(client!)
      : await readLocalDatabase(dataDir);

    let localAssets: Asset[] = [];
    let remoteAssets: Asset[] = [];
    if (options.source === 'local') {
      localAssets = collectLocalAssets(dataDir);
    } else if (options.source === 'supabase') {
      remoteAssets = await downloadSupabaseAssets(client!, stagingDir);
    } else {
      localAssets = collectLocalAssets(dataDir);
      if (client) remoteAssets = await downloadSupabaseAssets(client, stagingDir);
    }

    const assets = mergeAssets(localAssets, remoteAssets);
    const databaseJson = `${JSON.stringify(database, null, 2)}\n`;
    const databaseSha256 = sha256(databaseJson);

    const fileEntries: BackupFileEntry[] = [];
    for (const asset of assets) {
      const stat = fs.statSync(asset.absolutePath);
      fileEntries.push({
        path: asset.archivePath,
        sizeBytes: stat.size,
        sha256: await sha256File(asset.absolutePath),
        origin: asset.origin,
      });
    }

    const manifest: BackupManifest = {
      formatVersion: BACKUP_FORMAT_VERSION,
      createdAt: new Date().toISOString(),
      appVersion: readAppVersion(),
      source: {
        mode: options.source,
        database: useRemoteDatabase ? 'supabase' : 'local',
        mediaOrigins: [
          ...new Set(
            assets
              .filter((asset) => asset.archivePath.startsWith('media/'))
              .map((asset) => asset.origin)
          ),
        ],
        vaultOrigins: [
          ...new Set(
            assets
              .filter((asset) => asset.archivePath.startsWith('vault/'))
              .map((asset) => asset.origin)
          ),
        ],
      },
      databaseSha256,
      files: fileEntries,
    };

    const outputPath = buildOutputPath(options.output);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (fs.existsSync(outputPath)) {
      throw new Error('El archivo de salida ya existe; elige otra ruta.');
    }
    temporaryOutput = `${outputPath}.${process.pid}.tmp`;

    await new Promise<void>((resolve, reject) => {
      const output = fs.createWriteStream(temporaryOutput, { mode: 0o600 });
      const archive = new ZipArchive({ zlib: { level: 9 } });
      let settled = false;

      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        reject(error);
      };

      output.on('close', () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      output.on('error', fail);
      archive.on('warning', (warning: Error & { code?: string }) => {
        if (warning.code !== 'ENOENT') fail(warning);
      });
      archive.on('error', fail);

      archive.pipe(output);
      archive.append(databaseJson, { name: 'database.json', date: fixedZipDate });
      archive.append(`${JSON.stringify(manifest, null, 2)}\n`, {
        name: 'manifest.json',
        date: fixedZipDate,
      });
      for (const asset of assets) {
        archive.file(asset.absolutePath, {
          name: asset.archivePath,
          date: fixedZipDate,
          mode: 0o600,
        });
      }
      void archive.finalize();
    });

    const outputData = fs.readFileSync(temporaryOutput);
    const finalData = encryptionKey
      ? encryptBackupBuffer(outputData, encryptionKey)
      : outputData;
    fs.writeFileSync(temporaryOutput, finalData, { mode: 0o600 });
    fs.renameSync(temporaryOutput, outputPath);
    try {
      fs.chmodSync(outputPath, 0o600);
    } catch {
      // chmod is not meaningful on every Windows filesystem.
    }

    return { outputPath, fileCount: assets.length };
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    if (temporaryOutput && fs.existsSync(temporaryOutput)) {
      fs.rmSync(temporaryOutput, { force: true });
    }
  }
}

async function main(): Promise<void> {
  const options = parseCliOptions(process.argv.slice(2));
  const result = await createBackup(options);
  console.log(
    `Backup creado: ${result.outputPath} (${result.fileCount} archivos multimedia/bóveda).`
  );
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((error) => {
    console.error(
      `No se pudo crear el backup: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  });
}
