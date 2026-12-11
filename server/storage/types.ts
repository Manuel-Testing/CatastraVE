import type {
  AuthUser,
  BrandConfig,
  Ciudad,
  CommercialMode,
  Property,
  TenantInfo,
  UserRole,
} from '../../src/types/property';

export interface StoredUser extends AuthUser {
  tenantId: string;
  passwordHash: string;
  tokenVersion: number;
  recoveryCodeHash?: string;
  recoveryCodeExpiresAt?: number;
}

export interface TenantRecord {
  id: string;
  slug: string;
  brandConfig: BrandConfig;
  active: boolean;
  createdAt: string;
}

export interface CreateUserInput {
  tenantId: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  city: Ciudad;
  passwordHash: string;
  mustChangePassword?: boolean;
}

export interface CreateTenantWithBrokerInput {
  slug: string;
  brandName: string;
  tagline: string;
  commercialMode: CommercialMode;
  contactWhatsapp: string;
  brokerName: string;
  brokerEmail: string;
  brokerPhone: string;
  brokerCity: Ciudad;
  brokerPasswordHash: string;
  seedStarterProperty?: boolean;
}

export interface PublicCatalogQuery {
  tenantId?: string;
  search?: string;
  operacion?: string;
  ciudad?: string;
  minPrecio?: number;
  maxPrecio?: number;
  page?: number;
  limit?: number;
}

export interface TenantMigrationSnapshot {
  exportedAt: string;
  schemaVersion: number;
  tenant: TenantInfo & { brandConfig: BrandConfig };
  teamCount: number;
  teamDirectory: Array<Omit<AuthUser, 'tenantId'>>;
  properties: Property[];
}

/**
 * Contrato de persistencia desacoplado del motor de almacenamiento.
 * Actualmente implementado por el almacén JSON local en server/store.ts
 * y listo para reemplazarse por un adaptador Supabase/PostgreSQL sin cambiar rutas API.
 */
export interface DataRepository {
  resolveTenant(slugOrId?: string): TenantRecord;
  findTenantBySlug(slug: string): TenantRecord | null;
  listTenantsSummary(): Array<{
    id: string;
    slug: string;
    brandName: string;
    commercialMode: CommercialMode;
  }>;
  createTenantWithBroker(
    input: CreateTenantWithBrokerInput
  ): Promise<{
    tenant: TenantRecord;
    broker: StoredUser;
  }>;
  getBrandConfig(tenantId?: string): BrandConfig;
  updateBrandConfig(
    tenantId: string,
    patch: Partial<BrandConfig>
  ): Promise<BrandConfig>;
  hasBrokerAccount(tenantId?: string): boolean;
  getUsers(tenantId: string): StoredUser[];
  findUserByEmail(email: string): StoredUser | null;
  findUserById(id: string): StoredUser | null;
  createUser(input: CreateUserInput): Promise<StoredUser>;
  updateUser(
    id: string,
    patch: Partial<
      Pick<
        StoredUser,
        | 'active'
        | 'passwordHash'
        | 'tokenVersion'
        | 'phone'
        | 'city'
        | 'mustChangePassword'
        | 'recoveryCodeHash'
        | 'recoveryCodeExpiresAt'
      >
    >
  ): Promise<StoredUser | null>;
  getAllProperties(tenantId: string): Property[];
  getPublicProperties(tenantId?: string): Property[];
  queryPublicProperties(query: PublicCatalogQuery): {
    properties: Property[];
    total: number;
    page: number;
    limit: number;
  };
  findPropertyById(id: string): Property | null;
  generateUniquePropertyCode(ciudad: Ciudad, tenantId: string): string;
  addProperty(prop: Property): Promise<Property>;
  updateProperty(id: string, patch: Partial<Property>): Promise<Property | null>;
  deleteProperty(id: string): Promise<Property | null>;
  loadDemoProperties(
    tenantId: string,
    broker?: StoredUser
  ): Promise<Property[]>;
  clearDemoProperties(
    tenantId: string,
    includeAll?: boolean
  ): Promise<{ remaining: Property[]; removedCount: number }>;
  exportTenantSnapshot(tenantId: string): TenantMigrationSnapshot | null;
}
