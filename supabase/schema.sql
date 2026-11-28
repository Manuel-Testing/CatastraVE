-- ============================================================================
-- CatastraVE + Solvens IA — Esquema SQL para Migración a Supabase (PostgreSQL)
-- Ejecuta este script en el SQL Editor de tu proyecto Supabase cuando estés listo
-- para pasar del prototipo a base de datos permanente en la nube.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Espacios / Clientes aislados (Oficinas, Franquicias, Asesores Pro y Marca Blanca)
create table if not exists public.tenants (
  id text primary key default ('tenant-' || gen_random_uuid()::text),
  slug text not null unique,
  brand_name text not null,
  tagline text not null,
  commercial_mode text not null default 'oficina_franquicia'
    check (commercial_mode in ('oficina_franquicia', 'marca_blanca', 'asesor_pro')),
  auto_approve_advisors boolean not null default false,
  contact_whatsapp text not null default '584142880140',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. Usuarios (Broker Administrador y Asesores Inmobiliarios por Tenant)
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
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_users_tenant_role
  on public.users (tenant_id, role);

-- 3. Propiedades y Captaciones Verificadas
create table if not exists public.properties (
  id text primary key default ('prop-' || gen_random_uuid()::text),
  tenant_id text not null references public.tenants(id) on delete cascade,
  owner_id text references public.users(id) on delete set null,
  codigo text not null,
  titulo text not null,
  operacion text not null check (operacion in ('Venta', 'Alquiler')),
  tipo_inmueble text not null,
  ciudad text not null,
  urbanizacion text not null,
  precio_usd integer not null check (precio_usd > 0),
  habitaciones integer not null default 1,
  banos integer not null default 1,
  puestos_estacionamiento integer not null default 0,
  metros_cuadrados integer not null default 60,
  imagen_url text not null,
  documentos_verificados boolean not null default false,
  servicios jsonb not null default '{}'::jsonb,
  estado_legal jsonb not null default '{}'::jsonb,
  descripcion text not null,
  asesor_nombre text not null,
  asesor_telefono text not null,
  estado_publicacion text not null default 'publicada'
    check (estado_publicacion in ('publicada', 'pendiente_revision', 'pausada')),
  -- Datos privados protegidos (no expuestos en catálogo público ni PDF):
  captacion_control jsonb not null default '{}'::jsonb,
  auditoria_broker jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, codigo)
);

create index if not exists idx_properties_public_catalog
  on public.properties (tenant_id, estado_publicacion, ciudad, operacion);

create index if not exists idx_properties_owner
  on public.properties (tenant_id, owner_id);

-- 4. Seguridad a nivel de fila (Row Level Security) para Supabase
alter table public.tenants enable row level security;
alter table public.users enable row level security;
alter table public.properties enable row level security;

-- Lectura pública controlada (solo configuración de marca activa y propiedades publicadas)
-- Nota: en el backend Node.js el rol service_role valida permisos y elimina
-- captacion_control / auditoria_broker antes de enviar datos al catálogo público.
drop policy if exists "tenants_public_read" on public.tenants;
create policy "tenants_public_read"
  on public.tenants for select
  using (active = true);

-- 5. Bucket sugerido en Supabase Storage para fotografías optimizadas:
-- Crea un bucket llamado "property-media" con acceso público de lectura para
-- servir las fotos comprimidas en lugar de almacenarlas en disco local (.data/uploads).
