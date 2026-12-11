import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATE_PATH = path.join(PROJECT_ROOT, 'render.yaml');
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function normalizeClientSlug(value: string): string {
  const slug = value.trim().toLowerCase();
  if (!SLUG_PATTERN.test(slug)) {
    throw new Error(
      'El slug debe contener únicamente letras minúsculas, números y guiones simples (ejemplo: inmoxyz).'
    );
  }
  if (slug.length > 40) {
    throw new Error('El slug no debe superar 40 caracteres.');
  }
  return slug;
}

export function renderClientBlueprint(
  template: string,
  slug: string
): string {
  const normalizedSlug = normalizeClientSlug(slug);
  const serviceName = `catastrave-${normalizedSlug}`;
  const diskName = `${serviceName}-data`;
  const serviceMarker = '    name: catastrave\n';
  const diskMarker = '      name: catastrave-data\n';

  if (!template.includes(serviceMarker) || !template.includes(diskMarker)) {
    throw new Error(
      'La plantilla render.yaml cambió; revisa los nombres antes de generar otra agencia.'
    );
  }

  return template
    .replace(serviceMarker, `    name: ${serviceName}\n`)
    .replace(diskMarker, `      name: ${diskName}\n`);
}

export function createClientBlueprint(options: {
  slug: string;
  outputPath?: string;
  force?: boolean;
}): string {
  const slug = normalizeClientSlug(options.slug);
  const outputPath = path.resolve(
    PROJECT_ROOT,
    options.outputPath ?? path.join('deployments', slug, 'render.yaml')
  );
  const deploymentsRoot = path.resolve(PROJECT_ROOT, 'deployments');
  const relativeOutput = path.relative(deploymentsRoot, outputPath);

  if (
    relativeOutput.startsWith('..') ||
    path.isAbsolute(relativeOutput)
  ) {
    throw new Error('El archivo de salida debe estar dentro de deployments/.');
  }

  if (fs.existsSync(outputPath) && !options.force) {
    throw new Error(
      `El archivo ya existe: ${outputPath}. Usa --force solo si vas a reemplazarlo.`
    );
  }

  const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  const blueprint = renderClientBlueprint(template, slug);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, blueprint, 'utf8');
  return outputPath;
}

function readArgument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`Falta el valor de ${name}.`);
  }
  return value;
}

function runCli(): void {
  const slug = readArgument('--slug');
  if (!slug) {
    throw new Error(
      'Uso: bun run render:client -- --slug <slug-cliente> [--output deployments/<slug>/render.yaml] [--force]'
    );
  }

  const outputPath = createClientBlueprint({
    slug,
    outputPath: readArgument('--output'),
    force: process.argv.includes('--force'),
  });
  console.log(`Blueprint generado: ${path.relative(PROJECT_ROOT, outputPath)}`);
  console.log('Configura los secretos en Render antes de aprobar el plan.');
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  try {
    runCli();
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : String(error)
    );
    process.exitCode = 1;
  }
}
