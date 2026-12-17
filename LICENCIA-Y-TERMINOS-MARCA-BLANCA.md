# Hoja de Condiciones de Licencia y Servicio — Plataforma Inmobiliaria Marca Blanca

> **Documento comercial base para revisión antes de entregar al Broker / Agencia Cliente**
> *(Reemplaza los textos entre corchetes `[ ... ]` con tus datos y los de la inmobiliaria y valida el contrato con un profesional jurídico antes de enviarlo o imprimirlo en PDF).*

---

**Fecha:** `[Día / Mes / Año]`  
**El Proveedor (Licenciante):** `[Tu Nombre Completo o Razón Social]` · C.I./RIF: `[Tu C.I. o RIF]` · WhatsApp: `[Tu WhatsApp]` · Correo: `[Tu Correo]`  
**El Cliente (Licenciatario):** `[Nombre de la Inmobiliaria / Broker]` · C.I./RIF: `[RIF o C.I.]` · Representado por: `[Nombre del Broker]` · WhatsApp: `[WhatsApp del Cliente]`

---

## 1. Objeto del Servicio
El Proveedor otorga al Cliente una **Licencia de Uso Comercial Marca Blanca** *(no exclusiva, revocable en caso de incumplimiento e intransferible)* sobre la plataforma de gestión inmobiliaria (**CatastraVE**), adaptada con el logotipo, paleta de colores, textos institucionales, canales de contacto, bóveda privada de recaudos y fichas PDF propias del Cliente.

---

## 2. Propiedad Intelectual (Código y Plataforma)
1. **El código fuente, arquitectura, diseño de interfaz, flujos y módulos de automatización son propiedad exclusiva del Proveedor.**
2. La contratación de este servicio **no transfiere la propiedad del software ni da acceso al código fuente**.
3. El Cliente tiene prohibido copiar, modificar, descompilar, alquilar, revender, sublicenciar o ceder el acceso administrativo del sistema a otras agencias o terceros ajenos a su propia operación inmobiliaria.

---

## 3. Propiedad y Confidencialidad de los Datos del Cliente
1. **Toda la información cargada por el Cliente y sus asesores es 100 % propiedad del Cliente**, incluyendo inmuebles, fotografías, precios, comisiones, datos privados de propietarios, documentos PDF de la bóveda privada y listado de asesores.
2. El Proveedor **no utilizará, divulgará ni compartirá** la cartera ni contactos del Cliente con otras inmobiliarias ni para fines ajenos al servicio. La única excepción operacional será el tratamiento indispensable de datos por proveedores de infraestructura y soporte expresamente incorporados al servicio —como Render, Supabase, registradores de dominio y herramientas de soporte— bajo obligaciones de seguridad y confidencialidad, en la medida autorizada por el Cliente y la normativa aplicable.
3. El panel Broker permite descargar un **snapshot JSON** de los registros de la cartera y del equipo. Este archivo no contiene los binarios de imágenes ni los documentos de la bóveda y no sustituye un respaldo completo. La entrega de un archivo completo con base de datos, imágenes y documentos se coordinará con el Proveedor según el procedimiento de respaldo vigente.
4. Las partes deben acordar por escrito los roles de tratamiento de datos personales, las medidas de seguridad, los subencargados, la atención de solicitudes de titulares y la política de retención antes de cargar documentación sensible.
5. El Proveedor administra las cuentas cloud y, por la naturaleza de sus credenciales operativas, puede acceder a los datos para soporte, seguridad, mantenimiento y recuperación. No usará ese acceso para fines ajenos al servicio.

---

## 4. Inversión, Mensualidad y Forma de Pago
* **Implementación Inicial Llave en Mano:** **`$290 USD`** *(pago único antes de activar la instancia de producción)*.  
  Incluye: despliegue de un Web Service nativo de Render y un proyecto Supabase dedicado para la agencia, configuración inicial de base de datos y almacenamiento privado, carga de identidad Marca Blanca (logo, colores, textos, tasa Bs/USD), creación del acceso Broker y sesión inicial de capacitación práctica. El dominio y los consumos o planes de terceros se cobran aparte salvo que el contrato indique lo contrario.
* **Licencia Mensual, Soporte y Actualizaciones:** **`$49 USD / mes`** *(pagaderos dentro de los primeros 5 días de cada período mensual a partir del mes siguiente a la entrega)*.  
  Incluye: derecho continuo de uso de la plataforma para el Broker y su equipo de asesores dentro de la misma oficina, mantenimiento correctivo, parches de seguridad y acceso a mejoras estándar de la plataforma. El alcance y horario de soporte se describen en la sección 6.
* **Infraestructura gestionada:** no está incluida en los USD 49 de licencia. Render, Supabase, dominios y consumos externos se cobrarán como concepto separado según la cotización aceptada, que especificará recursos, criterio de asignación de costos compartidos, límites y tratamiento de excedentes. El Proveedor notificará cualquier cambio material de precio o plan antes de aplicarlo.
* **Métodos de pago aceptados:** `[Zelle / Binance Pay / Pago Móvil a tasa BCV / Efectivo USD]`.
* **Trabajos adicionales fuera de alcance:** Integraciones externas o funciones completamente nuevas diseñadas exclusivamente a medida para el Cliente se cotizan por separado previa aprobación.

---

## 5. Infraestructura, Dominio y Herramientas Externas
1. **Dominio propio:** Si el Cliente desea usar dominio propio (ej. `www.suinmobiliaria.com` o `catalogo.suinmobiliaria.com`), el registro y renovación anual del dominio corren por cuenta del Cliente, salvo acuerdo escrito distinto.
2. **Proveedores en la nube (Render y Supabase):**
   * CatastraVE es una aplicación web online y requiere conexión para cargar y guardar información. No incluye un modo de trabajo sin conexión ni una aplicación nativa instalable.
   * El modelo contratado usa cuentas de Render y Supabase administradas por el Proveedor, con un Web Service y disco persistente de Render, además de un proyecto Supabase dedicado para cada agencia. Las credenciales y los datos de una agencia no se comparten con otra instancia.
   * La disponibilidad y las capacidades dependen del plan, región, uso, límites y políticas vigentes de Render, Supabase y del registrador de dominio. Los planes gratuitos pueden pausarse o tener límites y no constituyen una opción de producción 24/7.
   * Ninguna disposición de este documento promete SLA de hosting, continuidad eléctrica, soporte de terceros, capacidad de almacenamiento o recuperación de datos que no haya sido contratada y probada expresamente.
3. **Respaldo y portabilidad:** La exportación JSON del panel no incluye los archivos binarios de imágenes ni de la bóveda. La herramienta técnica del Proveedor genera un ZIP con datos, archivos y hashes de integridad, y cifra el archivo con AES-256-GCM cuando se configura la clave de cifrado. La clave de cifrado se gestiona por agencia. La copia externa es manual y puede contratarse como add-on; su frecuencia, ubicación, retención, costo, responsable, alertas y procedimiento de restauración deben constar por escrito. El sistema actual no automatiza la copia externa ni la programación de respaldos. No se garantiza RPO/RTO ni un respaldo automático mientras no se contrate y valide expresamente.


---

## 6. Alcance de Soporte y Responsabilidad Documental
* El horario, canal, tiempos de respuesta y exclusiones de soporte se acuerdan por escrito antes de la activación. Sin esa definición, no se promete SLA ni atención fuera del horario acordado.
* La plataforma facilita la organización, resguardo privado y revisión visual de recaudos cargados por el equipo de la inmobiliaria. **La revisión jurídica, autenticidad de documentos catastrales, solvencias y validez de cada operación inmobiliaria son responsabilidad exclusiva del Broker y su equipo.**

---

## 7. Vigencia, Suspensión y Terminación
1. **Sin permanencia forzosa:** El Cliente puede dar por terminado el servicio mensual en cualquier momento avisando por escrito con al menos **5 días de anticipación** antes de su próxima fecha de corte.
2. **Falta de pago:** El Proveedor notificará el incumplimiento. En caso de retraso superior a **7 días continuos** tras la fecha de vencimiento y sin regularización, podrá suspender temporalmente el acceso y la publicación de la instancia hasta normalizar el pago. La suspensión no elimina el derecho del Cliente a solicitar una exportación de datos durante el período de retención pactado; el procedimiento y su alcance se coordinarán con el Proveedor.
3. **Retiro de datos al terminar:** Al finalizar el contrato, el Cliente tendrá un plazo de **30 días continuos** para solicitar y descargar su exportación. La exportación JSON no incluye imágenes ni documentos; la entrega de estos archivos requiere coordinar el respaldo completo con el Proveedor. Vencido el plazo, el Proveedor eliminará los datos de la instancia y copias temporales bajo su control, salvo que exista obligación legal de retenerlos o se acuerde por escrito otra cosa. La retención y eliminación de copias de proveedores cloud estarán sujetas a sus mecanismos y plazos técnicos.
4. **Registro de cierre:** El Proveedor y el Cliente podrán dejar constancia de la fecha de terminación, el responsable, la solicitud de exportación y la fecha efectiva de eliminación.

---

## 8. Aceptación
La confirmación por escrito vía correo electrónico, mensaje formal de WhatsApp o firma al pie de este documento junto con el pago de implementación inicial constituye la aceptación total de estas condiciones por ambas partes.

| Por el Proveedor | Por el Cliente (Broker / Agencia) |
| :--- | :--- |
| Nombre: `[Tu Nombre]` | Nombre: `[Nombre del Broker]` |
| Firma: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ | Firma: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ |
| Fecha: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ | Fecha: \_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_\_ |
