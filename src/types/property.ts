export type Operacion = 'Venta' | 'Alquiler';

export type Ciudad = string;

export type TipoInmueble =
  | 'Apartamento'
  | 'Casa / Quinta'
  | 'Townhouse'
  | 'Penthouse'
  | 'Local Comercial'
  | 'Oficina'
  | 'Terreno / Parcela'
  | 'Galpón Industrial'
  | 'Anexo / Estudio'
  | 'Edificio';

export type EstadoPublicacion = 'publicada' | 'pendiente_revision' | 'pausada';

export type UserRole = 'broker' | 'asesor';

export type CanalId =
  | 'facebook_marketplace'
  | 'portal_franquicia'
  | 'instagram'
  | 'mercadolibre'
  | 'whatsapp_status';

export type TipoExclusividad = 'Exclusiva' | 'Compartida' | 'Abierta';

export type EstadoAuditoria = 'sin_auditar' | 'aprobada' | 'observaciones';

export type TipoRecaudo =
  | 'ficha_catastral'
  | 'solvencia_municipal'
  | 'documento_propiedad'
  | 'cedula_propietario'
  | 'otro';

export interface RecaudoDocumento {
  id: string;
  tipo: TipoRecaudo;
  nombreArchivo: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface CanalPublicacion {
  canal: CanalId;
  publicado: boolean;
  urlPublicacion: string;
  fechaPublicacion: string;
  consultasRecibidas: number;
  verificadoPorBroker: boolean;
}

export interface CaptacionControl {
  exclusividad: TipoExclusividad;
  porcentajeComision: number;
  fechaCaptacion: string;
  propietarioNombre: string;
  propietarioTelefono: string;
  canales: CanalPublicacion[];
}

export interface AuditoriaBroker {
  estadoAuditoria: EstadoAuditoria;
  observaciones: string;
  auditadoPor: string;
  fechaUltimaAuditoria: string;
}

export interface PropertyReview {
  id: string;
  tenantId: string;
  propertyId: string;
  decision: EstadoAuditoria;
  notes: string | null;
  reviewerId: string;
  reviewerName: string;
  createdAt: string;
}

export interface RecordPropertyReviewInput {
  propertyId: string;
  tenantId: string;
  decision: EstadoAuditoria;
  notes?: string | null;
  reviewerId: string;
  reviewerName: string;
}

export interface ServiciosGarantizados {
  plantaElectrica: boolean;
  pozoAgua: boolean;
  fibraOptica: boolean;
  vigilancia247: boolean;
}

export interface EstadoLegal {
  fichaCatastral: string;
  solvenciaMunicipal: string;
  registroPublico: string;
  fichaCatastralVerificada?: boolean;
  solvenciaMunicipalVerificada?: boolean;
  registroPublicoVerificado?: boolean;
  condominioSolvente: boolean;
  fechaAuditoria: string;
}

export interface Property {
  id: string;
  codigo: string;
  titulo: string;
  operacion: Operacion;
  tipoInmueble: TipoInmueble;
  ciudad: Ciudad;
  urbanizacion: string;
  precioUsd: number;
  habitaciones: number;
  banos: number;
  puestosEstacionamiento: number;
  metrosCuadrados: number;
  imagenUrl: string;
  galeriaUrls?: string[];
  documentosVerificados: boolean;
  servicios: ServiciosGarantizados;
  estadoLegal: EstadoLegal;
  descripcion: string;
  asesorNombre: string;
  asesorTelefono: string;
  tenantId?: string;
  ownerId?: string;
  estadoPublicacion?: EstadoPublicacion;
  isDemo?: boolean;
  createdAt?: string;
  captacionControl?: CaptacionControl;
  auditoriaBroker?: AuditoriaBroker;
  recaudosPrivados?: RecaudoDocumento[];
}

export interface AuthUser {
  id: string;
  tenantId?: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  city: Ciudad;
  active: boolean;
  mustChangePassword?: boolean;
  createdAt: string;
}

export type CommercialMode = 'marca_blanca';

export interface TenantInfo {
  id: string;
  slug: string;
}

export interface BrandConfig {
  brandName: string;
  tagline: string;
  autoApproveAdvisors: boolean;
  commercialMode?: CommercialMode;
  contactWhatsapp?: string;
  tenantSlug?: string;
  customDomain?: string;
  logoUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  heroDescription?: string;
  contactEmail?: string;
  websiteUrl?: string;
  instagramHandle?: string;
  officeAddress?: string;
  footerNote?: string;
  exchangeRate?: number;
  exchangeRateLabel?: string;
}

export type ActiveTab = 'catalogo' | 'asesor' | 'admin';

export type PriceRangePreset =
  | 'todos'
  | 'hasta_1500'
  | '1500_3000'
  | '50k_150k'
  | 'mas_150k';

export interface CatalogFilters {
  search: string;
  operacion: 'Todas' | Operacion;
  tipoInmueble?: 'Todos' | TipoInmueble;
  ciudad: 'Todas' | Ciudad;
  pricePreset: PriceRangePreset;
  minPrecio: string;
  maxPrecio: string;
  servicios: ServiciosGarantizados;
}
