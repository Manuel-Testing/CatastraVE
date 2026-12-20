# Roadmap comercial y de producto — CatastraVE

**Revisión:** diciembre de 2026
**Modelo objetivo:** infraestructura controlada por el Proveedor, con una instancia Render y un proyecto Supabase aislados por inmobiliaria.

> Este roadmap describe el árbol de trabajo revisado, no una versión publicada ni una certificación de producción. Antes de vender, repetir las pruebas y despliegues en las cuentas reales.

## Plan de avance — limpieza y diagnóstico de bases

Este plan tiene prioridad de ejecución sobre las mejoras posteriores de este
roadmap. No sustituye los compromisos comerciales y operativos de las secciones
siguientes. Fuente del checklist: `docs/Diagnóstico-de-bases.md` en `main`;
este archivo puede no existir en ramas creadas desde commits anteriores. Se
contrastará cada control con la versión del código que se esté evaluando.

**Regla de trabajo:** no dar por aprobado un control por existir código o tests;
registrar evidencia y versión evaluada. No cambiar reglas de negocio sin
aprobación. Cada corrección debe tener pruebas y revisión de riesgos. No se
considerará terminada una fase por haber escrito solamente el plan.

### Fase previa — limpieza segura y línea base

Antes de implementar las fases de seguridad:

- [ ] Inventariar archivos, recursos, dependencias, exports, código y datos demo;
  buscar referencias estáticas, dinámicas y posibles referencias en datos o URLs
  persistidas. Clasificar cada candidato con evidencia y riesgo.
- [ ] Establecer línea base con Bun 1.4.4, instalación reproducible, typecheck,
  tests, build y smoke E2E; anotar cualquier bloqueo o fallo preexistente.
- [ ] Retirar únicamente candidatos confirmados como innecesarios, en cambios
  pequeños, sin alterar comportamiento ni borrar datos, secretos, backups,
  documentación vigente, archivos de clientes o cambios ajenos. Si hay dudas,
  conservar y consultar antes de borrar.
- [ ] Ejecutar de nuevo los controles pertinentes tras cada lote y registrar qué
  se eliminó, por qué, qué se conservó y los resultados. Revisar scripts de
  despliegue, migración y recuperación además de imports del frontend.
- [ ] Revisar textos y documentación desactualizados o fuera del alcance actual;
  distinguir limpieza editorial de cambios de producto que requieren aprobación.

**Inventario inicial, no autorización automática de borrado:**

- `public/assets/aistudio/`: no se encontraron referencias textuales a sus nombres
  en el repositorio; podrían existir URLs en datos persistidos o externos.
- `metadata.json`: no se encontraron referencias en el código; confirmar si lo
  necesita alguna herramienta o integración externa.
- `autoprefixer`: retirado de las dependencias directas y del lockfile; no había
  configuración PostCSS ni referencias a él. Vite usa el plugin de Tailwind y
  el CSS generado conservó exactamente el mismo hash SHA-256 antes y después.
- `src/assets/images/`: se conservan las seis fotos; las usan los presets y
  datos demo y sus URLs pueden estar guardadas en propiedades existentes.
- `storageRepository` en `server/store.ts`: retirado junto con sus dos tipos
  exclusivos después de comprobar que no tenía consumidores en el repositorio.
  Los demás tipos de `server/storage/types.ts` se conservan; el proyecto es una
  aplicación privada, aunque no se pueden descartar consumidores externos no
  documentados. Typecheck, 48 tests y build pasaron tras el cambio.
- La documentación comercial y de arquitectura conserva contexto del proyecto;
  no eliminarla solo por no ser ejecutable. Hay textos de producto que deben
  contrastarse con las limitaciones reales antes de editarlos.

**Avance (17-12-2026, base `b518c04`):** instalación reproducible con Bun
1.4.4 y Node 24; instalación con lockfile congelado, typecheck, 48 pruebas
unitarias/de integración con umbrales de cobertura, build, `bun audit` y
escaneo local de secretos correctos. El smoke E2E no se ejecuta por decisión del
responsable del proyecto: Chromium de Playwright no está instalado. Esto deja
sin validar automáticamente los flujos reales de navegador; no equivale a un
resultado aprobado. Reconsiderar esta prueba o acordar validación manual antes
del piloto. Los assets y metadata indicados arriba se conservan hasta aclarar
usos externos; se mantiene pendiente su revisión, sin bloquear la definición
de reglas de negocio.

**Salida:** avance autorizado con la excepción de E2E y los candidatos no resueltos
conservados; continuar su revisión antes de eliminarlos.

### Fase 1 — definir reglas de negocio

- [x] Acceso habitual por dominio propio o subdominio; rechazar hosts
  desconocidos. El selector por query solo se contempla para pruebas o
  migración controlada. Falta concretar excepciones, controles y proxy confiable.
- [x] La sesión solo se acepta en dominios autorizados de la misma agencia;
  no se exige reiniciar sesión por cambiar entre dominios autorizados. Las
  cookies pueden ser independientes por dominio. Queda por diseñar cómo
  compartir sesión de forma segura y migrar las sesiones existentes.
- [x] El asesor puede registrar y actualizar enlaces y datos de canales de sus
  propias captaciones; la verificación corresponde al Broker.
- [x] Conservar la publicación automática de captaciones de asesores como
  opción configurable por el Broker, desactivada por defecto para agencias
  nuevas; falta definir cualquier requisito adicional de revisión.
- [x] Las imágenes de propiedades pendientes o pausadas solo deben ser
  accesibles a usuarios autorizados. Queda por diseñar el efecto sobre enlaces
  compartidos y cachés y distinguirlas de los documentos de la bóveda privada.
- [ ] Documentar decisiones, responsables y criterios verificables; no asumir
  que todos los ejemplos HTTP del diagnóstico coinciden con las rutas reales.

**Contraste inicial:** las agencias nuevas ya tienen publicación automática
desactivada (`server/store.ts`). Los asesores ya pueden actualizar canales
propios, con verificación reservada al Broker. La resolución por query y el
fallback actual no cumplen la regla acordada de host; la autorización de media
actual no distingue el estado de publicación. Las cookies actuales no tienen
atributo `Domain` y son propias del host: la aceptación entre dominios de una
misma agencia no implica que el navegador comparta la cookie automáticamente.
Definir una solución segura antes de prometer inicio de sesión único entre
dominios distintos.

**Salida:** reglas aprobadas y criterios de aceptación antes de modificar la
conducta de la aplicación.

### Fase 2 — comprobar riesgos prioritarios

- [ ] Crear pruebas aisladas con al menos dos agencias y varios usuarios; revisar
  hosts desconocidos, query explícita, proxy y resolución host → agencia.
- [ ] Probar sesiones entre hosts y acceso cruzado a propiedades y bóveda con
  rutas privadas reales. No interpretar un `200` del catálogo público como
  prueba suficiente de fuga de sesión.
- [ ] Probar autorización por rol, propiedad de recursos y serialización pública
  sin datos privados, incluidos cambios de canales y publicación.
- [ ] Comprobar imágenes publicadas, pendientes y pausadas por API y por acceso
  directo a Storage cuando aplique; revisar caché y URLs existentes.
- [ ] Registrar resultado, evidencia, severidad, alcance, versión y reproducción;
  diferenciar hallazgos confirmados, decisiones pendientes y controles sin probar.

**Avance:** comprobaciones locales con dos agencias registradas en
[docs/DIAGNOSTICO-RESULTADO.md](./docs/DIAGNOSTICO-RESULTADO.md). Bloques 1 y 2 corrigen la lectura de proxy, restringen la selección de tenant
por query (solo test o migración explícita), y rechazan hosts desconocidos en
bootstrap y catálogo; el selector query queda restringido y hosts desconocidos
rechazados. `TENANT_BASE_DOMAIN` define el raíz de subdominios. Bloque 3 protege
media pendiente/pausada mediante sesión Broker/asesor propietario, usa no-store
y hace privado el bucket Supabase en configuración. La verificación Supabase
real y purge de URLs/cachés anteriores siguen pendientes; pruebas locales de asesor dueño vs. no propietario para media pendiente y bóveda, y pruebas unitarias mock de buckets privados añadidas.
Bloque 4 limita login y rutas autenticadas al tenant resuelto por host, sin
compartir cookies entre dominios. El responsable eligió TXT DNS, grants en
Supabase y login inicial canónico. La verificación DNS TXT está implementada
con hash persistido, endpoint de consulta sin exponer el secreto, emisión y
rotación explícita, y panel Broker independiente de `AdminDashboard.tsx`.
SSO implementa grants de un solo uso y callback cliente; `SSO_ENABLED=false`
por defecto. Sigue pendiente validar el esquema, RPC, expiración y consumo
concurrente en Supabase real, así como probar la interfaz DNS en navegador.
No está aprobado para producción. Bloque 5 baja a
10 por IP/15 min los intentos de claim, login y recuperación por código; el
contador sigue siendo local al proceso y requiere alternativa compartida si se
escalan instancias. Se añadieron pruebas de integración para asesor dueño vs.
ajeno, invalidación de verificación Broker tras cambios del asesor, y la
configuración de auto-publicación (default false, control por Broker).

**Pruebas manuales finales (acuerdo con el responsable):** reservar para el
final del trabajo, antes de cerrar la sesión. Guiar al responsable paso a paso,
una prueba por vez; revisar cada resultado y corregir juntos cualquier hallazgo
antes de continuar. Incluir verificación en Supabase real (bucket privado y
acceso a URLs previas/cachés), asesor propietario frente a otro asesor,
configuración de host/proxy y pruebas E2E de navegador si se puede preparar el
entorno. No declararlas aprobadas ni cerrar la sesión sin antes avisar y
ofrecer comenzar esta guía; Chromium sigue siendo una limitación conocida.

**Salida:** diagnóstico reproducible y priorizado; los controles no ejecutados
permanecen pendientes, no aprobados.

### Fase 3 — corregir por bloques

- [ ] Priorizar bloqueos críticos y altos confirmados, empezando por aislamiento,
  sesiones y acceso a imágenes según las reglas aprobadas.
- [ ] Para cada bloque: reproducir con una prueba, corregir, probar regresiones y
  revisar compatibilidad de datos, dominios, sesiones y despliegues existentes.
- [ ] Corregir después los demás hallazgos acordados: permisos, contraseñas,
  límites de abuso, proxy, archivos y controles de configuración.
- [ ] Ejecutar typecheck, tests, build y E2E aplicables; anotar bloqueos y no
  declarar resuelto un hallazgo sin evidencia de la prueba correspondiente.
- [ ] No modificar `AdminDashboard.tsx` sin autorización explícita. Mantener los
  cambios por alcance y no hacer commit ni push sin solicitud expresa.

**Salida:** cada bloque corregido con pruebas y revisión, o con excepción y riesgo
aprobados explícitamente.

### Fase 4 — documentar y reforzar operación

- [ ] Registrar la matriz de resultados del diagnóstico con fecha, commit,
  entorno, evidencias, acciones, responsables y pendientes; proteger datos
  sensibles y no guardar secretos en la evidencia.
- [ ] Actualizar documentación de arquitectura, permisos y despliegue para que
  refleje el comportamiento comprobado y las decisiones aprobadas.
- [ ] Probar caída y reconciliación de Supabase, salud/readiness y restricción
  de un solo escritor; documentar límites reales del despliegue.
- [ ] Probar backup y restauración completos en entorno aislado, comparar datos
  y archivos; definir copia externa, retención y ensayos periódicos antes de
  prometer RPO/RTO o recuperación garantizada.
- [ ] Definir y desarrollar el registro de auditoría de acciones críticas,
  acceso, retención y resistencia a alteraciones según necesidades acordadas.
- [ ] Verificar CI, auditoría de dependencias, escaneo de secretos y preparación
  del piloto sobre la versión que se vaya a desplegar.

**Salida:** resultados y operación documentados; controles críticos y altos
aprobados con evidencia, o excepciones expresamente aceptadas antes de piloto.

---

## 1. Producto que existe hoy

CatastraVE es una plataforma web de marca blanca para publicar un catálogo inmobiliario y organizar la operación de una agencia:

- Catálogo público con filtros, ficha PDF y branding por agencia.
- Captación de inmuebles por asesores y revisión/publicación por Broker.
- Roles Broker/Asesor, equipo, datos privados y bóveda para recaudos.
- Auditoría manual de captaciones y control de estado de publicación.
- Despliegue dedicado previsto: un servicio Render, disco persistente y proyecto Supabase por agencia.
- Blueprint Render y script para generar nombres de servicio/disco; el alta cloud y los secretos siguen requiriendo trabajo manual.
- Scripts de backup/restore para registros y archivos; hoy se ejecutan manualmente.
- Imágenes públicas y documentos privados usan Supabase Storage; Cloudflare R2 no está integrado.
- Eliminación de Solvens/Gemini IA; no hay una función IA activa.

**No es todavía** un CRM inmobiliario completo, MLS, portal de publicación automática, servicio autoservicio, PWA/offline ni plataforma con alta disponibilidad multi-réplica. El Broker revisa los documentos; el sello interno no certifica su validez jurídica.

## 2. Modelo comercial y economía de infraestructura

### Topología acordada

- Render y Supabase quedan en cuentas/orgs administradas por el Proveedor.
- Cada inmobiliaria tiene un Web Service Render con disco persistente de 1 GB y un proyecto Supabase dedicado.
- El Cliente es titular de sus datos, pero el Proveedor conserva acceso administrativo a la infraestructura y puede acceder a los datos para soporte, seguridad, mantenimiento y recuperación.
- La infraestructura y la licencia deben aparecer como conceptos distintos en la cotización, salvo que se venda un paquete con límites y costos claramente descritos.

### Referencias mensuales (USD)

Estimación basada en precios oficiales consultados en diciembre de 2026; verificar antes de cotizar. Supone un servicio Render `0.5c-512mb` ($7), disco de 1 GB ($0,25), workspace Render Hobby ($0, hasta 25 servicios) y una organización Supabase Pro ($25, con crédito de $10 de cómputo; cada proyecto Micro adicional se estima en $10).

| Agencias | Render | Supabase Pro | Total de infraestructura | Ingreso a $49/licencia | Saldo si los $49 incluyen infraestructura |
|---:|---:|---:|---:|---:|---:|
| 1 | $7,25 | $25 | $32,25 | $49 | $16,75 |
| 2 | $14,50 | $35 | $49,50 | $98 | $48,50 |
| 5 | $36,25 | $65 | $101,25 | $245 | $143,75 |
| 10 | $72,50 | $115 | $187,50 | $490 | $302,50 |

El saldo no es utilidad: excluye soporte, horas de operación, impuestos, dominios, correo, excedentes, almacenamiento/tráfico adicional y costos de cobro. Si se usa Render Pro, agregar $25/mes al workspace. Los proyectos pueden requerir más que Micro según carga.

**Conclusión de precio:** $49/mes puede dejar solo $16,75 antes de costos operativos con una agencia si incluye toda la infraestructura. La oferta actual debe cotizar $49 de licencia más una partida de infraestructura gestionada, o fijar un paquete que absorba explícitamente esta variación. El setup propuesto de $290 es independiente de los costos recurrentes y debe delimitar migraciones y trabajo fuera de alcance.

### Lo que no debe prometerse

- Planes gratuitos como disponibilidad 24/7.
- Precio final fijo sin aclarar límites, excedentes y quién paga dominios/infraestructura.
- RPO/RTO, backup automático cifrado o restore garantizado antes de implementarlos y probarlos.
- Límites de propiedades (por ejemplo, 500 o 2.000) sin pruebas de carga con fotos y documentos reales.
- Despliegue o rollback simultáneo para todas las agencias.

## 3. Prioridad P0 — habilitar un piloto pagado con control

Completar antes de prometer disponibilidad, recuperación o soporte de producción.

### P0.1. Piloto real de punta a punta

- [ ] Antes de tocar código, preservar el trabajo local, revisar cambios pendientes y separar commits por alcance; no borrar ni restablecer cambios de forma masiva.
- [ ] Crear una agencia de prueba en las cuentas centrales del Proveedor: proyecto Supabase aislado, servicio Render, disco de 1 GB, secretos exclusivos y dominio de prueba.
- [ ] Aplicar schema y buckets desde cero; verificar permisos, login inicial Broker, cambio de contraseña, catálogo, captación, auditoría, PDF y bóveda.
- [ ] En despliegue de prueba, provocar una falla real de Storage y confirmar la respuesta visible de la interfaz. La API local ahora falla cerrada con 503 y no crea la propiedad ante error simulado; automatización en `tests/integration/media-upload-failure.integration.test.ts`. No equivale a una validación de UI ni de Supabase real.
- [ ] En despliegue de prueba, provocar pérdida temporal de Supabase y recuperar; documentar comportamiento real. Prueba local automatizada con adaptador simulado comprueba mutación durable pendiente, `/api/health` degradado, `/api/ready` 503 y reconciliación al recuperar.
- [ ] Ejecutar el checklist de alta y registrar tiempo, pasos manuales, incidentes y consumo real.
- [ ] Validar que una segunda instancia de prueba no pueda acceder a los datos de la primera.

### P0.2. Backup, restauración y salida del Cliente

- [ ] Definir destino externo, acceso, periodicidad y retención del ZIP completo; el CLI cifra el ZIP, pero no automatiza la copia externa ni la programación.
- [x] Cifrado AES-256-GCM y verificación por hashes en create/restore.
- [x] Añadir paginación al listado de objetos del backup; `scripts/backup.ts` recorre páginas de hasta 1.000 objetos.
- [ ] Probar backup de Supabase más imágenes y bóveda en un proyecto aislado, verificando todos los registros/objetos. Prueba automatizada mock cubre backup Supabase simulado + restore local de 1.001 objetos de medios y 1.001 de bóveda; falta validar contra Supabase real y comparar registros/archivos del proyecto aislado.
- [ ] Restaurar en un proyecto aislado y comparar registros, muestras de archivos y hashes. Prueba local confirma que manifiesto con hash inválido se rechaza antes de escribir en el destino; no prueba fallos a mitad de una restauración válida ni atomicidad. El restore actual no debe tratarse como reemplazo atómico del destino.
- [ ] Implementar y documentar entrega de exportación al terminar: snapshot JSON no contiene binarios; el ZIP completo requiere operación del Proveedor.
- [ ] Ejecutar un ciclo de terminación de prueba: suspensión, ventana contractual, exportación, eliminación de datos, secretos y copias temporales.
- [ ] Solo después de mediciones definir RPO/RTO y ofrecerlos contractualmente.

### P0.3. Contrato, privacidad y soporte

- [ ] Revisar con asesoría jurídica local la licencia, privacidad, tratamiento de datos, subencargados cloud, acceso operativo del Proveedor, retención y respuesta a incidentes.
- [ ] Acordar por escrito el desglose de $290 de implementación, $49 de licencia y costos de infraestructura, excedentes, impuestos y trabajo adicional.
- [ ] Definir horario de soporte, canal, severidades, tiempos de respuesta y exclusiones; no anunciar SLA no aprobado.
- [ ] Usar MFA y acceso mínimo en organizaciones cloud y un gestor de secretos; registrar responsables por agencia y proceso de rotación.

### P0.4. Release seguro entre instancias

- [ ] Usar una agencia canary antes del rollout; comprobar versión, migración, health y readiness en cada servicio.
- [ ] Confirmar que CI gate y auto-deploy funcionan en un servicio Render real.
- [ ] Mantener cambios de schema compatibles hacia atrás y documentar migración/rollback.
- [ ] No iniciar migraciones destructivas en el build ni asumir que todos los servicios actualizaron al mismo tiempo.

### P0.5. Monitoreo y límites del piloto

- [ ] Añadir alertas accionables para indisponibilidad, `/api/ready` degradado, disco, errores y consumo de proveedores.
- [ ] Definir límites de uso del piloto basados en medición de fotos, documentos, propiedades y tráfico; no usar límites inventados.
- [x] Paginación real en consultas Supabase: `server/supabase.ts` usa bloques de 1.000 filas con `.range()` hasta completar todas las tablas.
- [ ] Medir carga y memoria: la aplicación mantiene estado en memoria; acordar un volumen piloto prudente hasta validar rendimiento.

**Puerta de salida P0:** no avanzar a producción comercial general hasta tener el despliegue piloto verificado, un procedimiento de backup/restauración real, contrato claro, costos aprobados y responsables de incidentes.

## 4. Prioridad P1 — operación repetible para varias agencias

- [ ] Estandarizar altas/bajas con un inventario por agencia: IDs cloud, dominio, secretos, versión, costo, responsable, backup y fecha de renovación.
- [ ] Automatizar creación/configuración de proyectos Supabase, buckets, secretos, recursos y dominios con pasos auditables; hoy el script existente solo prepara nombres de Blueprint Render.
- [ ] Automatizar copia externa, alertas ante fallo y restore drills periódicos; el cifrado y la verificación ya existen en el CLI.
- [ ] Reemplazar los accesos directos a Supabase Storage por una interfaz de almacenamiento común solo si se aprueba Cloudflare R2; incluir subida, descarga privada, borrado, backup y restore.
- [ ] Guardar claves de objeto estables para nuevas imágenes y generar su URL pública desde la configuración, evitando depender del host Supabase en cada registro.
- [ ] Crear panel o reporte interno de costos reales y consumo por proyecto para detectar excedentes y actualizar cotizaciones.
- [ ] Centralizar logs operativos sin incluir secretos ni datos privados; definir retención y acceso.
- [ ] Versionar migraciones de base de datos y validar compatibilidad con instancias de distintas versiones.
- [ ] Revisar dependencias y código sin uso mediante análisis de referencias y pruebas; no borrar funciones solo por parecer antiguas.
- [ ] Revisar que el comando `clean` de desarrollo funcione en Windows/Bun o cambiarlo por una alternativa portable.
- [x] Runner canónico: Bun 1.4.4 (`package.json#packageManager`); no mezclar Bun y npm sobre el mismo `node_modules`.
- [ ] Definir proceso de cambios y despliegues gradual, pausa de rollout y recuperación por instancia.

## 5. Prioridad P2 — mejoras de producto guiadas por clientes

Validar demanda antes de construir:

- [ ] CRM ligero: consultas, visitas, ofertas, seguimiento y cierre.
- [ ] Alertas de exclusividad, vencimiento de anuncios y tareas de seguimiento.
- [ ] Notificaciones al asesor cuando el Broker devuelva observaciones.
- [ ] Historial auditable de precio, estado legal, publicación, asignación y cambios de canal.
- [ ] Registro de consulta/descarga de documentos privados y plantillas de revisión por tipo de inmueble.
- [ ] URLs profundas, filtros técnicos, navegación accesible y mapa con ubicación aproximada.
- [ ] Métricas que midan eventos reales; no llamar “leads” a clics externos o conteos manuales.

## 6. Prioridad P3 — escala avanzada

Solo después de medir uso y validar el modelo comercial:

- [ ] Sustituir el estado en memoria/archivo por almacenamiento transaccional con migraciones y control de concurrencia.
- [ ] Definir idempotencia, multi-writer, colas, manejo de sesiones y recuperación antes de escalar horizontalmente.
- [ ] Evaluar MFA, registros de auditoría con mayor resistencia a alteración y controles formales de acceso del Proveedor.
- [ ] Evaluar almacenamiento de objetos, cuotas, versionado y ciclo de vida para archivos.
- [ ] Evaluar alta disponibilidad, réplica y recuperación regional según necesidad y presupuesto comprobados.

## 7. Decisiones y límites de alcance

- **IA:** retirada; no reintroducir sin decisión explícita de producto, privacidad, costos, controles y experiencia de fallback.
- **Offline/PWA:** no implementado; requiere service worker, almacenamiento local, cola de cambios, resolución de conflictos y pruebas.
- **Cloudflare R2:** no implementado; Supabase Storage sigue siendo el baseline hasta medir costos y uso reales.
  - La cuota gratuita publicada es 10 GB-mes/mes, 1 millón de operaciones Clase A y 10 millones Clase B; la salida de datos de R2 no tiene cargo. Para las cuentas centrales del Proveedor, presupuestar la cuota como compartida entre agencias/buckets, no como 10 GB por cliente.
  - El excedente no se bloquea automáticamente: se cobra por almacenamiento y operaciones. La tarifa de almacenamiento Standard cambia a $0,0185/GB-mes para nuevas suscripciones desde el 1 de enero de 2027; las suscripciones previas conservan $0,015 hasta el 15 de marzo de 2027.
  - Si se aprueba la migración, comenzar por las imágenes públicas con dominio propio y caché; mantener la bóveda privada en Supabase hasta validar autorización, acceso privado, backups y restore en R2.
  - No usar `r2.dev` como endpoint de producción; antes de migrar, medir GB-mes y solicitudes, y validar cuentas, credenciales aisladas por agencia, costos y rollback.
- **MLS, publicación automática a portales y acceso autoservicio:** fuera de alcance actual.
- **Alta automática de clientes, billing y suspensión automática:** no implementados.
- **Sello “Documentos Verificados”:** indica revisión interna del Broker; no es certificación jurídica.

## 8. Referencias de operación y costos

- [Render: precios](https://render.com/pricing)
- [Render: planes de cómputo](https://render.com/docs/compute-plans)
- [Render: discos persistentes](https://render.com/docs/disks)
- [Supabase: precios](https://supabase.com/pricing)
- [Supabase: backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase: pausa de proyectos Free](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Cloudflare R2: precios y cuota gratuita](https://developers.cloudflare.com/r2/pricing/)
- [Cloudflare R2: límites](https://developers.cloudflare.com/r2/platform/limits/)
- [Cloudflare R2: compatibilidad S3](https://developers.cloudflare.com/r2/api/s3/api/)
- Procedimiento operativo: [docs/IMPLEMENTACION-POR-CLIENTE.md](./docs/IMPLEMENTACION-POR-CLIENTE.md)
- Condiciones comerciales: [LICENCIA-Y-TERMINOS-MARCA-BLANCA.md](./LICENCIA-Y-TERMINOS-MARCA-BLANCA.md)
