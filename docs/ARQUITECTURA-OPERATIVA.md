# Arquitectura operativa — CatastraVE

## 1. Resumen ejecutivo

CatastraVE usa una aplicación Express + React con aislamiento lógico por agencia (`tenantId`). El backend usa la llave `service_role` de Supabase, por lo que **Express es la frontera real de autorización**; la RLS de Supabase es una segunda capa y no sustituye las validaciones del servidor.

El baseline comercial es una **instancia dedicada por agencia**. El modo compartido existe para pilotos, pero conserva un único escritor de estado y no está preparado para escalado horizontal.

---

## 2. Modos de despliegue

| Aspecto | Dedicado | Compartido |
|---|---|---|
| Agencias | 1 | Varias |
| Aplicación | 1 instancia | 1 instancia |
| Supabase | 1 proyecto | 1 proyecto compartido |
| `service_role` | Exclusiva | Compartida con aislamiento en backend |
| Dominio | Independiente | Subdominio/dominio por tenant |
| Escritores | 1 | 1 |
| Escala horizontal | No sin redis/transaccional | No sin redis/transaccional |
| Uso recomendado | Producción comercial | Piloto controlado |

### Dedicado

Variables mínimas:

```env
NODE_ENV=production
DEPLOYMENT_MODE=dedicated
SESSION_SECRET=<mínimo 32 caracteres>
BROKER_ADMIN_PASSCODE=<secreto>
TRUST_PROXY_HOPS=1
```

Cada agencia debe tener su propio proyecto Supabase y sus propios buckets. Esto reduce el riesgo de datos cruzados y permite definir límites de capacidad por agencia.

### Compartido

```env
DEPLOYMENT_MODE=shared
TENANT_INVITE_CODE=<mínimo 12 caracteres>
SESSION_SECRET=<mínimo 32 caracteres>
BROKER_ADMIN_PASSCODE=<secreto>
```

El código de invitación solo habilita el alta de una nueva agencia. No sustituye la autenticación de los usuarios ni debe compartirse públicamente.

---

## 3. Resolución de agencia

Orden de resolución:

1. query `?oficina=<slug>` o `?tenant=<slug>`;
2. header `X-Forwarded-Host` cuando existe y el proxy es confiable;
3. host de la petición;
4. tenant principal solo cuando no hay una referencia explícita válida.

Reglas:

- Un tenant inactivo o inexistente produce `403`; no hay fallback silencioso al tenant raíz.
- La URL, cookie y sesión conservan `tenantId`.
- Los endpoints cruzan `tenantId` antes de leer o modificar recursos.
- Los recursos privados también comprueban propietario o rol Broker.

En producción, `TRUST_PROXY_HOPS` debe corresponder al número real de proxies. Una trusting chain incorrecta permite suplantar `X-Forwarded-Host`.

---

## 4. Persistencia

### Máquina de estados

```text
Lectura local
   │
   ├─ escritura local atómica
   │      ├─ Supabase disponible → escritura remota → estado sincronizado
   │      └─ Supabase falla → pendingSupabaseSync=true + readiness degradado
   │
   └─ recuperación periódica → replay de pendientes → lectura remota
```

El JSON local contiene:

- tenants;
- usuarios y hashes de contraseña;
- propiedades;
- Branding;
- marcadores `pendingSupabaseSync`;
- `pendingSupabaseDeletes`.

### Garantías

- La escritura local ocurre antes de intentar Supabase.
- El archivo local se escribe en temporal y se renombra de forma atómica.
- Un fallo remoto no revierte ni pierde la escritura local.
- Las eliminaciones remotas se registran como tombstones.
- El estado se recupera al arrancar.

### Limitación

El estado completo se mantiene en memoria y se persiste como documento. El backend está diseñado para **un solo escritor**. No se deben ejecutar dos réplicas contra el mismo `.data` ni escalar horizontalmente sin migrar a un repositorio transaccional con control de concurrencia.

---

## 5. Salud y monitoreo

| Endpoint | Éxito | Degradado | Uso |
|---|---:|---:|---|
| `GET /api/health` | 200 | 200 | Liveness y estado visible del storage |
| `GET /api/ready` | 200 | 503 | Readiness del balanceador/orquestrador |

Estados esperados del diagnóstico:

```json
{
  "mode": "local | supabase",
  "status": "ready | degraded",
  "degraded": false,
  "pendingSync": false,
  "lastError": null
}
```

No se deben enviar secretos, URLs privadas con credenciales ni detalles de properties al health check.

---

## 6. Seguridad

### Sesiones

- Cookie HttpOnly.
- HS256 con `SESSION_SECRET` de al menos 32 caracteres.
- TTL de 12 horas.
- `tokenVersion` invalida sesiones al cambiar la contraseña.
- Producción: `Secure; SameSite=Lax` (`server/security.ts`).
- Desarrollo: `HttpOnly; SameSite=Lax`.

### Roles

- **Broker:** equipo, auditoría, publicación, bóveda, branding y configuración.
- **Asesor:** captura, edición de propiedades propias y documentos de sus propias capturas.
- El backend aplica los permisos; ocultar botones en la interfaz no es una frontera de seguridad.

### Auditoría y afirmaciones

- Los servicios ingresan como declarados.
- Los datos legales ingresan como pendientes de Broker.
- El sello Documentos Verificados exige:
  - auditoría aprobada;
  - al menos un documento privado;
  - acción explícita del Broker.
- El sello significa revisión interna de los recaudos disponibles; no es certificación jurídica.

### Secrets

- Nunca incluir `.env`, llaves, tokens o backups en Git.
- `BROKER_ADMIN_PASSCODE` y `SESSION_SECRET` se configuran en el secret manager del host.
- La llave `service_role` existe solo en el backend.
- El escaneo local se ejecuta con `bun run security:secrets`; CI también revisa el historial con Gitleaks.

---

## 7. Backup y restore

Runbook integral: [Backup y restore](BACKUP-RESTORE.md).

### Contenido

El ZIP contiene:

- `database.json`: tenants, usuarios y propiedades;
- `media/`: imágenes públicas;
- `vault/`: documentos privados;
- `manifest.json`: versión, origen, timestamp y SHA-256 de cada archivo.

### Crear

```bash
bun run backup:create
bun run backup:create -- --source supabase --output backups/agencia-2026-01.zip
```

En modo `auto` se usa Supabase para datos si está configurado y se combinan media local/remota. Si la fuente remota está configurada pero no disponible, el backup falla en lugar de entregar un archivo incompleto.

En producción se exigen `BACKUP_DIR` y `BACKUP_ENCRYPTION_KEY`. El ZIP se
cifra con AES-256-GCM y se guarda en `BACKUP_DIR`; en Render esa ruta debe
estar dentro de `/.data`.

### Restaurar

```bash
bun run backup:restore -- backups/agencia-2026-01.zip --confirm
bun run backup:restore -- backups/agencia-2026-01.zip --confirm --target local
```

En producción se exige además:

```env
ALLOW_RESTORE=true
```

### Procedimiento recomendado

1. Crear backup y verificar que el ZIP cifrado no esté vacío.
2. Copiar el original cifrado a un destino externo con acceso restringido.
3. Restaurar en un entorno aislado.
4. Comparar conteos, muestra de hashes y catálogo público.
5. Ejecutar login, captura, auditoría, bóveda y PDF.
6. Restaurar producción solo con ventana de mantenimiento y aprobación explícita.
7. Eliminar copias temporales al terminar.

Los backups incluyen hashes de contraseña y documentos privados. El archivo
se cifra con AES-256-GCM y se verifica por hashes al restaurar; debe
copiarse fuera del host y borrarse según la política de retención.

---

## 8. Despliegue

### Render nativo

El baseline productivo usa el runtime nativo de JavaScript/TypeScript de Render con Bun 1.4.4. Docker no forma parte del flujo.

`render.yaml` define la plantilla de una instancia dedicada:

- runtime nativo (`runtime: node`) con `BUN_VERSION=1.4.4`;
- build reproducible: `bun install --frozen-lockfile && bun run build`;
- inicio: `bun server.ts`;
- auto-deploy después de que los checks de GitHub Actions pasan (`checksPass`);
- secretos no versionados;
- health check de liveness `/api/health`;
- disco persistente montado en `/opt/render/project/src/.data`.

`/api/health` es el probe de Render porque siempre valida que el proceso pueda recibir tráfico. `/api/ready` valida la persistencia remota y responde `503` cuando Supabase está degradado. Usar `/api/ready` como health check obligaría a Render a reiniciar la aplicación durante una interrupción remota, aunque el fallback local pudiera preservar las escrituras.

Cada agencia necesita nombres únicos para el Web Service y el disco. `render.yaml` es una plantilla, no un manifiesto que pueda aplicarse sin cambios a múltiples recursos con el mismo nombre.

### Ejecución local

```bash
cp .env.example .env
# Completar SESSION_SECRET y, en producción, BROKER_ADMIN_PASSCODE
bun install --frozen-lockfile
bun run dev
```

La URL local es `http://localhost:3000`.

### Rollout a N agencias

1. fusionar el cambio después de CI verde;
2. Render despliega cada Web Service de forma independiente cuando su rama y checks están aprobados;
3. validar primero una instancia canary;
4. verificar el deploy y `/api/ready` de cada agencia;
5. detener el rollout si una migración o un servicio presenta errores.

El rollout no es atómico ni simultáneo. Cada servicio conserva su anterior versión si su propio deploy falla.

### Checklist de release

- [ ] `bun install --frozen-lockfile`
- [ ] `bun run lint`
- [ ] `bun run test:coverage`
- [ ] `bun run build`
- [ ] `bun audit`
- [ ] `bun run security:secrets`
- [ ] Playwright smoke
- [ ] backup previo
- [ ] migraciones/schema verificados
- [ ] health y readiness después del deploy
- [ ] restore probado en staging

---

## 9. Objetivos de recuperación

Definidos por la agencia antes del despliegue:

- **RPO:** ventana máxima aceptable de pérdida de datos.
- **RTO:** tiempo máximo aceptable para recuperar el servicio.

Recomendación inicial:

- RPO objetivo: 24 horas **solo si** existe un backup diario completo y verificado; Supabase Free no aporta los backups diarios gestionados de Pro;
- RTO objetivo: 4 horas con host, proyecto, credenciales, dominios y runbook listos.

Supabase Pro ofrece backups diarios de base de datos con retención de 7 días, pero el ZIP de CatastraVE sigue siendo necesario para media, vault y evidencia de restore completo. Si el volumen crece, migrar a snapshots/versionado, WAL/PITR de PostgreSQL y reglas de ciclo de vida para Storage. No se deben prometer ventanas de recuperación hasta medir un restore real.

---

## 10. Escalado futuro

Antes de una segunda réplica:

1. sustituir el documento de estado en memoria por PostgreSQL como fuente de autoridad;
2. usar transacciones y control de concurrencia optimista;
3. mover uploads a object storage con checksum;
4. mover sesiones/revocación a una tabla o Redis si se requiere bloqueo inmediato;
5. implementar idempotencia para reintentos;
6. añadir observabilidad de cola, latencia y errores;
7. probar failover y restore automatizado.

---

## 11. Incidentes

### Supabase no disponible

1. Confirmar `/api/ready` en `503` y `/api/health` en `200`.
2. No reiniciar en loop: el estado local durable permite recuperar escrituras.
3. Revisar `lastError` y conectividad del host.
4. Al recuperar Supabase, confirmar que `pendingSync` volvió a `false`.
5. Comparar conteos remotos y ejecutar un restore drill.

### Archivo o bucket ausente

1. No marcar un documento como verificado sin evidencia.
2. Revisar `recaudosPrivados`, claves y políticas del bucket.
3. Restaurar desde el último backup verificado.
4. Auditar qué documentos quedaron inaccesibles.

### Secret comprometido

1. Rotar inmediatamente el secret afectado.
2. Revocar sesiones o incrementar `tokenVersion` cuando corresponda.
3. Revisar logs, backups y clones.
4. Rotar también la llave de GitHub/Supabase expuesto.
5. Documentar el incidente y verificar que no quede en el repositorio.
