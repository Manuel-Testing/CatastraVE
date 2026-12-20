import dotenv from 'dotenv';

// Load .env before any module snapshots process.env values. Platform-provided
// variables always win because dotenv does not overwrite existing values.
dotenv.config({ quiet: true });

export type NodeEnvironment = 'development' | 'test' | 'production';
export type DeploymentMode = 'dedicated' | 'shared';

const rawNodeEnv = process.env.NODE_ENV?.trim().toLowerCase();
const nodeEnv: NodeEnvironment =
  rawNodeEnv === 'production' || rawNodeEnv === 'test'
    ? rawNodeEnv
    : 'development';

function readOptional(name: string): string {
  return process.env[name]?.trim() || '';
}

function readPort(): number {
  const raw = readOptional('PORT');
  if (!raw) return 3000;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error('PORT debe ser un número entero entre 1 y 65535.');
  }
  return parsed;
}

function readSessionSecret(): string {
  const value = readOptional('SESSION_SECRET');
  if (value) {
    if (value.length < 32) {
      throw new Error(
        'SESSION_SECRET debe tener al menos 32 caracteres para ser seguro.'
      );
    }
    return value;
  }

  if (nodeEnv === 'test') {
    return 'test-session-secret-that-is-at-least-32-characters-long';
  }

  throw new Error(
    'SESSION_SECRET es obligatorio. Defínelo en el archivo .env como SESSION_SECRET=<valor de al menos 32 caracteres> antes de iniciar CatastraVE.'
  );
}

function readDeploymentMode(): DeploymentMode {
  const value = readOptional('DEPLOYMENT_MODE').toLowerCase();
  if (value === 'shared') return 'shared';
  if (!value || value === 'dedicated') return 'dedicated';
  throw new Error('DEPLOYMENT_MODE debe ser "dedicated" o "shared".');
}

function readBoolean(name: string): boolean {
  const value = readOptional(name).toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

const sessionSecret = readSessionSecret();
const brokerAdminPasscode = readOptional('BROKER_ADMIN_PASSCODE');
const deploymentMode = readDeploymentMode();
const tenantInviteCode = readOptional('TENANT_INVITE_CODE');

if (nodeEnv === 'production' && brokerAdminPasscode.length < 16) {
  throw new Error(
    'BROKER_ADMIN_PASSCODE es obligatorio en producción y debe tener al menos 16 caracteres para proteger la cuenta Broker inicial.'
  );
}

if (deploymentMode === 'shared' && tenantInviteCode.length < 12) {
  throw new Error(
    'TENANT_INVITE_CODE debe tener al menos 12 caracteres en despliegues compartidos.'
  );
}

const trustProxyValue = readOptional('TRUST_PROXY_HOPS');
const trustProxyRaw = trustProxyValue ? Number(trustProxyValue) : Number.NaN;
const trustProxyHops = Number.isInteger(trustProxyRaw) && trustProxyRaw >= 0
  ? trustProxyRaw
  : nodeEnv === 'production'
    ? 1
    : 0;

export const serverEnv = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: readPort(),
  sessionSecret,
  brokerAdminPasscode,
  tenantInviteCode,
  deploymentMode,
  trustProxyHops,
  allowEmptySupabaseRemoteReplacement:
    readBoolean('SUPABASE_ALLOW_EMPTY_REMOTE_REPLACEMENT'),
  allowTenantQuerySelector:
    nodeEnv === 'test' ||
    (nodeEnv !== 'production' && readBoolean('ALLOW_TENANT_QUERY_SELECTOR')),
  tenantBaseDomain: readOptional('TENANT_BASE_DOMAIN').toLowerCase(),
  ssoEnabled: nodeEnv === 'test' || readBoolean('SSO_ENABLED'),
});
