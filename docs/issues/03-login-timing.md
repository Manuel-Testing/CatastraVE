# [RESUELTO] Login sin uniformidad de tiempo

## Problema original

El login ya ejecuta scrypt para cuentas inexistentes e inactivas. `server/routes/auth.ts:334-345` usa el hash dummy o el hash existente antes de responder `401`.

Antes del arreglo, `server/security.ts:37-53` ejecutaba scrypt solo después de encontrar una cuenta activa. La respuesta de código y mensaje era uniforme, pero el costo temporal no lo era.

## Riesgo original

Un atacante puede distinguir cuentas existentes de cuentas inexistentes midiendo el tiempo de respuesta. La diferencia permite enumeración de usuarios incluso cuando los mensajes y códigos HTTP sean iguales.

## Verificación

1. Enviar login con correo inexistente.
2. Enviar login con correo inactivo.
3. Enviar login con correo existente y contraseña incorrecta.
4. Confirmar el mismo código `401`, mensaje y ejecución de scrypt.

## Implementación aplicada

- Cuentas inexistentes ejecutan un hash dummy válido antes de responder.
- Cuentas inactivas verifican su hash existente antes de responder.
- Cuentas existentes con contraseña incorrecta mantienen el mismo flujo scrypt.
- El hash dummy se genera una vez y no se expone como credencial válida.

## Criterios de aceptación

- [ ] Test que verifica el mismo resultado HTTP para inexistente, inactivo y contraseña incorrecta.
- [x] Test que confirma que el hash dummy no permite autenticación.
- [x] Documentación actualizada con el contrato de login.

## Referencias

- [SECURITY.md — uniformidad temporal](/Manuel-Testing/CatastraVE/blob/main/SECURITY.md#5-uniformidad-temporal-de-login)
- [server/routes/auth.ts:334-345](/Manuel-Testing/CatastraVE/blob/main/server/routes/auth.ts#L334-L345)
- [server/security.ts:59-67](/Manuel-Testing/CatastraVE/blob/main/server/security.ts#L59-L67)
