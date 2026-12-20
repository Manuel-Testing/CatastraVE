# Estado y deuda — CatastraVE

Documento de corte para distinguir evidencia local/mocks de validación real, registrar excepciones operativas y consolidar deuda. Se actualiza al cerrar cambios o nuevas pruebas; lo mantiene el equipo responsable del repositorio.

## 1. Estado actual (a d52b4f4)

- **Rama:** `origin/arena/02305c22-catastrave`.
- **Base de este corte:** `d52b4f451d35bd42a19a76f89585993459d17c52` (`d52b4f4`).
- **Bloques desde `b518c04`:** hardening de aislamiento multi-tenant y borrados pendientes (`ec6c1b9`, `7d5fe97`); acceso contextual a bóveda (`373f6f4`); cambios de esquema y dominios/SSO (`76109a6`, `339e0c1`, `205931b`); registro y lectura de `property_review` (`4ba35f5`, `339e0c1`, `3d7f1f2`); backup/restore incluyendo historial de reviews (`ea4206a`); runbook (`24bae4d`); verificador post-restore (`d52b4f4`). Algunos commits contienen a la vez cambios previos o de varios temas; véase el historial Git para su alcance exacto.
- **Calidad local:** `bun run check` pasa: TypeScript, 116 pruebas en 30 archivos y build. `bun run test:coverage` también pasó localmente.
- **CI:** `.github/workflows/ci.yml` corre lint, tests con cobertura, build, `bun audit`, `security:secrets`, Gitleaks, instalación de Chromium y smoke E2E. `vitest.config.ts` fija umbrales de coverage: 75% líneas, funciones y statements; 70% branches.
- **Secret scan:** `bun run security:secrets` local no encontró patrones. Gitleaks está configurado en GitHub Actions, pero no se ejecutó localmente en esta revisión.

Esto indica que los flujos cubiertos por pruebas locales, integración con mocks y build están funcionales en ese entorno. No equivale a certificar la operación con Supabase, DNS, Storage, PostgreSQL, dominios o despliegues reales; esas validaciones siguen pendientes.

## 2. Validado vs no validado en real

| Validado (local, mocks o simulaciones) | No validado (requiere infraestructura real) |
|---|---|
| Aislamiento multi-tenant en la lógica de adaptador: upsert/delete de properties condicionados por `id` y `tenant_id`; aislamiento del store en memoria/archivo; y acceso a bóveda con `VaultAccessContext`. Pruebas locales y mocks verifican las condiciones y permisos, no ejecutan esas consultas contra PostgreSQL real. | Supabase/PostgreSQL real: RLS con JWT anon/usuario, políticas efectivas de Storage para media y bóveda, ejecución de `schema.sql`, `consume_tenant_sso_grant`, concurrencia/RPC y estado real de `listBuckets`. |
| Selector query: producción ignora `ALLOW_TENANT_QUERY_SELECTOR`; pruebas verifican que no sustituye el host. En desarrollo se prueba el rechazo de selector incompatible con host resuelto; localhost conserva el flujo de selección local. | Resolución real de DNS TXT, SSO handoff entre dos dominios y configuración efectiva de proxies/hosts en un despliegue. |
| `property_review`: pruebas de la ruta `/audit`, autorización Broker (incluida denegación de asesor), escritura del evento con actualización del snapshot y compensación; pruebas de lectura `/api/properties/:id/reviews`, roles, tenant y respuestas para recursos ajenos/no existentes. El cliente Supabase se simula en las pruebas de persistencia. | La transacción real entre INSERT de review y actualización de property, políticas RLS aplicadas y resultados ante errores/concurrencia en Supabase real. |
| `pendingSupabaseDeletes`: aislamiento por tenant; pruebas cubren conversión de entradas legacy, omisión/log de borrados sin tenant y recuperación simulada. | Comportamiento y latencia bajo fallos reales de Supabase y varias instancias. El limitador de solicitudes sigue en memoria por proceso. |
| Backup/restore: round-trip local y Supabase simulado; incluye `property_review` desde `ea4206a`. `verify:restore` prueba hashes, conteos, integridad referencial, assets, buckets con mocks y casos de corrupción/ausencia. | Backup/restore contra Supabase/Storage real, incluyendo un restore completo en proyecto aislado y comparación posterior. |
| `bun run check`: 116 pruebas/30 archivos, typecheck y build. `bun run test:coverage`, `bun audit` (338 paquetes, sin vulnerabilidades) y `bun run security:secrets` pasaron localmente. | `supabase/schema.sql` no se valida ni aplica en CI contra PostgreSQL; las pruebas de `property_review` usan mocks y no ejecutan el SQL. Gitleaks no se ha observado ejecutándose en GitHub Actions para este corte. |
| SSO, verificación de dominio y rate limits cuentan con tests locales/mocks; no se consideran validados en producción. | Los dos smoke E2E de Chromium no se ejecutaron en Arena en este corte (no se tuvo acceso a `cdn.playwright.dev` ni `deb.debian.org`); el workflow sí incluye instalación/ejecución E2E. No existe aún el E2E del flujo crítico completo: asesor crea → Broker audita → historial → publicación → catálogo. |
| No se ha verificado un despliegue cliente real de este corte. | Despliegue real, permisos/proxy/cachés efectivos, monitorización y procedimiento de recuperación. |

## 3. Excepciones y comportamientos que no son obvios

- **`ALLOW_TENANT_QUERY_SELECTOR`:** `server/env.ts` lo fuerza apagado en `NODE_ENV=production`, aunque el entorno lo ponga en `true`; en `test` está habilitado. En desarrollo necesita activación explícita. `server/store.ts` hace que un host local (`localhost`, `*.localhost`, etc.) conserve el selector query; si hay un host no local resuelto y el query apunta a otro tenant, rechaza la petición y registra el rechazo. La excepción y su límite están probados localmente; mantener el selector desactivado para operación normal.
- **`SSO_ENABLED`:** `.env.example` y `docs/SSO-DISENO.md` lo fijan en `false` por defecto. La aplicación lo activa solo con configuración explícita fuera de `test`; los tests lo fuerzan habilitado. No activarlo en producción antes de validar SQL/RPC y dominios reales.
- **Restore:** local reemplaza `store.json`, pero no vacía `uploads/` ni `vault/`; objetos anteriores fuera del ZIP permanecen. Supabase hace merge/upsert por `id` y no elimina filas/objetos extra. Ver [BACKUP-RESTORE.md](BACKUP-RESTORE.md).
- **Backups legacy:** los archivos previos a `ea4206a` sin `propertyReviews` se aceptan como historial vacío y generan advertencia. El verificador compara con el destino: si este contiene reviews y el backup no, el check de conteos falla.
- **Dependencias en service_role:** el backend usa credencial privilegiada; las garantías descritas para mocks/local no sustituyen la autorización en Express ni validan RLS efectiva. Storage y SQL deben verificarse en el proyecto aislado.
- **`property_review` y auditoría:** la tabla registra eventos de revisión y sirve un historial de decisiones, pero no es un log general e inmutable de todas las acciones ni una garantía anti-alteración. La compensación ante fallos puede retirar un evento insertado; si también falla esa compensación, se registra `[property-review-compensate]`.
- **Conflicto de alcance documental:** README conserva la frase “No hay auditoría inmutable/bitácora append-only”. Se debe leer como ausencia de bitácora general resistente a alteraciones; no niega que exista historial de revisiones `property_review`. Asimismo, algunos renglones antiguos de README y `IMPLEMENTACION-POR-CLIENTE.md` describen `property-media` como público, mientras que el `schema.sql` actual y el runbook declaran ambos buckets privados. El estado efectivo de cada proyecto no se verificó; confirmar su configuración en Supabase antes de confiar en ella.
- **Alcance de cambios previos:** SSO, verificación de dominio, rate limits y paginación de Storage tienen pruebas locales/mock. Eso no significa que se hayan validado DNS, servicios externos o Supabase real.

## 4. Deuda técnica conocida

### Persistencia, transacciones y autorización

1. **Upsert de properties con múltiples viajes a PostgREST.** `server/supabase.ts` hace un `UPDATE ... WHERE id AND tenant_id` por propiedad y luego un `INSERT` conjunto de las faltantes por tenant. Son N updates remotos para N filas, aunque las inserciones faltantes se agrupan; no es una operación transaccional única. Posible cierre: RPC/bulk upsert atómico que preserve `ON CONFLICT ... WHERE properties.tenant_id = EXCLUDED.tenant_id` o una condición equivalente probada.
2. **Auditoría property_review no atómica en Supabase.** `server/store.ts` inserta el evento y luego persiste el snapshot de property. Si falla el segundo paso, intenta compensar borrando el evento; si falla también la compensación, puede quedar un evento sin snapshot y se registra `[property-review-compensate]`. Cierre propuesto: una RPC/operación transaccional que cree el evento y actualice la propiedad de forma atómica, validada en PostgreSQL real.
3. **`property_review` sin policy RLS para clientes públicos.** `supabase/schema.sql` habilita RLS y da permisos a `service_role`, pero no define policy para acceso público/anon. Es coherente con el backend privilegiado actual; si se accede desde clientes, hay que diseñar y probar policies tenant-scoped antes de hacerlo.
4. **Helpers de property-media no reciben contexto tenant.** `persistImageAssetAsync`, `deleteMediaFileIfUnused` y `serveMediaFile` de `server/media.ts` operan por nombre/URL en el bucket global. La protección depende de que sus callers validen propiedad, tenant y autorización. A diferencia de la bóveda, no reciben un `VaultAccessContext` equivalente. Revisar si se requiere tenant-aware a nivel del adaptador/clave de Storage.
5. **Limitador de intentos en memoria.** Los contadores no se comparten entre instancias; revisar almacenamiento compartido y comportamiento bajo NAT antes de escalar horizontalmente. Referencia: [DIAGNOSTICO-RESULTADO.md](DIAGNOSTICO-RESULTADO.md).

### Backup y recuperación

6. **Backup manual, sin destino externo automatizado, retención ni alertas.** No hay programación ni política de retención implementadas. Definir frecuencia, destino externo, responsables, retención y alertas por cliente. Referencias: [BACKUP-RESTORE.md](BACKUP-RESTORE.md) y [issue 02](issues/02-backup-persistence.md).
7. **Restore no atómico ni con rollback global.** El restore local reemplaza `store.json` y escribe archivos individualmente; Supabase mezcla/upserta. No elimina extras, no garantiza un snapshot exacto ni ofrece rollback automático. Mantener restore drill aislado y plan manual antes de producción.
8. **Consultas de tablas en backup sin paginación explícita.** `scripts/backup.ts` lee las tablas con `.select('*')`; si el número de filas excede el límite efectivo de PostgREST, el backup podría quedar incompleto. La paginación de objetos Storage sí existe. Comprobar límites efectivos y añadir paginación/validación antes de depender del export a escala.
9. **Conteo del verificador también usa consultas sin paginación/conteo servidor.** `scripts/verify-restore.ts` cuenta filas a partir de `.select('id')`; puede estar sujeto al límite de filas. No interpretar este check como conteo exacto de conjuntos mayores al límite hasta validar o corregirlo.
10. **Helper de Storage duplicado.** `listBucketObjects` está en `scripts/backup.ts` y duplicado en `scripts/verify-restore.ts`; si cambia uno, mantenerlos sincronizados. El comentario de deuda está en el verifier. Considerar extraer helper compartido en un cambio separado.
11. **Hash completo de assets en `verify:restore`.** No hay muestreo ni flag `--sample`; verifica todos los archivos, lo que puede tardar en backups grandes. El runbook lo indica; optimizar solo con una decisión explícita que no presente un muestreo como verificación completa.
12. **RPO/RTO sin garantías.** No hay mediciones ni promesa de objetivo de recuperación; definirlos después de automatizar y ensayar backup/restore.

### Validación y ciclo de entrega

13. **Schema/migraciones fuera de CI.** El workflow no valida ni ejecuta `supabase/schema.sql`; preparar validación SQL contra PostgreSQL y un flujo de migración reproducible antes de depender de cambios de esquema en producción.
14. **E2E crítico pendiente.** Existen dos smoke tests (`tests/e2e/smoke.spec.ts`), pero no cubren el flujo completo asesor → auditoría Broker → historial → publicación → catálogo. Escribir y ejecutar ese escenario en CI/despliegue de prueba.
15. **Pruebas con infraestructura y despliegue real pendientes.** Incluye Supabase/RLS/Storage, DNS/SSO, backup/restore aislado, proxies/cachés, señales health/readiness y operación cliente. No convertir pruebas simuladas en afirmaciones de validación real.

**Corrección de inventario:** sí existe un test explícito de asesor intentando `POST /api/properties/:id/audit` y obteniendo 403: `tests/integration/app.integration.test.ts`, caso “rejects invalid audit and vault requests”. Por eso no se registra como deuda; falta validación con despliegue/infraestructura real, no ese test local.

## 5. Antes de declarar producción

Acciones para un entorno de staging/despliegue controlado, no asumidas como completadas por Arena:

1. Crear proyecto Supabase aislado; aplicar `supabase/schema.sql`; verificar RLS con JWT anon/usuario, policies de Storage, buckets privados, tabla `property_review` y RPC SSO.
2. Probar DNS TXT real y SSO handoff entre dos dominios autorizados; mantener `SSO_ENABLED=false` hasta validar.
3. Crear backup de Supabase real y ejecutar `verify:restore`; comparar filas y objetos.
4. Restaurar en proyecto Supabase limpio siguiendo [BACKUP-RESTORE.md](BACKUP-RESTORE.md), documentando diferencias, extras y fallos parciales.
5. Ejecutar los dos smoke tests E2E en un entorno con Chromium; diseñar y ejecutar el E2E del flujo crítico que aún falta. En Arena no se dispuso de acceso a `cdn.playwright.dev` ni `deb.debian.org` para instalar Chromium.
6. Validar proxies, dominios, cachés, permisos de media/bóveda, readiness y comportamiento de fallos en un despliegue real.
7. Definir con responsables de producto/operación contratos, soporte, monitoreo, retención y frecuencia de backups; no ofrecer RPO/RTO ni SLA sin medición y acuerdo.
8. Revisar el resultado de Gitleaks en un run de GitHub Actions; el escaneo local no lo sustituye.
9. Decidir tras las validaciones si se habilitan SSO, dominios verificados y rate limits/distribución en cada despliegue.

## 6. Cómo verificar el estado localmente

Comandos existentes en `package.json`:

```bash
bun install --frozen-lockfile
bun run check
bun run test:coverage
bun run test:e2e
bun run backup:create
bun run verify:restore -- <archivo.zip> --target local|supabase
```

`bun run check` ejecuta lint/typecheck, suite de tests y build. `bun run test:e2e` hace build y luego corre el runner Playwright; requiere Chromium instalado. En Arena no se ejecutó Chromium por la falta de acceso a los hosts de descarga indicados arriba. `bun run verify:restore` necesita un ZIP y un destino ya restaurado; el target Supabase requiere credenciales Supabase configuradas. No usar contra producción para una verificación de prueba.

## 7. Enlaces

- [README](../README.md)
- [Runbook de backup y restore](BACKUP-RESTORE.md)
- [Arquitectura operativa](ARQUITECTURA-OPERATIVA.md)
- [Implementación por cliente](IMPLEMENTACION-POR-CLIENTE.md)
- [Diagnóstico y resultados](DIAGNOSTICO-RESULTADO.md)
- [Diseño SSO](SSO-DISENO.md)
- [Issue: persistencia de backups](issues/02-backup-persistence.md)
- [Roadmap](../roadmap.md)
