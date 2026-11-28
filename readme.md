# CatastraVE + Solvens IA — Plataforma Inmobiliaria Marca Blanca Llave en Mano

**CatastraVE** es una plataforma inmobiliaria diseñada específicamente para resolver el principal cuello de botella del mercado venezolano: la desconfianza previa a la visita y el desorden operativo entre Facebook Marketplace, portales de franquicia y WhatsApp.

Su arquitectura está enfocada en una única oferta de alto valor: **Plan Marca Blanca Llave en Mano**, permitiendo entregar a cada inmobiliaria, franquicia o promotor su propio portal con logo, paleta de colores, textos, contacto corporativo, fichas PDF personalizadas y cartera aislada desde el primer día.

---

## 1. Significado de la Marca

- **CatastraVE** *(Catastro + Venezuela)*: Une el rigor del **catastro** (titularidad limpia, ficha catastral vigente, solvencias municipales y libertad de gravámenes) con infraestructura pensada para la realidad operativa de **Venezuela** (planta eléctrica 100%, pozo de agua, fibra óptica, vigilancia 24/7 y cálculo en Bs/USD).
- **Solvens IA** *(del latín solvens: solvente, resolutivo)*: Copiloto inteligente integrado que redacta descripciones comerciales, responde objeciones reales por WhatsApp, genera kits 3-en-1 para redes sociales, pre-audita captaciones de 0 a 100 para el Broker y responde consultas gerenciales sobre toda la cartera.

---

## 2. Estado Actual del Proyecto

### Implementado y operativo hoy
- **Vitrina Limpia por Defecto + Herramienta de Demostración para Clientes**:
  - Cada entorno y cada nueva agencia inicia con **0 inmuebles de prueba** visibles para evitar mostrar datos ficticios en producción.
  - Desde el **Panel Broker**, el administrador dispone de botones bajo demanda para **Cargar 6 inmuebles demo venezolanos** durante presentaciones comerciales a clientes y **Vaciar demo** al finalizar, sin afectar captaciones reales publicadas.
- **Estudio Marca Blanca Llave en Mano (Web + PDF en vivo)**:
  - Personalización completa desde el Panel Broker: carga de **logo** propio (PNG con transparencia, JPG, WebP o URL), **color primario y color de acento** (con 5 paletas ejecutivas listas y contraste automático WCAG AA), **nombre de agencia**, **titular**, **descripción hero**, **nota institucional del pie de página**, **WhatsApp comercial**, **correo corporativo**, **sitio web**, **Instagram** y **dirección / RIF**.
  - Las **Fichas PDF compartibles** heredan automáticamente el logo, los colores corporativos, los canales de contacto y el pie de página de la agencia (protegiendo siempre los datos privados del propietario y comisiones).
- **Catálogo Público Verificado**: Búsqueda por zona/código, filtros por ciudad (*Caracas, Valencia, Maracaibo, Lechería, Puerto Cabello*), operación (*Venta / Alquiler*), rango en USD y servicios garantizados.
- **Calculadora Bs/USD**: Desglose interactivo de reserva/gastos legales dentro de cada ficha.
- **Control Multiplataforma de Captaciones**: Seguimiento de enlaces, fecha de última renovación y conteo de consultas en **Facebook Marketplace**, **Portal de Franquicia**, **Instagram**, **MercadoLibre** y **Estados de WhatsApp**, más copiado rápido con formato listo para Facebook Marketplace.
- **Solvens IA (Copiloto Operativo)**:
  - Redactor de descripciones al publicar un inmueble.
  - Respondedor de objeciones de WhatsApp basado estrictamente en servicios verificados y tasa Bs/USD.
  - Evaluador + Kit Comercial 3-en-1 (argumento de precio/exclusividad, copy para Marketplace y guion de 20s).
  - Pre-auditoría automática para el Broker (puntaje 0–100, hallazgos y dictamen sugerido).
  - Consultor Gerencial de cartera en lenguaje natural.
- **Autogestión de Contraseñas y Recuperación Segura**: Cambio obligatorio de la contraseña temporal en el primer ingreso del asesor, actualización voluntaria desde el panel y recuperación con código temporal de un solo uso (30 min) emitido por el Broker.
- **Separación por Cliente (Multi-Oficina / Multi-Tenant)** y **Camino Preparado para Supabase**:
  - Cada agencia opera con su propia marca, equipo y cartera aislados (`?oficina=slug-de-agencia`).
  - Capa de repositorio desacoplada (`DataRepository`), esquema SQL completo para PostgreSQL/Supabase (`supabase/schema.sql` con índices y RLS) y botón **Exportar respaldo JSON** en el Panel Broker.

---

## 3. Roadmap de Lanzamiento (Bloques A, B y C)

> **Estado actual de trabajo:** **Bloque A funcional completado (`A1`–`A5` + dominio `A6`), `B1` (bóveda privada) operativo y adaptador Supabase Paso 1 conectado en el código (`server/supabase.ts`, Storage público y bóveda privada).** Queda ejecutar el SQL en tu cuenta de Supabase (Paso 2), conectar hosting + llaves (Paso 3) y probar dominio propio (Paso 4), además de retomar cuando quieras el complemento **Offline-first para asesores** o avanzar con `B2`/`B3` del Bloque B.

### Bloque A — Indispensable antes de cobrar el primer cliente (Fase 1)
- [x] ~~**A1. Galería multi-foto por inmueble (hasta 12 fotos)**~~: Carrusel interactivo en ficha pública, gestor de hasta 12 fotos con compresión múltiple, portada configurable y conteo en tarjetas.
- [x] ~~**A2. Edición completa de inmuebles publicados**~~: Botón **Editar** y modal completo (`PropertyEditModal`) para actualizar precio USD, título, descripción, galería, servicios, ciudad/tipo y datos del propietario sin borrar la captación.
- [x] ~~**A3. Catálogo abierto de ubicaciones y tipos de inmueble**~~: 18 ciudades de Venezuela + entrada libre (*"Otra ciudad..."*) y 10 tipos de inmueble incluyendo *Oficina, Local Comercial, Galpón Industrial, Terreno / Parcela, Anexo / Estudio y Edificio*.
- [x] ~~**A4. Tasa Bs/USD editable por la agencia**~~: El Broker configura la tasa del día y etiqueta (p. ej. *Tasa BCV del día*) desde el Panel Admin y Estudio Marca Blanca, sincronizada en tiempo real con calculadora pública, fichas PDF y Solvens IA.
- [x] ~~**A5. Sesión persistente segura (sin cierre al recargar `F5`)**~~: Cookie `HttpOnly; Secure; SameSite=None; Partitioned`, protección CSRF y restauración automática vía `/api/auth/me` para uso fluido en móviles.
- [ ] **A6. Arquitectura Backend y Dominio Propio *(Paso 1 completado — listo para conectar cuenta Supabase + Hosting)***:
  - [x] ~~Resolución automática por dominio propio (`customDomain`) o subdominio limpio sin mostrar `?oficina=...` + campo editable en Estudio Marca Blanca.~~
  - [x] ~~Adaptador dual **PostgreSQL + Supabase Storage** (`server/supabase.ts`, `supabase/schema.sql` v3, buckets `property-media` público y `property-vault` privado con respaldo local automático).~~
  - [ ] Ejecutar `supabase/schema.sql` en tu proyecto Supabase (Paso 2), conectar hosting gratuito con las llaves del cliente (Paso 3) y validar dominio propio en vivo (Paso 4).

### Bloque B — Retención y valor mensual ($49/mes)
- [x] ~~**B1. Bóveda privada de recaudos (PDF / fotos)**~~: Subida privada de ficha catastral, solvencias, documento de propiedad y cédula/RIF con visor interno seguro y control de acceso exclusivo para asesor captador y Broker antes de otorgar el sello *Documentos Verificados*.
- [ ] **B2. Alertas automáticas de renovación (ciclo 7 días) y vencimiento de exclusivas**: Indicadores visuales en captaciones de Facebook Marketplace y contratos próximos a vencer.
- [ ] **B3. Marca de agua automática con logo de la agencia**: Protección opcional sobre fotografías públicas para evitar robo de captaciones.
- [ ] **B4. Registro de leads e interés por inmueble**: Conteo de clics a WhatsApp, descargas de PDF y mini-formulario opcional de solicitud de visita.

### Bloque C — Escala y diferenciadores avanzados
- [ ] **C1. Red compartida opcional (MLS privado entre agencias aliadas)**: Publicación cruzada 50/50 entre clientes Marca Blanca que activen colaboración.
- [ ] **C2. Calculadora de honorarios y puntas (Captador / Cerrador / Oficina)** al cerrar operaciones.
- [ ] **C3. Generador visual 9:16 para Estados de WhatsApp / Instagram Stories** con foto, precio USD, servicios y branding de la agencia.

---

## 4. Modelo Comercial Único: Marca Blanca Llave en Mano

La plataforma se comercializa bajo un único esquema profesional llave en mano:

| Plan | Público Objetivo | Inversión | Qué incluye y cómo se entrega |
| :--- | :--- | :--- | :--- |
| **Marca Blanca Llave en Mano** | Inmobiliarias, oficinas, franquicias regionales y brókeres con marca propia | **$290 USD inicio + $49/mes** | Portal con logo, paleta de colores propia, textos, datos de contacto, fichas PDF corporativas, Solvens IA comercial y gerencial, panel Broker + asesores ilimitados en su espacio y modo demostración bajo demanda. |

**Reparto de Infraestructura — Modelo BYO ($0 costo fijo para ti):**
No necesitas capital propio para pagar dominios, servidores ni bases de datos por adelantado; cada cliente opera sobre su propia cuenta:

| Componente | Quién lo cubre / propietario | Costo inicial estimado | Rol dentro de la entrega |
| :--- | :--- | :--- | :--- |
| **Dominio propio (`.com`)** | **El cliente** (a nombre de la inmobiliaria) | ~$10–$12/año *(o **$0** usando subdominio gratuito del hosting)* | Permite entrar por `www.suinmobiliaria.com` sin `?oficina=`. Si la agencia ya tiene web, basta crear un subdominio gratis tipo `catalogo.suagencia.com`. |
| **Supabase (Base de datos + Storage)** | **Cuenta del cliente** (plan gratuito inicial) | **$0/mes** *(Free Tier: 500 MB DB + 1 GB archivos)* | Guarda propiedades, usuarios, fotos y recaudos privados de forma permanente; si la agencia escala por encima del límite gratis, el cliente paga la ampliación en su propia cuenta. |
| **Hosting del servidor** | **Cuenta del cliente** (plan gratuito o VPS propio) | **$0/mes** *(capa gratuita)* | Mantiene la aplicación y la IA disponibles 24/7. Al vivir los datos y fotos en Supabase, un reinicio del servidor gratuito nunca borra información. |
| **Implementación y Licenciamiento** | **Tú (Proveedor Marca Blanca)** | **Cobras $290 inicio + $49/mes** | Cobras por el software listo para producir, la instalación en su entorno, configuración de marca y PDF, capacitación del equipo, actualizaciones y soporte mensual. |

**Cobranza recomendada en Venezuela:**
Los botones de contratación dentro de la plataforma redirigen al WhatsApp comercial configurado por la agencia o proveedor para validar pagos locales vía **Zelle, Pago Móvil o Binance Pay**.

---

## 5. Mapa Administrativo y Flujo Operativo

```text
                    +-------------------------------------------+
                    |        URL PÚBLICA POR AGENCIA            |
                    |      https://tu-app/?oficina=<slug>       |
                    +---------------------+---------------------+
                                          |
          +-------------------------------+-------------------------------+
          v                                                               v
+--------------------+                                        +-----------------------+
|  CATÁLOGO PÚBLICO  |                                        |  ACCESO PROTEGIDO     |
|  (Comprador / MLS) |                                        |  (AuthGate)           |
+--------------------+                                        +-----------+-----------+
| • Branding propio  |                                                    |
| • Filtros técnicos |                     +------------------------------+--------------------+
| • Calc. Bs/USD     |                     |                              |                    |
| • Ficha PDF marca  |                     v                              v                    v
|   (Sin PII dueño)  |         +-----------------------+      +-----------------------+  +------------+
+--------------------+         |    ASESOR (asesor)    |      |    BROKER (broker)    |  | NUEVA      |
                               +-----------------------+      +-----------------------+  | AGENCIA    |
                                                                                         | Marca      |
                                                                                         | Blanca     |
                                                                                         +------------+
```

### Mapa detallado por rol

#### A. Visitante / Comprador / Colega MLS (Sin sesión)
- Visualiza únicamente inmuebles en estado `publicada` pertenecientes a la agencia indicada en `?oficina=`.
- Filtra por ciudad, operación, precio y servicios esenciales, simula montos en bolívares y descarga la **Ficha PDF corporativa** con el logo, colores y contacto de la agencia (sin exponer nombre/teléfono del propietario, comisiones ni observaciones internas).

#### B. Asesor Inmobiliario (`role: asesor`)
1. **Publicar Propiedad**: Carga datos del inmueble, foto optimizada, servicios, documentación base, exclusividad, comisión y datos confidenciales del propietario con ayuda de **Solvens IA**.
2. **Control de Captaciones (`Panel Admin > Control de Captaciones`)**: Gestiona únicamente sus propias captaciones, enlaces por canal, renovaciones, consultas y descarga Ficha PDF (con su WhatsApp o en modo blanco MLS).
3. **Solvens IA (`Panel Admin > Solvens IA`)**: Respondedor de objeciones por WhatsApp y Evaluador + Kit Comercial 3-en-1.

#### C. Broker Administrador (`role: broker`)
Tiene control total **estrictamente dentro de su agencia (`tenantId`)**:
1. **Auditoría, Moderación y Herramienta Demo (`Control de Captaciones`)**:
   - Carga o limpia propiedades de demostración (`isDemo`) en 1 clic durante presentaciones a clientes sin alterar captaciones reales.
   - Ejecuta **Pre-auditar con Solvens IA** (0–100), aprueba o devuelve con observaciones, otorga el sello *Documentos Verificados* y reasigna captaciones.
2. **Solvens IA Gerencial (`Panel Admin > Solvens IA`)**: Consultas en lenguaje natural sobre toda la cartera de la agencia.
3. **Equipo de Asesores (`Panel Admin > Asesores Inmobiliarios`)**: Crea cuentas, emite códigos temporales de recuperación y suspende/reactiva accesos.
4. **Estudio Marca Blanca y Migración (`Panel Admin > Estudio Marca Blanca`)**:
   - Personaliza en vivo logo, color primario y acento, textos de portada, pie de página, WhatsApp, correo, sitio web, Instagram y dirección/RIF, reflejados de inmediato en la web y en las fichas PDF.
   - Copia el enlace público de su agencia (`?oficina=<slug>`) y descarga el **Respaldo JSON portable** (sin contraseñas) para migrar a Supabase.

---

## 6. Seguridad, Aislamiento y Camino a Supabase

- **Aislamiento Multi-Tenant en el servidor**: Todo usuario, propiedad, marca y consulta de IA está vinculado a su `tenantId` verificado en la sesión.
- **Validación estricta de Marca Blanca**: Los colores hexadecimales (`#RRGGBB`), logotipos cargados (PNG/JPG/WebP sin SVG ni scripts) y URLs de contacto se validan y sanean en servidor y cliente.
- **Privacidad de captaciones**: Los datos del propietario (`propietarioNombre`, `propietarioTelefono`), `porcentajeComision` y `auditoriaBroker` se eliminan automáticamente antes de responder al catálogo público, generar PDFs o redactar respuestas de WhatsApp con IA.
- **Secretos protegidos**: Las llaves privadas (`GEMINI_API_KEY`, `BROKER_ADMIN_PASSCODE`, `SESSION_SECRET`) viven únicamente en el servidor mediante **Settings > Secrets**.
