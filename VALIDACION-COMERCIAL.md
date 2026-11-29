# Validación Comercial — CatastraVE + Solvens IA

## La esencia del proyecto (en 1 párrafo)
**CatastraVE + Solvens IA** es una plataforma inmobiliaria **Marca Blanca Llave en Mano** diseñada para la realidad de Venezuela: le entrega a cada agencia su propio catálogo web y fichas PDF con su logo, colores y tasa Bs/USD, mientras organiza internamente a sus asesores con **bóveda privada de recaudos legales**, control de publicaciones en **Facebook Marketplace**, protección total del teléfono del propietario y un copiloto con inteligencia artificial (**Solvens IA**) que redacta anuncios, responde objeciones por WhatsApp y pre-audita cada captación antes de aprobarla.

---

## Plan Comercial Acordado (Versión Final)

### 1. Oferta Única y Precio Firme
* **Implementación Inicial Llave en Mano:** **`$290 USD` firmes** *(pago único de arranque, sin descuentos de precio fundador)*.  
  Incluye instancia aislada con logo, colores, textos, tasa Bs/USD del día, cuenta Broker, capacitación práctica del equipo y activación operativa en 48 horas.
* **Licencia Mensual (Uso, Soporte y Actualizaciones):** **`$49 USD / mes` firmes**.  
  Incluye asesores ilimitados dentro de la agencia, mantenimiento, parches de seguridad y actualizaciones continuas.
* **Cómo conseguir testimonios sin rebajar precio:** En lugar de descontar el arranque, se ofrece **acompañamiento prioritario durante los primeros 15 días** para cargar sus primeras propiedades reales y medir resultados rápidos.

### 2. Estructura de Operación, Almacenamiento y Costos (Camino A)
* **Código único privado (GitHub):** Se mantiene **un solo repositorio privado** propio; **nunca se entrega código fuente al cliente**.
* **Optimización real ya incorporada en el sistema:** Las fotos de inmuebles ya se **comprimen automáticamente en el navegador** antes de subirse (`máx. 1280px`, ~`100–180 KB` por imagen) y los PDFs de bóveda tienen tope de `5 MB` para evitar saturar el almacenamiento.
* **Base de datos por cliente (Supabase):** Cada agencia nueva inicia en cuenta gratis propia (`500 MB` DB + `1 GB` archivos = **`$0` costo inicial**). Con compresión activa, `1 GB` soporta cientos de inmuebles con fotos; si una agencia acumula gran volumen de PDFs pesados o crece en equipo, migra a plan pago en Supabase Pro (`$25/mes`) o almacenamiento externo económico (`Cloudflare R2 / S3`).
* **Servidor por cliente (Render Starter):** Al cobrar el primer mes, se enciende su servidor dedicado por **`$7 USD/mes`** salido de los `$49/mes` *(servidor activo 24/7 sin pausas)*.
* **Margen neto por agencia (Camino A):** **`$290 USD`** libres al inicio + **`$42 USD/mes` netos recurrentes** por cliente *(y a partir de 20+ agencias se puede agrupar agencias pequeñas/medianas en modo Multi-Agencia para bajar costos por oficina a menos de `$3/mes`)*.

### 3. Cliente Ideal, Cobros y Metas de Validación (30–60 días)
* **Cliente objetivo ("Sweet Spot"):** Agencias medianas de **3 a 15 asesores** activas en Facebook Marketplace e Instagram *(evitando ciclos burocráticos largos de mega-franquicias y evitando agentes solitarios sin equipo)*.
* **Métodos de cobro oficiales:**
  * **Implementación (`$290`):** **Zelle** o **Binance Pay** como primera opción; efectivo USD solo de forma excepcional.
  * **Mensualidad (`$49`):** Zelle, Binance Pay o **Pago Móvil calculado a tasa BCV exacta del día** del pago.
* **Metas operativas:**
  1. **Validación #1 (`0 → 1` cliente):** Cerrar el primer Broker pagando **`$290 + $49/mes`** con la demo en vivo actual antes de programar nuevas funciones.
  2. **Métrica clave — Tasa de Activación (Días 1–15):** Soporte proactivo en la semana 1 para asegurar que cada cliente suba sus primeras captaciones reales y evitar cancelaciones en el mes 2.
  3. **Validación #2 (`1 → 5` clientes):** Alcanzar `$1,450 USD` en entradas + **`$210 USD/mes` netos**; activar facturación paga de Gemini API (mayor cuota y privacidad estricta) y evaluar almacenamiento centralizado para escala.
  4. **Validación #3 (`5 → 15` clientes):** Activar módulos de retención (alertas de renovación cada 7 días, vencimiento de exclusivas y marca de agua automática) para consolidar **`~$600+ USD/mes` netos**.

### 4. División de Roles Entre Socios
- [ ] **Rol Comercial ("Closer"):** Prospección de los primeros 5–10 Brokers objetivo, agenda de citas, demostración en vivo, negociación/cierre en `$290 + $49/mes` y relación post-venta.
- [ ] **Rol Técnico / Operativo:** Creación de instancia en Supabase + Render (Camino A), carga de identidad Marca Blanca, capacitación inicial del equipo, monitoreo de IA y soporte nivel 1/2.
