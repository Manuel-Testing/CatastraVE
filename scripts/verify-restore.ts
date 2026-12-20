import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../server/supabase';
import { readSupabaseEnv } from '../server/supabaseEnv';
import {
  assertManifestFile,
  decryptBackupBuffer,
  normalizeArchivePath,
  parseBackupDatabase,
  parseBackupEncryptionKey,
  parseBackupManifest,
  sha256,
  type BackupDatabase,
  type BackupManifest,
} from './backup-common';

export type VerifyTarget = 'local' | 'supabase';
export interface VerifyCheck {
  name: string;
  pass: boolean;
  detail?: string;
  warning?: boolean;
}
export interface VerifyRestoreResult {
  checks: VerifyCheck[];
  summary: { passed: number; failed: number; warnings: number };
}
export interface VerifyRestoreOptions {
  zipPath: string;
  target: VerifyTarget;
  /** Test-only override; CLI verification always uses the project .data directory. */
  dataDir?: string;
}

interface ArchiveData {
  database: BackupDatabase;
  manifest: BackupManifest;
  assets: Map<string, Buffer>;
  warnings: string[];
}

interface AssetComparison {
  missing: string[];
  mismatched: string[];
  extra: string[];
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localDataDir = path.join(projectRoot, '.data');

type CountKey = 'tenants' | 'users' | 'properties' | 'propertyReviews';
type DatabaseCounts = Partial<Record<CountKey, number>>;

export function compareDatabaseCounts(
  backup: BackupDatabase,
  destination: DatabaseCounts
): { matches: boolean; detail: string } {
  const categories = [
    ['tenants', backup.tenants.length, destination.tenants],
    ['users', backup.users.length, destination.users],
    ['properties', backup.properties.length, destination.properties],
    ['propertyReviews', backup.propertyReviews.length, destination.propertyReviews],
  ] as const;
  const differences = categories
    .filter(([, expected, actual]) => actual !== expected)
    .map(([name, expected, actual]) => `${name}: backup=${expected}, destino=${actual ?? 'no disponible'}`);
  return {
    matches: differences.length === 0,
    detail: differences.length ? differences.join('; ') : 'Conteos coinciden para tenants, users, properties y propertyReviews.',
  };
}

export function checkReferentialIntegrity(database: BackupDatabase): string[] {
  const tenantIds = new Set(database.tenants.map((tenant) => tenant.id));
  const propertyIds = new Set(database.properties.map((property) => property.id));
  const userIds = new Set(database.users.map((user) => user.id));
  const errors: string[] = [];
  for (const property of database.properties) {
    if (!property.tenantId || !tenantIds.has(property.tenantId)) {
      errors.push(`property ${property.id}: tenantId ${property.tenantId} no existe en tenants`);
    }
  }
  for (const review of database.propertyReviews) {
    if (!tenantIds.has(review.tenantId)) {
      errors.push(`propertyReview ${review.id}: tenantId ${review.tenantId} no existe en tenants`);
    }
    if (!propertyIds.has(review.propertyId)) {
      errors.push(`propertyReview ${review.id}: propertyId ${review.propertyId} no existe en properties`);
    }
    if (!userIds.has(review.reviewerId)) {
      errors.push(`propertyReview ${review.id}: reviewerId ${review.reviewerId} no existe en users`);
    }
  }
  return errors;
}

export function compareAssetPaths(
  expectedPaths: string[],
  destinationPaths: string[],
  mismatchedPaths: string[] = []
): AssetComparison {
  const expected = new Set(expectedPaths);
  const actual = new Set(destinationPaths);
  return {
    missing: expectedPaths.filter((assetPath) => !actual.has(assetPath)),
    mismatched: mismatchedPaths,
    extra: destinationPaths.filter((assetPath) => !expected.has(assetPath)),
  };
}

function readArchive(zipPath: string): ArchiveData {
  if (!fs.existsSync(zipPath)) throw new Error(`No existe el archivo ZIP: ${zipPath}`);
  const archiveBytes = fs.readFileSync(zipPath);
  const key = parseBackupEncryptionKey(process.env.BACKUP_ENCRYPTION_KEY);
  const zip = new AdmZip(decryptBackupBuffer(archiveBytes, key));
  const manifestEntry = zip.getEntry('manifest.json');
  const databaseEntry = zip.getEntry('database.json');
  if (!manifestEntry) throw new Error('El backup no contiene manifest.json.');
  if (!databaseEntry) throw new Error('El backup no contiene database.json.');
  const manifest = parseBackupManifest(manifestEntry.getData().toString('utf8'));
  const databaseBytes = databaseEntry.getData();
  if (sha256(databaseBytes) !== manifest.databaseSha256) {
    throw new Error('Hash mismatch: la integridad de database.json no coincide con el manifiesto.');
  }
  const warnings: string[] = [];
  const originalWarn = console.warn;
  let database: BackupDatabase;
  try {
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    database = parseBackupDatabase(databaseBytes.toString('utf8'));
  } finally {
    console.warn = originalWarn;
  }
  const assets = new Map<string, Buffer>();
  for (const expected of manifest.files) {
    const archivePath = normalizeArchivePath(expected.path);
    if (!archivePath.startsWith('media/') && !archivePath.startsWith('vault/')) {
      throw new Error(`Ruta de asset no reconocida en manifest: ${archivePath}`);
    }
    const entry = zip.getEntry(archivePath);
    if (!entry) throw new Error(`El backup no contiene el asset declarado ${archivePath}.`);
    const data = entry.getData();
    assertManifestFile(manifest, archivePath, data.length, sha256(data));
    assets.set(archivePath, data);
  }
  return { database, manifest, assets, warnings };
}

function listLocalFiles(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else if (entry.isFile()) files.push(path.relative(root, absolute).split(path.sep).join('/'));
    }
  };
  walk(root);
  return files;
}

function localAssetFile(dataDir: string, archivePath: string): string {
  const normalized = normalizeArchivePath(archivePath);
  if (normalized.startsWith('media/')) {
    return path.join(dataDir, 'uploads', ...normalized.slice('media/'.length).split('/'));
  }
  if (normalized.startsWith('vault/')) {
    return path.join(dataDir, 'vault', ...normalized.slice('vault/'.length).split('/'));
  }
  throw new Error(`Ruta de asset no reconocida: ${normalized}`);
}

/**
 * Duplicado deliberado de backup.ts:listBucketObjects para mantener el CLI de verificación
 * desacoplado del flujo de creación. Deuda: extraer el helper compartido en un cambio futuro.
 */
async function listBucketObjects(client: SupabaseClient, bucket: string): Promise<string[]> {
  const objects: string[] = [];
  async function walk(prefix: string, depth: number): Promise<void> {
    if (depth > 20) throw new Error('La jerarquía del bucket Supabase excede la profundidad segura.');
    const pageSize = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await client.storage.from(bucket).list(prefix, { limit: pageSize, offset });
      if (error) throw new Error(`No se pudo listar el bucket ${bucket}: ${error.message}`);
      const page = data ?? [];
      for (const item of page) {
        const objectPath = prefix ? `${prefix}/${item.name}` : item.name;
        if (!item.id) await walk(objectPath, depth + 1);
        else objects.push(objectPath);
      }
      if (page.length < pageSize) break;
      offset += page.length;
    }
  }
  await walk('', 0);
  return objects;
}

function summarize(checks: VerifyCheck[]): VerifyRestoreResult['summary'] {
  return {
    passed: checks.filter((check) => check.pass && !check.warning).length,
    failed: checks.filter((check) => !check.pass).length,
    warnings: checks.filter((check) => check.warning).length,
  };
}

export async function verifyRestore(options: VerifyRestoreOptions): Promise<VerifyRestoreResult> {
  const checks: VerifyCheck[] = [];
  let archive: ArchiveData;
  try {
    archive = readArchive(path.resolve(projectRoot, options.zipPath));
    checks.push({ name: 'Integridad del ZIP', pass: true, detail: `database.json y ${archive.assets.size} assets coinciden con los hashes y tamaños del manifest.` });
    for (const warning of archive.warnings) {
      checks.push({ name: 'Compatibilidad del backup', pass: true, warning: true, detail: warning });
    }
  } catch (error) {
    checks.push({ name: 'Integridad del ZIP', pass: false, detail: error instanceof Error ? error.message : String(error) });
    return { checks, summary: summarize(checks) };
  }

  const referenceErrors = checkReferentialIntegrity(archive.database);
  checks.push({ name: 'Integridad referencial del backup', pass: referenceErrors.length === 0, detail: referenceErrors.length ? referenceErrors.join('; ') : 'FKs internas del backup consistentes.' });

  if (options.target === 'local') {
    const dataDir = options.dataDir ?? localDataDir;
    const storePath = path.join(dataDir, 'store.json');
    try {
      if (!fs.existsSync(storePath)) throw new Error(`No existe ${storePath}.`);
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<BackupDatabase>;
      const destination: DatabaseCounts = {
        tenants: Array.isArray(parsed.tenants) ? parsed.tenants.length : 0,
        users: Array.isArray(parsed.users) ? parsed.users.length : 0,
        properties: Array.isArray(parsed.properties) ? parsed.properties.length : 0,
        propertyReviews: Array.isArray(parsed.propertyReviews) ? parsed.propertyReviews.length : 0,
      };
      const countResult = compareDatabaseCounts(archive.database, destination);
      checks.push({ name: 'Conteos de registros', pass: countResult.matches, detail: countResult.detail });
    } catch (error) {
      checks.push({ name: 'Conteos de registros', pass: false, detail: error instanceof Error ? error.message : String(error) });
    }

    const expectedPaths = archive.manifest.files.map((file) => file.path);
    const localPaths = [
      ...listLocalFiles(path.join(dataDir, 'uploads')).map((file) => `media/${file}`),
      ...listLocalFiles(path.join(dataDir, 'vault')).map((file) => `vault/${file}`),
    ];
    const missing: string[] = [];
    const mismatched: string[] = [];
    for (const archivePath of expectedPaths) {
      const filePath = localAssetFile(dataDir, archivePath);
      if (!fs.existsSync(filePath)) {
        missing.push(archivePath);
        continue;
      }
      const data = fs.readFileSync(filePath);
      const expected = archive.manifest.files.find((file) => file.path === archivePath)!;
      if (data.length !== expected.sizeBytes || sha256(data) !== expected.sha256) mismatched.push(archivePath);
    }
    const comparison = compareAssetPaths(expectedPaths, localPaths, mismatched);
    checks.push({
      name: 'Assets locales',
      pass: comparison.missing.length === 0 && comparison.mismatched.length === 0,
      detail: comparison.missing.length || comparison.mismatched.length
        ? `Ausentes: ${comparison.missing.join(', ') || 'ninguno'}; hash/tamaño distinto: ${comparison.mismatched.join(', ') || 'ninguno'}.`
        : `${expectedPaths.length} assets presentes con hash y tamaño correctos.`,
    });
    if (comparison.extra.length) checks.push({ name: 'Objetos extra', pass: true, warning: true, detail: `${comparison.extra.length} archivos locales no declarados en el manifest: ${comparison.extra.slice(0, 20).join(', ')}${comparison.extra.length > 20 ? ', …' : ''}` });
  } else {
    const env = readSupabaseEnv();
    if (!env.url || !env.serviceRoleKey) {
      const message = 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY; no se intentó conectar.';
      checks.push({ name: 'Credenciales Supabase', pass: false, detail: message });
      checks.push({ name: 'Conteos de registros', pass: false, detail: message });
      checks.push({ name: 'Buckets Supabase privados', pass: false, detail: message });
      checks.push({ name: 'Assets Supabase', pass: false, detail: message });
    } else {
      const client = getSupabaseAdmin();
      if (!client) {
        const message = 'No se pudo inicializar el cliente Supabase.';
        checks.push({ name: 'Credenciales Supabase', pass: false, detail: message });
        checks.push({ name: 'Conteos de registros', pass: false, detail: message });
        checks.push({ name: 'Buckets Supabase privados', pass: false, detail: message });
        checks.push({ name: 'Assets Supabase', pass: false, detail: message });
      } else {
        checks.push({ name: 'Credenciales Supabase', pass: true, detail: 'Credenciales presentes; cliente inicializado.' });
        const tables = [
          ['tenants', 'tenants'], ['users', 'users'], ['properties', 'properties'], ['property_review', 'propertyReviews'],
        ] as const;
        try {
          const counts: DatabaseCounts = {};
          for (const [table, key] of tables) {
            const { data, error } = await client.from(table).select('id');
            if (error) throw new Error(`Tabla ${table}: ${error.message}`);
            counts[key] = Array.isArray(data) ? data.length : 0;
          }
          const countResult = compareDatabaseCounts(archive.database, counts);
          checks.push({ name: 'Conteos de registros', pass: countResult.matches, detail: countResult.detail });
        } catch (error) {
          checks.push({ name: 'Conteos de registros', pass: false, detail: error instanceof Error ? error.message : String(error) });
        }

        const mediaBucket = env.storageBucket;
        const vaultBucket = env.vaultBucket;
        let bucketsPass = false;
        let bucketsDetail = '';
        try {
          const bucketResult = await client.storage.listBuckets();
          const buckets = bucketResult.data ?? [];
          const mediaInfo = buckets.find((bucket) => bucket.name === mediaBucket || bucket.id === mediaBucket);
          const vaultInfo = buckets.find((bucket) => bucket.name === vaultBucket || bucket.id === vaultBucket);
          const bucketIssues = [
            bucketResult.error?.message ? `listBuckets: ${bucketResult.error.message}` : '',
            !mediaInfo ? `No existe bucket ${mediaBucket}` : mediaInfo.public !== false ? `${mediaBucket} no se confirmó privado` : '',
            !vaultInfo ? `No existe bucket ${vaultBucket}` : vaultInfo.public !== false ? `${vaultBucket} no se confirmó privado` : '',
          ].filter(Boolean);
          bucketsPass = bucketIssues.length === 0;
          bucketsDetail = bucketIssues.length ? bucketIssues.join('; ') : `${mediaBucket} y ${vaultBucket} existen y son privados.`;
        } catch (error) {
          bucketsDetail = error instanceof Error ? error.message : String(error);
        }
        checks.push({ name: 'Buckets Supabase privados', pass: bucketsPass, detail: bucketsDetail });

        const expectedPaths = archive.manifest.files.map((file) => file.path);
        const destinationPaths: string[] = [];
        const missing: string[] = [];
        const mismatched: string[] = [];
        try {
          const objectLists = await Promise.all([
            listBucketObjects(client, mediaBucket),
            listBucketObjects(client, vaultBucket),
          ]);
          destinationPaths.push(...objectLists[0].map((item) => `media/${item}`), ...objectLists[1].map((item) => `vault/${item}`));
          for (const archivePath of expectedPaths) {
            const normalized = normalizeArchivePath(archivePath);
            const isMedia = normalized.startsWith('media/');
            const objectPath = normalized.slice(isMedia ? 'media/'.length : 'vault/'.length);
            const bucket = isMedia ? mediaBucket : vaultBucket;
            const download = await client.storage.from(bucket).download(objectPath);
            if (download.error || !download.data) {
              missing.push(archivePath);
              continue;
            }
            const bytes = Buffer.from(await download.data.arrayBuffer());
            const expected = archive.manifest.files.find((file) => file.path === archivePath)!;
            if (bytes.length !== expected.sizeBytes || sha256(bytes) !== expected.sha256) mismatched.push(archivePath);
          }
          const comparison = compareAssetPaths(expectedPaths, destinationPaths, mismatched);
          const assetIssues = [...comparison.missing, ...missing];
          checks.push({ name: 'Assets Supabase', pass: assetIssues.length === 0 && comparison.mismatched.length === 0, detail: assetIssues.length || comparison.mismatched.length ? `Ausentes: ${[...new Set(assetIssues)].join(', ') || 'ninguno'}; hash/tamaño distinto: ${comparison.mismatched.join(', ') || 'ninguno'}.` : `${expectedPaths.length} assets presentes con hash y tamaño correctos.` });
          if (comparison.extra.length) checks.push({ name: 'Objetos extra', pass: true, warning: true, detail: `${comparison.extra.length} objetos Supabase no declarados en el manifest: ${comparison.extra.slice(0, 20).join(', ')}${comparison.extra.length > 20 ? ', …' : ''}` });
        } catch (error) {
          checks.push({ name: 'Assets Supabase', pass: false, detail: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  }

  return { checks, summary: summarize(checks) };
}

function parseCliOptions(argv: string[]): Omit<VerifyRestoreOptions, 'dataDir'> {
  let zipPath = '';
  let target: VerifyTarget | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--target') {
      const value = argv[index + 1];
      if (value !== 'local' && value !== 'supabase') throw new Error('--target debe ser local o supabase.');
      target = value;
      index += 1;
    } else if (argument === '--help' || argument === '-h') {
      console.log('Uso: bun run verify:restore -- <archivo.zip> --target local|supabase');
      process.exit(0);
    } else if (!argument.startsWith('-') && !zipPath) {
      zipPath = argument;
    } else {
      throw new Error(`Argumento no reconocido: ${argument}`);
    }
  }
  if (!zipPath) throw new Error('Debes indicar el archivo ZIP de backup.');
  if (!target) throw new Error('Debes indicar --target local o --target supabase.');
  return { zipPath, target };
}

async function main(): Promise<void> {
  let options: Omit<VerifyRestoreOptions, 'dataDir'>;
  try {
    options = parseCliOptions(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }
  const result = await verifyRestore(options);
  console.table(result.checks.map((check) => ({
    Resultado: check.warning ? 'WARN' : check.pass ? 'PASS' : 'FAIL',
    Check: check.name,
    Detalle: check.detail ?? '',
  })));
  const assetsVerified = result.checks.find((check) => check.name === 'Integridad del ZIP')?.detail?.match(/(\d+) assets/)?.[1] ?? '0';
  console.log(`${result.summary.passed} passed, ${result.summary.failed} failed, ${result.summary.warnings} warnings — ${assetsVerified} assets verificados`);
  if (Number(assetsVerified) > 1000) console.warn('La verificación hashea todos los assets; el proceso puede tardar en backups grandes.');
  if (result.summary.failed > 0) process.exitCode = 1;
}

const isDirectExecution = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  main().catch((error) => {
    console.error(`No se pudo verificar el restore: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
