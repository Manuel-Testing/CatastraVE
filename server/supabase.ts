import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuditoriaBroker,
  BrandConfig,
  CaptacionControl,
  CommercialMode,
  EstadoLegal,
  EstadoPublicacion,
  Operacion,
  Property,
  RecaudoDocumento,
  ServiciosGarantizados,
  TipoInmueble,
  UserRole,
} from '../src/types/property';
import type { StoredUser, TenantRecord } from './storage/types';

export const SUPABASE_MEDIA_BUCKET =
  process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'property-media';
export const SUPABASE_VAULT_BUCKET =
  process.env.SUPABASE_VAULT_BUCKET?.trim() || 'property-vault';

let cachedClient: SupabaseClient | null | undefined;
let cachedConfigKey = '';
let bucketsEnsured = false;

function stripWrappingQuotes(value: string | undefined): string {
  let trimmed = (value ?? '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isLikelyAnonSupabaseKey(rawKey: string | undefined): boolean {
  const key = stripWrappingQuotes(rawKey);
  if (!key) return false;
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8')
      ) as { role?: string };
      return payload.role === 'anon';
    } catch {
      return false;
    }
  }
  return false;
}

function normalizeSupabaseUrl(rawValue: string | undefined): string {
  const cleaned = stripWrappingQuotes(rawValue);
  if (!cleaned) return '';

  const supaDomainMatch = cleaned.match(
    /https?:\/\/([a-z0-9-]+\.supabase\.co)/i
  );
  if (supaDomainMatch) {
    return `https://${supaDomainMatch[1].toLowerCase()}`;
  }

  if (/^[a-z0-9]{15,30}$/i.test(cleaned)) {
    return `https://${cleaned.toLowerCase()}.supabase.co`;
  }

  const dashboardMatch = cleaned.match(
    /https?:\/\/(?:app\.)?supabase\.com\/(?:dashboard\/)?project\/([a-z0-9]{15,30})(?:\/|$)/i
  );
  if (dashboardMatch) {
    return `https://${dashboardMatch[1].toLowerCase()}.supabase.co`;
  }

  try {
    const withProtocol = /^https?:\/\//i.test(cleaned)
      ? cleaned
      : `https://${cleaned}`;
    const parsed = new URL(withProtocol);
    if (parsed.hostname.endsWith('.supabase.co')) {
      return parsed.origin;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function getSupabaseConfigDiagnostic(): {
  hasRawUrl: boolean;
  hasNormalizedUrl: boolean;
  hasKey: boolean;
  isAnonKey: boolean;
} {
  const rawUrl = stripWrappingQuotes(process.env.SUPABASE_URL);
  const normUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = stripWrappingQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    hasRawUrl: Boolean(rawUrl),
    hasNormalizedUrl: Boolean(normUrl),
    hasKey: Boolean(key),
    isAnonKey: isLikelyAnonSupabaseKey(key),
  };
}

export function isSupabaseEnabled(): boolean {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = stripWrappingQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return Boolean(url && key);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = stripWrappingQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) {
    cachedClient = null;
    cachedConfigKey = '';
    return null;
  }
  const configKey = `${url}::${key.length}`;
  if (cachedClient && cachedConfigKey === configKey) return cachedClient;

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedConfigKey = configKey;
  return cachedClient;
}

export async function ensureSupabaseBuckets(): Promise<void> {
  if (bucketsEnsured) return;
  const client = getSupabaseAdmin();
  if (!client) return;
  bucketsEnsured = true;
  try {
    const { data: existing } = await client.storage.listBuckets();
    const names = new Set((existing ?? []).map((b) => b.id || b.name));
    if (!names.has(SUPABASE_MEDIA_BUCKET)) {
      await client.storage.createBucket(SUPABASE_MEDIA_BUCKET, {
        public: true,
        fileSizeLimit: 4 * 1024 * 1024,
      });
    }
    if (!names.has(SUPABASE_VAULT_BUCKET)) {
      await client.storage.createBucket(SUPABASE_VAULT_BUCKET, {
        public: false,
        fileSizeLimit: 6 * 1024 * 1024,
      });
    }
  } catch (err) {
    console.warn(
      '[Supabase Storage] No se pudieron verificar/crear buckets automáticamente (puedes crearlos en Storage):',
      err instanceof Error ? err.message : err
    );
  }
}

interface TenantRow {
  id: string;
  slug: string;
  brand_name: string;
  tagline: string;
  hero_description?: string | null;
  commercial_mode?: string | null;
  auto_approve_advisors?: boolean | null;
  contact_whatsapp?: string | null;
  custom_domain?: string | null;
  logo_url?: string | null;
  primary_color?: string | null;
  accent_color?: string | null;
  contact_email?: string | null;
  website_url?: string | null;
  instagram_handle?: string | null;
  office_address?: string | null;
  footer_note?: string | null;
  exchange_rate?: number | string | null;
  exchange_rate_label?: string | null;
  active?: boolean | null;
  created_at?: string | null;
}

interface UserRow {
  id: string;
  tenant_id: string;
  name: string;
  email: string;
  role: string;
  phone?: string | null;
  city?: string | null;
  password_hash: string;
  token_version?: number | null;
  must_change_password?: boolean | null;
  recovery_code_hash?: string | null;
  recovery_code_expires_at?: number | string | null;
  active?: boolean | null;
  created_at?: string | null;
}

interface PropertyRow {
  id: string;
  tenant_id: string;
  owner_id?: string | null;
  codigo: string;
  titulo: string;
  operacion: string;
  tipo_inmueble: string;
  ciudad: string;
  urbanizacion: string;
  precio_usd: number;
  habitaciones: number;
  banos: number;
  puestos_estacionamiento: number;
  metros_cuadrados: number;
  imagen_url: string;
  galeria_urls?: string[] | null;
  documentos_verificados?: boolean | null;
  servicios?: ServiciosGarantizados | null;
  estado_legal?: EstadoLegal | null;
  descripcion: string;
  asesor_nombre: string;
  asesor_telefono: string;
  estado_publicacion?: string | null;
  is_demo?: boolean | null;
  captacion_control?: CaptacionControl | null;
  auditoria_broker?: AuditoriaBroker | null;
  recaudos_privados?: RecaudoDocumento[] | null;
  created_at?: string | null;
}

export function mapRowToTenant(
  row: TenantRow,
  defaults: BrandConfig
): TenantRecord {
  const rateNum = Number(row.exchange_rate);
  return {
    id: row.id,
    slug: row.slug,
    active: row.active ?? true,
    createdAt: row.created_at || new Date().toISOString(),
    brandConfig: {
      ...defaults,
      brandName: row.brand_name || defaults.brandName,
      tagline: row.tagline || defaults.tagline,
      heroDescription: row.hero_description ?? defaults.heroDescription ?? '',
      commercialMode: 'marca_blanca' as CommercialMode,
      autoApproveAdvisors: Boolean(row.auto_approve_advisors),
      contactWhatsapp: row.contact_whatsapp || defaults.contactWhatsapp,
      tenantSlug: row.slug,
      customDomain: row.custom_domain ?? '',
      logoUrl: row.logo_url ?? '',
      primaryColor: row.primary_color || defaults.primaryColor,
      accentColor: row.accent_color || defaults.accentColor,
      contactEmail: row.contact_email ?? '',
      websiteUrl: row.website_url ?? '',
      instagramHandle: row.instagram_handle ?? '',
      officeAddress: row.office_address ?? '',
      footerNote: row.footer_note ?? '',
      exchangeRate:
        Number.isFinite(rateNum) && rateNum > 0
          ? rateNum
          : (defaults.exchangeRate ?? 46.5),
      exchangeRateLabel:
        row.exchange_rate_label || defaults.exchangeRateLabel || 'Referencial Bs/USD',
    },
  };
}

export function mapTenantToRow(tenant: TenantRecord): TenantRow {
  const cfg = tenant.brandConfig;
  return {
    id: tenant.id,
    slug: tenant.slug,
    brand_name: cfg.brandName,
    tagline: cfg.tagline,
    hero_description: cfg.heroDescription ?? '',
    commercial_mode: 'marca_blanca',
    auto_approve_advisors: Boolean(cfg.autoApproveAdvisors),
    contact_whatsapp: cfg.contactWhatsapp || '584142880140',
    custom_domain: cfg.customDomain ?? '',
    logo_url: cfg.logoUrl ?? '',
    primary_color: cfg.primaryColor || '#0A192F',
    accent_color: cfg.accentColor || '#059669',
    contact_email: cfg.contactEmail ?? '',
    website_url: cfg.websiteUrl ?? '',
    instagram_handle: cfg.instagramHandle ?? '',
    office_address: cfg.officeAddress ?? '',
    footer_note: cfg.footerNote ?? '',
    exchange_rate: cfg.exchangeRate ?? 46.5,
    exchange_rate_label: cfg.exchangeRateLabel ?? 'Referencial Bs/USD',
    active: tenant.active,
    created_at: tenant.createdAt,
  };
}

export function mapRowToUser(row: UserRow): StoredUser {
  const recExp =
    row.recovery_code_expires_at !== null &&
    row.recovery_code_expires_at !== undefined
      ? Number(row.recovery_code_expires_at)
      : undefined;
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    email: row.email.toLowerCase(),
    role: (row.role === 'broker' ? 'broker' : 'asesor') as UserRole,
    phone: row.phone ?? '',
    city: row.city || 'Caracas',
    passwordHash: row.password_hash,
    tokenVersion: typeof row.token_version === 'number' ? row.token_version : 1,
    mustChangePassword: Boolean(row.must_change_password),
    recoveryCodeHash: row.recovery_code_hash ?? undefined,
    recoveryCodeExpiresAt:
      recExp !== undefined && Number.isFinite(recExp) ? recExp : undefined,
    active: row.active ?? true,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapUserToRow(user: StoredUser): UserRow {
  return {
    id: user.id,
    tenant_id: user.tenantId,
    name: user.name,
    email: user.email.toLowerCase(),
    role: user.role,
    phone: user.phone,
    city: user.city,
    password_hash: user.passwordHash,
    token_version: user.tokenVersion ?? 1,
    must_change_password: Boolean(user.mustChangePassword),
    recovery_code_hash: user.recoveryCodeHash ?? null,
    recovery_code_expires_at: user.recoveryCodeExpiresAt ?? null,
    active: user.active,
    created_at: user.createdAt,
  };
}

export function mapRowToProperty(row: PropertyRow): Property {
  const galeria =
    Array.isArray(row.galeria_urls) && row.galeria_urls.length > 0
      ? row.galeria_urls
      : [row.imagen_url];

  return {
    id: row.id,
    tenantId: row.tenant_id,
    ownerId: row.owner_id ?? undefined,
    codigo: row.codigo,
    titulo: row.titulo,
    operacion: (row.operacion === 'Alquiler' ? 'Alquiler' : 'Venta') as Operacion,
    tipoInmueble: row.tipo_inmueble as TipoInmueble,
    ciudad: row.ciudad,
    urbanizacion: row.urbanizacion,
    precioUsd: row.precio_usd,
    habitaciones: row.habitaciones,
    banos: row.banos,
    puestosEstacionamiento: row.puestos_estacionamiento,
    metrosCuadrados: row.metros_cuadrados,
    imagenUrl: galeria[0] || row.imagen_url,
    galeriaUrls: galeria,
    documentosVerificados: Boolean(row.documentos_verificados),
    servicios: row.servicios ?? {
      plantaElectrica: false,
      pozoAgua: false,
      fibraOptica: false,
      vigilancia247: false,
    },
    estadoLegal: row.estado_legal ?? {
      fichaCatastral: 'En actualización catastral',
      solvenciaMunicipal: 'Solvencia en trámite',
      registroPublico: 'En revisión registral',
      condominioSolvente: true,
      fechaAuditoria: 'Pendiente auditoría Broker',
    },
    descripcion: row.descripcion,
    asesorNombre: row.asesor_nombre,
    asesorTelefono: row.asesor_telefono,
    estadoPublicacion: (row.estado_publicacion || 'publicada') as EstadoPublicacion,
    isDemo: Boolean(row.is_demo),
    captacionControl: row.captacion_control ?? undefined,
    auditoriaBroker: row.auditoria_broker ?? undefined,
    recaudosPrivados: Array.isArray(row.recaudos_privados)
      ? row.recaudos_privados
      : undefined,
    createdAt: row.created_at ?? undefined,
  };
}

export function mapPropertyToRow(prop: Property, fallbackTenantId: string): PropertyRow {
  return {
    id: prop.id,
    tenant_id: prop.tenantId || fallbackTenantId,
    owner_id: prop.ownerId ?? null,
    codigo: prop.codigo,
    titulo: prop.titulo,
    operacion: prop.operacion,
    tipo_inmueble: prop.tipoInmueble,
    ciudad: prop.ciudad,
    urbanizacion: prop.urbanizacion,
    precio_usd: prop.precioUsd,
    habitaciones: prop.habitaciones,
    banos: prop.banos,
    puestos_estacionamiento: prop.puestosEstacionamiento,
    metros_cuadrados: prop.metrosCuadrados,
    imagen_url: prop.imagenUrl,
    galeria_urls: prop.galeriaUrls ?? [prop.imagenUrl],
    documentos_verificados: Boolean(prop.documentosVerificados),
    servicios: prop.servicios,
    estado_legal: prop.estadoLegal,
    descripcion: prop.descripcion,
    asesor_nombre: prop.asesorNombre,
    asesor_telefono: prop.asesorTelefono,
    estado_publicacion: prop.estadoPublicacion ?? 'publicada',
    is_demo: Boolean(prop.isDemo),
    captacion_control: prop.captacionControl ?? null,
    auditoria_broker: prop.auditoriaBroker ?? null,
    recaudos_privados: prop.recaudosPrivados ?? [],
    created_at: prop.createdAt || new Date().toISOString(),
  };
}

export async function fetchAllFromSupabase(
  defaultBrand: BrandConfig
): Promise<{
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
} | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;

  await ensureSupabaseBuckets();

  const [tenantsRes, usersRes, propsRes] = await Promise.all([
    client.from('tenants').select('*').order('created_at', { ascending: true }),
    client.from('users').select('*').order('created_at', { ascending: false }),
    client.from('properties').select('*').order('created_at', { ascending: false }),
  ]);

  if (tenantsRes.error) {
    throw new Error(`Supabase tenants select error: ${tenantsRes.error.message}`);
  }
  if (usersRes.error) {
    throw new Error(`Supabase users select error: ${usersRes.error.message}`);
  }
  if (propsRes.error) {
    throw new Error(`Supabase properties select error: ${propsRes.error.message}`);
  }

  return {
    tenants: (tenantsRes.data as TenantRow[]).map((r) =>
      mapRowToTenant(r, defaultBrand)
    ),
    users: (usersRes.data as UserRow[]).map(mapRowToUser),
    properties: (propsRes.data as PropertyRow[]).map(mapRowToProperty),
  };
}

export async function syncSupabaseTenantUpsert(
  tenant: TenantRecord
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, error: 'Cliente Supabase no inicializado' };
  const { error } = await client
    .from('tenants')
    .upsert(mapTenantToRow(tenant), { onConflict: 'id' });
  if (error) {
    console.warn('[Supabase] Error guardando tenant:', error.message);
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function syncSupabaseUserUpsert(user: StoredUser): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) return;
  const { error } = await client
    .from('users')
    .upsert(mapUserToRow(user), { onConflict: 'id' });
  if (error) {
    console.error('[Supabase] Error guardando usuario:', error.message);
  }
}

export async function syncSupabasePropertyUpsert(
  prop: Property,
  fallbackTenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) return;
  const { error } = await client
    .from('properties')
    .upsert(mapPropertyToRow(prop, fallbackTenantId), { onConflict: 'id' });
  if (error) {
    console.error('[Supabase] Error guardando propiedad:', error.message);
  }
}

export async function syncSupabasePropertiesBulkUpsert(
  props: Property[],
  fallbackTenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client || props.length === 0) return;
  const { error } = await client
    .from('properties')
    .upsert(
      props.map((p) => mapPropertyToRow(p, fallbackTenantId)),
      { onConflict: 'id' }
    );
  if (error) {
    console.error('[Supabase] Error guardando lote de propiedades:', error.message);
  }
}

export async function syncSupabasePropertyDelete(id: string): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) return;
  const { error } = await client.from('properties').delete().eq('id', id);
  if (error) {
    console.error('[Supabase] Error eliminando propiedad:', error.message);
  }
}

export async function syncSupabasePropertiesDeleteIds(ids: string[]): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client || ids.length === 0) return;
  const { error } = await client.from('properties').delete().in('id', ids);
  if (error) {
    console.error('[Supabase] Error eliminando propiedades demo:', error.message);
  }
}
