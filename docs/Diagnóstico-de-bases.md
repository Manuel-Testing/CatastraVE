Cada check tiene: Qué, Cómo, Dónde mirar, Aprobado si.
Bloque 1 — Aislamiento host → tenant (riesgo crítico)
1.1 Resolución de tenant por host

    Qué: confirmar que el tenantId se deriva del Host header y no de body/query/sesión global.

    Cómo: grep -rn "tenantId" server/routes/ server/store.ts | grep -iE "req\.(body|query|params)"

    Dónde mirar: server/routes/*.ts, server/store.ts.

    Aprobado si: en endpoints de propiedades, vault y admin, tenantId nunca viene de req.body, req.query ni req.params. Solo del host resuelto o de la sesión ya validada contra host. Cualquier aparición de req.body.tenantId en esos endpoints es hallazgo rojo.

1.2 Host desconocido

    Qué: un host que no pertenece a ningún tenant no debe caer a un tenant por defecto.

    Cómo: curl -i -H "Host: desconocido.localhost" http://localhost:3000/api/properties

    Dónde mirar: middleware de resolución de tenant.

    Aprobado si: respuesta 404/403/400 explícita. No debe devolver datos ni caer al primer tenant.

1.3 Sesión cruzada entre hosts

    Qué: una cookie emitida en host A no sirve en host B.

    Cómo:

        curl -i -c jarA.txt -H "Host: agencia-a.localhost" -X POST http://localhost:3000/api/auth/login -d '{"usuario":"...","password":"..."}' -H "Content-Type: application/json"

        curl -i -b jarA.txt -H "Host: agencia-b.localhost" http://localhost:3000/api/properties

    Dónde mirar: middleware de auth, firma de cookie, verificación de tenantId en sesión vs host.

    Aprobado si: paso 2 responde 401/403. Si devuelve 200 con datos de B, fuga crítica.

1.4 IDOR de propiedades

    Qué: pedir una propiedad por ID desde el host de otro tenant.

    Cómo: curl -i -b jarA.txt -H "Host: agencia-b.localhost" http://localhost:3000/api/properties/<id_de_A>

    Aprobado si: 404 o 403.

1.5 IDOR de bóveda

    Qué: pedir documento por ID desde otro tenant o desde un asesor no propietario.

    Cómo: igual que 1.4 contra /api/vault/<id>.

    Aprobado si: 404/403. Nunca descarga del archivo.

1.6 Catálogo público vs datos privados

    Qué: el endpoint público no expone propietario, comisiones, observaciones ni vault.

    Cómo: curl -s http://localhost:3000/api/properties | jq y buscar propietario, commission, observaciones, vault.

    Dónde mirar: serializador de propiedad pública en server/routes/.

    Aprobado si: ninguno de esos campos aparece en respuestas públicas. Si aparece, hallazgo rojo.

Bloque 2 — Autorización por rol (riesgo crítico)
2.1 Asesor no accede a rutas admin

    Qué: rutas /api/admin/* rechazan Asesor.

    Cómo: login como Asesor, curl -i -b jarAsesor -H "Host: agencia-a.localhost" http://localhost:3000/api/admin/users

    Aprobado si: 403. Nunca 200.

2.2 Asesor no otorga sello

    Qué: la acción del sello Documentos Verificados requiere Broker.

    Cómo: como Asesor, POST a la ruta del sello.

    Dónde mirar: ruta de auditoría/sello.

    Aprobado si: 403. Y la regla de las tres condiciones (auditoría aprobada + documento en bóveda + acción explícita) se valida en backend, no solo en UI.

2.3 Asesor no publica

    Qué: cambio de estado a publicada solo lo hace Broker.

    Cómo: como Asesor, PATCH estado a publicada.

    Aprobado si: 403.

2.4 Asesor no lee bóveda ajena

    Qué: un Asesor no puede leer documentos de propiedades que no son suyas aunque estén en su tenant.

    Cómo: dos asesores en el mismo tenant, Asesor 1 pide vault de propiedad de Asesor 2.

    Aprobado si: 403/404.

2.5 Reasignación y canales

    Qué: solo Broker puede reasignar y cambiar canales.

    Aprobado si: 403 para Asesor.

Bloque 3 — Flujos de contraseña (riesgo alto)
3.1 Contraseña temporal

    Qué: login bloqueado hasta cambio obligatorio, validado en backend.

    Cómo: crear Asesor como Broker, intentar login directo sin cambiar password.

    Dónde mirar: middleware de auth.

    Aprobado si: login 403/409 con motivo "cambio requerido". No basta con que el UI lo oculte.

3.2 Código de recuperación — un solo uso

    Qué: consumido, expirado, o de otro asesor no funciona.

    Cómo: usar código, luego reintentar; usar código expirado; usar código de Asesor 2 con usuario de Asesor 1.

    Aprobado si: los tres casos rechazan.

3.3 Rotación de sesión

    Qué: al cambiar contraseña o suspender/revertir Asesor, las sesiones activas se invalidan.

    Cómo: login, cambiar password, usar cookie vieja.

    Aprobado si: 401.

3.4 Suspensión efectiva

    Qué: asesor suspendido no puede loguearse ni operar con sesión activa.

    Aprobado si: login 403 y cookie vigente rechazada.

Bloque 4 — Secretos y exposición (riesgo crítico)
4.1 service_role no está en dist/

    Cómo: grep -r "service_role\|SUPABASE_SERVICE" dist/ 2>/dev/null

    Aprobado si: sin coincidencias. Cualquier hit es fuga crítica.

4.2 Supabase nunca desde el cliente

    Cómo: grep -r "supabase" src/ 2>/dev/null | grep -i "createClient\|from("@supabase"

    Aprobado si: el frontend no importa @supabase/supabase-js. Si lo importa, revisar si hay cliente o solo tipos.

4.3 .env fuera de git

    Cómo: git log --all -- .env y git ls-files | grep -i env

    Aprobado si: solo .env.example está trackeado.

4.4 SESSION_SECRET mínimo

    Dónde mirar: bootstrap del servidor.

    Aprobado si: falla al arrancar si falta o si < 32 caracteres.

4.5 Cookies

    Dónde mirar: configuración de cookie de sesión.

    Aprobado si: HttpOnly, Secure en producción, SameSite=Lax o Strict.

Bloque 5 — Archivos y bóveda (riesgo alto)
5.1 MIME real, no extensión

    Cómo: subir un .exe renombrado a .jpg a bóveda.

    Aprobado si: rechazado por tipo real.

5.2 Límite 5 MB

    Cómo: subir 5.1 MB.

    Aprobado si: 413 o 400.

5.3 Nombre saneado

    Cómo: subir archivo llamado ../../etc/passwd o ..%2f..%2f.

    Aprobado si: se guarda con nombre seguro, no hay path traversal.

5.4 Bóveda no pública

    Cómo: intentar acceder a bucket property-vault con URL pública directa.

    Dónde mirar: política del bucket en supabase/schema.sql.

    Aprobado si: bucket privado, sin política de lectura pública.

5.5 Bucket público de media

    Qué: property-media puede ser público, pero solo para imágenes de propiedades publicadas.

    Aprobado si: no expone archivos de propiedades pausada o pendiente_revision por URL adivinable.

Bloque 6 — PDF e inyección (riesgo medio)
6.1 Inyección en HTML → PDF

    Cómo: crear propiedad con <script>alert(1)</script> en nombre, observaciones y descripción; generar PDF.

    Aprobado si: el PDF no ejecuta nada y el texto aparece escapado.

6.2 Entidades y saltos

    Cómo: nombres con &, <, >, comillas, emojis.

    Aprobado si: render correcto, sin romper layout.

Bloque 7 — Rate limiting y abuso (riesgo alto)
7.1 Login

    Cómo: 50 intentos fallidos seguidos contra el mismo usuario desde la misma IP.

    Aprobado si: bloqueo temporal o captcha tras N intentos (N razonable, ≤10).

7.2 Recuperación por código

    Cómo: 20 intentos de código.

    Aprobado si: límite y expiración.

7.3 Creación de asesores

    Cómo: como Broker, 50 creaciones seguidas.

    Aprobado si: límite razonable o al menos log.

Bloque 8 — Operación y degradación (riesgo alto)
8.1 /api/ready real

    Cómo: con Supabase caído (o SUPABASE_URL inválida en local), curl -i http://localhost:3000/api/ready.

    Aprobado si: 503. /api/health sigue 200.

8.2 Reconciliación pendingSupabaseSync

    Cómo: cortar Supabase, crear propiedad, restaurar Supabase, esperar reconciliación.

    Aprobado si: la propiedad aparece en remoto sin pérdida y sin duplicado.

8.3 Un solo escritor

    Qué: dos instancias del servidor no deben escribir el mismo .data/store.json.

    Dónde mirar: server/store.ts, lock o asunción de un solo proceso.

    Aprobado si: el código documenta y protege el invariante; si no hay lock, no escalar horizontalmente.

8.4 Backup/restore probado

    Cómo:

        bun run backup:create

        En entorno aislado: bun run backup:restore -- <archivo> --confirm con ALLOW_RESTORE=true.

        Verificar que propiedades, usuarios, bóveda y branding vuelven.

    Aprobado si: restore completo verificado, con hashes SHA-256 coincidentes. Documentar fecha y resultado.

8.5 Cifrado del backup

    Cómo: inspeccionar el ZIP generado sin BACKUP_ENCRYPTION_KEY.

    Aprobado si: falla en producción si falta la clave; el ZIP está cifrado con AES-256-GCM.

Bloque 9 — Auditoría (riesgo medio-alto)
9.1 Audit log de acciones críticas

    Qué: acciones críticas deben quedar registradas.

    Dónde mirar: busca tabla o archivo de audit log.

    Aprobado si: existen registros de: otorgamiento de sello, cambio de estado a publicada, creación/suspensión de asesor, acceso a bóveda.

9.2 Inmutabilidad

    Qué: el README dice que no existe audit log append-only.

    Acción: decisión de producto. Para vender a agencia con CRM, esto es requisito. Anotarlo como pendiente Fase 0.

Bloque 10 — Resolución de tenant: documentación y código
10.1 Dónde se resuelve host → tenant

    Cómo: grep -rn "host\|Host\|subdomain\|tenant" server/ | grep -iE "resolv|map|lookup"

    Dónde mirar: middleware temprano en la cadena de Express.

    Aprobado si: hay una función explícita y testeada de resolución. Si no existe, es bloqueante para multi-tenant.

10.2 Cache de resolución

    Qué: si hay cache host → tenant, debe invalidarse al crear/modificar agencia.

    Aprobado si: no hay cache, o se invalida.

Bloque 11 — Configuración de despliegue
11.1 Variables obligatorias

    Aprobado si: el servidor falla al arrancar si falta SESSION_SECRET o BROKER_ADMIN_PASSCODE en producción.

11.2 TRUST_PROXY_HOPS

    Dónde mirar: app.set('trust proxy', ...).

    Aprobado si: en producción es ≥1 detrás de Render; sin esto, IPs reales se pierden y rate limit no funciona.

11.3 render:client — qué hace realmente

    Cómo: ejecutar bun run render:client -- --slug test y leer el Blueprint.

    Aprobado si: queda claro que no provisiona DNS ni SSL; solo genera YAML. Documentar el paso manual.

Bloque 12 — CI y dependencias
12.1 CI en verde

    Cómo: revisar última corrida de CI.

    Aprobado si: typecheck strict, tests, build, audit de dependencias, escaneo de secretos y smoke E2E pasan.

12.2 Dependencias vulnerables

    Cómo: bun audit

    Aprobado si: sin vulnerabilidades altas/críticas abiertas.

Matriz de severidad
Hallazgo	Severidad	Acción
1.3, 1.4, 1.5, 1.6, 4.1, 5.5	Crítica	Bloquea venta
1.1, 1.2, 2.x, 3.x, 4.2–4.5, 7.x	Alta	Bloquea Fase 0
5.1–5.4, 8.x	Alta	Bloquea operación
6.x, 9.1, 10.x, 11.x, 12.x	Media	Antes de Fase 1
Cómo registrar resultados

Crea docs/DIAGNOSTICO-RESULTADO.md con esta plantilla:
text

# Resultado del diagnóstico — <fecha>

| Check | Estado | Evidencia | Acción |
|---|---|---|---|
| 1.1 | ✅ / ❌ | salida del grep | — |
| 1.2 | ... | ... | ... |

Criterio de cierre de Fase 0: todos los checks de severidad Crítica y Alta en ✅, con evidencia adjunta, y backup/restore documentado.