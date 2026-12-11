# SECURITY.md

## Invariantes

### 1. Aislamiento multi-tenant en lectura y borrado de archivos

- **Qué es:** `/api/media/:filename` resuelve el tenant por host/query y solo sirve el archivo si está referenciado por una propiedad o logo de ese tenant. El borrado también considera referencias globales antes de eliminar físicamente.
- **Dónde vive:** `server.ts:87-101` resuelve el tenant y aplica el filtro; `server/store.ts:1202-1215` comprueba propiedades y logos; `server/routes/properties.ts:593-595` usa referencias globales antes de borrar.
- **Cómo se rompe:** eliminar la comprobación del tenant, usar solo `getAllProperties(user.tenantId)` para limpieza, o aceptar filenames sin validar pertenencia.
- **Cómo se prueba:** `tests/integration/app.integration.test.ts:104-181` crea una segunda agencia y verifica que su hostname puede leer su media, mientras el hostname de otra agencia recibe `404`.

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

### 5. Uniformidad temporal de login

- **Qué es:** cuentas inexistentes, inactivas y contraseñas incorrectas pasan por scrypt antes de devolver el mismo `401`.
- **Dónde vive:** `server/routes/auth.ts:334-345` llama al hash dummy o verifica el hash existente; `server/security.ts:59-67` crea el hash dummy.
- **Cómo se rompe:** retornar antes de scrypt para cuentas inexistentes o inactivas, o cambiar el mensaje/código por estado.
- **Cómo se prueba:** `tests/unit/security.test.ts:58-60` verifica el hash dummy; `tests/integration/app.integration.test.ts:240-250` verifica el mismo resultado para una cuenta inactiva.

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

### 8. Cifrado e integridad de backups

- **Qué es:** el backup usa AES-256-GCM con clave configurada y escribe un manifiesto con SHA-256 de `database.json` y cada archivo; restore descifra y verifica hashes.
- **Dónde vive:** `scripts/backup-common.ts:57-118` procesa clave, cifrado y descifrado; `scripts/backup.ts:309-325` exige clave en producción; `scripts/restore.ts:119-136` descifra y verifica.
- **Cómo se rompe:** omitir cifrado en producción, usar una clave débil o inválida, alterar el ciphertext, o restaurar sin verificar hashes.
- **Cómo se prueba:** `tests/integration/backup.integration.test.ts:28-121` prueba cifrado y round-trip; `tests/integration/backup.integration.test.ts:128-160` modifica un hash y exige rechazo.

## Limitaciones conocidas

- **Copia externa de backups:** `BACKUP_DIR` mantiene el ZIP dentro del disco persistente de Render, pero el proyecto no automatiza una copia externa a Supabase Storage o S3. Antes de una recreación de cuenta/organización, debe existir una copia externa operativa.

## Modelo de amenaza

- Un usuario autenticado intenta leer o modificar recursos de otra agencia.
- Un atacante intenta forzar una sesión por cookie desde otro origen.
- Un atacante intenta activar el sello documental sin auditoría ni evidencia.
- Un proyecto Supabase vacío o incorrecto intenta reemplazar el espejo local.
- Un backup alterado, perdido o leído por terceros compromete datos de la agencia.

## Cómo reportar un problema de seguridad

No publiques detalles sensibles en una issue pública. Usa el reporte privado de vulnerabilidades de GitHub si está habilitado para el repositorio; si no está habilitado, no hay una dirección de reporte de seguridad verificada en el repositorio y debes contactar al propietario por un canal privado antes de divulgar el hallazgo.
