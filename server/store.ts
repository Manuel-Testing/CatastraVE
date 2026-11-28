import crypto from 'crypto';
import fs from 'fs';
import { GALLERY_PRESETS, INITIAL_PROPERTIES } from '../src/data/properties';
import type {
  AuditoriaBroker,
  AuthUser,
  BrandConfig,
  CanalId,
  CanalPublicacion,
  CaptacionControl,
  Ciudad,
  CommercialMode,
  Operacion,
  Property,
  UserRole,
} from '../src/types/property';
import { DATA_DIR, STORE_PATH, getCityCodePrefix } from './config';
import { persistDataUriImageIfNeeded } from './media';
import {
  fetchAllFromSupabase,
  getSupabaseConfigDiagnostic,
  isSupabaseEnabled,
  syncSupabasePropertiesBulkUpsert,
  syncSupabasePropertiesDeleteIds,
  syncSupabasePropertyDelete,
  syncSupabasePropertyUpsert,
  syncSupabaseTenantUpsert,
  syncSupabaseUserUpsert,
} from './supabase';
import type {
  CreateTenantWithBrokerInput,
  CreateUserInput,
  DataRepository,
  StoredUser,
  TenantMigrationSnapshot,
  TenantRecord,
} from './storage/types';

export type { StoredUser, TenantRecord, TenantMigrationSnapshot };

export const DEFAULT_TENANT_ID = 'tenant-catastrave-hq';
export const DEFAULT_TENANT_SLUG = 'catastrave';

interface PersistedState {
  version: number;
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
  // Legacy v2 field tolerated during migration
  brandConfig?: BrandConfig;
}

interface StoreIndexes {
  tenantsById: Map<string, TenantRecord>;
  tenantsBySlug: Map<string, TenantRecord>;
  usersById: Map<string, StoredUser>;
  usersByEmail: Map<string, StoredUser>;
  propertiesById: Map<string, Property>;
  codesByTenant: Map<string, Set<string>>;
}

export const ALL_CANALES: CanalId[] = [
  'facebook_marketplace',
  'portal_franquicia',
  'instagram',
  'mercadolibre',
  'whatsapp_status',
];

const LEGACY_FIVE_CITY_HERO =
  'Filtra inmuebles en Caracas, Valencia, Maracaibo, Lechería y Puerto Cabello con planta eléctrica, pozo de agua, fibra óptica y solvencias auditadas antes de agendar tu visita.';

const DEFAULT_BRAND_CONFIG: BrandConfig = {
  brandName: 'CatastraVE',
  tagline:
    'Propiedades verificadas en Venezuela, con servicios y documentación al día.',
  heroDescription:
    'Filtra inmuebles verificados en toda Venezuela por ciudad, tipo de propiedad, planta eléctrica, pozo de agua, fibra óptica y solvencias auditadas antes de agendar tu visita.',
  autoApproveAdvisors: false,
  commercialMode: 'marca_blanca',
  contactWhatsapp: '584142880140',
  tenantSlug: DEFAULT_TENANT_SLUG,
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

export function normalizeSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function buildDefaultChannels(
  activeList: CanalId[] = ['facebook_marketplace', 'portal_franquicia'],
  verified = false
): CanalPublicacion[] {
  const today = new Date().toISOString().slice(0, 10);
  return ALL_CANALES.map((canal) => {
    const isPublished = activeList.includes(canal);
    return {
      canal,
      publicado: isPublished,
      urlPublicacion: '',
      fechaPublicacion: isPublished ? today : '',
      consultasRecibidas: 0,
      verificadoPorBroker: isPublished ? verified : false,
    };
  });
}

function buildSeedCaptacion(
  idx: number,
  operacion: string
): {
  captacionControl: CaptacionControl;
  auditoriaBroker: AuditoriaBroker;
} {
  const owners = [
    { nombre: 'Eduardo Salvatierra', tel: '584143201188' },
    { nombre: 'Carmen Elena Bustamante', tel: '584127804422' },
    { nombre: 'Inversiones Caroni C.A.', tel: '584244903311' },
    { nombre: 'Luis Alfredo Fuenmayor', tel: '584146117755' },
    { nombre: 'Grupo Logístico Costero', tel: '584124409988' },
    { nombre: 'Beatriz Aristiguieta', tel: '584142105566' },
  ];
  const owner = owners[idx % owners.length];
  const today = new Date().toISOString().slice(0, 10);

  const canales: CanalPublicacion[] = [
    {
      canal: 'facebook_marketplace',
      publicado: idx !== 4,
      urlPublicacion:
        idx !== 4 ? `https://www.facebook.com/marketplace/item/${842010 + idx}` : '',
      fechaPublicacion: idx !== 4 ? today : '',
      consultasRecibidas: idx === 0 ? 18 : idx === 2 ? 24 : idx === 4 ? 0 : 9,
      verificadoPorBroker: idx < 3,
    },
    {
      canal: 'portal_franquicia',
      publicado: true,
      urlPublicacion: `https://franquicia.catastrave.com/ficha/${104 + idx}`,
      fechaPublicacion: today,
      consultasRecibidas: idx === 1 ? 11 : 6,
      verificadoPorBroker: idx < 4,
    },
    {
      canal: 'instagram',
      publicado: idx % 2 === 0,
      urlPublicacion:
        idx % 2 === 0 ? `https://www.instagram.com/p/C9xProp${idx + 1}/` : '',
      fechaPublicacion: idx % 2 === 0 ? today : '',
      consultasRecibidas: idx % 2 === 0 ? 14 : 0,
      verificadoPorBroker: idx === 0,
    },
    {
      canal: 'mercadolibre',
      publicado: idx < 3,
      urlPublicacion:
        idx < 3 ? `https://inmueble.mercadolibre.com.ve/MLV-${70010 + idx}` : '',
      fechaPublicacion: idx < 3 ? today : '',
      consultasRecibidas: idx < 3 ? 7 : 0,
      verificadoPorBroker: idx < 2,
    },
    {
      canal: 'whatsapp_status',
      publicado: true,
      urlPublicacion: '',
      fechaPublicacion: today,
      consultasRecibidas: 5,
      verificadoPorBroker: idx < 2,
    },
  ];

  const auditStates: AuditoriaBroker[] = [
    {
      estadoAuditoria: 'aprobada',
      observaciones:
        'Expediente catastral y enlaces de Facebook Marketplace y Franquicia conformes.',
      auditadoPor: 'Dirección Broker',
      fechaUltimaAuditoria: '20 Nov 2026',
    },
    {
      estadoAuditoria: 'aprobada',
      observaciones: 'Captación exclusiva verificada con muelle y ficha urbana.',
      auditadoPor: 'Dirección Broker',
      fechaUltimaAuditoria: '21 Nov 2026',
    },
    {
      estadoAuditoria: 'observaciones',
      observaciones:
        'Renovar publicación en Facebook Marketplace y verificar canon actualizado en Instagram.',
      auditadoPor: 'Dirección Broker',
      fechaUltimaAuditoria: '22 Nov 2026',
    },
    {
      estadoAuditoria: 'sin_auditar',
      observaciones: '',
      auditadoPor: '',
      fechaUltimaAuditoria: '',
    },
    {
      estadoAuditoria: 'observaciones',
      observaciones:
        'Falta publicar captación en Facebook Marketplace y adjuntar URL del anuncio.',
      auditadoPor: 'Dirección Broker',
      fechaUltimaAuditoria: '22 Nov 2026',
    },
    {
      estadoAuditoria: 'aprobada',
      observaciones: 'Verificación técnica y legal completa.',
      auditadoPor: 'Dirección Broker',
      fechaUltimaAuditoria: '22 Nov 2026',
    },
  ];

  return {
    captacionControl: {
      exclusividad: idx === 3 ? 'Compartida' : 'Exclusiva',
      porcentajeComision: operacion === 'Venta' ? 5 : 1,
      fechaCaptacion: '2026-11-15',
      propietarioNombre: owner.nombre,
      propietarioTelefono: owner.tel,
      canales,
    },
    auditoriaBroker: auditStates[idx % auditStates.length],
  };
}

function isSeedOrDemoProperty(prop: Property): boolean {
  return Boolean(
    prop.isDemo ||
      prop.ownerId === 'seed-team' ||
      /^prop-[1-6]$/.test(prop.id)
  );
}

function createDemoPropertiesForTenant(
  tenantId: string,
  broker?: StoredUser
): Property[] {
  const today = new Date().toISOString();
  return INITIAL_PROPERTIES.map((prop, idx) => {
    const seeded = buildSeedCaptacion(idx, prop.operacion);
    return {
      ...prop,
      id: `demo-${tenantId.slice(0, 12)}-${idx + 1}`,
      tenantId,
      ownerId: broker?.id || 'demo-broker',
      asesorNombre: broker?.name || prop.asesorNombre,
      asesorTelefono: broker?.phone || prop.asesorTelefono,
      estadoPublicacion: 'publicada',
      isDemo: true,
      createdAt: today,
      captacionControl: seeded.captacionControl,
      auditoriaBroker: seeded.auditoriaBroker,
    };
  });
}

function createStarterPropertyForTenant(
  tenantId: string,
  broker: StoredUser,
  brandName: string
): Property {
  const base = INITIAL_PROPERTIES[0];
  const cityCode = getCityCodePrefix(broker.city);
  const todayFormatted = new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  return {
    ...base,
    id: `prop-${crypto.randomUUID()}`,
    tenantId,
    codigo: `IV-${cityCode}-101`,
    titulo: `Captación demo en ${broker.city} — ${brandName}`,
    ciudad: broker.city,
    urbanizacion: 'Zona Central',
    imagenUrl: GALLERY_PRESETS[0].url,
    documentosVerificados: true,
    asesorNombre: broker.name,
    asesorTelefono: broker.phone,
    ownerId: broker.id,
    estadoPublicacion: 'publicada',
    createdAt: new Date().toISOString(),
    captacionControl: {
      exclusividad: 'Exclusiva',
      porcentajeComision: 5,
      fechaCaptacion: new Date().toISOString().slice(0, 10),
      propietarioNombre: 'Propietario Demo',
      propietarioTelefono: broker.phone,
      canales: buildDefaultChannels(['facebook_marketplace', 'portal_franquicia'], true),
    },
    auditoriaBroker: {
      estadoAuditoria: 'aprobada',
      observaciones: `Inmueble inicial listo para probar Solvens IA y ficha PDF en ${brandName}.`,
      auditadoPor: broker.name,
      fechaUltimaAuditoria: todayFormatted,
    },
  };
}

function ensureCaptacionDefaults(prop: Property, idx: number): Property {
  const seeded = buildSeedCaptacion(idx, prop.operacion);
  const migratedImage = persistDataUriImageIfNeeded(
    prop.imagenUrl,
    GALLERY_PRESETS[0].url
  );
  const rawGallery = Array.isArray(prop.galeriaUrls)
    ? prop.galeriaUrls
        .filter((u) => typeof u === 'string' && u.trim())
        .map((u) => persistDataUriImageIfNeeded(u, migratedImage))
    : [];
  const galeriaUrls = rawGallery.length > 0 ? rawGallery : [migratedImage];
  return {
    ...prop,
    tenantId: prop.tenantId || DEFAULT_TENANT_ID,
    imagenUrl: galeriaUrls[0] || migratedImage,
    galeriaUrls,
    captacionControl: prop.captacionControl ?? seeded.captacionControl,
    auditoriaBroker: prop.auditoriaBroker ?? seeded.auditoriaBroker,
  };
}

let memoryState: PersistedState | null = null;
let indexes: StoreIndexes | null = null;
let writeInFlight: Promise<void> | null = null;
let dirtyPending = false;
let supabaseQueue: Promise<void> = Promise.resolve();

function enqueueSupabaseSync(task: () => Promise<unknown>): void {
  if (!isSupabaseEnabled()) return;
  supabaseQueue = supabaseQueue
    .then(async () => {
      await task();
    })
    .catch((err) => {
      console.error('[Supabase Sync] Error en sincronización:', err);
    });
}

export async function flushSupabaseSync(): Promise<void> {
  await supabaseQueue;
}

function rebuildIndexes(state: PersistedState): StoreIndexes {
  const tenantsById = new Map<string, TenantRecord>();
  const tenantsBySlug = new Map<string, TenantRecord>();
  for (const tenant of state.tenants) {
    tenantsById.set(tenant.id, tenant);
    tenantsBySlug.set(tenant.slug.toLowerCase(), tenant);
  }

  const usersById = new Map<string, StoredUser>();
  const usersByEmail = new Map<string, StoredUser>();
  for (const user of state.users) {
    usersById.set(user.id, user);
    usersByEmail.set(user.email.toLowerCase(), user);
  }

  const propertiesById = new Map<string, Property>();
  const codesByTenant = new Map<string, Set<string>>();
  for (const prop of state.properties) {
    const tId = prop.tenantId || DEFAULT_TENANT_ID;
    propertiesById.set(prop.id, prop);
    let codeSet = codesByTenant.get(tId);
    if (!codeSet) {
      codeSet = new Set<string>();
      codesByTenant.set(tId, codeSet);
    }
    codeSet.add(prop.codigo);
  }

  indexes = {
    tenantsById,
    tenantsBySlug,
    usersById,
    usersByEmail,
    propertiesById,
    codesByTenant,
  };
  return indexes;
}

async function performAsyncFlush(): Promise<void> {
  while (dirtyPending && memoryState) {
    dirtyPending = false;
    const snapshot = JSON.stringify(memoryState);
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const uniqueTmp = `${STORE_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.promises.writeFile(uniqueTmp, snapshot, 'utf8');
      await fs.promises.rename(uniqueTmp, STORE_PATH);
    } catch (err) {
      console.error('Error guardando estado asíncrono del servidor:', err);
    }
  }
  writeInFlight = null;
}

function scheduleSave(state: PersistedState): void {
  memoryState = state;
  if (isSupabaseEnabled()) {
    return;
  }
  dirtyPending = true;
  if (!writeInFlight) {
    writeInFlight = performAsyncFlush();
  }
}

export function flushStoreSync(): void {
  if (isSupabaseEnabled()) return;
  if (!memoryState || (!dirtyPending && fs.existsSync(STORE_PATH))) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.sync.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(memoryState), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
    dirtyPending = false;
  } catch (err) {
    console.error('Error guardando estado síncrono al cerrar:', err);
  }
}

let storageDiagnostic: {
  mode: 'supabase' | 'local';
  status: string;
} = {
  mode: 'local',
  status: 'not_initialized',
};

export function getStorageDiagnostic(): {
  mode: 'supabase' | 'local';
  status: string;
} {
  return storageDiagnostic;
}

export async function initStore(): Promise<void> {
  const cfgDiag = getSupabaseConfigDiagnostic();
  if (!isSupabaseEnabled()) {
    loadState();
    storageDiagnostic = {
      mode: 'local',
      status: !cfgDiag.hasRawUrl
        ? 'env_url_missing'
        : !cfgDiag.hasNormalizedUrl
          ? 'env_url_invalid'
          : 'env_key_missing',
    };
    console.log('[Storage] Modo local activo (.data/store.json).');
    return;
  }

  if (cfgDiag.isAnonKey) {
    console.warn(
      '[Storage] La llave en SUPABASE_SERVICE_ROLE_KEY es pública (anon/publishable). Usa la llave secreta (sb_secret_... o service_role) para permitir escritura.'
    );
    loadState();
    storageDiagnostic = {
      mode: 'local',
      status: 'wrong_key_anon_instead_of_service_role',
    };
    return;
  }

  try {
    const remote = await fetchAllFromSupabase(DEFAULT_BRAND_CONFIG);
    if (remote) {
      const tenants = remote.tenants.length > 0 ? [...remote.tenants] : [];
      for (let i = 0; i < tenants.length; i++) {
        if (tenants[i].brandConfig.heroDescription === LEGACY_FIVE_CITY_HERO) {
          tenants[i] = {
            ...tenants[i],
            brandConfig: {
              ...tenants[i].brandConfig,
              heroDescription: DEFAULT_BRAND_CONFIG.heroDescription,
            },
          };
          await syncSupabaseTenantUpsert(tenants[i]);
        }
      }
      if (!tenants.some((t) => t.id === DEFAULT_TENANT_ID)) {
        const defTenant = buildDefaultTenant();
        const upsertRes = await syncSupabaseTenantUpsert(defTenant);
        if (!upsertRes.ok) {
          throw new Error(upsertRes.error || 'No se pudo crear tenant base en Supabase');
        }
        tenants.unshift(defTenant);
      }

      const normalizedProps = remote.properties.map((p) => {
        const galeria =
          Array.isArray(p.galeriaUrls) && p.galeriaUrls.length > 0
            ? p.galeriaUrls
            : [p.imagenUrl];
        return {
          ...p,
          tenantId: p.tenantId || DEFAULT_TENANT_ID,
          imagenUrl: galeria[0] || p.imagenUrl,
          galeriaUrls: galeria,
        };
      });

      memoryState = {
        version: 4,
        tenants,
        users: remote.users,
        properties: normalizedProps,
      };
      rebuildIndexes(memoryState);
      storageDiagnostic = {
        mode: 'supabase',
        status: 'connected',
      };
      console.log(
        `[Storage] Modo Supabase activo (${tenants.length} oficinas, ${remote.users.length} usuarios, ${normalizedProps.length} propiedades).`
      );
      return;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      '[Storage] No se pudo inicializar Supabase (verifica que hayas ejecutado supabase/schema.sql y tus variables):',
      msg
    );
    storageDiagnostic = {
      mode: 'local',
      status: `supabase_error:${msg.slice(0, 120)}`,
    };
  }

  loadState();
  console.log('[Storage] Respaldo local cargado tras aviso de conexión.');
}

function buildDefaultTenant(legacyBrand?: BrandConfig): TenantRecord {
  return {
    id: DEFAULT_TENANT_ID,
    slug: DEFAULT_TENANT_SLUG,
    brandConfig: {
      ...DEFAULT_BRAND_CONFIG,
      ...(legacyBrand ?? {}),
      tenantSlug: DEFAULT_TENANT_SLUG,
    },
    active: true,
    createdAt: new Date().toISOString(),
  };
}

function loadState(): { state: PersistedState; idx: StoreIndexes } {
  if (memoryState && indexes) {
    return { state: memoryState, idx: indexes };
  }

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;

      const rawTenants =
        Array.isArray(parsed.tenants) && parsed.tenants.length > 0
          ? parsed.tenants.map((t) => ({
              ...t,
              slug: normalizeSlug(t.slug) || DEFAULT_TENANT_SLUG,
              brandConfig: {
                ...DEFAULT_BRAND_CONFIG,
                ...(t.brandConfig ?? {}),
                heroDescription:
                  t.brandConfig?.heroDescription === LEGACY_FIVE_CITY_HERO
                    ? DEFAULT_BRAND_CONFIG.heroDescription
                    : (t.brandConfig?.heroDescription ??
                      DEFAULT_BRAND_CONFIG.heroDescription),
                commercialMode: 'marca_blanca' as CommercialMode,
                tenantSlug: normalizeSlug(t.slug) || DEFAULT_TENANT_SLUG,
              },
              active: typeof t.active === 'boolean' ? t.active : true,
            }))
          : [buildDefaultTenant(parsed.brandConfig)];

      if (!rawTenants.some((t) => t.id === DEFAULT_TENANT_ID)) {
        rawTenants.unshift(buildDefaultTenant(parsed.brandConfig));
      }

      const rawProps = Array.isArray(parsed.properties)
        ? parsed.properties
        : [];

      // Migración v4: limpiar datos de prueba heredados para arrancar con vitrina limpia
      const cleanedProps =
        (parsed.version ?? 0) < 4
          ? rawProps.filter((p) => !isSeedOrDemoProperty(p))
          : rawProps;

      const rawUsers = Array.isArray(parsed.users) ? parsed.users : [];
      const normalizedUsers: StoredUser[] = rawUsers.map((u) => ({
        ...u,
        tenantId: u.tenantId || DEFAULT_TENANT_ID,
        tokenVersion: typeof u.tokenVersion === 'number' ? u.tokenVersion : 1,
      }));

      const migratedProps = cleanedProps.map((p, i) =>
        ensureCaptacionDefaults(p, i)
      );
      const migratedImages = cleanedProps.some(
        (p, i) => p.imagenUrl !== migratedProps[i].imagenUrl
      );

      memoryState = {
        version: 4,
        tenants: rawTenants,
        users: normalizedUsers,
        properties: migratedProps,
      };
      const built = rebuildIndexes(memoryState);
      if (migratedImages || parsed.version !== 4) {
        scheduleSave(memoryState);
      }
      return { state: memoryState, idx: built };
    }
  } catch (err) {
    console.warn('No se pudo leer el almacén previo, iniciando estado base:', err);
  }

  memoryState = {
    version: 4,
    tenants: [buildDefaultTenant()],
    users: [],
    properties: [],
  };
  const built = rebuildIndexes(memoryState);
  flushStoreSync();
  return { state: memoryState, idx: built };
}

export function toPublicUser(user: StoredUser): AuthUser {
  const {
    passwordHash: _ignored,
    tokenVersion: _tv,
    recoveryCodeHash: _rch,
    recoveryCodeExpiresAt: _rce,
    ...safe
  } = user;
  return safe;
}

/**
 * Strips private owner PII, commission percentages, and internal broker audit notes
 * before returning listings to the public catalog.
 */
export function toPublicProperty(prop: Property): Property {
  const {
    captacionControl: _privateCaptacion,
    auditoriaBroker: _privateAudit,
    recaudosPrivados: _privateVault,
    ownerId: _owner,
    ...publicFields
  } = prop;
  return publicFields;
}

export function findTenantBySlug(slug: string): TenantRecord | null {
  const normalized = normalizeSlug(slug);
  if (!normalized) return null;
  const tenant = loadState().idx.tenantsBySlug.get(normalized);
  return tenant && tenant.active ? tenant : null;
}

export function resolveTenant(
  slugOrId?: string,
  hostHeader?: string
): TenantRecord {
  const { state, idx } = loadState();
  if (slugOrId && slugOrId.trim()) {
    const trimmed = slugOrId.trim();
    const byId = idx.tenantsById.get(trimmed);
    if (byId && byId.active) return byId;
    const bySlug = idx.tenantsBySlug.get(normalizeSlug(trimmed));
    if (bySlug && bySlug.active) return bySlug;
  }

  if (hostHeader && hostHeader.trim()) {
    const cleanHost = hostHeader
      .split(',')[0]
      .trim()
      .toLowerCase()
      .split(':')[0]
      .replace(/^www\./, '');

    if (cleanHost) {
      const byDomain = state.tenants.find(
        (t) =>
          t.active &&
          t.brandConfig.customDomain &&
          t.brandConfig.customDomain.toLowerCase().replace(/^www\./, '') ===
            cleanHost
      );
      if (byDomain) return byDomain;

      const isSharedHost =
        cleanHost === 'localhost' ||
        cleanHost === '127.0.0.1' ||
        cleanHost === '0.0.0.0' ||
        cleanHost.startsWith('ais-dev-') ||
        cleanHost.startsWith('ais-pre-');

      if (!isSharedHost && cleanHost.includes('.')) {
        const subSlug = normalizeSlug(cleanHost.split('.')[0]);
        const bySub = idx.tenantsBySlug.get(subSlug);
        if (bySub && bySub.active) return bySub;
      }
    }
  }

  return idx.tenantsById.get(DEFAULT_TENANT_ID) || state.tenants[0];
}

export function listTenantsSummary(): Array<{
  id: string;
  slug: string;
  brandName: string;
  commercialMode: CommercialMode;
}> {
  return loadState()
    .state.tenants.filter((t) => t.active)
    .map((t) => ({
      id: t.id,
      slug: t.slug,
      brandName: t.brandConfig.brandName,
      commercialMode: t.brandConfig.commercialMode ?? 'marca_blanca',
    }));
}

export function createTenantWithBroker(input: CreateTenantWithBrokerInput): {
  tenant: TenantRecord;
  broker: StoredUser;
} {
  const { state, idx } = loadState();
  const slug = normalizeSlug(input.slug);
  const tenantId = `tenant-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  const tenant: TenantRecord = {
    id: tenantId,
    slug,
    brandConfig: {
      ...DEFAULT_BRAND_CONFIG,
      brandName: input.brandName,
      tagline: input.tagline,
      autoApproveAdvisors: false,
      commercialMode: 'marca_blanca',
      contactWhatsapp: input.contactWhatsapp,
      tenantSlug: slug,
    },
    active: true,
    createdAt: now,
  };

  const broker: StoredUser = {
    id: `usr-${crypto.randomUUID()}`,
    tenantId,
    name: input.brokerName,
    email: input.brokerEmail.trim().toLowerCase(),
    role: 'broker',
    phone: input.brokerPhone,
    city: input.brokerCity,
    active: true,
    createdAt: now,
    passwordHash: input.brokerPasswordHash,
    tokenVersion: 1,
  };

  state.tenants = [...state.tenants, tenant];
  idx.tenantsById.set(tenant.id, tenant);
  idx.tenantsBySlug.set(tenant.slug, tenant);

  state.users = [broker, ...state.users];
  idx.usersById.set(broker.id, broker);
  idx.usersByEmail.set(broker.email, broker);

  let starterProp: Property | null = null;
  if (input.seedStarterProperty === true) {
    const starter = createStarterPropertyForTenant(
      tenantId,
      broker,
      input.brandName
    );
    starter.isDemo = true;
    starterProp = starter;
    state.properties = [starter, ...state.properties];
    idx.propertiesById.set(starter.id, starter);
    idx.codesByTenant.set(tenantId, new Set([starter.codigo]));
  }

  scheduleSave(state);
  enqueueSupabaseSync(async () => {
    await syncSupabaseTenantUpsert(tenant);
    await syncSupabaseUserUpsert(broker);
    if (starterProp) {
      await syncSupabasePropertyUpsert(starterProp, tenantId);
    }
  });
  return { tenant, broker };
}

export function generateUniquePropertyCode(
  ciudad: Ciudad,
  tenantId = DEFAULT_TENANT_ID
): string {
  const { idx } = loadState();
  const prefix = getCityCodePrefix(ciudad);
  const tenantCodes = idx.codesByTenant.get(tenantId);
  for (let attempt = 0; attempt < 25; attempt++) {
    const num = Math.floor(700 + Math.random() * 9299);
    const code = `IV-${prefix}-${num}`;
    if (!tenantCodes || !tenantCodes.has(code)) {
      return code;
    }
  }
  return `IV-${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function getBrandConfig(tenantId = DEFAULT_TENANT_ID): BrandConfig {
  return {
    ...DEFAULT_BRAND_CONFIG,
    ...resolveTenant(tenantId).brandConfig,
  };
}

export function updateBrandConfig(
  patch: Partial<BrandConfig>,
  tenantId = DEFAULT_TENANT_ID
): BrandConfig {
  const { state, idx } = loadState();
  const target = idx.tenantsById.get(tenantId) || resolveTenant(tenantId);
  const pos = state.tenants.findIndex((t) => t.id === target.id);
  const nextConfig: BrandConfig = {
    ...DEFAULT_BRAND_CONFIG,
    ...target.brandConfig,
    ...patch,
    commercialMode: 'marca_blanca',
    tenantSlug: target.slug,
  };
  const updatedTenant: TenantRecord = {
    ...target,
    brandConfig: nextConfig,
  };
  if (pos !== -1) {
    state.tenants[pos] = updatedTenant;
  }
  idx.tenantsById.set(updatedTenant.id, updatedTenant);
  idx.tenantsBySlug.set(updatedTenant.slug, updatedTenant);
  scheduleSave(state);
  enqueueSupabaseSync(() => syncSupabaseTenantUpsert(updatedTenant));
  return nextConfig;
}

export function getUsers(tenantId = DEFAULT_TENANT_ID): StoredUser[] {
  return loadState().state.users.filter((u) => u.tenantId === tenantId);
}

export function hasBrokerAccount(tenantId = DEFAULT_TENANT_ID): boolean {
  return loadState().state.users.some(
    (u) => u.tenantId === tenantId && u.role === 'broker'
  );
}

export function findUserByEmail(email: string): StoredUser | undefined {
  return loadState().idx.usersByEmail.get(email.trim().toLowerCase());
}

export function findUserById(id: string): StoredUser | undefined {
  return loadState().idx.usersById.get(id);
}

export function createUser(input: CreateUserInput): StoredUser {
  const { state, idx } = loadState();
  const normalizedEmail = input.email.trim().toLowerCase();
  const newUser: StoredUser = {
    id: `usr-${crypto.randomUUID()}`,
    tenantId: input.tenantId || DEFAULT_TENANT_ID,
    name: input.name,
    email: normalizedEmail,
    role: input.role,
    phone: input.phone,
    city: input.city,
    active: true,
    mustChangePassword: Boolean(input.mustChangePassword),
    createdAt: new Date().toISOString(),
    passwordHash: input.passwordHash,
    tokenVersion: 1,
  };
  state.users = [newUser, ...state.users];
  idx.usersById.set(newUser.id, newUser);
  idx.usersByEmail.set(normalizedEmail, newUser);
  scheduleSave(state);
  enqueueSupabaseSync(() => syncSupabaseUserUpsert(newUser));
  return newUser;
}

export function updateUser(
  id: string,
  patch: Partial<
    Pick<
      StoredUser,
      | 'active'
      | 'role'
      | 'passwordHash'
      | 'phone'
      | 'city'
      | 'name'
      | 'tokenVersion'
      | 'mustChangePassword'
      | 'recoveryCodeHash'
      | 'recoveryCodeExpiresAt'
    >
  >
): StoredUser | null {
  const { state, idx } = loadState();
  const pos = state.users.findIndex((u) => u.id === id);
  if (pos === -1) return null;
  const current = state.users[pos];
  const updated: StoredUser = { ...current, ...patch };
  state.users[pos] = updated;
  idx.usersById.set(updated.id, updated);
  if (current.email !== updated.email) {
    idx.usersByEmail.delete(current.email.toLowerCase());
  }
  idx.usersByEmail.set(updated.email.toLowerCase(), updated);
  scheduleSave(state);
  enqueueSupabaseSync(() => syncSupabaseUserUpsert(updated));
  return updated;
}

export function getAllProperties(tenantId = DEFAULT_TENANT_ID): Property[] {
  return loadState().state.properties.filter(
    (p) => (p.tenantId || DEFAULT_TENANT_ID) === tenantId
  );
}

export function findPropertyById(id: string): Property | undefined {
  return loadState().idx.propertiesById.get(id);
}

export function getPublicProperties(tenantId = DEFAULT_TENANT_ID): Property[] {
  return loadState()
    .state.properties.filter(
      (p) =>
        (p.tenantId || DEFAULT_TENANT_ID) === tenantId &&
        (p.estadoPublicacion ?? 'publicada') === 'publicada'
    )
    .map(toPublicProperty);
}

export function queryPublicProperties(params: {
  tenantId?: string;
  search?: string;
  operacion?: Operacion;
  ciudad?: Ciudad;
  minPrecio?: number;
  maxPrecio?: number;
  page?: number;
  limit?: number;
}): {
  properties: Property[];
  total: number;
  page: number;
  totalPages: number;
} {
  let list = getPublicProperties(params.tenantId || DEFAULT_TENANT_ID);
  const q = params.search?.trim().toLowerCase();
  if (q) {
    list = list.filter((p) =>
      `${p.titulo} ${p.urbanizacion} ${p.ciudad} ${p.codigo} ${p.tipoInmueble}`
        .toLowerCase()
        .includes(q)
    );
  }
  if (params.operacion) {
    list = list.filter((p) => p.operacion === params.operacion);
  }
  if (params.ciudad) {
    list = list.filter((p) => p.ciudad === params.ciudad);
  }
  if (typeof params.minPrecio === 'number' && Number.isFinite(params.minPrecio)) {
    list = list.filter((p) => p.precioUsd >= params.minPrecio!);
  }
  if (typeof params.maxPrecio === 'number' && Number.isFinite(params.maxPrecio)) {
    list = list.filter((p) => p.precioUsd <= params.maxPrecio!);
  }

  const total = list.length;
  if (params.limit && params.limit > 0) {
    const limit = Math.min(100, Math.max(1, params.limit));
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(totalPages, Math.max(1, params.page || 1));
    const start = (page - 1) * limit;
    return {
      properties: list.slice(start, start + limit),
      total,
      page,
      totalPages,
    };
  }

  return { properties: list, total, page: 1, totalPages: 1 };
}

export function addProperty(property: Property): Property {
  const { state, idx } = loadState();
  const normalized: Property = {
    ...property,
    tenantId: property.tenantId || DEFAULT_TENANT_ID,
  };
  state.properties = [normalized, ...state.properties];
  idx.propertiesById.set(normalized.id, normalized);
  let codeSet = idx.codesByTenant.get(normalized.tenantId!);
  if (!codeSet) {
    codeSet = new Set<string>();
    idx.codesByTenant.set(normalized.tenantId!, codeSet);
  }
  codeSet.add(normalized.codigo);
  scheduleSave(state);
  enqueueSupabaseSync(() =>
    syncSupabasePropertyUpsert(normalized, normalized.tenantId || DEFAULT_TENANT_ID)
  );
  return normalized;
}

export function updateProperty(
  id: string,
  patch: Partial<Property>
): Property | null {
  const { state, idx } = loadState();
  const pos = state.properties.findIndex((p) => p.id === id);
  if (pos === -1) return null;
  const updated = { ...state.properties[pos], ...patch };
  state.properties[pos] = updated;
  idx.propertiesById.set(updated.id, updated);
  scheduleSave(state);
  enqueueSupabaseSync(() =>
    syncSupabasePropertyUpsert(updated, updated.tenantId || DEFAULT_TENANT_ID)
  );
  return updated;
}

export function deleteProperty(id: string): Property | null {
  const { state, idx } = loadState();
  const removed = idx.propertiesById.get(id);
  if (!removed) return null;
  state.properties = state.properties.filter((p) => p.id !== id);
  idx.propertiesById.delete(id);
  idx.codesByTenant.get(removed.tenantId || DEFAULT_TENANT_ID)?.delete(removed.codigo);
  scheduleSave(state);
  enqueueSupabaseSync(() => syncSupabasePropertyDelete(id));
  return removed;
}

export function loadDemoProperties(
  tenantId = DEFAULT_TENANT_ID,
  broker?: StoredUser
): Property[] {
  const { state } = loadState();
  const resolvedBroker =
    broker ||
    state.users.find((u) => u.tenantId === tenantId && u.role === 'broker') ||
    state.users.find((u) => u.tenantId === tenantId);

  const demoProps = createDemoPropertiesForTenant(tenantId, resolvedBroker);
  const demoIdSet = new Set(demoProps.map((d) => d.id));
  const staleDemoIds = state.properties
    .filter(
      (p) =>
        (p.tenantId || DEFAULT_TENANT_ID) === tenantId &&
        isSeedOrDemoProperty(p) &&
        !demoIdSet.has(p.id)
    )
    .map((p) => p.id);

  const nonDemoSameTenant = state.properties.filter(
    (p) =>
      (p.tenantId || DEFAULT_TENANT_ID) === tenantId &&
      !isSeedOrDemoProperty(p)
  );
  const otherTenants = state.properties.filter(
    (p) => (p.tenantId || DEFAULT_TENANT_ID) !== tenantId
  );

  state.properties = [...demoProps, ...nonDemoSameTenant, ...otherTenants];
  rebuildIndexes(state);
  scheduleSave(state);
  enqueueSupabaseSync(async () => {
    if (staleDemoIds.length > 0) {
      await syncSupabasePropertiesDeleteIds(staleDemoIds);
    }
    await syncSupabasePropertiesBulkUpsert(demoProps, tenantId);
  });
  return [...demoProps, ...nonDemoSameTenant];
}

export function clearDemoProperties(
  tenantId = DEFAULT_TENANT_ID,
  includeAll = false
): { remaining: Property[]; removedCount: number } {
  const { state } = loadState();
  let removedCount = 0;
  const removedIds: string[] = [];

  state.properties = state.properties.filter((p) => {
    const belongs = (p.tenantId || DEFAULT_TENANT_ID) === tenantId;
    if (!belongs) return true;
    const shouldRemove = includeAll ? true : isSeedOrDemoProperty(p);
    if (shouldRemove) {
      removedCount += 1;
      removedIds.push(p.id);
      return false;
    }
    return true;
  });

  rebuildIndexes(state);
  scheduleSave(state);
  if (removedIds.length > 0) {
    enqueueSupabaseSync(() => syncSupabasePropertiesDeleteIds(removedIds));
  }
  return {
    remaining: getAllProperties(tenantId),
    removedCount,
  };
}

export function exportTenantSnapshot(
  tenantId: string
): TenantMigrationSnapshot | null {
  const tenant = loadState().idx.tenantsById.get(tenantId);
  if (!tenant) return null;

  const teamDirectory = getUsers(tenantId).map((u) => {
    const { tenantId: _t, ...pub } = toPublicUser(u);
    return pub;
  });

  return {
    exportedAt: new Date().toISOString(),
    schemaVersion: 3,
    tenant: {
      id: tenant.id,
      slug: tenant.slug,
      brandConfig: tenant.brandConfig,
    },
    teamCount: teamDirectory.length,
    teamDirectory,
    properties: getAllProperties(tenantId),
  };
}

export const storageRepository: DataRepository = {
  resolveTenant,
  findTenantBySlug,
  listTenantsSummary,
  createTenantWithBroker,
  getBrandConfig: (tenantId = DEFAULT_TENANT_ID) => getBrandConfig(tenantId),
  updateBrandConfig: (tenantId, patch) => updateBrandConfig(patch, tenantId),
  hasBrokerAccount: (tenantId = DEFAULT_TENANT_ID) => hasBrokerAccount(tenantId),
  getUsers,
  findUserByEmail: (email) => findUserByEmail(email) ?? null,
  findUserById: (id) => findUserById(id) ?? null,
  createUser,
  updateUser,
  getAllProperties,
  getPublicProperties: (tenantId = DEFAULT_TENANT_ID) =>
    getPublicProperties(tenantId),
  queryPublicProperties: (query) => {
    const res = queryPublicProperties({
      tenantId: query.tenantId,
      search: query.search,
      operacion: query.operacion as Operacion | undefined,
      ciudad: query.ciudad as Ciudad | undefined,
      minPrecio: query.minPrecio,
      maxPrecio: query.maxPrecio,
      page: query.page,
      limit: query.limit,
    });
    return {
      properties: res.properties,
      total: res.total,
      page: res.page,
      limit: query.limit ?? res.total,
    };
  },
  findPropertyById: (id) => findPropertyById(id) ?? null,
  generateUniquePropertyCode: (ciudad, tenantId) =>
    generateUniquePropertyCode(ciudad, tenantId),
  addProperty,
  updateProperty,
  deleteProperty,
  loadDemoProperties,
  clearDemoProperties,
  exportTenantSnapshot,
};
