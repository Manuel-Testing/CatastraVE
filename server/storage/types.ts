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
  customDomainVerified?: boolean;
  customDomainVerificationTokenHash?: string;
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

export interface TenantMigrationSnapshot {
  exportedAt: string;
  schemaVersion: number;
  tenant: TenantInfo & { brandConfig: BrandConfig };
  teamCount: number;
  teamDirectory: Array<Omit<AuthUser, 'tenantId'>>;
  properties: Property[];
}
