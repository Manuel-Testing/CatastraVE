# Hoja de Ruta y Mejoras Recomendadas — Plataforma Inmobiliaria VE (CatastraVE)

Este documento recopila el estado actual de la aplicación y las mejoras recomendadas por fases para escalar la operación de agencias inmobiliarias en Venezuela bajo el esquema **Marca Blanca Llave en Mano**.

---

## Estado Actual Implementado

- **Vitrina Limpia por Defecto + Herramienta de Demostración para Clientes**:
  - El catálogo arranca vacío (`0` datos de prueba visibles) tanto en el entorno principal como al dar de alta nuevas agencias.
  - El Broker cuenta con una herramienta dedicada dentro de **Control de Captaciones** para **Cargar 6 inmuebles demo** durante presentaciones a clientes potenciales y **Vaciar demo** al terminar, sin tocar captaciones reales.
- **Estudio Marca Blanca Llave en Mano (Web + PDF)**:
  - Personalización en vivo de **logo** (subida PNG/JPG/WebP o URL), **color primario y acento** (5 paletas ejecutivas + selector `#RRGGBB` con contraste AA automático), **nombre comercial**, **titular**, **descripción**, **nota de pie de página**, **WhatsApp**, **correo**, **sitio web**, **Instagram** y **dirección/RIF**.
  - Modelo comercial único **Plan Marca Blanca Llave en Mano ($290 USD inicio + $49/mes)** integrado en el modal institucional y en el alta de nuevas agencias.
- **Catálogo Público Verificado**: Búsqueda por zona/código, filtros por operación (Venta / Alquiler), ciudad (Caracas, Valencia, Maracaibo, Lechería, Puerto Cabello), rango de precio en USD y **Servicios Garantizados** (Planta Eléctrica 100%, Pozo de Agua / Tanque, Fibra Óptica, Vigilancia 24/7).
- **Arquitectura Multi-Oficina (Separación por Cliente) y Camino a Supabase**:
  - Aislamiento por agencia/cliente (`tenantId` + enlace público compartible `?oficina=<slug>`).
  - Repositorio de datos desacoplado, esquema SQL completo para PostgreSQL/Supabase (`supabase/schema.sql` con RLS e índices) y exportación JSON portable de la cartera desde el Panel Broker.
- **Ficha Detallada del Inmueble y PDF Corporativo**: Desglose de auditoría legal, calculadora interactiva Bs/USD, WhatsApp prellenado y descarga instantánea de **Ficha PDF comercial** con el logo, colores y pie de página de la agencia (opción de ficha blanca MLS y libre de datos privados del propietario, comisiones o auditoría).
- **Solvens IA (Copiloto Inmobiliario Operativo)**:
  - Redactor de descripciones al publicar, respondedor de objeciones por WhatsApp, evaluador + Kit Comercial 3-en-1, pre-auditoría automática del Broker (0–100) y consultor gerencial de cartera.
- **Panel Administrativo con Roles y Autogestión de Contraseñas**:
  - Activación inicial segura del Broker, creación/suspensión de asesores, cambio obligatorio de contraseña temporal en el primer ingreso, cambio voluntario y códigos temporales de recuperación emitidos por el Broker.

---

## Mejoras Recomendadas (Roadmap)

### Fase 1 — Productividad Comercial y Facebook Marketplace (Alta Prioridad)
- [ ] **Alertas de renovación semanal (ciclo de 7 días)**: Indicador visual automático para avisar al asesor cuando un anuncio en Facebook Marketplace lleve más de 7 días sin renovarse o cuando una captación exclusiva esté próxima a vencer (30 / 60 / 90 días).
- [x] ~~**Generador multi-formato con IA (`Solvens IA`)**~~: *(Implementado)* Copiloto comercial integrado que genera el kit 3-en-1, responde objeciones de WhatsApp y ejecuta pre-auditoría automática para el Broker.
- [x] ~~**Ficha PDF compartible con branding de agencia**~~: *(Implementada)* Exportación de ficha técnica limpia en PDF A4 con logo, colores corporativos y contacto configurable de la inmobiliaria, más modo blanco MLS.

### Fase 2 — Auditoría del Broker, Bóveda Legal y CRM Ligero
- [ ] **Bóveda privada de expedientes en PDF**: Adjuntar archivos PDF privados (ficha catastral, solvencias municipales, cédula del propietario, documento protocolizado) visibles únicamente para el asesor captador y el Broker antes de otorgar el sello *Documentos Verificados*.
- [ ] **Registro de visitas y conversión por canal (Embudo CRM)**: Seguimiento simple de cada prospecto (*Consulta → Visita agendada → Oferta → Cierre*).
- [ ] **División de puntas y comisiones (Captador vs. Cerrador)**: Cálculo automático de honorarios en operaciones compartidas entre asesores o con oficinas aliadas.
- [ ] **Bitácora de auditoría (*Audit Log*)**: Historial inmutable con fecha, hora y usuario cada vez que se modifique un precio en USD, un enlace de publicación o el estado legal.

### Fase 3 — Experiencia del Comprador e Inquilino
- [ ] **Tasa BCV referencial automática**: Pre-cargar la tasa oficial del día en la calculadora Bs/USD manteniendo la edición manual para simulaciones.
- [ ] **Galería multi-foto por inmueble**: Carrusel de 6 a 12 fotografías con compresión automática y ordenamiento por ambientes.
- [ ] **Mapa interactivo por zona aproximada**: Visualización geográfica por urbanización sin exponer la dirección exacta.
- [ ] **Filtros técnicos avanzados**: Filtros por número mínimo de habitaciones, puestos de estacionamiento y rango de metros cuadrados.

### Fase 4 — Infraestructura, Seguridad y Escalabilidad Multi-Sede
- [ ] **Conexión en vivo a Supabase (PostgreSQL + Storage)**: Conectar `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` aplicando `supabase/schema.sql` en la cuenta definitiva de producción.
- [x] ~~**Autogestión de contraseña para asesores**~~: *(Implementado)* Cambio obligatorio en primer ingreso, actualización desde el panel y recuperación con código temporal emitido por el Broker.
- [ ] **Variables de entorno en producción**: Verificar que `GEMINI_API_KEY`, `BROKER_ADMIN_PASSCODE` y `SESSION_SECRET` estén configurados en **Settings > Secrets** antes de entregar cada instancia llave en mano.
