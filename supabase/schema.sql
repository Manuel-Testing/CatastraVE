-- ============================================================================
-- CatastraVE — Esquema SQL completo para Supabase (PostgreSQL + Storage)
-- Ejecuta este script completo en el SQL Editor de Supabase (New query -> Run).
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Espacios / Agencias aisladas (Marca Blanca Llave en Mano)
create table if not exists public.tenants (
  id text primary key default ('tenant-' || gen_random_uuid()::text),
  slug text not null unique,
  brand_name text not null,
  tagline text not null,
  hero_description text not null default '',
  commercial_mode text not null default 'marca_blanca'
    check (commercial_mode in ('marca_blanca', 'oficina_franquicia', 'asesor_pro')),
  auto_approve_advisors boolean not null default false,
  contact_whatsapp text not null default '584142880140',
  custom_domain text not null default '',
  custom_domain_verified boolean not null default false,
  custom_domain_verification_token_hash text,
  logo_url text not null default '',
  primary_color text not null default '#0A192F',
  accent_color text not null default '#059669',
  contact_email text not null default '',
  website_url text not null default '',
  instagram_handle text not null default '',
  office_address text not null default '',
  footer_note text not null default '',
  exchange_rate numeric(12,2) not null default 46.50,
  exchange_rate_label text not null default 'Referencial Bs/USD',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.tenants add column if not exists hero_description text not null default '';
alter table public.tenants add column if not exists custom_domain text not null default '';
alter table public.tenants add column if not exists custom_domain_verified boolean not null default false;
alter table public.tenants add column if not exists custom_domain_verification_token_hash text;
alter table public.tenants add column if not exists logo_url text not null default '';
alter table public.tenants add column if not exists primary_color text not null default '#0A192F';
alter table public.tenants add column if not exists accent_color text not null default '#059669';
alter table public.tenants add column if not exists contact_email text not null default '';
alter table public.tenants add column if not exists website_url text not null default '';
alter table public.tenants add column if not exists instagram_handle text not null default '';
alter table public.tenants add column if not exists office_address text not null default '';
alter table public.tenants add column if not exists footer_note text not null default '';
alter table public.tenants add column if not exists exchange_rate numeric(12,2) not null default 46.50;
alter table public.tenants add column if not exists exchange_rate_label text not null default 'Referencial Bs/USD';

-- Empty domains are allowed and shared; a configured domain is exclusive.
create unique index if not exists idx_tenants_custom_domain_unique
  on public.tenants (lower(custom_domain))
  where custom_domain <> '';

-- 2. Usuarios (Broker Administrador y Asesores Inmobiliarios por Agencia)
create table if not exists public.users (
  id text primary key default ('usr-' || gen_random_uuid()::text),
  tenant_id text not null references public.tenants(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null check (role in ('broker', 'asesor')),
  phone text not null default '',
  city text not null default 'Caracas',
  password_hash text not null,
  token_version integer not null default 1,
  must_change_password boolean not null default false,
  recovery_code_hash text,
  recovery_code_expires_at bigint,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.users add column if not exists must_change_password boolean not null default false;
alter table public.users add column if not exists recovery_code_hash text;
alter table public.users add column if not exists recovery_code_expires_at bigint;

create index if not exists idx_users_tenant_role
  on public.users (tenant_id, role);

-- 2b. Grants SSO opacos, efímeros y consumibles una sola vez por la API.
create table if not exists public.tenant_sso_grants (
  grant_hash text primary key check (grant_hash ~ '^[a-f0-9]{64}$'),
  tenant_id text not null references public.tenants(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  target_host text not null,
  state_hash text not null check (state_hash ~ '^[a-f0-9]{64}$'),
  token_version integer not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_tenant_sso_grants_expiry
  on public.tenant_sso_grants (expires_at);

alter table public.tenant_sso_grants enable row level security;
revoke all on table public.tenant_sso_grants from public, anon, authenticated;
grant all privileges on table public.tenant_sso_grants to service_role;

create or replace function public.consume_tenant_sso_grant(
  p_grant_hash text,
  p_tenant_id text,
  p_target_host text,
  p_state_hash text
)
returns table (tenant_id text, user_id text, token_version integer)
language sql
security definer
set search_path = ''
as $$
  delete from public.tenant_sso_grants as grant_row
  where grant_row.grant_hash = p_grant_hash
    and grant_row.tenant_id = p_tenant_id
    and grant_row.target_host = p_target_host
    and grant_row.state_hash = p_state_hash
    and grant_row.expires_at > clock_timestamp()
  returning grant_row.tenant_id, grant_row.user_id, grant_row.token_version;
$$;

revoke all on function public.consume_tenant_sso_grant(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.consume_tenant_sso_grant(text, text, text, text)
  to service_role;

create or replace function public.purge_expired_tenant_sso_grants()
returns bigint
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.tenant_sso_grants
    where expires_at <= clock_timestamp()
    returning 1
  )
  select count(*) from deleted;
$$;

revoke all on function public.purge_expired_tenant_sso_grants()
  from public, anon, authenticated;
grant execute on function public.purge_expired_tenant_sso_grants()
  to service_role;

-- 3. Propiedades, Galería Multi-foto y Bóveda Privada de Recaudos
create table if not exists public.properties (
  id text primary key default ('prop-' || gen_random_uuid()::text),
  tenant_id text not null references public.tenants(id) on delete cascade,
  owner_id text,
  codigo text not null,
  titulo text not null,
  operacion text not null check (operacion in ('Venta', 'Alquiler')),
  tipo_inmueble text not null,
  ciudad text not null,
  urbanizacion text not null,
  precio_usd integer not null check (precio_usd > 0),
  habitaciones integer not null default 0,
  banos integer not null default 1,
  puestos_estacionamiento integer not null default 0,
  metros_cuadrados integer not null default 60,
  imagen_url text not null,
  galeria_urls jsonb not null default '[]'::jsonb,
  documentos_verificados boolean not null default false,
  servicios jsonb not null default '{}'::jsonb,
  estado_legal jsonb not null default '{}'::jsonb,
  descripcion text not null,
  asesor_nombre text not null,
  asesor_telefono text not null,
  estado_publicacion text not null default 'publicada'
    check (estado_publicacion in ('publicada', 'pendiente_revision', 'pausada')),
  is_demo boolean not null default false,
  -- Datos privados protegidos (no expuestos en catálogo público ni PDF):
  captacion_control jsonb not null default '{}'::jsonb,
  auditoria_broker jsonb not null default '{}'::jsonb,
  recaudos_privados jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, codigo)
);

alter table public.properties add column if not exists galeria_urls jsonb not null default '[]'::jsonb;
alter table public.properties add column if not exists is_demo boolean not null default false;
alter table public.properties add column if not exists recaudos_privados jsonb not null default '[]'::jsonb;

create index if not exists idx_properties_public_catalog
  on public.properties (tenant_id, estado_publicacion, ciudad, operacion);

create index if not exists idx_properties_owner
  on public.properties (tenant_id, owner_id);

create table if not exists public.property_review (
  id text primary key,
  tenant_id text not null references public.tenants(id),
  property_id text not null references public.properties(id) on delete cascade,
  decision text not null check (decision in ('sin_auditar', 'aprobada', 'observaciones')),
  notes text,
  reviewer_id text not null references public.users(id),
  reviewer_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists property_review_property_tenant_created_idx
  on public.property_review (tenant_id, property_id, created_at desc);

-- 4. Seguridad a nivel de fila (Row Level Security) para Supabase
alter table public.tenants enable row level security;
alter table public.users enable row level security;
alter table public.properties enable row level security;
alter table public.property_review enable row level security;

-- Lectura pública mínima para tenants activos; el backend Node.js usa service_role
-- y aplica autorización multi-tenant, bóveda privada y limpieza de PII.
drop policy if exists "tenants_public_read" on public.tenants;
create policy "tenants_public_read"
  on public.tenants for select
  using (active = true);

-- Permisos explícitos para la llave de servidor (service_role) cuando la API automática viene desactivada
grant usage on schema public to service_role;
grant all privileges on table public.tenants, public.users, public.properties, public.property_review to service_role;

-- 5. Buckets de Supabase Storage (media servida por API + Bóveda privada)
insert into storage.buckets (id, name, public)
values
  ('property-media', 'property-media', false),
  ('property-vault', 'property-vault', false)
on conflict (id) do update set public = excluded.public;
