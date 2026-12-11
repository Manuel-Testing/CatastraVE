# Roadmap comercial y de producto — CatastraVE

**Revisión:** diciembre de 2026
**Modelo objetivo:** infraestructura controlada por el Proveedor, con una instancia Render y un proyecto Supabase aislados por inmobiliaria.

> Este roadmap describe el árbol de trabajo revisado, no una versión publicada ni una certificación de producción. Antes de vender, repetir las pruebas y despliegues en las cuentas reales.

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
- [ ] Probar una falla de subida de imagen y confirmar que la interfaz muestra error, no éxito aparente ni una imagen alternativa como si se hubiera guardado.
- [ ] Probar pérdida temporal de Supabase y recuperación; documentar comportamiento, datos pendientes y respuesta de `/api/health` y `/api/ready`.
- [ ] Ejecutar el checklist de alta y registrar tiempo, pasos manuales, incidentes y consumo real.
- [ ] Validar que una segunda instancia de prueba no pueda acceder a los datos de la primera.

### P0.2. Backup, restauración y salida del Cliente

- [ ] Definir destino externo, acceso, periodicidad y retención del ZIP completo; el CLI cifra el ZIP, pero no automatiza la copia externa ni la programación.
- [x] Cifrado AES-256-GCM y verificación por hashes en create/restore.
- [ ] Añadir paginación al listado de objetos del backup: hoy solicita como máximo 1.000 objetos por prefijo y no pagina el resultado.
- [ ] Probar backup de Supabase más imágenes y bóveda, verificando que incluya todos los registros y objetos, incluidos casos con más de 1.000 archivos.
- [ ] Restaurar en un proyecto aislado y comparar registros, muestras de archivos y hashes. El restore actual no debe tratarse como reemplazo atómico del destino.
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
