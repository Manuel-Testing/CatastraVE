# Brief comercial — CatastraVE

**CatastraVE** es una plataforma inmobiliaria web, marca blanca y de despliegue dedicado, diseñada para agencias inmobiliarias en Venezuela.

El proyecto transforma la operación diaria de una agencia en un entorno digital propio: catálogo público, gestión de asesores, revisión de captaciones, documentos privados, generación de fichas PDF y identidad visual personalizada.

Este brief se basa en la información funcional y técnica documentada en [README.md](../README.md).

---

## 1. Tesis de inversión

CatastraVE propone una solución vertical para un problema concreto: las agencias inmobiliarias necesitan mostrar propiedades con profesionalismo, coordinar equipos y administrar información sensible sin depender de herramientas genéricas o plataformas que diluyen su marca.

Su propuesta de valor combina tres elementos:

- **Marca propia:** cada agencia puede operar con su nombre, colores, dominio y identidad.
- **Operación especializada:** el flujo está diseñado para Broker, asesores, captaciones y revisión de propiedades.
- **Despliegue dedicado:** cada cliente dispone de una instancia separada, con mayor control sobre datos, capacidad y operación.

La oportunidad comercial reside en convertir esta solución en una oferta recurrente de software gestionado para agencias inmobiliarias, acompañada de onboarding, hosting, respaldo y soporte.

---

## 2. Problema que resuelve

Las agencias inmobiliarias suelen enfrentar procesos fragmentados:

- Catálogos publicados en redes sociales sin estructura ni búsqueda avanzada.
- Información de propiedades dispersa entre mensajes, hojas de cálculo y archivos.
- Ausencia de flujo claro entre captación, revisión y publicación.
- Difícil control sobre documentos privados y datos sensibles.
- Dependencia de plataformas externas que no reflejan plenamente la identidad de la agencia.
- Procesos manuales para generar presentaciones, fichas y materiales comerciales.

CatastraVE reúne estas necesidades en una única aplicación web.

---

## 3. Solución ofrecida

### Catálogo inmobiliario público

La agencia obtiene un catálogo propio con:

- búsqueda por texto, operación, tipo, ciudad, precio y servicios;
- filtros de servicios como planta eléctrica, pozo/tanque, fibra óptica y vigilancia;
- fichas detalladas con hasta 12 imágenes;
- calculadora de precios en bolívares y dólares;
- contacto directo de la agencia;
- generación de fichas PDF con identidad visual propia.

El catálogo público está diseñado para no revelar datos sensibles, como propietario, comisiones, observaciones internas o documentos privados.

### Gestión de Broker y asesores

CatastraVE incorpora roles diferenciados:

- el Broker administra el equipo, audita captaciones y controla publicaciones;
- los asesores captan propiedades y gestionan su cartera;
- el sistema separa información pública y privada;
- existe un flujo de revisión desde `pendiente_revision` hacia `publicada` o `pausada`.

Esto permite una operación más ordenada y reduce la dependencia de procesos informales.

### Auditoría y documentos privados

La plataforma ofrece una bóveda privada para documentos PDF, JPG, PNG y WebP, con límites de tamaño definidos.

El sello **Documentos Verificados** no se concede automáticamente. Requiere una auditoría aprobada, al menos un documento privado y una acción explícita del Broker.

Esta decisión conserva una frontera clara: la plataforma organiza la evidencia, pero no sustituye la validación jurídica ni garantiza la veracidad de la información registrada.

### Marca blanca

Cada agencia puede personalizar:

- nombre y logotipo;
- colores principales y de acento;
- WhatsApp, correo, sitio web e Instagram;
- dirección y nota institucional;
- dominio propio;
- diseño de la web y de los PDF.

Esto permite ofrecer una experiencia propia al cliente final y reforzar la percepción de una agencia profesional y tecnológicamente avanzada.

---

## 4. Diferenciación comercial

CatastraVE no se plantea como un CRM inmobiliario genérico. Su valor está en combinar:

| Diferenciador | Valor para la agencia |
|---|---|
| Solución vertical inmobiliaria | Flujo específico para captación, revisión y publicación |
| Marca blanca | La agencia conserva su identidad y relación con el cliente |
| Instancia dedicada | Mayor control, aislamiento y límites de capacidad claros |
| Bóveda privada | Gestión organizada de documentos sensibles |
| Flujo de auditoría | Revisión humana y trazabilidad del proceso |
| PDF con identidad propia | Material comercial consistente y profesional |
| Persistencia resiliente | Conservación local y reconciliación ante fallos remotos |
| Backup cifrado | Protección de datos y posibilidad de restauración |

El modelo dedicado también facilita una oferta de **software gestionado**, donde CatastraVE puede ofrecer hosting, mantenimiento, respaldo y operación técnica como parte del servicio.

---

## 5. Modelo operativo y potencial de crecimiento

La arquitectura comercial actual está orientada a una agencia por instancia:

- una aplicación;
- un proyecto de datos propio;
- almacenamiento separado;
- dominio propio;
- backups y restauración específicos.

Este modelo reduce el riesgo de datos cruzados y permite definir claramente los recursos y responsabilidades de cada cliente.

### Potencial de expansión

La solución puede crecer mediante:

- alta de nuevas agencias con Blueprints de despliegue;
- contratos recurrentes de licencia o suscripción;
- servicios gestionados de hosting y mantenimiento;
- onboarding y configuración de marca;
- migración de carteras existentes;
- backups, restauración y soporte operativo;
- expansión a nuevas agencias de Venezuela y otros mercados hispanohablantes.

El README no especifica precios, volumen de clientes, tasa de conversión ni métricas financieras. Por ello, la oportunidad debe validarse con pilotos comerciales antes de proyectar ingresos concretos.

---

## 6. Tecnología y confiabilidad

CatastraVE utiliza:

- React 19 y Vite en el frontend;
- Express y TypeScript en el backend;
- autenticación propia con scrypt y HMAC;
- autorización diferenciada para Broker y Asesor;
- aislamiento por tenant;
- PostgreSQL y Storage mediante Supabase;
- persistencia local durable;
- backups cifrados con AES-256-GCM.

La aplicación incorpora mecanismos de degradación segura: si el almacenamiento remoto falla, conserva los cambios localmente, marca el servicio como degradado y programa la reconciliación.

Además, el repositorio contempla:

- typecheck estricto;
- pruebas unitarias e integración;
- smoke E2E con Playwright;
- build de producción;
- auditoría de dependencias;
- escaneo de secretos;
- healthcheck y readiness.

Estos elementos fortalecen la capacidad de operar el producto como servicio, aunque no sustituyen la necesidad de pruebas comerciales y operativas reales.

---

## 7. Riesgos y limitaciones actuales

Para una presentación responsable a inversionistas, deben reconocerse las siguientes limitaciones:

- el producto es online y no tiene modo offline/PWA;
- no incluye IA generativa;
- no dispone de MFA;
- no existe auditoría inmutable tipo append-only;
- el aprovisionamiento automático de dominios y proyectos Supabase todavía requiere intervención;
- el modelo actual está diseñado para un solo escritor por instancia;
- el backup debe probarse mediante restauraciones periódicas en entornos aislados;
- la exactitud jurídica de captaciones y documentos sigue siendo responsabilidad de la agencia;
- el README no contiene métricas de tracción, usuarios, ventas ni tamaño de mercado.

Estas limitaciones no invalidan el producto, pero delimitan claramente el estado actual y los próximos pasos de inversión.

---

## 8. Próximas prioridades para maximizar el valor

1. Validar el producto con agencias piloto y medir la conversión comercial.
2. Automatizar el aprovisionamiento de dominios, proyectos y almacenamiento.
3. Incorporar una copia externa automatizada de backups.
4. Implementar MFA y recuperación por correo.
5. Añadir bitácora de auditoría append-only.
6. Medir RPO, RTO y tiempo real de recuperación.
7. Definir planes de suscripción, límites de capacidad y niveles de soporte.
8. Documentar casos de uso y resultados medibles de cada agencia piloto.

---

## 9. Mensaje para inversionistas

CatastraVE es una oportunidad para construir una plataforma inmobiliaria vertical, marca blanca y gestionada para agencias en Venezuela.

Su ventaja no depende únicamente de mostrar propiedades. El proyecto combina catálogo público, flujo interno de captación, revisión, documentos privados, identidad propia y operación dedicada.

El siguiente paso estratégico consiste en convertir la base tecnológica existente en una oferta comercial repetible, validar el interés de agencias piloto y demostrar métricas de adopción, retención y rentabilidad.

**En síntesis:** CatastraVE tiene una base funcional sólida para una solución especializada. Su potencial económico depende de transformar esa capacidad técnica en despliegues recurrentes, servicios gestionados y relaciones duraderas con agencias inmobiliarias.
