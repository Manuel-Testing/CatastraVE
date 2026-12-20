# Implementación comercial por cliente — CatastraVE

**Versión:** 2.1 — Infraestructura centralizada por el Proveedor  
**Estado:** procedimiento técnico-operativo para el proveedor  
**Última revisión:** Diciembre de 2026

> Esta guía reemplaza el procedimiento anterior basado en Docker. CatastraVE se despliega con el runtime nativo de Render y Bun. Docker no es necesario para desarrollo, pruebas ni producción.

---

## 1. Decisión de arquitectura

### Baseline comercial

**1 repositorio maestro privado y cuentas cloud del Proveedor → N instancias aisladas.**

Por cada agencia se crean:

1. un proyecto Supabase independiente con PostgreSQL y Storage, dentro de la organización controlada por el Proveedor;
2. un Web Service nativo de Render conectado al repositorio maestro, dentro del workspace del Proveedor;
3. un disco persistente Render de 1 GB y secretos exclusivos para esa agencia;
4. opcionalmente, un dominio propio, cuyo registro y renovación se cotizan aparte.

El Cliente es titular de los datos que carga. El Proveedor conserva el control operativo de las cuentas, proyectos y credenciales cloud y puede acceder a los datos para soporte, seguridad, mantenimiento y recuperación. Esta modalidad debe declararse al Cliente antes de contratar.

```mermaid
flowchart TD
    Repo["🔒 Repositorio GitHub privado\nCódigo de CatastraVE"]
    CI["✅ GitHub Actions\nTypecheck, tests, build, auditoría"]
    RenderA["Render nativo A\ncatastrave-agencia-a"]
    RenderB["Render nativo B\ncatastrave-agencia-b"]
    RenderN["Render nativo N\ncatastrave-agencia-n"]
    SupabaseA["Supabase proyecto A\nPostgreSQL + Storage"]
    SupabaseB["Supabase proyecto B\nPostgreSQL + Storage"]
    SupabaseN["Supabase proyecto N\nPostgreSQL + Storage"]

    Repo --> CI
    CI --> RenderA
    CI --> RenderB
    CI --> RenderN
    RenderA --> SupabaseA
    RenderB --> SupabaseB
    RenderN --> SupabaseN
```

Cada agencia tiene una base de datos y credenciales independientes. El repositorio contiene el código compartido de la plataforma, nunca datos de clientes ni secretos de sus instancias.

### Reglas no negociables

- `DEPLOYMENT_MODE=dedicated` en producción comercial.
- Un solo escritor por instancia; no escalar horizontalmente el servicio actual.
- `SUPABASE_SERVICE_ROLE_KEY` solo existe en el backend.
- Los proyectos de Supabase y servicios Render se crean en cuentas controladas por el Proveedor; no se comparte un proyecto de base de datos entre agencias.
- El backend Express es la frontera real de autorización.
- Las claves se almacenan en un gestor de secretos, no en Git, hojas de cálculo ni chat.
- Los cambios de schema deben ser compatibles hacia atrás con todas las instancias existentes.
- No se promete actualización simultánea: cada servicio se despliega de forma independiente después de que CI aprueba el commit.

---

## 2. Decisión de planes y costos

Los precios siguientes son valores de referencia consultados en diciembre de 2026. Verificarlos en las páginas oficiales y en los paneles de cada proveedor antes de cotizar. Son estimaciones, no una tarifa fija ni una garantía de consumo.

### Render

| Concepto | Referencia actual |
|---|---:|
| Compute web `0.5c-512mb` | USD 7/mes por servicio |
| Workspace Hobby | USD 0/mes, hasta 25 servicios |
| Workspace Pro | USD 25/mes, servicios ilimitados |
| Disco persistente | USD 0,25/GB/mes |

El baseline por agencia incluye un Web Service y un disco persistente de 1 GB: **USD 7,25/mes** en Render. El costo no incluye dominios ni excedentes de uso. Si el workspace pasa a Pro, añadir USD 25/mes al costo común del servicio; con Hobby, el máximo de 25 servicios cuenta todos los recursos de ese workspace, no solo CatastraVE.

### Supabase

| Plan | Proyectos y respaldo |
|---|---|
| Free | máximo 2 proyectos activos por organización; puede pausarse por inactividad y no incluye los backups diarios gestionados de Pro |
| Pro | desde USD 25/mes e incluye USD 10/mes de crédito de cómputo; bajo el supuesto de proyectos Micro, cada proyecto adicional ronda USD 10/mes; backups diarios de base de datos con retención de 7 días |

Para `N` agencias en una organización Supabase Pro, suponiendo un proyecto Micro por agencia y que el crédito incluido cubre el primer proyecto:

```text
Supabase Pro estimado = 25 + 10 × max(0, N - 1) USD/mes
```

No es correcto afirmar que toda agencia adicional cuesta solo USD 7, ni asumir que el nivel Micro bastará para cualquier carga. El costo debe recalcularse si se requiere más cómputo, almacenamiento, transferencia u otros servicios.

```text
Render Hobby estimado = 7,25 × N USD/mes (hasta 25 servicios en el workspace)
Supabase Pro estimado = 25 + 10 × max(0, N - 1) USD/mes
Infraestructura total = Render + Supabase + dominios + excedentes
                       + soporte + impuestos + otros servicios
```

### Escenarios estimados con workspace Hobby

| Agencias | Render | Supabase Pro | Infraestructura total | Ingreso a USD 49/licencia | Saldo bruto si USD 49 incluye todo |
|---:|---:|---:|---:|---:|---:|
| 1 | USD 7,25 | USD 25,00 | USD 32,25 | USD 49,00 | USD 16,75 |
| 2 | USD 14,50 | USD 35,00 | USD 49,50 | USD 98,00 | USD 48,50 |
| 5 | USD 36,25 | USD 65,00 | USD 101,25 | USD 245,00 | USD 143,75 |
| 10 | USD 72,50 | USD 115,00 | USD 187,50 | USD 490,00 | USD 302,50 |

Saldo bruto antes de soporte, impuestos, dominios, excesos, costos de cobro y horas operativas. Si USD 49 incluye infraestructura, el saldo para una sola agencia es USD 16,75; no equivale a utilidad neta y puede ser insuficiente para soporte. Si se usa Render Pro, agregar USD 25/mes al total. La tarifa comercial debe separar licencia y cargo de infraestructura gestionada, o fijar un precio empaquetado con límites y revisión de costos claramente acordados. No trasladar cargos de terceros sin cotización y aceptación previa del Cliente.

**Recomendación para el modelo elegido:** el Proveedor conserva las cuentas y cotiza la infraestructura como partida separada de la licencia de USD 49. Supabase Free puede usarse únicamente en un piloto que acepte pausas y límites; no usarlo como promesa de disponibilidad continua.

---

## 3. Preparación del alta

### Requisitos del proveedor

- acceso al repositorio GitHub privado;
- cuentas de organización del Proveedor para Render y Supabase, protegidas con MFA;
- acceso operativo con privilegios mínimos para cada persona del equipo;
- gestor de contraseñas con una entrada por agencia;
- acceso al panel DNS o disponibilidad del cliente para sesionar la configuración;
- disponibilidad para capacitación y validación.

### Insumos del cliente

- logo en PNG, JPG o WebP;
- colores primario y de acento;
- textos de portada, pie de página y nota institucional;
- WhatsApp, correo, Instagram, sitio web y dirección;
- dominio o autorización para configurar el dominio deseado;
- correo del Broker que administrará la instancia;
- autorización y acuerdo de tratamiento que informen que Render y Supabase son operados por el Proveedor y que este conserva acceso administrativo.

No solicitar ni almacenar la contraseña del propietario de la agencia en el repositorio.

---

## 4. Crear el proyecto Supabase

### 4.1 Crear el proyecto

1. Abrir **Supabase → New project**.
2. Nombre: `catastrave-<slug-cliente>`.
3. Guardar la contraseña de PostgreSQL en el gestor de secretos.
4. Elegir la región disponible más cercana al cliente.
5. Esperar el aprovisionamiento.

### 4.2 Aplicar el schema

1. Abrir en GitHub el archivo privado `supabase/schema.sql`.
2. Copiar su contenido completo.
3. En Supabase, abrir **SQL Editor → New query**.
4. Pegar y ejecutar el schema.
5. Confirmar que termina sin errores.

El schema crea las tablas, índices, permisos, Row Level Security y los buckets:

| Bucket | Acceso | Contenido |
|---|---|---|
| `property-media` | público | imágenes del catálogo |
| `property-vault` | privado | documentos legales/recaudos |

Verificar en **Storage** que ambos buckets existen y que `property-vault` sigue privado.

### 4.3 Obtener credenciales

En **Project Settings → API**:

1. copiar `Project URL` como `SUPABASE_URL`;
2. copiar la llave `service_role` como `SUPABASE_SERVICE_ROLE_KEY`;
3. guardar ambas en el gestor de secretos;
4. no compartir la llave `service_role` con el cliente ni usarla en el frontend.

> La llave `service_role` salta RLS. Todo acceso de negocio debe pasar por Express, que aplica tenant, propietario y rol.

---

## 5. Crear el Web Service nativo en Render

### Opción A — Blueprint base

`render.yaml` es una plantilla reproducible del servicio:

- runtime nativo de JavaScript/TypeScript;
- Bun 1.4.4;
- build con instalación congelada;
- deploy después de CI;
- health check `/api/health`;
- disco persistente en `/opt/render/project/src/.data`.

Al crear una segunda agencia en el mismo workspace de Render:

1. generar una copia específica del Blueprint:

   ```bash
   bun run render:client -- --slug <slug-cliente>
   ```

   El comando crea `deployments/<slug-cliente>/render.yaml` y cambia automáticamente `services[0].name` a `catastrave-<slug-cliente>` y `disk.name` a `catastrave-<slug-cliente>-data`;
2. revisar el archivo generado: no debe contener secretos ni modificar los comandos, versiones, health check o variables no secretas;
3. confirmar que los nombres son únicos dentro del workspace;
4. crear **New → Blueprint**, seleccionar ese archivo como Blueprint Path e introducir los secretos;
5. verificar en la vista previa que el plan crea recursos nuevos y no modifica otra agencia;
6. conservar el ID del Blueprint y su ruta en el gestor operativo.

Los archivos por agencia pueden versionarse porque no contienen secretos, pero deben revisarse antes de agregarlos al repositorio. No crear otro Blueprint con el nombre original sin cambiarlo: Render puede interpretarlo como una instrucción para modificar el servicio existente. Si el servicio se crea manualmente, seguir la opción B con nombres únicos.

### Opción B — Panel de Render

1. **New + → Web Service**.
2. Conectar el repositorio GitHub privado.
3. Configurar:
   - nombre: `catastrave-<slug-cliente>`;
   - rama: `main` o la rama de producción acordada;
   - runtime: JavaScript/TypeScript nativo;
   - `BUN_VERSION=1.4.4`;
   - build command: `bun install --frozen-lockfile && bun run build`;
   - start command: `bun server.ts`;
   - plan: `0.5c-512mb`;
   - región: Oregon o la más cercana disponible;
   - health check path: `/api/health`;
   - auto-deploy: **After CI Checks Pass**.
4. Crear el disco persistente obligatorio del baseline:
   - mount path: `/opt/render/project/src/.data`;
   - tamaño inicial: 1 GB.
5. Configurar los secretos de la tabla siguiente.
6. Crear el servicio y esperar el deploy.

El uso de disco persistente implica una breve ventana de reinicio en cada deploy. Sin disco, el sistema local es efímero y no debe utilizarse como respaldo durable.

### Migrar un servicio existente que todavía usa Docker

No eliminar el servicio anterior hasta completar la migración y conservar un rollback:

1. crear y verificar un backup completo;
2. registrar el commit desplegado, variables y configuración del servicio anterior;
3. crear el Web Service nativo nuevo con nombres únicos, disco en `/opt/render/project/src/.data` y secretos nuevos;
4. apuntar temporalmente el dominio de prueba al servicio nuevo;
5. ejecutar `/api/health`, `/api/ready`, login, catálogo, captura, bóveda y PDF;
6. comparar conteos de Supabase y ejecutar un restore drill aislado;
7. cambiar el DNS al servicio nuevo y monitorear;
8. mantener el servicio anterior y sus backups durante el período de retención pactado;
9. eliminar el servicio y disco antiguos solo después de confirmar que no hay escrituras pendientes ni tráfico residual.

Si se conserva el mismo servicio de Render, cambiar el runtime y los comandos desde **Settings → Build** siguiendo la documentación de Render. No mover ni reutilizar a ciegas un disco montado en `/app/.data`: primero se debe respaldar y verificar cómo se conserva o transfiere ese filesystem.

---

## 6. Variables de entorno de Render

| Variable | Valor | Obligatoria | Notas |
|---|---|---:|---|
| `NODE_ENV` | `production` | sí | activa headers y cookie de producción |
| `PORT` | `10000` | sí en Render | puerto público nativo |
| `BUN_VERSION` | `1.4.4` | sí | versión reproducible |
| `DEPLOYMENT_MODE` | `dedicated` | sí | una agencia por servicio |
| `SESSION_SECRET` | 64+ caracteres aleatorios | sí | Blueprint: `generateValue`; rotar invalida sesiones |
| `BROKER_ADMIN_PASSCODE` | secreto fuerte y único, mínimo 16 caracteres | sí | credencial raíz de bootstrap/recuperación |
| `TRUST_PROXY_HOPS` | `1` | sí | corresponde al proxy de Render |
| `SUPABASE_URL` | URL del proyecto | sí | exclusiva de la agencia |
| `SUPABASE_SERVICE_ROLE_KEY` | llave service role | sí | solo backend |
| `SUPABASE_STORAGE_BUCKET` | `property-media` | sí | bucket público |
| `SUPABASE_VAULT_BUCKET` | `property-vault` | sí | bucket privado |
| `BACKUP_DIR` | `/opt/render/project/src/.data/backups` | sí | directorio persistente dentro del disco |
| `BACKUP_ENCRYPTION_KEY` | clave 32 bytes en hexadecimal o base64 | sí | cifrado AES-256-GCM de backups |
| `ALLOW_RESTORE` | `false` | sí | habilitar solo durante una restauración |

Generar secretos localmente sin imprimirlos:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

El valor generado se pega directamente en Render y en el gestor de secretos. No pegarlo en Slack, correo, issues ni commits.

### Política de `BROKER_ADMIN_PASSCODE`

- es una credencial de recuperación con acceso Broker;
- no entregarla al equipo del cliente;
- guardarla en el gestor de secretos del proveedor;
- rotarla después del bootstrap y cuando un operador abandona la organización;
- usarla únicamente para recuperar la cuenta Broker principal de esa instancia;
- cada uso de la clave maestra obliga a definir una contraseña personal y revoca las sesiones anteriores del Broker.

---

## 7. Activación inicial

1. Abrir la URL temporal de Render.
2. Entrar en **Iniciar sesión**.
3. Escribir el correo del Broker.
4. En contraseña, usar inicialmente `BROKER_ADMIN_PASSCODE`.
5. El sistema crea la cuenta Broker principal y exige cambiar esa contraseña temporal.
6. Definir una contraseña personal fuerte, distinta de la clave maestra.
7. Confirmar que el panel completo queda accesible.
8. Rotar `BROKER_ADMIN_PASSCODE` en Render y actualizar el gestor de secretos.

El alta de una nueva agencia dentro de la misma instancia permanece deshabilitada en modo `dedicated`.

---

## 8. Cargar la marca blanca

En **Panel Administrativo → Marca Blanca**:

1. cargar el logo PNG/JPG/WebP — SVG se rechaza; la interfaz lo redimensiona a 512 px y el backend admite hasta aproximadamente 5 MB codificados;
2. definir color primario y de acento en formato `#RRGGBB`;
3. cargar nombre, titular, subtítulo y nota institucional — el RIF puede incluirse en la nota institucional;
4. configurar WhatsApp, correo, Instagram, sitio web y dirección;
5. definir la tasa Bs/USD;
6. guardar y verificar la vista pública y una ficha PDF.

No afirmar que la marca blanca cambia el titular legal, la propiedad intelectual ni las obligaciones tributarias de la agencia.

---

## 9. Dominio y HTTPS

1. En Render, abrir **Settings → Custom Domains → Add Custom Domain**.
2. Añadir `app.cliente.com` o el dominio solicitado.
3. Copiar el destino CNAME mostrado por Render.
4. Crear en DNS:
   - tipo `CNAME`;
   - host `app`;
   - destino `catastrave-<slug-cliente>.onrender.com`;
   - TTL automático o 3600.
5. Para un dominio raíz, seguir la indicación de Render/registrador; puede requerir ALIAS/ANAME en lugar de CNAME.
6. Esperar la verificación y el certificado TLS.
7. Confirmar que las cookies `Secure; SameSite=None; Partitioned` funcionan en el dominio final.

El dominio temporal `onrender.com` sirve para validación; la entrega comercial debe indicar el dominio final verificado.

---

## 10. Validación funcional obligatoria

### Público

- [ ] el catálogo inicial está vacío o solo contiene demo identificadas;
- [ ] búsqueda, filtros y calculadora Bs/USD funcionan;
- [ ] el logo y los colores corresponden a la agencia;
- [ ] la ficha PDF incluye la identidad de la agencia;
- [ ] la ficha PDF no muestra propietario, teléfono, comisión ni notas internas;
- [ ] los documentos privados no son accesibles por URL pública.

### Broker y Asesor

- [ ] el Broker puede cambiar su contraseña temporal;
- [ ] puede crear, suspender y reactivar asesores;
- [ ] el Asesor captura una propiedad con datos públicos y privados;
- [ ] el Asesor no puede publicar directamente una captación pendiente ni otorgar el sello;
- [ ] el Broker audita, publica o pausa;
- [ ] el sello Documentos Verificados se rechaza sin auditoría aprobada y documento privado;
- [ ] un documento de bóveda no aparece en respuestas públicas;
- [ ] el equipo solo ve los recursos permitidos por tenant, propietario y rol.

### Infraestructura

- [ ] `/api/health` responde HTTP 200;
- [ ] `/api/ready` responde HTTP 200 con Supabase sincronizado;
- [ ] `/api/ready` responde HTTP 503 en una prueba controlada de degradación;
- [ ] existe un backup ZIP verificable;
- [ ] el ZIP se restauró en un entorno aislado;
- [ ] los conteos y una muestra de archivos coinciden después del restore;
- [ ] el backup original está cifrado fuera de Render y Supabase.

---

## 11. Actualización centralizada

1. Trabajar en una rama de cambio.
2. Abrir Pull Request hacia la rama de producción.
3. Esperar GitHub Actions:
   - instalación congelada;
   - typecheck estricto;
   - pruebas y cobertura;
   - build;
   - auditoría de dependencias;
   - escaneo de secretos;
   - Playwright.
4. Revisar el resultado y aprobar el merge.
5. Render despliega cada servicio después de que CI aprueba.
6. Validar primero la instancia canary.
7. Verificar el estado de todos los servicios y ejecutar `/api/health` y `/api/ready`.

### Advertencias

- Con `After CI Checks Pass`, Render no despliega si no detecta checks para el commit o si alguno falla. Antes del primer rollout, confirmar en Render que la integración de GitHub muestra el check de GitHub Actions.
- El despliegue no es atómico ni simultáneo: cada servicio puede tardar o fallar de forma independiente.
- Si un deploy falla, Render conserva la versión anterior cuando es posible; no se mezclan versiones de frontend y backend dentro de una misma instancia.
- Antes de modificar el schema, preparar una migración idempotente y compatible hacia atrás.
- No ejecutar migraciones destructivas automáticamente en todas las agencias desde el build.

---

## 12. Backups y recuperación

Runbook integral: [Backup y restore](BACKUP-RESTORE.md).

### Responsabilidad por tipo de dato

| Dato | Copia principal | Copia externa |
|---|---|---|
| PostgreSQL | Supabase | export de aplicación y/o dump del proyecto |
| imágenes públicas | bucket `property-media` | ZIP generado manualmente, si se ejecuta y resguarda |
| documentos privados | bucket `property-vault` | ZIP generado manualmente, si se ejecuta y resguarda |
| mirror local | disco Render `.data` | no sustituye el backup externo |

Supabase Free no debe tratarse como respaldo gestionado de producción: el proyecto puede pausarse y el plan Free no incluye los backups diarios gestionados de Pro. Supabase Pro ofrece backups diarios de la base de datos con retención de 7 días; estos no sustituyen una copia de objetos de Storage, incluyendo imágenes y bóveda.

El ZIP generado por CatastraVE puede contener datos, media, bóveda y un manifest con hashes de integridad. El archivo se cifra con AES-256-GCM cuando `BACKUP_ENCRYPTION_KEY` está configurada. En producción, `BACKUP_DIR` y `BACKUP_ENCRYPTION_KEY` son obligatorias.

Crear un backup manual:

```bash
bun run backup:create -- --source supabase --output backups/<slug>-<fecha>.zip
```

El backup incluye información sensible, como hashes de contraseñas y documentos privados. El script cifra el ZIP y verifica hashes al restaurar, pero no automatiza una copia externa. Trasladar el archivo cifrado a un destino con acceso restringido, registrar su retención y comprobar su integridad.

La restauración exige `--confirm` y, en producción, `ALLOW_RESTORE=true`. El flujo actual sincroniza los registros del archivo con el destino; no se debe tratar como sustitución completa y atómica de la base existente ni como garantía de rollback. Probar primero en un proyecto Supabase aislado y comparar conteos, archivos y hashes. No restaurar directamente sobre producción sin una ventana aprobada y una copia previa.

La exportación JSON del panel Broker es distinta al ZIP técnico: contiene un snapshot de registros, pero no los archivos binarios de la bóveda o las imágenes.

**Estado operativo:** el CLI cifra y verifica backups, y Render puede persistirlos dentro de `/.data`. Falta automatizar una copia externa y un restore drill recurrente para cada agencia. No prometer frecuencia automática, RPO o RTO hasta implementar esos procesos y medirlos.

---

## 13. Suspensión y terminación

- Aviso de falta de pago antes de suspender.
- Suspensión técnica después de 7 días de mora, si el contrato así lo define.
- Período contractual de exportación de 30 días desde la terminación.
- Coordinar la entrega del snapshot JSON y, si el contrato lo contempla, del ZIP completo; no confundir ambos archivos.
- Registrar responsable, fecha, evidencia y persona que recibe la exportación; no eliminar antes del plazo contractual salvo obligación legal o instrucción escrita válida.
- Eliminar también secretos, claves de despliegue y backups temporales; conservar únicamente los registros que una obligación legal o contable exija guardar.

Esta sección debe coincidir con el contrato firmado y con la política de privacidad aplicable.

---

## 14. Checklist de alta

- [ ] alcance y plan de infraestructura acordados por escrito;
- [ ] costo total mensual cotizado con precios vigentes;
- [ ] pago de implementación recibido;
- [ ] proyecto Supabase creado;
- [ ] `supabase/schema.sql` ejecutado sin errores;
- [ ] buckets verificados;
- [ ] credenciales guardadas en el gestor de secretos;
- [ ] Render nativo creado con nombres únicos;
- [ ] disco persistente montado en la ruta correcta;
- [ ] variables de entorno configuradas;
- [ ] CI configurada para desplegar después de checks aprobados;
- [ ] `/api/health` y `/api/ready` verificados;
- [ ] dominio configurado y TLS activo;
- [ ] Broker creado y contraseña personal cambiada;
- [ ] clave maestra rotada y guardada;
- [ ] marca blanca cargada;
- [ ] tasa Bs/USD configurada;
- [ ] pruebas públicas y privadas completadas;
- [ ] PDF sin PII verificado;
- [ ] backup creado y restaurado en aislamiento;
- [ ] credenciales y procedimiento de recuperación registrados;
- [ ] capacitación agendada;
- [ ] contrato, privacidad y responsable de tratamiento revisados;
- [ ] entrada de monitoreo, renovación y soporte creada.

---

## 15. Puerta para aceptar nuevos clientes

CatastraVE puede venderse como **piloto controlado** cuando:

- el flujo local funciona;
- CI, tests, build y auditoría están verdes;
- se realizó al menos un alta completa en un proyecto Supabase nuevo;
- el restore fue probado en aislamiento;
- la clave de GitHub expuesta fue revocada;
- el costo actualizado fue aceptado comercialmente.

Para ofrecer un servicio de producción con disponibilidad continua se requiere además:

- Supabase Pro en clientes que no acepten pausa por inactividad;
- proceso de backup completo cifrado, externo y con periodicidad definida;
- restore drill satisfactorio en entorno aislado, incluida la recuperación de media y bóveda;
- monitoreo de `/api/ready` y alertas;
- contrato de soporte con horarios y exclusiones;
- revisión legal de términos, privacidad y uso de la palabra “verificado”;
- procedimiento probado de suspensión, exportación y eliminación;
- límites de uso y precio de infraestructura aceptados por escrito.

---

## 16. Referencias oficiales

- [Render: runtimes nativos](https://render.com/docs/native-runtimes)
- [Render: versión de Bun](https://render.com/docs/bun-version)
- [Render: deploys y auto-deploy](https://render.com/docs/deploys)
- [Render: health checks](https://render.com/docs/health-checks)
- [Render: persistent disks](https://render.com/docs/disks)
- [Render: precios](https://render.com/pricing)
- [Supabase: precios y límites](https://supabase.com/pricing)
- [Supabase: backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase: pausa de proyectos Free](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Supabase: creación de buckets](https://supabase.com/docs/guides/storage/buckets/creating-buckets)
