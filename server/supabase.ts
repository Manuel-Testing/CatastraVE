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
  PropertyReview,
  RecordPropertyReviewInput,
  RecaudoDocumento,
  ServiciosGarantizados,
  TipoInmueble,
  UserRole,
} from '../src/types/property';
import type { StoredUser, TenantRecord } from './storage/types';
import {
  getSupabaseConfigDiagnostic as readSupabaseConfigDiagnostic,
  isLikelyAnonSupabaseKey,
  isSupabaseConfigured,
  normalizeSupabaseUrl,
  readSupabaseEnv,
  stripWrappingQuotes,
} from './supabaseEnv';

export { isLikelyAnonSupabaseKey } from './supabaseEnv';

const initialSupabaseEnv = readSupabaseEnv();
export const SUPABASE_MEDIA_BUCKET = initialSupabaseEnv.storageBucket;
export const SUPABASE_VAULT_BUCKET = initialSupabaseEnv.vaultBucket;

let cachedClient: SupabaseClient | null | undefined;
let cachedConfigKey = '';
let bucketsEnsured = false;

export function getSupabaseConfigDiagnostic(): {
  hasRawUrl: boolean;
  hasNormalizedUrl: boolean;
  hasKey: boolean;
  isAnonKey: boolean;
} {
  return readSupabaseConfigDiagnostic();
}

export function isSupabaseEnabled(): boolean {
  return isSupabaseConfigured();
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const env = readSupabaseEnv();
  const url = normalizeSupabaseUrl(env.url);
  const key = stripWrappingQuotes(env.serviceRoleKey);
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
        public: false,
        fileSizeLimit: 4 * 1024 * 1024,
      });
    } else if (typeof client.storage.updateBucket === 'function') {
      const { error } = await client.storage.updateBucket(SUPABASE_MEDIA_BUCKET, {
        public: false,
        fileSizeLimit: 4 * 1024 * 1024,
      });
      if (error) throw error;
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
  custom_domain_verified?: boolean | null;
  custom_domain_verification_token_hash?: string | null;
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

interface PropertyReviewRow {
  id: string;
  tenant_id: string;
  property_id: string;
  decision: string;
  notes: string | null;
  reviewer_id: string;
  reviewer_name: string;
  created_at: string;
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
    customDomainVerified: row.custom_domain_verified ?? false,
    customDomainVerificationTokenHash: row.custom_domain_verification_token_hash ?? undefined,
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
    contact_whatsapp: cfg.contactWhatsapp || '',
    custom_domain: cfg.customDomain ?? '',
    custom_domain_verified: Boolean(tenant.customDomainVerified),
    custom_domain_verification_token_hash: tenant.customDomainVerificationTokenHash ?? null,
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
  const rawGallery =
    Array.isArray(row.galeria_urls) && row.galeria_urls.length > 0
      ? row.galeria_urls
      : [row.imagen_url];
  const galeria = rawGallery.map(normalizeSupabaseMediaUrl);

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
    imagenUrl: galeria[0] || normalizeSupabaseMediaUrl(row.imagen_url),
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

function normalizeSupabaseMediaUrl(rawUrl: string): string {
  const marker = `/storage/v1/object/public/${SUPABASE_MEDIA_BUCKET}/`;
  const markerIndex = rawUrl.indexOf(marker);
  if (markerIndex === -1) return rawUrl;
  const objectKey = rawUrl
    .slice(markerIndex + marker.length)
    .split('?')[0];
  return SAFE_MEDIA_OBJECT_KEY.test(objectKey)
    ? `/api/media/${objectKey}`
    : rawUrl;
}

const SAFE_MEDIA_OBJECT_KEY = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;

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
  propertyReviews: PropertyReview[];
} | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;

  await ensureSupabaseBuckets();

  const [tenants, users, properties, propertyReviews] = await Promise.all([
    fetchAllRows<TenantRow>(client, 'tenants', 'created_at', true),
    fetchAllRows<UserRow>(client, 'users', 'created_at', false),
    fetchAllRows<PropertyRow>(client, 'properties', 'created_at', false),
    fetchAllRows<PropertyReviewRow>(client, 'property_review', 'created_at', false),
  ]);

  return {
    tenants: tenants.map((row) => mapRowToTenant(row, defaultBrand)),
    users: users.map(mapRowToUser),
    properties: properties.map(mapRowToProperty),
    propertyReviews: propertyReviews.map(mapPropertyReviewRow),
  };
}

const SUPABASE_PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  client: SupabaseClient,
  table: 'tenants' | 'users' | 'properties' | 'property_review',
  orderColumn: 'created_at',
  ascending: boolean
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const to = from + SUPABASE_PAGE_SIZE - 1;
    const { data, error } = await client
      .from(table)
      .select('*')
      .order(orderColumn, { ascending })
      .range(from, to);

    if (error) {
      throw new Error(`Supabase ${table} select error: ${error.message}`);
    }

    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) break;
    from += SUPABASE_PAGE_SIZE;
  }

  return rows;
}

export interface TenantSsoGrantInput {
  grantHash: string;
  tenantId: string;
  userId: string;
  targetHost: string;
  stateHash: string;
  tokenVersion: number;
  expiresAt: string;
}

export interface TenantSsoGrantResult {
  tenant_id: string;
  user_id: string;
  token_version: number;
}

export async function createTenantSsoGrant(
  grant: TenantSsoGrantInput
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Supabase es obligatorio para grants SSO.');
  const { error: purgeError } = await client.rpc('purge_expired_tenant_sso_grants');
  if (purgeError) throw new Error(`Supabase SSO grant purge: ${purgeError.message}`);
  const { error } = await client.from('tenant_sso_grants').insert({
    grant_hash: grant.grantHash,
    tenant_id: grant.tenantId,
    user_id: grant.userId,
    target_host: grant.targetHost,
    state_hash: grant.stateHash,
    token_version: grant.tokenVersion,
    expires_at: grant.expiresAt,
  });
  if (error) throw new Error(`Supabase SSO grant insert: ${error.message}`);
}

export async function consumeTenantSsoGrant(input: {
  grantHash: string;
  tenantId: string;
  targetHost: string;
  stateHash: string;
}): Promise<TenantSsoGrantResult | null> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Supabase es obligatorio para grants SSO.');
  const { data, error } = await client.rpc('consume_tenant_sso_grant', {
    p_grant_hash: input.grantHash,
    p_tenant_id: input.tenantId,
    p_target_host: input.targetHost,
    p_state_hash: input.stateHash,
  });
  if (error) throw new Error(`Supabase SSO grant consume: ${error.message}`);
  const result = Array.isArray(data) ? data[0] : null;
  return result && typeof result === 'object'
    ? (result as TenantSsoGrantResult)
    : null;
}

export async function syncSupabaseTenantUpsert(
  tenant: TenantRecord
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const { error } = await client
    .from('tenants')
    .upsert(mapTenantToRow(tenant), { onConflict: 'id' });
  if (error) throw new Error(`Supabase tenants upsert: ${error.message}`);
}

export async function syncSupabaseUserUpsert(user: StoredUser): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const { error } = await client
    .from('users')
    .upsert(mapUserToRow(user), { onConflict: 'id' });
  if (error) throw new Error(`Supabase users upsert: ${error.message}`);
}

function mapPropertyReviewRow(row: PropertyReviewRow): PropertyReview {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    propertyId: row.property_id,
    decision: row.decision as PropertyReview['decision'],
    notes: row.notes,
    reviewerId: row.reviewer_id,
    reviewerName: row.reviewer_name,
    createdAt: row.created_at,
  };
}

export async function createPropertyReview(
  input: RecordPropertyReviewInput & { id: string }
): Promise<PropertyReview> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const row = {
    id: input.id,
    tenant_id: input.tenantId,
    property_id: input.propertyId,
    decision: input.decision,
    notes: input.notes ?? null,
    reviewer_id: input.reviewerId,
    reviewer_name: input.reviewerName,
  };
  const { data, error } = await client
    .from('property_review')
    .insert(row)
    .select('*')
    .single();
  if (error || !data) {
    throw new Error(`Supabase property_review insert: ${error?.message ?? 'fila creada no devuelta'}`);
  }
  return mapPropertyReviewRow(data as PropertyReviewRow);
}

export async function getPropertyReviewsByProperty(
  propertyId: string,
  tenantId: string
): Promise<PropertyReview[]> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const { data, error } = await client
    .from('property_review')
    .select('*')
    .eq('property_id', propertyId)
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Supabase property_review select: ${error.message}`);
  return ((data ?? []) as PropertyReviewRow[]).map(mapPropertyReviewRow);
}

export async function deletePropertyReviewById(
  id: string,
  tenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const { error } = await client
    .from('property_review')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw new Error(`Supabase property_review compensation: ${error.message}`);
}

export async function syncSupabasePropertyUpsert(
  prop: Property,
  tenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const row = mapPropertyToRow(prop, tenantId);
  if (row.tenant_id !== tenantId) {
    throw new Error(`Supabase properties tenant mismatch: id=${row.id}`);
  }
  const { data, error } = await client
    .from('properties')
    .update(row)
    .eq('id', row.id)
    .eq('tenant_id', tenantId)
    .select('id');
  if (error) throw new Error(`Supabase properties upsert: ${error.message}`);
  if ((data ?? []).length > 0) return;

  const { error: insertError } = await client.from('properties').insert(row);
  if (insertError) throw new Error(`Supabase properties upsert: ${insertError.message}`);
}

export async function syncSupabasePropertiesBulkUpsert(
  props: Property[],
  fallbackTenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client || props.length === 0) return;

  const rowsByTenant = new Map<string, PropertyRow[]>();
  for (const prop of props) {
    const row = mapPropertyToRow(prop, fallbackTenantId);
    const tenantId = row.tenant_id || fallbackTenantId;
    const rows = rowsByTenant.get(tenantId) ?? [];
    rows.push(row);
    rowsByTenant.set(tenantId, rows);
  }

  for (const [tenantId, rows] of rowsByTenant) {
    // PostgREST UPDATE accepts one values object, not a per-row array. Keep each
    // payload intact and tenant-scope every update, then insert missing rows together.
    const missingRows: PropertyRow[] = [];
    for (const row of rows) {
      const { data, error } = await client
        .from('properties')
        .update(row)
        .eq('id', row.id)
        .eq('tenant_id', tenantId)
        .select('id');
      if (error) throw new Error(`Supabase properties bulk upsert: ${error.message}`);
      if ((data ?? []).length === 0) missingRows.push(row);
    }
    if (missingRows.length > 0) {
      const { error: insertError } = await client.from('properties').insert(missingRows);
      if (insertError) throw new Error(`Supabase properties bulk upsert: ${insertError.message}`);
    }
  }
}

export async function syncSupabasePropertyDelete(
  id: string,
  tenantId: string
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');
  const { error } = await client
    .from('properties')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw new Error(`Supabase property delete: ${error.message}`);
}

export interface PendingSupabaseDelete {
  id: string;
  tenantId: string | null;
}

export async function syncSupabasePropertiesDeleteIds(
  deletionsByTenant: Map<string, string[]>
): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client || deletionsByTenant.size === 0) return;
  for (const [tenantId, ids] of deletionsByTenant) {
    if (ids.length === 0) continue;
    const { error } = await client
      .from('properties')
      .delete()
      .in('id', ids)
      .eq('tenant_id', tenantId);
    if (error) throw new Error(`Supabase properties delete: ${error.message}`);
  }
}

export async function syncAllToSupabase(state: {
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
  propertyReviews?: PropertyReview[];
  pendingSupabaseDeletes?: PendingSupabaseDelete[];
}): Promise<void> {
  const client = getSupabaseAdmin();
  if (!client) throw new Error('Cliente Supabase no inicializado');

  for (const tenant of state.tenants) {
    await syncSupabaseTenantUpsert(tenant);
  }
  for (const user of state.users) {
    await syncSupabaseUserUpsert(user);
  }

  const propertiesByTenant = new Map<string, Property[]>();
  for (const property of state.properties) {
    const tenantId = property.tenantId || 'tenant-default';
    const bucket = propertiesByTenant.get(tenantId) ?? [];
    bucket.push(property);
    propertiesByTenant.set(tenantId, bucket);
  }
  for (const [tenantId, properties] of propertiesByTenant) {
    await syncSupabasePropertiesBulkUpsert(properties, tenantId);
  }

  for (const review of state.propertyReviews ?? []) {
    const { error } = await client.from('property_review').upsert({
      id: review.id,
      tenant_id: review.tenantId,
      property_id: review.propertyId,
      decision: review.decision,
      notes: review.notes,
      reviewer_id: review.reviewerId,
      reviewer_name: review.reviewerName,
      created_at: review.createdAt,
    }, { onConflict: 'id' });
    if (error) throw new Error(`Supabase property_review sync: ${error.message}`);
  }

  const pendingDeletes = state.pendingSupabaseDeletes ?? [];
  const knownTenantIds = new Set(state.tenants.map((tenant) => tenant.id));
  const validEntries = pendingDeletes.filter(
    (entry) => typeof entry.tenantId === 'string' && knownTenantIds.has(entry.tenantId)
  );
  const legacyEntries = pendingDeletes.filter((entry) => entry.tenantId === null);
  const unknownEntries = pendingDeletes.filter(
    (entry) => typeof entry.tenantId === 'string' && !knownTenantIds.has(entry.tenantId)
  );

  for (const entry of legacyEntries) {
    console.warn(`[Storage] Borrado legacy sin tenant, omitido: id=${entry.id}`);
  }
  for (const entry of unknownEntries) {
    console.warn(`[Storage] Borrado omitido: reason=unknown tenant id=${entry.id} tenantId=${entry.tenantId}`);
  }

  if (validEntries.length > 0) {
    const deletionsByTenant = new Map<string, string[]>();
    for (const entry of validEntries) {
      const tenantId = entry.tenantId!;
      const ids = deletionsByTenant.get(tenantId) ?? [];
      ids.push(entry.id);
      deletionsByTenant.set(tenantId, ids);
    }
    await syncSupabasePropertiesDeleteIds(deletionsByTenant);
  }

  // Only clear after all sync work, including valid remote deletes, succeeds.
  state.pendingSupabaseDeletes = [];
}
