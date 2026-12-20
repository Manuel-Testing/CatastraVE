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
  PropertyReview,
  RecordPropertyReviewInput,
  EstadoAuditoria,
  UserRole,
} from '../src/types/property';
import { DATA_DIR, STORE_PATH, getCityCodePrefix } from './config';
import { serverEnv } from './env';
import { persistDataUriImageIfNeeded } from './media';
import {
  createPropertyReview,
  deletePropertyReviewById,
  fetchAllFromSupabase,
  getSupabaseConfigDiagnostic,
  isSupabaseEnabled,
  syncAllToSupabase,
  syncSupabasePropertiesBulkUpsert,
  syncSupabasePropertiesDeleteIds,
  syncSupabasePropertyDelete,
  syncSupabasePropertyUpsert,
  syncSupabaseTenantUpsert,
  syncSupabaseUserUpsert,
  type PendingSupabaseDelete,
} from './supabase';
import type {
  CreateTenantWithBrokerInput,
  CreateUserInput,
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
  propertyReviews?: PropertyReview[];
  /** Local write-ahead marker used to replay durable changes after a remote outage. */
  pendingSupabaseSync?: boolean;
  /**
   * Property tombstones queued for Supabase. Legacy entries in .data/store.json
   * are converted to { id, tenantId: null } in loadState, omitted and removed
   * at the next syncAllToSupabase; they are never retried or assigned a default tenant.
   */
  pendingSupabaseDeletes?: PendingSupabaseDelete[];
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

class EmptyRemoteStateError extends Error {
  constructor() {
    super(
      'Supabase remoto vacío; se conservó el espejo local para evitar una sustitución accidental.'
    );
    this.name = 'EmptyRemoteStateError';
  }
}

export function shouldPreserveLocalForEmptyRemote(
  local: Pick<PersistedState, 'tenants' | 'users' | 'properties'> | undefined,
  remote: Pick<PersistedState, 'tenants' | 'users' | 'properties'>,
  allowReplacement: boolean
): boolean {
  const remoteIsEmpty =
    remote.tenants.length === 0 &&
    remote.users.length === 0 &&
    remote.properties.length === 0;
  const localHasData =
    local !== undefined &&
    (local.properties.length > 0 ||
      local.users.length > 0 ||
      local.tenants.some((tenant) => tenant.id !== DEFAULT_TENANT_ID));
  return remoteIsEmpty && localHasData && !allowReplacement;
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
    'Propiedades organizadas en Venezuela, con información revisada por la agencia.',
  heroDescription:
    'Filtra inmuebles por ciudad, tipo, precio y servicios declarados. Cada inmueble con sello Documentos Verificados fue revisado previamente por el Broker.',
  autoApproveAdvisors: false,
  commercialMode: 'marca_blanca',
  contactWhatsapp: '',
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
      documentosVerificados: false,
      estadoLegal: {
        ...prop.estadoLegal,
        fichaCatastral: 'Documentación simulada para demostración',
        solvenciaMunicipal: 'Documentación simulada para demostración',
        registroPublico: 'Documentación simulada para demostración',
        condominioSolvente: false,
        fechaAuditoria: 'Simulación — sin verificación Broker',
      },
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
    documentosVerificados: false,
    estadoLegal: {
      ...base.estadoLegal,
      fichaCatastral: 'Documentación simulada para demostración',
      solvenciaMunicipal: 'Documentación simulada para demostración',
      registroPublico: 'Documentación simulada para demostración',
      condominioSolvente: false,
      fechaAuditoria: 'Simulación — sin verificación Broker',
    },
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
      observaciones: `Inmueble inicial listo para probar el catálogo y la ficha PDF de ${brandName}.`,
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
let supabaseQueue: Promise<void> = Promise.resolve();
let activeStorageMode: 'supabase' | 'local' = 'local';
let storageDegradedReason: string | null = null;
let lastStorageError: string | null = null;
let retryTimer: NodeJS.Timeout | null = null;

function runSupabaseTask<T>(task: () => Promise<T>): Promise<T> {
  const operation = supabaseQueue.then(task, task);
  supabaseQueue = operation.then(
    () => undefined,
    () => undefined
  );
  return operation;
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

async function writeStateToDisk(state: PersistedState): Promise<void> {
  memoryState = state;
  await fs.promises.mkdir(DATA_DIR, { recursive: true });
  const uniqueTmp = `${STORE_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.promises.writeFile(uniqueTmp, JSON.stringify(state), 'utf8');
  await fs.promises.rename(uniqueTmp, STORE_PATH);
}

async function persistLocalState(state: PersistedState): Promise<void> {
  await writeStateToDisk(state);
}

/**
 * Persist a mutation locally before attempting the remote write. The pending
 * marker makes the operation crash-safe: if the process dies after the local
 * write, startup reconciliation replays it to Supabase.
 */
async function persistMutation(
  state: PersistedState,
  remoteTask?: () => Promise<void>,
  pendingDeletes?: PendingSupabaseDelete[]
): Promise<void> {
  memoryState = state;

  if (activeStorageMode !== 'supabase' || !remoteTask) {
    await persistLocalState(state);
    return;
  }

  state.pendingSupabaseSync = true;
  if (pendingDeletes && pendingDeletes.length > 0) {
    const queued = state.pendingSupabaseDeletes ?? [];
    for (const entry of pendingDeletes) {
      if (!queued.some((item) => item.id === entry.id && item.tenantId === entry.tenantId)) {
        queued.push(entry);
      }
    }
    state.pendingSupabaseDeletes = queued;
  }
  await persistLocalState(state);

  try {
    await runSupabaseTask(remoteTask);
    state.pendingSupabaseSync = false;
    if (pendingDeletes && pendingDeletes.length > 0) {
      const completedIds = new Set(pendingDeletes.map((entry) => entry.id));
      state.pendingSupabaseDeletes = (state.pendingSupabaseDeletes ?? []).filter(
        (entry) => !completedIds.has(entry.id) || entry.tenantId === null
      );
    }
    await persistLocalState(state);
    storageDegradedReason = null;
    lastStorageError = null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    lastStorageError = message;
    storageDegradedReason = `supabase_write_error:${message.slice(0, 160)}`;
    activeStorageMode = 'local';
    console.error(
      '[Storage] Falló la escritura remota; se conservó una copia local durable:',
      message
    );
    await persistLocalState(state);
    setStorageDiagnostic(
      'local',
      'supabase_degraded',
      true,
      message
    );
    scheduleSupabaseRetry();
  }
}

function scheduleSave(state: PersistedState): void {
  memoryState = state;
  void persistLocalState(state).catch((err) => {
    console.error('[Storage] No se pudo guardar el estado local:', err);
  });
}

export function flushStoreSync(): void {
  if (!memoryState) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.sync.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(memoryState), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Error guardando estado síncrono al cerrar:', err);
  }
}

interface StorageDiagnostic {
  mode: 'supabase' | 'local';
  status: string;
  degraded: boolean;
  pendingSync: boolean;
  lastError: string | null;
}

let storageDiagnostic: StorageDiagnostic = {
  mode: 'local',
  status: 'not_initialized',
  degraded: false,
  pendingSync: false,
  lastError: null,
};

export function getStorageDiagnostic(): StorageDiagnostic {
  return {
    ...storageDiagnostic,
    pendingSync: memoryState?.pendingSupabaseSync === true,
  };
}

function setStorageDiagnostic(
  mode: 'supabase' | 'local',
  status: string,
  degraded = false,
  error: string | null = null
): void {
  activeStorageMode = mode;
  storageDiagnostic = {
    mode,
    status,
    degraded,
    pendingSync: memoryState?.pendingSupabaseSync === true,
    lastError: error,
  };
}

function normalizeRemoteState(remote: {
  tenants: TenantRecord[];
  users: StoredUser[];
  properties: Property[];
  propertyReviews?: PropertyReview[];
}): PersistedState {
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
    }
  }
  if (!tenants.some((tenant) => tenant.id === DEFAULT_TENANT_ID)) {
    tenants.unshift(buildDefaultTenant());
  }

  const properties = remote.properties.map((property) => {
    const gallery =
      Array.isArray(property.galeriaUrls) && property.galeriaUrls.length > 0
        ? property.galeriaUrls
        : [property.imagenUrl];
    return {
      ...property,
      tenantId: property.tenantId || DEFAULT_TENANT_ID,
      imagenUrl: gallery[0] || property.imagenUrl,
      galeriaUrls: gallery,
    };
  });

  return {
    version: 5,
    tenants,
    users: remote.users,
    properties,
    propertyReviews: remote.propertyReviews ?? [],
    pendingSupabaseSync: false,
    pendingSupabaseDeletes: [],
  };
}

async function fetchAndNormalizeRemote(
  local?: PersistedState
): Promise<PersistedState> {
  const remote = await fetchAllFromSupabase(DEFAULT_BRAND_CONFIG);
  if (!remote) throw new Error('Supabase no está configurado');
  if (
    shouldPreserveLocalForEmptyRemote(
      local,
      remote,
      serverEnv.allowEmptySupabaseRemoteReplacement
    )
  ) {
    throw new EmptyRemoteStateError();
  }
  const normalized = normalizeRemoteState(remote);
  for (const tenant of normalized.tenants) {
    await syncSupabaseTenantUpsert(tenant);
  }
  return normalized;
}

function scheduleSupabaseRetry(): void {
  if (retryTimer || !isSupabaseEnabled() || !memoryState?.pendingSupabaseSync) {
    return;
  }
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void attemptSupabaseRecovery();
  }, 60_000);
  retryTimer.unref();
}

export async function attemptSupabaseRecovery(): Promise<void> {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (!isSupabaseEnabled() || !memoryState) return;
  const local = memoryState;
  try {
    if (local.pendingSupabaseSync) {
      await runSupabaseTask(() => syncAllToSupabase(local));
      local.pendingSupabaseSync = false;
      local.pendingSupabaseDeletes = [];
      await persistLocalState(local);
    }
    const remote = await fetchAndNormalizeRemote(memoryState);
    memoryState = remote;
    rebuildIndexes(remote);
    await persistLocalState(remote);
    storageDegradedReason = null;
    lastStorageError = null;
    setStorageDiagnostic('supabase', 'reconnected');
    console.log('[Storage] Conexión Supabase restablecida y datos reconciliados.');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    storageDegradedReason = `supabase_retry_error:${message.slice(0, 160)}`;
    lastStorageError = message;
    setStorageDiagnostic('local', 'supabase_degraded', true, message);
    scheduleSupabaseRetry();
  }
}

export async function initStore(): Promise<void> {
  const cfgDiag = getSupabaseConfigDiagnostic();
  if (!isSupabaseEnabled()) {
    loadState();
    setStorageDiagnostic(
      'local',
      !cfgDiag.hasRawUrl
        ? 'env_url_missing'
        : !cfgDiag.hasNormalizedUrl
          ? 'env_url_invalid'
          : 'env_key_missing'
    );
    console.log('[Storage] Modo local activo (.data/store.json).');
    return;
  }

  if (cfgDiag.isAnonKey) {
    console.warn(
      '[Storage] La llave en SUPABASE_SERVICE_ROLE_KEY es pública (anon/publishable). Se activó el fallback local durable.'
    );
    const local = loadState().state;
    local.pendingSupabaseSync = true;
    await persistLocalState(local);
    setStorageDiagnostic(
      'local',
      'wrong_key_anon_instead_of_service_role',
      true,
      'SUPABASE_SERVICE_ROLE_KEY no es una llave service_role.'
    );
    return;
  }

  const local = loadState().state;
  try {
    if (local.pendingSupabaseSync) {
      await runSupabaseTask(() => syncAllToSupabase(local));
      local.pendingSupabaseSync = false;
      local.pendingSupabaseDeletes = [];
      await persistLocalState(local);
    }

    const normalized = await fetchAndNormalizeRemote(local);
    memoryState = normalized;
    rebuildIndexes(normalized);
    await persistLocalState(normalized);
    setStorageDiagnostic('supabase', 'connected');
    console.log(
      `[Storage] Modo Supabase activo (${normalized.tenants.length} oficinas, ${normalized.users.length} usuarios, ${normalized.properties.length} propiedades).`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    storageDegradedReason = `supabase_error:${message.slice(0, 160)}`;
    lastStorageError = message;
    local.pendingSupabaseSync =
      !(err instanceof EmptyRemoteStateError);
    await persistLocalState(local);
    setStorageDiagnostic(
      'local',
      'supabase_degraded',
      true,
      message
    );
    console.warn(
      '[Storage] Supabase no disponible; el fallback local durable quedó activo:',
      message
    );
    scheduleSupabaseRetry();
  }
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

function normalizePendingDeletes(raw: unknown): {
  entries: PendingSupabaseDelete[];
  legacyCount: number;
  discardedCount: number;
  changed: boolean;
} {
  if (!Array.isArray(raw)) {
    return { entries: [], legacyCount: 0, discardedCount: 0, changed: raw !== undefined };
  }

  const entries: PendingSupabaseDelete[] = [];
  let legacyCount = 0;
  let discardedCount = 0;
  for (const item of raw as unknown[]) {
    if (typeof item === 'string') {
      entries.push({ id: item, tenantId: null });
      legacyCount += 1;
      continue;
    }
    if (
      item && typeof item === 'object' &&
      typeof (item as { id?: unknown }).id === 'string' &&
      (typeof (item as { tenantId?: unknown }).tenantId === 'string' ||
        (item as { tenantId?: unknown }).tenantId === null)
    ) {
      const entry = item as PendingSupabaseDelete;
      entries.push({ id: entry.id, tenantId: entry.tenantId });
      continue;
    }
    discardedCount += 1;
    console.warn('[Storage] Se descartó una entry inválida de pendingSupabaseDeletes.');
  }

  return {
    entries,
    legacyCount,
    discardedCount,
    changed: legacyCount > 0 || discardedCount > 0,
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
      const normalizedPendingDeletes = normalizePendingDeletes(parsed.pendingSupabaseDeletes);
      if (normalizedPendingDeletes.legacyCount > 0) {
        console.warn(
          `[Storage] Se detectaron ${normalizedPendingDeletes.legacyCount} borrados legacy sin tenant en pendingSupabaseDeletes.`
        );
      }

      memoryState = {
        version: 5,
        tenants: rawTenants,
        users: normalizedUsers,
        properties: migratedProps,
        propertyReviews: Array.isArray(parsed.propertyReviews) ? parsed.propertyReviews : [],
        pendingSupabaseSync: parsed.pendingSupabaseSync === true,
        pendingSupabaseDeletes: normalizedPendingDeletes.entries,
      };
      const built = rebuildIndexes(memoryState);
      if (normalizedPendingDeletes.changed) {
        flushStoreSync();
      }
      if (migratedImages || parsed.version !== 5) {
        scheduleSave(memoryState);
      }
      return { state: memoryState, idx: built };
    }
  } catch (err) {
    console.warn('No se pudo leer el almacén previo, iniciando estado base:', err);
  }

  memoryState = {
    version: 5,
    tenants: [buildDefaultTenant()],
    users: [],
    properties: [],
    propertyReviews: [],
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

export function findTenantByDomain(domain: string): TenantRecord | null {
  const normalized = domain.trim().toLowerCase();
  if (!normalized) return null;
  return (
    loadState().state.tenants.find(
      (tenant) =>
        tenant.active &&
        tenant.brandConfig.customDomain?.trim().toLowerCase() === normalized
    ) ?? null
  );
}

export function findTenantById(id: string): TenantRecord | null {
  if (!id) return null;
  return loadState().idx.tenantsById.get(id) ?? null;
}

export function resolveTenantStrict(
  slugOrId?: string
): TenantRecord | null {
  if (!slugOrId?.trim()) return null;
  const value = slugOrId.trim();
  const byId = loadState().idx.tenantsById.get(value);
  if (byId?.active) return byId;
  const bySlug = loadState().idx.tenantsBySlug.get(normalizeSlug(value));
  return bySlug?.active ? bySlug : null;
}

export function resolveTenantFromHost(
  hostHeader?: string,
  tenantBaseDomain = ''
): TenantRecord | null {
  const { state, idx } = loadState();
  if (!hostHeader?.trim()) return null;
  const cleanHost = hostHeader
    .split(',')[0]
    .trim()
    .toLowerCase()
    .split(':')[0]
    .replace(/^www\\./, '');
  if (!cleanHost) return null;

  const byDomain = state.tenants.find(
    (tenant) => tenant.active && tenant.customDomainVerified === true &&
      tenant.brandConfig.customDomain?.trim()
        .toLowerCase().replace(/^www\\./, '') === cleanHost
  );
  if (byDomain) return byDomain;

  if (cleanHost === 'localhost' || cleanHost === '127.0.0.1' || cleanHost === '0.0.0.0' ||
      cleanHost.startsWith('ais-dev-') || cleanHost.startsWith('ais-pre-')) {
    return idx.tenantsById.get(DEFAULT_TENANT_ID) || state.tenants[0] || null;
  }

  if (cleanHost.endsWith('.localhost')) {
    const slug = normalizeSlug(cleanHost.slice(0, -'.localhost'.length));
    const tenant = idx.tenantsBySlug.get(slug);
    if (tenant?.active) return tenant;
    return null;
  }

  const normalizedBaseDomain = tenantBaseDomain.trim().toLowerCase().replace(/^www\\./, '');
  if (normalizedBaseDomain && cleanHost.endsWith(`.${normalizedBaseDomain}`)) {
    const subdomain = cleanHost.slice(0, -(normalizedBaseDomain.length + 1));
    if (!subdomain.includes('.')) {
      const tenant = idx.tenantsBySlug.get(normalizeSlug(subdomain));
      if (tenant?.active) return tenant;
    }
  }

  return null;
}

export class TenantQuerySelectorMismatchError extends Error {
  readonly status = 403;
  readonly code = 'TENANT_QUERY_SELECTOR_MISMATCH';

  constructor() {
    super('El tenant solicitado no coincide con el host de la agencia.');
    this.name = 'TenantQuerySelectorMismatchError';
  }
}

function isDevelopmentHost(hostHeader?: string): boolean {
  const host = hostHeader?.split(',')[0].trim().toLowerCase().split(':')[0] ?? '';
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' ||
    host.endsWith('.localhost') || host.startsWith('ais-dev-') || host.startsWith('ais-pre-');
}

export function resolveTenantForRequest(
  slugOrId: string | undefined,
  hostHeader: string | undefined,
  allowQuerySelector: boolean,
  tenantBaseDomain = ''
): TenantRecord | null {
  const hostTenant = resolveTenantFromHost(hostHeader, tenantBaseDomain);
  if (!allowQuerySelector || serverEnv.isProduction || !slugOrId?.trim()) {
    return hostTenant;
  }

  const selectedTenant = resolveTenantStrict(slugOrId);
  if (!selectedTenant) return hostTenant;

  // Local development hosts preserve the existing selector workflow. On an
  // unresolved non-local host, selectors are also allowed outside production
  // for controlled migration/testing; production ignores them above.
  if (!hostTenant || isDevelopmentHost(hostHeader)) return selectedTenant;
  if (hostTenant.id !== selectedTenant.id) {
    console.warn('[Tenant isolation] Se rechazó selector de tenant incompatible con el host.');
    throw new TenantQuerySelectorMismatchError();
  }
  return hostTenant;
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

export async function createTenantWithBroker(input: CreateTenantWithBrokerInput): Promise<{
  tenant: TenantRecord;
  broker: StoredUser;
}> {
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

  await persistMutation(state, async () => {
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

export async function updateBrandConfig(
  patch: Partial<BrandConfig>,
  tenantId = DEFAULT_TENANT_ID,
  domainVerificationToken?: string
): Promise<BrandConfig> {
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
  const domainChanged = (target.brandConfig.customDomain ?? '') !== (nextConfig.customDomain ?? '');
  if (domainChanged && nextConfig.customDomain && !domainVerificationToken) {
    throw new Error('Se requiere un token nuevo para configurar un dominio propio.');
  }
  const updatedTenant: TenantRecord = {
    ...target,
    ...(domainChanged
      ? {
          customDomainVerified: false,
          customDomainVerificationTokenHash: nextConfig.customDomain && domainVerificationToken
            ? crypto.createHash('sha256').update(domainVerificationToken).digest('hex')
            : undefined,
        }
      : {}),
    brandConfig: nextConfig,
  };
  if (pos !== -1) {
    state.tenants[pos] = updatedTenant;
  }
  idx.tenantsById.set(updatedTenant.id, updatedTenant);
  idx.tenantsBySlug.set(updatedTenant.slug, updatedTenant);
  await persistMutation(state, () =>
    syncSupabaseTenantUpsert(updatedTenant)
  );
  return nextConfig;
}

export function getTenantDomainVerification(tenantId: string): {
  domain: string;
  verified: boolean;
  txtName: string;
  verificationTokenHash: string;
} | null {
  const tenant = findTenantById(tenantId);
  const domain = tenant?.brandConfig.customDomain?.trim().toLowerCase() ?? '';
  if (!tenant || !domain) return null;
  return {
    domain,
    verified: tenant.customDomainVerified === true,
    txtName: `_catastrave-verification.${domain}`,
    verificationTokenHash: tenant.customDomainVerificationTokenHash ?? '',
  };
}

export async function rotateTenantDomainVerification(
  tenantId: string,
  token: string
): Promise<boolean> {
  const { state, idx } = loadState();
  const tenant = idx.tenantsById.get(tenantId);
  if (!tenant?.active || !tenant.brandConfig.customDomain || tenant.customDomainVerified) {
    return false;
  }
  const updated: TenantRecord = {
    ...tenant,
    customDomainVerificationTokenHash: crypto.createHash('sha256').update(token).digest('hex'),
  };
  const pos = state.tenants.findIndex((entry) => entry.id === tenantId);
  if (pos === -1) return false;
  state.tenants[pos] = updated;
  idx.tenantsById.set(updated.id, updated);
  idx.tenantsBySlug.set(updated.slug, updated);
  await persistMutation(state, () => syncSupabaseTenantUpsert(updated));
  return true;
}

export async function markTenantCustomDomainVerified(
  tenantId: string,
  domain: string,
  token: string
): Promise<boolean> {
  const { state, idx } = loadState();
  const tenant = idx.tenantsById.get(tenantId);
  if (
    !tenant || !tenant.active ||
    tenant.brandConfig.customDomain?.trim().toLowerCase() !== domain ||
    !tenant.customDomainVerificationTokenHash
  ) return false;
  const candidateHash = crypto.createHash('sha256').update(token).digest('hex');
  const storedHash = Buffer.from(tenant.customDomainVerificationTokenHash, 'hex');
  const suppliedHash = Buffer.from(candidateHash, 'hex');
  if (storedHash.length !== suppliedHash.length || !crypto.timingSafeEqual(storedHash, suppliedHash)) {
    return false;
  }

  const updated: TenantRecord = {
    ...tenant,
    customDomainVerified: true,
    customDomainVerificationTokenHash: undefined,
  };
  const pos = state.tenants.findIndex((entry) => entry.id === tenantId);
  if (pos === -1) return false;
  state.tenants[pos] = updated;
  idx.tenantsById.set(updated.id, updated);
  idx.tenantsBySlug.set(updated.slug, updated);
  await persistMutation(state, () => syncSupabaseTenantUpsert(updated));
  return true;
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

export async function createUser(input: CreateUserInput): Promise<StoredUser> {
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
  await persistMutation(state, () => syncSupabaseUserUpsert(newUser));
  return newUser;
}

export async function updateUser(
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
): Promise<StoredUser | null> {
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
  await persistMutation(state, () => syncSupabaseUserUpsert(updated));
  return updated;
}

export function getAllProperties(tenantId = DEFAULT_TENANT_ID): Property[] {
  return loadState().state.properties.filter(
    (p) => (p.tenantId || DEFAULT_TENANT_ID) === tenantId
  );
}

export function getAllReferencedMediaUrls(): string[] {
  const state = loadState().state;
  const urls = state.properties.flatMap((property) => [
    property.imagenUrl,
    ...(property.galeriaUrls ?? []),
  ]);
  for (const tenant of state.tenants) {
    if (tenant.brandConfig.logoUrl) {
      urls.push(tenant.brandConfig.logoUrl);
    }
  }
  return [...new Set(urls.filter(Boolean))];
}

export function getMediaAccessForTenant(
  mediaUrl: string,
  tenantId: string
): { isPublic: boolean; ownerIds: string[] } | null {
  const tenant = resolveTenantStrict(tenantId);
  if (!tenant) return null;
  if (tenant.brandConfig.logoUrl === mediaUrl) {
    return { isPublic: true, ownerIds: [] };
  }

  const properties = getAllProperties(tenantId).filter(
    (property) => property.imagenUrl === mediaUrl ||
      (property.galeriaUrls ?? []).includes(mediaUrl)
  );
  if (properties.length === 0) return null;
  return {
    isPublic: properties.some((property) =>
      (property.estadoPublicacion ?? 'publicada') === 'publicada'
    ),
    ownerIds: [...new Set(properties.map((property) => property.ownerId).filter((id): id is string => Boolean(id)))],
  };
}

export function isMediaUrlReferencedByTenant(
  mediaUrl: string,
  tenantId: string
): boolean {
  const tenant = resolveTenantStrict(tenantId);
  if (!tenant) return false;

  if (tenant.brandConfig.logoUrl === mediaUrl) return true;
  return getAllProperties(tenantId).some(
    (property) =>
      property.imagenUrl === mediaUrl ||
      (property.galeriaUrls ?? []).includes(mediaUrl)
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

export async function addProperty(property: Property): Promise<Property> {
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
  await persistMutation(state, () =>
    syncSupabasePropertyUpsert(normalized, normalized.tenantId || DEFAULT_TENANT_ID)
  );
  return normalized;
}

export async function updateProperty(
  id: string,
  patch: Partial<Property>
): Promise<Property | null> {
  const { state, idx } = loadState();
  const pos = state.properties.findIndex((p) => p.id === id);
  if (pos === -1) return null;
  const updated = { ...state.properties[pos], ...patch };
  state.properties[pos] = updated;
  idx.propertiesById.set(updated.id, updated);
  await persistMutation(state, () =>
    syncSupabasePropertyUpsert(updated, updated.tenantId || DEFAULT_TENANT_ID)
  );
  return updated;
}

export function getPropertyReviewsForProperty(
  propertyId: string,
  tenantId: string
): PropertyReview[] {
  return (loadState().state.propertyReviews ?? [])
    .filter((review) => review.propertyId === propertyId && review.tenantId === tenantId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function appendPropertyReview(
  input: RecordPropertyReviewInput & { id: string }
): Promise<PropertyReview> {
  const state = loadState().state;
  let event: PropertyReview;
  if (activeStorageMode === 'supabase') {
    event = await createPropertyReview(input);
  } else {
    event = {
      id: input.id,
      tenantId: input.tenantId,
      propertyId: input.propertyId,
      decision: input.decision,
      notes: input.notes ?? null,
      reviewerId: input.reviewerId,
      reviewerName: input.reviewerName,
      createdAt: new Date().toISOString(),
    };
  }

  state.propertyReviews ??= [];
  state.propertyReviews.push(event);
  try {
    await persistLocalState(state);
  } catch (error) {
    state.propertyReviews = state.propertyReviews.filter((review) => review.id !== event.id);
    if (activeStorageMode === 'supabase') {
      try {
        await deletePropertyReviewById(event.id, input.tenantId);
      } catch (compensationError) {
        console.error('[property-review-compensate] No se pudo retirar evento tras fallo local:', compensationError);
      }
    }
    throw error;
  }
  return event;
}

export async function recordPropertyAudit(input: {
  propertyId: string;
  tenantId: string;
  decision: EstadoAuditoria;
  notes?: string | null;
  reviewerId: string;
  reviewerName: string;
  snapshotUpdates: Partial<Property>;
}): Promise<{ event: PropertyReview; property: Property }> {
  const { propertyId, tenantId } = input;
  const current = findPropertyById(propertyId);
  if (!current) throw new Error(`Property review target not found: ${propertyId}`);
  if ((current.tenantId || DEFAULT_TENANT_ID) !== tenantId) {
    throw new Error(`Property review tenant mismatch: propertyId=${propertyId}`);
  }
  if (!['sin_auditar', 'aprobada', 'observaciones'].includes(input.decision)) {
    throw new Error(`Invalid property review decision: ${String(input.decision)}`);
  }

  const event = await appendPropertyReview({
    id: `rev-${crypto.randomUUID()}`,
    propertyId,
    tenantId,
    decision: input.decision,
    notes: input.notes ?? null,
    reviewerId: input.reviewerId,
    reviewerName: input.reviewerName,
  });

  try {
    const updated = await updateProperty(propertyId, input.snapshotUpdates);
    if (!updated) throw new Error(`Property review target disappeared: ${propertyId}`);
    return { event, property: updated };
  } catch (originalError) {
    const state = loadState().state;
    const propertyIndex = state.properties.findIndex((property) => property.id === propertyId);
    if (propertyIndex >= 0) {
      state.properties[propertyIndex] = current;
      indexes?.propertiesById.set(propertyId, current);
    }
    state.propertyReviews = (state.propertyReviews ?? []).filter((review) => review.id !== event.id);

    if (activeStorageMode === 'supabase') {
      try {
        await deletePropertyReviewById(event.id, tenantId);
      } catch (compensationError) {
        console.error('[property-review-compensate] No se pudo borrar evento de auditoría:', compensationError);
      }
    }
    try {
      await persistLocalState(state);
    } catch (compensationError) {
      console.error('[property-review-compensate] No se pudo persistir compensación local:', compensationError);
    }
    throw originalError;
  }
}

export async function deleteProperty(id: string): Promise<Property | null> {
  const { state, idx } = loadState();
  const removed = idx.propertiesById.get(id);
  if (!removed) return null;
  state.properties = state.properties.filter((p) => p.id !== id);
  idx.propertiesById.delete(id);
  idx.codesByTenant.get(removed.tenantId || DEFAULT_TENANT_ID)?.delete(removed.codigo);
  await persistMutation(
    state,
    () => syncSupabasePropertyDelete(id, removed.tenantId || DEFAULT_TENANT_ID),
    [{ id, tenantId: removed.tenantId || null }]
  );
  return removed;
}

export async function loadDemoProperties(
  tenantId = DEFAULT_TENANT_ID,
  broker?: StoredUser
): Promise<Property[]> {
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
  await persistMutation(
    state,
    async () => {
      if (staleDemoIds.length > 0) {
        await syncSupabasePropertiesDeleteIds(new Map([[tenantId, staleDemoIds]]));
      }
      await syncSupabasePropertiesBulkUpsert(demoProps, tenantId);
    },
    staleDemoIds.map((id) => ({ id, tenantId }))
  );
  return [...demoProps, ...nonDemoSameTenant];
}

export async function clearDemoProperties(
  tenantId = DEFAULT_TENANT_ID,
  includeAll = false
): Promise<{ remaining: Property[]; removedCount: number }> {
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
  await persistMutation(
    state,
    removedIds.length > 0
      ? () => syncSupabasePropertiesDeleteIds(new Map([[tenantId, removedIds]]))
      : undefined,
    removedIds.map((id) => ({ id, tenantId }))
  );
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
