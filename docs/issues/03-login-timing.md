# [MEDIO] Login sin uniformidad de tiempo

## Problema

El login devuelve antes de ejecutar scrypt para cuentas inexistentes e inactivas. `server/routes/auth.ts:334-345` retorna `401` para esos casos, mientras una cuenta existente con contraseña incorrecta llega a `verifyPassword`.

`server/security.ts:37-53` ejecuta scrypt y `timingSafeEqual` solo después de encontrar una cuenta activa. La respuesta de código y mensaje es uniforme, pero el costo temporal no lo es.

## Impacto

Un atacante puede distinguir cuentas existentes de cuentas inexistentes midiendo el tiempo de respuesta. La diferencia permite enumeración de usuarios incluso cuando los mensajes y códigos HTTP sean iguales.

## Reproducción

1. Enviar repetidamente login con un correo inexistente y una contraseña cualquiera.
2. Enviar repetidamente login con un correo existente y una contraseña incorrecta.
3. Medir la duración de ambas muestras con el mismo entorno y carga.
4. Comparar las distribuciones; la ruta existente debe mostrar el costo de scrypt.

## Propuesta de arreglo

- Ejecutar un hash dummy válido para cuentas inexistentes e inactivas antes de responder.
- Mantener el mismo flujo de scrypt para cuentas existentes con contraseña incorrecta.
- Reutilizar una constante de hash dummy segura y no exponerla como credencial válida.
- Añadir una prueba de temporización con margen aceptable menor a 50 ms de diferencia entre muestras.

## Criterios de aceptación

- [ ] Test que verifica el mismo resultado HTTP para inexistente, inactivo y contraseña incorrecta.
- [ ] Test de temporización con margen aceptable menor a 50 ms de diferencia.
- [ ] Test que confirma que el hash dummy no permite autenticación.
- [ ] Documentación actualizada si cambia el contrato de login.

## Referencias

- [SECURITY.md#limitaciones-conocidas](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#limitaciones-conocidas)
- [server.ts:86](/Manuel-Testing/CatastraVE/blob/main/server.ts#L86)
- [server/media.ts:210-239](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L210-L239)
- [server/media.ts:113](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L113)
- [server/media.ts:151](/Manuel-Testing/CatastraVE/blob/main/server/media.ts#L151)
- [server/store.ts:1188-1199](/Manuel-Testing/CatastraVE/blob/main/server/store.ts#L1188-L1199)
