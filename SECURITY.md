# SECURITY.md

## Invariantes

### 1. Aislamiento multi-tenant en referencias de archivos

- **Qué es:** el borrado físico de imágenes solo ocurre después de comprobar referencias de propiedades y logos de todos los tenants.
- **Dónde vive:** `server/store.ts:1188-1199` reúne imágenes de todas las propiedades y todos los logos; `server/routes/properties.ts:593-595` usa esa lista antes de borrar una imagen.
- **Cómo se rompe:** una limpieza que vuelva a usar `getAllProperties(user.tenantId)` puede borrar una imagen todavía referenciada por otra agencia.
- **Cómo se prueba:** `tests/integration/app.integration.test.ts:104-162` crea una segunda agencia, una propiedad y un logo, y verifica que ambas referencias estén presentes en la lista global.

### 2. Sello “Documentos Verificados”

- **Qué es:** el PATCH genérico solo puede otorgar el sello si existe una auditoría aprobada y al menos un documento privado.
- **Dónde vive:** `server/routes/properties.ts:565-577` rechaza el otorgamiento cuando falta cualquiera de esas condiciones.
- **Cómo se rompe:** quitar la comprobación permitiría que un Broker activara el sello sin evidencia privada ni auditoría aprobada.
- **Cómo se prueba:** `tests/integration/app.integration.test.ts:304-308` envía el PATCH sin evidencia y exige respuesta `400`.

### 3. CSRF de sesiones por cookie

- **Qué es:** las mutaciones con sesión de cookie comparan el origen con el hostname y protocolo de la petición; la cookie de producción usa `SameSite=Lax`.
- **Dónde vive:** `server/middleware/auth.ts:15-24` valida `Origin` contra `req.hostname` y `req.protocol`; `server/security.ts:172-178` genera `SameSite=Lax`.
- **Cómo se rompe:** aceptar `X-Forwarded-Host` sin validar el proxy, comparar solo el host, o cambiar la cookie a `SameSite=None` sin controles adicionales.
- **Cómo se prueba:** `tests/unit/security.test.ts:125-159` verifica `SameSite=Lax` y rechaza un origen spoofed aunque se envíe `X-Forwarded-Host`.

### 4. Hash de contraseñas con scrypt

- **Qué es:** el hash y la verificación usan scrypt asincrónico; la comparación final usa `timingSafeEqual`.
- **Dónde vive:** `server/security.ts:19-53` define `deriveScrypt`, `hashPassword` y `verifyPassword`.
- **Cómo se rompe:** volver a `scryptSync`, usar comparación de strings, aceptar registros malformados o reutilizar una sal.
- **Cómo se prueba:** `tests/unit/security.test.ts:40-55` verifica sal aleatoria, contraseña correcta, contraseña incorrecta y registros malformados.

### 5. Respuesta uniforme de login para cuentas inexistentes e inactivas

- **Qué es:** una cuenta inexistente y una cuenta inactiva devuelven el mismo código `401` y el mismo mensaje `Credenciales inválidas.`.
- **Dónde vive:** `server/routes/auth.ts:334-345`.
- **Cómo se rompe:** devolver estados distintos para inexistencia, inactividad o contraseña incorrecta.
- **Cómo se prueba:** `tests/integration/app.integration.test.ts:240-250` desactiva una cuenta y verifica `401` con `Credenciales inválidas.`.

### 6. Lectura completa de Supabase

- **Qué es:** las consultas de tenants, usuarios y propiedades se pagan por bloques de 1.000 hasta completar la tabla.
- **Dónde vive:** `server/supabase.ts:377-415` usa `fetchAllRows()` y `.range()` para todas las tablas.
- **Cómo se rompe:** eliminar `.range()` o dejar una sola consulta `select('*')`, lo que deja el límite PostgREST de 1.000 filas sin advertencia.
- **Cómo se prueba:** `tests/unit/supabase-pagination.test.ts:18-64` simula 1.001 propiedades y verifica dos rangos consecutivos.

### 7. Protección del espejo local frente a Supabase vacío

- **Qué es:** un remoto vacío no reemplaza un espejo local con datos, salvo que se habilite explícitamente el override.
- **Dónde vive:** `server/store.ts:77-91` calcula la protección; `server/store.ts:629-635` lanza `EmptyRemoteStateError`.
- **Cómo se rompe:** aceptar el remoto vacío sin comparar el estado local, o habilitar el override por defecto.
- **Cómo se prueba:** `tests/unit/store-empty-remote.test.ts:18-55` cubre espejo local poblado, override explícito y ambos estados vacíos.

### 8. Integridad de backups

- **Qué es:** el backup escribe un manifiesto con SHA-256 de `database.json` y de cada archivo; restore verifica esos hashes antes de usar el contenido.
- **Dónde vive:** `scripts/backup.ts:349-362` calcula los hashes; `scripts/restore.ts:119-136` verifica base y archivos.
- **Cómo se rompe:** omitir el manifiesto, cambiar un archivo sin actualizar el hash, o restaurar sin pasar por `verifyArchive`.
- **Cómo se prueba:** `tests/integration/backup.integration.test.ts:28-121` prueba round-trip; `tests/integration/backup.integration.test.ts:128-160` modifica un hash y exige rechazo.

## Limitaciones conocidas

- **Login sin uniformidad de tiempo:** `server/routes/auth.ts:334-345` no ejecuta scrypt para cuentas inexistentes o inactivas. Solo las cuentas existentes con contraseña incorrecta llegan a `verifyPassword` en `server/security.ts:37-53`. Por tanto, el código devuelve el mismo mensaje y estado, pero no mantiene el mismo costo temporal.
- **Backup sin cifrado en reposo:** `scripts/backup.ts:349-425` crea un ZIP con datos y hashes, pero no usa cifrado. `scripts/restore.ts:119-136` solo verifica SHA-256. El archivo se guarda localmente en `projectRoot/backups` por defecto (`scripts/backup.ts:279-285`), no se sube a Supabase Storage ni S3.
- **Archivo de backup no persistido por el disco de Render:** `render.yaml:47-49` monta el disco persistente solo en `/.data`; el directorio `backups/` queda fuera de ese montaje. El backup debe copiarse a almacenamiento externo antes de una recreación o despliegue.
- **Lectura de media compartida sin filtro explícito de tenant:** `server.ts:86` registra `/api/media/:filename`, y `server/media.ts:210-239` resuelve el archivo por nombre dentro de `UPLOADS_DIR`; no consulta `tenant_id`. Los logos se recogen globalmente en `server/store.ts:1188-1199`.

## Modelo de amenaza

- Un usuario autenticado intenta leer o modificar recursos de otra agencia.
- Un atacante intenta forzar una sesión por cookie desde otro origen.
- Un atacante intenta activar el sello documental sin auditoría ni evidencia.
- Un proyecto Supabase vacío o incorrecto intenta reemplazar el espejo local.
- Un backup alterado, perdido o leído por terceros compromete datos de la agencia.

## Cómo reportar un problema de seguridad

No publiques detalles sensibles en una issue pública. Usa el reporte privado de vulnerabilidades de GitHub si está habilitado para el repositorio; si no está habilitado, no hay una dirección de reporte de seguridad verificada en el repositorio y debes contactar al propietario por un canal privado antes de divulgar el hallazgo.
