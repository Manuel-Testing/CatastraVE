# CatastraVE — Gestión inmobiliaria web marca blanca

CatastraVE es una aplicación web full-stack para agencias inmobiliarias en Venezuela. Permite operar un catálogo propio, gestionar equipos, revisar captaciones, conservar documentos privados y generar fichas PDF con la identidad de cada agencia.

> **Alcance actual:** producto web **online**. No incluye IA generativa, modo offline/PWA ni aplicación nativa. La auditoría de una captación y el sello **Documentos Verificados** son decisiones manuales del Broker; la plataforma no sustituye la validación jurídica ni garantiza la veracidad de lo que el Broker registre.

---

## 1. Estado funcional

### Catálogo público

- Catálogo inicial vacío; las propiedades demo se cargan bajo demanda y se identifican con la insignia **Demo**.
- Búsqueda por texto, operación, tipo, ciudad, precio y servicios declarados.
- Filtros por servicios: planta eléctrica, pozo/tanque, fibra óptica y vigilancia 24/7.
- Ficha con galería de hasta 12 imágenes, datos de la captación, calculadora Bs/USD y contacto de la agencia.
- PDF A4 con logo, colores, datos de contacto y detalles del inmueble.
- El catálogo público no expone datos del propietario, comisiones, observaciones internas ni documentos privados.

### Broker y Asesores

- Broker y Asesor comparten la misma base con permisos diferentes.
- Creación, suspensión y reactivación de asesores.
- Contraseña temporal con cambio obligatorio validado tanto en la interfaz como en el backend.
- Recuperación mediante código temporal de un solo uso emitido por el Broker.
- Captación por Asesor, con datos públicos y privados separados.
- Flujo de publicación: `pendiente_revision` → `publicada` o `pausada`.
- Auditoría manual del Broker, observaciones, reasignación y control de canales.
- Bóveda privada con PDF, JPG, PNG y WebP de hasta 5 MB.
- Export JSON de la cartera para migración o archivo lógico.

### Marca blanca

- Logo, colores primarios y de acento, nombre, textos, WhatsApp, correo, sitio web, Instagram, dirección y nota institucional.
- Dominio propio por agencia y resolución por subdominio.
- Tema aplicado en la web y en el PDF.
- Selector de texto con contraste automático según la luminancia del color de fondo.

---

## 2. Reglas de información y auditoría

- Los servicios y documentos legales ingresan como **declarados/pendientes**, no como verificados.
- El Asesor no puede otorgar el sello `Documentos Verificados` ni publicar documentos privados.
- Para otorgar el sello se requiere:
  1. una auditoría con estado `aprobada`;
  2. al menos un documento en la bóveda privada;
  3. una acción explícita del Broker.
- El sello describe la revisión interna de los recaudos disponibles; no constituye una certificación jurídica ni una garantía de la agencia.
- Las páginas demo declaran explícitamente que su documentación es simulada.

---

## 3. Arquitectura

```text
React 19 + Vite + Tailwind CSS 4
            │
            ▼
Express 4 + TypeScript
  ├── autenticación propia (scrypt + HMAC)
  ├── autorización Broker/Asesor
  ├── aislamiento por tenantId
  ├── catálogo y workflow
  ├── bóveda y archivos
  └── PDF y export
            │
            ├── JSON local durable (.data/store.json)
            └── Supabase PostgreSQL + Storage (service_role)
```

### Componentes principales

- `src/App.tsx`: bootstrap, sesión, catálogo, filtros y composición principal.
- `src/components/AdminDashboard.tsx`: operación Broker, equipo, auditoría y branding.
- `src/components/AdvisorPanel.tsx`: captura de propiedades.
- `src/components/PropertyVaultSection.tsx`: documentos privados.
- `server/store.ts`: estado, índices, persistencia y reconciliación.
- `server/routes/`: autenticación, propiedades y administración.
- `server/supabase.ts`: adaptador PostgreSQL/Storage.
- `supabase/schema.sql`: esquema, índices, RLS y buckets.

La RLS de Supabase no es la barrera principal de autorización: el backend usa `service_role`, por lo que las comprobaciones de `tenantId`, propietario y rol en Express constituyen la frontera de seguridad real.

---

## 4. Persistencia y degradación segura

CatastraVE admite dos modos:

### JSON local

- Estado principal en memoria.
- Espejo durable en `.data/store.json`.
- Archivos públicos en `.data/uploads` y documentos privados en `.data/vault`.
- Escrituras atómicas mediante archivo temporal y `rename`.

### Supabase

- Filas en PostgreSQL y archivos en los buckets `property-media` y `property-vault`.
- El estado local actúa como espejo y write-ahead log.
- Antes de una escritura remota se conserva una copia local y un marcador `pendingSupabaseSync`.
- Si Supabase falla, la API conserva el cambio local, marca readiness como degradada y programa reconciliación.
- Al recuperar la conexión se reaplican los cambios pendientes y se vuelve a consultar el estado remoto.

Endpoints operativos:

- `GET /api/health`: liveness; el proceso continúa activo aunque el almacenamiento esté degradado.
- `GET /api/ready`: readiness; devuelve `503` mientras la persistencia esté degradada.

---

## 5. Configuración

Copia `.env.example` a `.env` y configura los valores. Las variables se cargan antes de que el servidor inicialice módulos de configuración.

| Variable | Obligatoria | Uso |
|---|---:|---|
| `NODE_ENV` | No | `development` (default), `test` o `production`. |
| `SESSION_SECRET` | Sí | Firma de sesiones; mínimo 32 caracteres. La aplicación falla al arrancar si falta. |
| `BROKER_ADMIN_PASSCODE` | Sí en producción | Protege y permite el bootstrap del Broker principal. |
| `DEPLOYMENT_MODE` | No | `dedicated` (default) o `shared`. |
| `TENANT_INVITE_CODE` | Sí en `shared` | Autoriza alta de agencies; mínimo 12 caracteres. |
| `PORT` | No | Puerto HTTP; default `3000`. |
| `TRUST_PROXY_HOPS` | No | Número de proxies confiables; default `1` en producción. |
| `SUPABASE_URL` | Para Supabase | URL del proyecto Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Para Supabase | Llave exclusiva del servidor; nunca se expone al cliente. |
| `SUPABASE_STORAGE_BUCKET` | No | Bucket público; default `property-media`. |
| `SUPABASE_VAULT_BUCKET` | No | Bucket privado; default `property-vault`. |
| `SUPABASE_ALLOW_EMPTY_REMOTE_REPLACEMENT` | No | Habilita explícitamente reemplazar el espejo local con un remoto vacío. Default `false`. |
| `BACKUP_DIR` | Sí en producción | Directorio de salida. En Render debe quedar dentro de `/.data`. |
| `BACKUP_ENCRYPTION_KEY` | Sí en producción | Clave AES-256-GCM de 32 bytes en hexadecimal o base64. |
| `ALLOW_RESTORE` | Solo restore | Debe ser `true` junto con `--confirm` para restaurar en producción. |

Generación recomendada del secreto:

```bash
openssl rand -hex 32
```

---

## 6. Modelos operativos

### Dedicado — baseline de producción

Una agencia por instancia:

- una aplicación;
- un proyecto Supabase;
- una llave `service_role` exclusiva;
- buckets y dominio propios;
- backup y restore de esa agencia.

Este modelo es el recomendado para la oferta comercial porque minimiza el riesgo de datos cruzados y permite límites de capacidad claros.

### Compartido — piloto explícito

Varias agencias en una misma instancia:

- requiere `DEPLOYMENT_MODE=shared`;
- requiere `TENANT_INVITE_CODE` fuerte;
- el aislamiento se mantiene en Express por `tenantId`;
- una instancia tiene un único escritor de estado;
- no se debe escalar horizontalmente sin rediseñar el repositorio y el control de concurrencia.

La documentación completa está en `docs/ARQUITECTURA-OPERATIVA.md`.

---

## 7. Desarrollo local

Requisitos:

- Bun `1.4.4` o Node `24+`.
- Variables de `.env` configuradas.

```bash
bun install
bun run dev
```

La URL local es `http://localhost:3000`.

Scripts principales:

```bash
bun run lint          # typecheck TypeScript strict
bun run typecheck     # alias explícito de tsc --noEmit
bun run build         # build del frontend
bun run test          # suite unitaria + integración
bun run test:e2e      # Playwright
bun run test:coverage # cobertura
bun run render:client -- --slug <cliente> # genera Blueprint por agencia
```

El runner canónico del repositorio es Bun 1.4.4, declarado en
`package.json` como `packageManager`. Usa `bun install` y `bun run typecheck`.
No mezcles Bun y npm sobre la misma instalación de `node_modules`.

---

## 8. Build y despliegue

El frontend se construye en `dist/`. En producción el servidor Express sirve esos archivos estáticos.

El despliegue comercial usa **Render nativo con Bun**, sin Docker:

```text
Build command: bun install --frozen-lockfile && bun run build
Start command: bun server.ts
BUN_VERSION: 1.4.4
```

Variables mínimas del host:

```text
NODE_ENV=production
SESSION_SECRET=<secreto de al menos 32 caracteres>
BROKER_ADMIN_PASSCODE=<clave administrativa>
DEPLOYMENT_MODE=dedicated
TRUST_PROXY_HOPS=1
SUPABASE_URL=<URL del proyecto>
SUPABASE_SERVICE_ROLE_KEY=<llave service_role>
```

El repositorio incluye un Blueprint de Render, healthcheck, CI y un disco persistente en la ruta nativa `/opt/render/project/src/.data`. Cada agencia usa un Web Service y un disco con nombres únicos.

La guía completa de alta, costos, onboarding, rollback y operación está en:

- `docs/IMPLEMENTACION-POR-CLIENTE.md`
- `docs/ARQUITECTURA-OPERATIVA.md`

---

## 9. Backups y restauración

Runbook integral: [Backup y restore](docs/BACKUP-RESTORE.md).

Los comandos de backup incluyen:

- filas de tenants, usuarios y propiedades;
- imágenes públicas;
- documentos privados de la bóveda;
- manifest con timestamp, origen, versión y hashes SHA-256.

El ZIP se cifra con AES-256-GCM cuando `BACKUP_ENCRYPTION_KEY` está
configurada. En producción ambas variables `BACKUP_DIR` y
`BACKUP_ENCRYPTION_KEY` son obligatorias. En Render, `BACKUP_DIR` debe
apuntar dentro de `/.data`.

```bash
bun run backup:create
bun run backup:restore -- <archivo.zip> --confirm
```

En producción, `backup:restore` también exige `ALLOW_RESTORE=true`. El respaldo es una operación sensible: almacena hashes de contraseña y documentos privados; debe cifrarse, restringirse y probarse periódicamente.

---

## 10. CI y calidad

La CI ejecuta:

- instalación reproducible;
- typecheck con TypeScript `strict`;
- pruebas unitarias e integración;
- build de producción;
- auditoría de dependencias;
- escaneo de secretos;
- smoke E2E con Playwright/Chromium.

No se incluyen secretos ni archivos `.env` en Git.

---

## 11. Limitaciones conocidas

- Es una aplicación online: no existe cola offline ni cache de Escrituras.
- No existe IA generativa ni preauditoría automática.
- No hay auditoría inmutable/bitácora append-only.
- No hay MFA ni recuperación por correo.
- No hay provisioning automático de dominios, DNS o proyectos Supabase.
- El modo actual de persistencia está diseñado para un solo escritor por instancia.
- El backup operativo debe verificarse restaurando en un entorno aislado.
- La Exactitud jurídica de una captura y de los documentos sigue bajo responsabilidad de la agencia.

---

## 12. Licencia y entrega

Estado consolidado y deuda: [docs/ESTADO-Y-DEUDA.md](docs/ESTADO-Y-DEUDA.md).

El software se distribuye bajo licencia comercial privada (`UNLICENSED`). Los términos de servicio al cliente final se encuentran en `LICENCIA-Y-TERMINOS-MARCA-BLANCA.md`.

Para continuidad técnica entre agentes, consultar `AGENTS.md`. Ese archivo
resume estado actual, comandos canónicos, invariantes y pendientes; no
sustituye `SECURITY.md` ni la documentación operativa.
