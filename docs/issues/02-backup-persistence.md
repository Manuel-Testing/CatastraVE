# [ALTO] Backup sin copia externa automatizada

## Problema

El backup ya se cifra con AES-256-GCM y puede persistir dentro de `/.data`
mediante `BACKUP_DIR`. Pero el proyecto no automatiza una copia externa a
Supabase Storage/S3 ni una política de retención.

## Impacto

Un operador puede crear un backup válido dentro del disco de Render, pero la
cuenta/organización o el disco pueden perderse. Sin copia externa, la
restauración puede quedar imposible aunque el ZIP esté cifrado.

## Reproducción

1. Ejecutar `bun run backup:create` con `BACKUP_DIR` y clave configuradas.
2. Confirmar que el ZIP cifrado queda dentro de `/.data/backups`.
3. Recrear el servicio o eliminar el disco.
4. Verificar que no existe una copia externa recuperable.

## Propuesta de arreglo

- Subir el ZIP cifrado a Supabase Storage/S3 con credenciales aisladas.
- Definir retención, acceso, periodicidad y alertas de fallo.
- Mantener `BACKUP_DIR` como buffer local persistente.
- Documentar la clave, rotación y procedimiento de restore.

## Criterios de aceptación

- [ ] Test que verifica el destino efectivo del backup en producción.
- [ ] Prueba de recreación: el ZIP sigue disponible en el destino externo.
- [ ] Prueba de restauración desde el destino externo.
- [ ] Documentación actualizada con ruta, retención, cifrado y responsable.

## Referencias

- [SECURITY.md#limitaciones-conocidas](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#limitaciones-conocidas)
- [scripts/backup.ts:306-325](/Manuel-Testing/CatastraVE/blob/main/scripts/backup.ts#L306-L325)
- [scripts/backup.ts:455-468](/Manuel-Testing/CatastraVE/blob/main/scripts/backup.ts#L455-L468)
- [render.yaml:47-49](/Manuel-Testing/CatastraVE/blob/main/render.yaml#L47-L49)