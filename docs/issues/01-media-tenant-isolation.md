# [RESUELTO] Media sin filtro de tenant

## Problema

`GET /api/media/:filename` ya resuelve el tenant por host/query y verifica que el filename esté referenciado por una propiedad o logo de ese tenant. La ruta vive en `server.ts:87-101`; la comprobación vive en `server/store.ts:1202-1215`.

Los nombres de archivo se generan con `crypto.randomUUID()` en `server/media.ts:113` y `server/media.ts:151`, por lo que no son fáciles de enumerar. El UUID reduce enumeración, pero el servidor también valida pertenencia antes de servir.

## Riesgo original

Una agencia podía acceder a una imagen de otra agencia si conocía su URL UUID. La ausencia de filtro también permitía servir logos o imágenes de otra agencia sin comprobación de pertenencia.

## Verificación

1. Crear una propiedad con imagen en el tenant A.
2. Obtener el filename UUID de la URL `/api/media/<filename>`.
3. Solicitar esa URL usando el hostname del tenant B.
4. Verificar respuesta `404`.
5. Solicitar la misma URL usando el hostname del tenant A.
6. Verificar respuesta `200`.

## Implementación aplicada

- `/api/media/:filename` resuelve el tenant por host/query.
- Antes de servir, valida que el filename esté referenciado por una propiedad o logo de ese tenant.
- Los UUID aleatorios siguen reduciendo enumeración, pero no sustituyen la comprobación de pertenencia.
- La respuesta para tenant incorrecto es `404`.

## Criterios de aceptación

- [x] Test de integración con dos tenants: el tenant B no puede leer el filename del tenant A.
- [x] Test de integración con el tenant correcto: la lectura sigue funcionando.
- [ ] Test de archivo inexistente o filename inválido: respuesta segura y sin filtración.
- [x] Documentación actualizada con el contrato de tenant.

## Referencias

- [SECURITY.md — aislamiento de media](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#1-aislamiento-multi-tenant-en-lectura-y-borrado-de-archivos)
- [server.ts:87-101](/Manuel-Testing/CatastraVE/blob/main/server.ts#L87-L101)
- [server/store.ts:1202-1215](/Manuel-Testing/CatastraVE/blob/main/server/store.ts#L1202-L1215)
- [server/media.ts:113](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L113)
- [server/media.ts:151](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L151)
- [server/store.ts:1188-1199](/Manuel-Testing/CatastraVE/blob/main/server/store.ts#L1188-L1199)
