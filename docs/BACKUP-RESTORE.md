# Runbook de backup y restore

## 1. Alcance y formato

El ZIP técnico contiene `database.json`, `manifest.json` y los objetos disponibles de media y bóveda (`media/` y `vault/`). `database.json` incluye tenants, usuarios, propiedades —incluido el snapshot `auditoriaBroker` embebido en cada propiedad— y `propertyReviews`, que conserva las filas de `property_review`, el historial append-only.

El manifest registra versión de formato, fecha de creación, versión de la aplicación y origen. Incluye SHA-256 de `database.json`; para cada objeto registra ruta, origen, tamaño en bytes y SHA-256. Restore valida los hashes antes de empezar a escribir.

No se incluyen datos fuera de `BackupDatabase`, ni configuración del entorno, variables, credenciales o secretos. El ZIP no sustituye una copia de base de datos gestionada por Supabase ni incluye la configuración del proyecto.

Los backups creados antes de `ea4206a` no contienen el historial `property_review`. El restore los acepta, advierte que falta `propertyReviews` y lo interpreta como una lista vacía. Por tanto, restaurar un backup pre-`ea4206a` con el código actual deja `property_review` vacío en los registros restaurados; el historial que no estaba en el archivo no se puede recuperar.

## 2. Requisitos y variables de entorno

| Variable | Uso y comportamiento |
|---|---|
| `BACKUP_ENCRYPTION_KEY` | Clave de 32 bytes expresada como 64 caracteres hexadecimales o Base64 válido que decodifique a 32 bytes. Es obligatoria para crear backups en `NODE_ENV=production`; en otros entornos se puede omitir, pero el ZIP queda sin cifrar. Un valor no válido hace fallar la operación. Restore necesita la misma clave para descifrar un backup cifrado; si falta o no coincide, falla antes de escribir. |
| `BACKUP_DIR` | Directorio donde se crea el ZIP por defecto; si no se define, fuera de producción se usa `backups/` en el repositorio. En producción, el código exige `BACKUP_DIR` cuando no se proporciona `--output`. Se recomienda configurarlo siempre en producción y dentro de almacenamiento persistente. |
| `ALLOW_RESTORE` | En `NODE_ENV=production`, restore exige el valor exacto `true`, además de `--confirm`; si falta o tiene otro valor, aborta. En otros entornos no se exige. |
| `SUPABASE_URL` | URL del proyecto Supabase. Necesaria para operaciones contra Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Credencial privilegiada de servidor, necesaria para leer/restaurar la base y Storage Supabase. Nunca usarla en el frontend. Si faltan credenciales y se solicita explícitamente Supabase, la operación falla; con `auto`, la selección depende de si el cliente Supabase puede configurarse. |
| `SUPABASE_STORAGE_BUCKET` | Bucket de media; default `property-media`. |
| `SUPABASE_VAULT_BUCKET` | Bucket privado de bóveda; default `property-vault`. |

Los comandos leen las credenciales Supabase del entorno del backend. Para operaciones `auto`, revisar con cuidado qué origen/destino seleccionan las credenciales disponibles antes de ejecutar.

## 3. Custodia de la clave de cifrado

El script no integra KMS ni administra la clave. `BACKUP_ENCRYPTION_KEY` debe proveerse externamente, por ejemplo desde el gestor de secretos del entorno de despliegue. El ZIP cifrado es irrecuperable si se pierde la clave correspondiente.

- Restringir el acceso a la clave y al backup cifrado a personal autorizado; definir responsables y acceso de emergencia.
- Mantener una copia segura de la clave separada de los archivos de backup y probar que puede recuperarse.
- Revisar periódicamente quién tiene acceso y retirar accesos que ya no se necesiten.
- El código no ofrece hoy un procedimiento de rotación o re-cifrado masivo. Rotar la clave implica re-cifrar manualmente los backups que se quieran conservar o mantener de forma segura las claves históricas necesarias para descifrarlos.

## 4. Crear un backup

Comandos disponibles:

```bash
bun run backup:create
bun run backup:create -- --source local
bun run backup:create -- --source supabase --output backups/agencia-2026-01.zip
bun run backup:create -- --source auto --output backups/agencia-2026-01.zip
```

`--source` acepta `local`, `supabase` o `auto`; por defecto es `auto`. `--output archivo.zip` fija la ruta del archivo. Sin `--output`, se escribe en `BACKUP_DIR` o, fuera de producción cuando no está configurado, en `backups/`.

Con `auto`, la base se lee de Supabase si se detectan credenciales Supabase configuradas; de lo contrario se lee el almacén local. Los assets locales y los de Supabase disponibles se combinan. `local` usa el almacén y assets locales; `supabase` usa la base y Storage remotos. Un error de lectura, descarga o listado de los datos requeridos hace fallar la creación.

El script no copia el ZIP a un destino externo. Después de crearlo, trasladar el backup cifrado a otro almacenamiento u ubicación offsite con acceso restringido, mediante un procedimiento operativo del cliente; comprobar que la copia externa está disponible.

## 5. Retención

El script no implementa retención automática ni elimina backups antiguos. La política de frecuencia, cantidad de copias, retención, responsables y alertas debe decidirla y operarla cada cliente; no es una garantía del producto. La issue [02-backup-persistence](issues/02-backup-persistence.md) también registra la falta de copia externa automatizada y retención.

## 6. Preparar un proyecto Supabase aislado

Para una prueba de restore o un ejercicio de recuperación:

1. Crear un proyecto Supabase nuevo, separado del proyecto de producción.
2. Aplicar `supabase/schema.sql` en **SQL Editor**. El repositorio no contiene actualmente un script de provisioning o una carpeta de migraciones para este flujo; aplicar el schema manualmente. El schema de `ea4206a` incluye la tabla `property_review`.
3. Confirmar en **Storage** que existen los buckets `property-media` y `property-vault` y que ambos están privados. El esquema define los dos buckets como privados.
4. Configurar las variables del backend de prueba para que `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` apunten exclusivamente al proyecto aislado. Configurar `SUPABASE_STORAGE_BUCKET` y `SUPABASE_VAULT_BUCKET` si se usan nombres distintos de los defaults.
5. Asegurar que el entorno de prueba tiene la clave `BACKUP_ENCRYPTION_KEY` correspondiente al archivo. Si se ejecuta como producción, configurar también `ALLOW_RESTORE=true` solo para la ventana de restore y revertirlo después.

Verificar el proyecto y las credenciales destino antes de ejecutar: el restore Supabase modifica datos y sube objetos al destino configurado.

## 7. Restaurar

```bash
bun run backup:restore -- <archivo.zip> --confirm
bun run backup:restore -- <archivo.zip> --confirm --target local
bun run backup:restore -- <archivo.zip> --confirm --target supabase
```

`--target` acepta `local`, `supabase` o `auto`; por defecto es `auto`. En producción se requieren `--confirm` y `ALLOW_RESTORE=true`. Para un backup cifrado debe estar disponible la clave correcta. Restore verifica manifest, hash de la base, hash y tamaño de cada objeto declarado antes de empezar a escribir.

**Límites importantes del restore:**

- No es atómico. Aunque cada archivo local se escribe mediante reemplazo atómico individual, el conjunto de registros y objetos puede quedar parcial si una operación posterior falla.
- No hay rollback automático. Si el proceso falla a mitad, evaluar manualmente qué cambios alcanzó a aplicar y decidir cómo recuperar.
- En local, `store.json` se reemplaza por el contenido del backup. Los directorios `uploads/` y `vault/` reciben los objetos incluidos, pero no se vacían: los archivos preexistentes que no estén en el ZIP permanecen.
- En Supabase, los registros se sincronizan mediante upsert por `id` y los objetos se suben con `upsert`. Los registros y objetos del destino que no estén en el backup no se borran. Es merge/sync, no un snapshot exacto.
- Repetir el mismo backup es en buena medida idempotente por `id` y por reemplazo de objetos con igual ruta, pero no elimina datos extra ni devuelve necesariamente el destino al estado exacto del archivo.
- Orden de escritura Supabase por dependencias de FK: tenants → users → properties → `property_review`.

## 8. Verificación posterior

El CLI de restore informa cantidades tomadas del archivo, no consultadas del destino. Para comparar el backup con el destino después del restore, ejecutar:

```bash
bun run verify:restore -- <archivo.zip> --target local|supabase
```

El verificador reporta PASS/FAIL por check y termina con código 1 si hay fallos. Comprueba la integridad del ZIP (hash de `database.json`, hash y tamaño de cada asset frente al manifest), conteos de tenants/users/properties/propertyReviews, integridad referencial dentro del backup y presencia, tamaño y SHA-256 de todos los assets en el destino. Para Supabase también verifica que existan los buckets configurados y sean privados; los objetos extra del destino se reportan como warnings no bloqueantes porque el restore hace merge. El hash se calcula para todos los assets, sin muestreo, por lo que backups grandes pueden tardar.

El script no verifica login funcional ni RLS directamente; esos controles siguen siendo manuales. Después de verificar, probar login con una cuenta de prueba, leer una propiedad y consultar su historial en el entorno restaurado. En Supabase, revisar también por separado la configuración efectiva de acceso/RLS. El listado de Storage (`listBucketObjects`) está duplicado desde `scripts/backup.ts` para evitar acoplar el verificador al flujo de creación; queda como deuda menor de mantenimiento.

## 9. Cuándo no restaurar sobre producción

No ejecutar el restore directamente sobre producción cuando:

- El backup es anterior a `ea4206a` y se necesita conservar `property_review`: el archivo no contiene ese historial.
- No se confía en la integridad/origen del ZIP. El restore valida hashes antes de escribir, pero eso no hace atómico el proceso ni sustituye la custodia del archivo y de la clave.
- No existe un plan manual para evaluar y recuperar el destino si el restore falla a mitad.
- El destino contiene datos más recientes que el backup y el objetivo es recuperarse sin perderlos: Supabase mezcla/upserta y no elimina lo extra; un restore no es una reconciliación exacta.

Primero probar en un proyecto aislado y acordar ventana, responsables y plan de recuperación manual.

## 10. Deuda conocida y límites

- La creación de backups no está programada: es manual.
- No hay copia automatizada a destino externo.
- Retención y alertas no están automatizadas.
- Restore no es atómico y no tiene rollback global.
- La verificación post-restore no es automática.
- Storage pagina los listados; no se implementa paginación explícita en las consultas de tablas de base de datos. Para conjuntos muy grandes, verificar el límite efectivo de filas de la API/configuración antes de dar por completo el backup.
- No hay garantías de RPO/RTO; son deuda de diseño y deben definirse solo después de implementar y probar los procesos correspondientes.
