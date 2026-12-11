# [ALTO] Backup fuera del disco persistente en Render

## Problema

El backup generado por `scripts/backup.ts` se guarda localmente bajo `projectRoot/backups` por defecto (`scripts/backup.ts:279-285`). En Render, `render.yaml:47-49` monta el disco persistente solo en `/.data`, por lo que `backups/` queda fuera del volumen persistente.

El archivo puede desaparecer al recrear el servicio, cambiar el disco o hacer un despliegue que sustituya el filesystem del proyecto.

## Impacto

Un operador puede crear un backup válido y creer que está disponible para recuperación, pero el archivo no sobrevive la recreación del servicio. La restauración posterior puede fallar por ausencia del ZIP, dejando datos sin una copia operativa.

## Reproducción

1. Ejecutar `bun run backup:create`.
2. Confirmar que el ZIP se crea bajo `backups/`.
3. Comparar esa ruta con el mount path de `render.yaml`, que es `/.data`.
4. Recrear o reemplazar el servicio/disco.
5. Verificar que el ZIP bajo `backups/` ya no existe.

## Propuesta de arreglo

- Usar `/.data/backups/` como destino persistente por defecto en Render.
- Alternativa: subir el ZIP a Supabase Storage o S3 con credenciales aisladas y una política de retención.
- Documentar explícitamente si el backup se cifra antes de almacenar, y qué clave/gestor lo controla.
- Mantener el path local como opción de prueba o CLI, pero separar el destino de producción.

## Criterios de aceptación

- [ ] Test que verifica el destino efectivo del backup en producción.
- [ ] Prueba de recreación: el ZIP sigue disponible después de reemplazar el servicio.
- [ ] Prueba de restauración desde el destino persistente o remoto.
- [ ] Documentación actualizada con ruta, retención, cifrado y responsable.

## Referencias

- [SECURITY.md#limitaciones-conocidas](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#limitaciones-conocidas)
- [scripts/backup.ts:279-285](/Manuel-Testing/CatastraVE/blob/main/scripts/backup.ts#L279-L285)
- [scripts/backup.ts:388-440](/Manuel-Testing/CatastraVE/blob/main/scripts/backup.ts#L388-L440)
- [render.yaml:47-49](/Manuel-Testing/CatastraVE/blob/main/render.yaml#L47-L49)