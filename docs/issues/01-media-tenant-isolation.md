# [ALTO] Media sin filtro de tenant

## Problema

`GET /api/media/:filename` sirve archivos públicos por nombre sin comprobar a qué tenant pertenecen. El endpoint registra la ruta en `server.ts:86`, y `server/media.ts:210-239` resuelve el archivo por filename dentro de `UPLOADS_DIR` sin consultar `tenant_id`.

Los nombres de archivo se generan con `crypto.randomUUID()` en `server/media.ts:113` y `server/media.ts:151`, por lo que no son fáciles de enumerar. Sin embargo, si una URL UUID se filtra, se comparte o se referencia desde otro tenant, el servidor la sirve igualmente.

## Impacto

Una agencia puede acceder a una imagen que pertenece a otra agencia si conoce o obtiene su URL UUID. La ausencia de filtro también deja abierta la posibilidad de servir logos o imágenes de otra agencia sin una comprobación de pertenencia.

## Reproducción

1. Crear una propiedad con imagen en el tenant A.
2. Obtener el filename UUID de la URL `/api/media/<filename>`.
3. Solicitar esa URL desde una sesión del tenant B o sin sesión.
4. Verificar que el archivo se devuelve aunque el tenant B no tenga ese filename en su catálogo.

## Propuesta de arreglo

- Añadir el `tenant_id` al modelo de archivos o a una tabla de pertenencia verificable.
- Validar pertenencia antes de servir `/api/media/:filename`, usando el tenant de la sesión o el tenant resuelto por la URL.
- Alternativa: generar URLs firmadas que incluyan tenant, expiración y firma, y validar la firma antes de leer el archivo.
- Mantener el comportamiento actual de nombres UUID aleatorios como reducción de enumeración, pero no como control de acceso.

## Criterios de aceptación

- [ ] Test de integración con dos tenants: el tenant B no puede leer el filename del tenant A.
- [ ] Test de integración con el tenant correcto: la lectura sigue funcionando.
- [ ] Test de archivo inexistente o filename inválido: respuesta segura y sin filtración.
- [ ] Documentación actualizada si cambia el formato de URL o el contrato del endpoint.

## Referencias

- [SECURITY.md#limitaciones-conocidas](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#limitaciones-conocidas)
- [server.ts:86](/Manuel-Testing/CatastraVE/blob/main/server.ts#L86)
- [server/media.ts:210-239](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L210-L239)
- [server/media.ts:113](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L113)
- [server/media.ts:151](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L151)
- [server/store.ts:1188-1199](/Manuel-Testing/CatastraVE/blob/main/server/store.ts#L1188-L1199)
