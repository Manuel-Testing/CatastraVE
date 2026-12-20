# Diseño propuesto: SSO entre dominios autorizados de una agencia

**Estado:** flujo API/cliente implementado en la rama; desactivado por defecto con `SSO_ENABLED=false`. No desplegado ni aprobado para producción porque Supabase/RPC aún no se ha validado en proyecto real y falta la prueba guiada de dominio/DNS.  
**Alcance:** evitar un nuevo ingreso cuando una persona cambia entre dominios verificados de la misma agencia, sin compartir cookies entre agencias ni ampliar una cookie a dominios ajenos.

## Situación actual

- La sesión firmada incluye un `tenantId` y el middleware ya exige que coincida con el tenant resuelto por el host.
- La cookie de sesión es host-only. El navegador no la envía automáticamente al cambiar de dominio.
- El Broker eligió verificación DNS TXT. Ahora el primer dominio propio configurado queda sin enrutamiento hasta verificarlo: el token aleatorio se devuelve una sola vez al Broker y solo su SHA-256 se persiste. `GET /api/admin/domain-verification` revela el nombre/estado del TXT, nunca el token.
- El modelo actual permite un dominio propio verificado más el subdominio de la plataforma; aún no es una lista multi-dominio extensible.
- No existe almacenamiento de códigos SSO de un solo uso. Por eso no es seguro resolver el cambio de host simplemente compartiendo la cookie o aceptando tokens de la query.

## Requisitos de seguridad

1. Cada dominio destino debe estar asociado y verificado para exactamente un tenant.
2. Un código SSO es opaco, aleatorio, de un solo uso, de vida breve (objetivo: 60 segundos), y se almacena solo su hash.
3. El código queda vinculado a tenant, usuario/sesión vigente, host destino exacto, vencimiento y `state` aleatorio; no es un token bearer reutilizable.
4. El canje se hace por POST, en el host destino, y consume el código atómicamente. Host, tenant o estado que no coincidan → rechazo genérico.
5. No se aceptan `returnUrl` arbitrarias: solo destinos de una lista verificada y normalizada.
6. El usuario debe seguir activo, el tenant debe estar activo y se comprueba `tokenVersion` en emisión y canje.
7. La URL de callback no incluye tokens de sesión; se elimina el código tras canjear y usa `Referrer-Policy: no-referrer`/`Cache-Control: no-store`.
8. Un código expirado, canjeado, invalidado o dirigido a otro host no crea sesión. Los errores no revelan la existencia de usuarios o agencias.
9. Todas las rutas protegidas conservan la validación host ↔ tenant añadida en el bloque de sesión.

## Flujo propuesto

1. En el dominio B, si no hay sesión y el usuario selecciona “Continuar sesión en otro dominio”, el frontend pide un inicio SSO para ese destino. B genera `state`/nonce local y conserva el destino en `sessionStorage`.
2. El navegador se redirige al dominio A (origen de autenticación canónico para la agencia) con un identificador de solicitud opaco y el destino B. A solo acepta el destino si pertenece al mismo tenant y consta verificado.
3. A exige una sesión válida en su propio host. Si no hay sesión, presenta el login en A y luego continúa; no envía credenciales a B.
4. A crea un grant aleatorio de un solo uso ligado a la sesión, tenant, host B, state y expiración. Guarda su hash en almacenamiento compartido con inserción condicional/consumo atómico.
5. A redirige a callback fijo de B con grant y state. No se permite una URL arbitraria provista por el cliente.
6. B valida state en el navegador y envía grant + state a su propio backend. El backend deriva host B de una cabecera confiable, consume el grant de manera atómica, verifica todos los vínculos y crea una nueva sesión host-only para B.
7. B limpia la URL y carga la aplicación. A y B mantienen cookies distintas, ambas ligadas al mismo tenant/usuario y revocables mediante `tokenVersion`.

## Almacenamiento y concurrencia

El grant no puede vivir solo en memoria: debe consumirse una vez incluso con varias instancias. Ya quedó preparada la base elegida:

- `supabase/schema.sql` define `tenant_sso_grants` con hash de grant, tenant, usuario, host destino, hash de state, token version y expiración; RLS está habilitado sin políticas para clientes públicos y permisos solo para `service_role`.
- La RPC `consume_tenant_sso_grant` hace un `DELETE ... RETURNING` condicionado por grant, tenant, host, state y expiración; la operación SQL es atómica y una segunda solicitud no devuelve fila.
- `server/supabase.ts` tiene wrappers de inserción y consumo.

La ruta de emisión llama una purga de grants expirados antes de insertar. Las pruebas de unidad e integración solo simulan el cliente/RPC Supabase; no demuestran que el SQL se aplicó o que el comportamiento transaccional funcione en un proyecto real. Antes de producción hay que aplicar/revisar el esquema y probar doble canje concurrente y expiración allí. El grant se almacena solo como hash y nunca se debe escribir en logs.

## Cambios de datos previos

Antes de implementar el flujo, sustituir `customDomain` único + raíz global implícita por dominios asociados a tenant con estado `pending/verified`, método/fecha de verificación y unicidad. Métodos posibles: DNS TXT como opción principal; archivo HTTPS solo si se controla el servidor del dominio. No activar SSO ni enrutar tráfico de un dominio pendiente.

## Pruebas requeridas (automatizadas; las manuales reales siguen reservadas al final)

- SSO A → B para el mismo tenant crea sesión host-only B.
- A → dominio de otro tenant se rechaza y no crea cookie.
- Dominio no verificado, host falsificado, `state` incorrecto y return URL externa se rechazan.
- Grant expirado o duplicado solo puede canjearse una vez; concurrencia de dos canjes da exactamente un éxito.
- Usuario desactivado, tenant suspendido, tokenVersion rotado y cambio de contraseña invalidan grant.
- Query string nunca contiene token de sesión; callback limpia URL y fija no-store/no-referrer.
- Flujos de ingreso normal en un solo host no cambian.

## Decisiones recibidas

- Verificación de dominio: **DNS TXT**.
- Persistencia de grants: **Supabase**, sujeto a confirmar que el proyecto real permite consumo atómico con RPC/transacción y RLS cerrada.
- Primer ingreso: **dominio canónico de la agencia**; si no hay sesión allí, el Broker/asesor inicia sesión allí y luego continúa al destino autorizado.

## Pendientes de diseño antes del SSO

- Confirmar que el Broker de cada agencia puede registrar dominios y establecer titularidad/operación del DNS; el endpoint actual solo verifica el TXT.
- Aplicar y revisar migración SQL en proyecto aislado; probar doble canje concurrente, expiración y limpieza real antes de producción.
- Definir retención corta, límites por IP/tenant, telemetría sin secretos y política de revocación.
- Validar la interfaz DNS TXT añadida al panel Broker en navegador y documentar el flujo/tiempos de propagación en un despliegue controlado. El componente administra la consulta, rotación, copia y verificación del reto sin modificar `AdminDashboard.tsx`.

**Conclusión:** no configurar `Domain=.catastrave...` como atajo. El flujo de aplicación ya usa grants de una sola vez, host/tenant/state ligados y cookies host-only por destino. `SSO_ENABLED` queda en `false` por defecto; no activarlo en producción hasta aplicar el SQL, verificar consumo atómico concurrente en Supabase real y terminar la configuración/presentación del reto DNS. Los endpoints fallan cerrado si la bandera está apagada o Supabase no está disponible.
