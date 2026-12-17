# Validación comercial — CatastraVE

## 1. Propuesta de valor

CatastraVE permite entregar a una agencia un catálogo web con su marca, fichas PDF, operación para Broker y Asesores, bóveda privada de recaudos y registro manual de auditoría.

El software es una herramienta de organización y revisión. **No garantiza la veracidad jurídica de los datos, la disponibilidad de servicios gratuitos de terceros ni un SLA de 24/7**. La disponibilidad real depende del plan y configuración de hosting, Supabase, dominios y backups de la agencia.

---

## 2. Oferta comercial propuesta

### Implementación inicial

**USD 290**, pago único por:

- configuración de una instancia dedicada;
- identidad visual y textos;
- cuenta Broker inicial;
- esquema de base de datos y buckets;
- dominio si el cliente autoriza el gasto;
- capacitación del equipo;
- validación del flujo de captura, auditoría, bóveda y PDF.

El tiempo de entrega debe confirmarse por escrito después de validar dominio, cuenta de hosting, proyecto Supabase y disponibilidad del cliente. “Llave en mano” no significa que el proveedor controle los costos ni pruebe el sistema sin participación del cliente.

### Licencia mensual

**USD 49/mes**, sujeta a la aceptación comercial, incluyendo:

- licencia de uso;
- actualizaciones y mantenimiento del código;
- soporte según nivel acordado;
- asesores ilimitados dentro de la agencia.

El número de asesores no elimina los límites de archivos, solicitudes, CPU, memoria o almacenamiento del proveedor de infraestructura.

> El precio de USD 49 es viable con margen si el cliente paga o autoriza directamente su proyecto Supabase y su dominio, o si la infraestructura se cotiza como costo variable. Si el proveedor absorbe un proyecto Supabase adicional en una misma organización, debe recalcular el precio antes de cerrar la venta.

---

## 3. Modelo técnico comercial

### Instancia dedicada por agencia

Es el baseline de producción:

- un Web Service nativo de Render;
- un proyecto Supabase;
- una llave `service_role` exclusiva;
- buckets y dominio propios;
- disco persistente para el fallback local;
- backup/restore aislado.

Ventajas:

- aislamiento físico de datos entre agencias;
- límites de capacidad comprensibles;
- mejor posición para recuperación y portabilidad;
- menor superficie de configuración compartida.

Costos de dominio, base de datos, almacenamiento, hosting y correo se cotizan por separado según el proveedor y el uso real. Los planes gratuitos pueden aplicar límites, suspensión por inactividad, suspensión por consumo o cambios de condiciones; no deben presentarse como servicio 24/7 garantizado.

## 4. Modelo de costos — diciembre de 2026

Los valores son referencias consultadas en las páginas oficiales y deben verificarse antes de cada cotización.

### Render

| Concepto | Referencia |
|---|---:|
| Web Service `0.5c-512mb` | USD 7/mes por servicio |
| Workspace Hobby | USD 0/mes, máximo 25 servicios |
| Workspace Pro | USD 25/mes, servicios ilimitados |
| Disco persistente | USD 0,25/GB/mes |
| Dominios y dominios adicionales | según pricing vigente |

### Supabase

| Concepto | Referencia |
|---|---:|
| Free | USD 0; máximo 2 proyectos activos; puede pausarse tras baja actividad; sin backups diarios gestionados de Pro |
| Pro | desde USD 25/mes; primer proyecto incluido; proyectos adicionales desde USD 10/mes de cómputo |
| Backups Pro | diarios, retención de 7 días para la base de datos |

### Fórmula del operador

Para `N` agencias con proyecto Supabase dedicado y disco Render de 1 GB:

```text
Render mensual = 7 × N + 0,25 × N
Supabase Pro mensual = 25 + 10 × (N - 1)
Costo total = Render + Supabase + dominios + soporte + impuestos + excedentes
```

### Escenarios sin dominio, soporte ni impuestos

| Agencias | Render | Supabase Pro | Costo base | Ingreso a USD 49 | Margen bruto |
|---:|---:|---:|---:|---:|---:|
| 1 | USD 7,25 | USD 25,00 | USD 32,25 | USD 49,00 | USD 16,75 |
| 2 | USD 14,50 | USD 35,00 | USD 49,50 | USD 98,00 | USD 48,50 |
| 5 | USD 36,25 | USD 65,00 | USD 101,25 | USD 245,00 | USD 143,75 |

Si el cliente paga directamente su proyecto Supabase y dominio, el costo base del proveedor se aproxima a **USD 7,25 por servicio Render** y el margen antes de soporte/impuestos se aproxima a USD 41,75 por agencia.

No publicar una cifra de “USD 42 de margen” sin indicar si incluye o excluye soporte, impuestos, dominios, discos, backups, migraciones e incidencias.

---

## 5. Optimización y límites actuales

- Las imágenes se redimensionan y comprimen en el navegador antes de subirlas.
- Una imagen tiene un límite aproximado de 3,5 MB en backend.
- Un documento privado tiene un límite de 5 MB.
- Una captura admite hasta 12 imágenes.
- La foto se conserva en el bucket público y el documento en el bucket privado.
- Los límites de imágenes, archivos y solicitudes se aplican en backend.

No se afirma que una capacidad específica equivalga a una cantidad determinada de propiedades: depende del tamaño de fotos, cantidad de documentos, actividad y límites del plan contratado.

---

## 6. Puerta de salida a producción

El software puede venderse como **piloto controlado** después de:

- [ ] CI, typecheck, tests, build, auditoría de dependencias y escaneo de secretos en verde;
- [ ] una alta completa ejecutada en un proyecto Supabase nuevo;
- [ ] schema y buckets verificados;
- [ ] deploy nativo de Render verificado;
- [ ] backup cifrado creado y restaurado en un entorno aislado;
- [ ] copia externa manual del backup cifrado probada;
- [ ] responsable, periodicidad, retención y alerta del backup externo definidos;
- [ ] procedimiento de restauración del backup externo documentado;
- [ ] costo actualizado aceptado por escrito;
- [ ] PAT de GitHub expuesto revocado;
- [ ] términos y privacidad revisados.

Para prometer continuidad de producción se requiere además:

- [ ] Supabase Pro cuando el cliente no acepte pausa por inactividad;
- [ ] proceso de backup externo cifrado, automático y probado;
- [ ] monitoreo y alertas de `/api/ready`;
- [ ] SLA de soporte, horarios y exclusiones definidos;
- [ ] dominio, correo corporativo y responsables operativos confirmados;
- [ ] evidencia de dos restores aislados;
- [ ] registro de cada restore: fecha, responsable, proyecto aislado, registros, media, bóveda, hashes y resultado;
- [ ] revisión legal del copy de “verificado”.

No prometer RPO/RTO ni frecuencia automática de backup hasta que exista
una copia externa operativa, restore drill recurrente y medición real.

---

## 7. Activación y métricas

### Primeros 15 días

1. Configurar secretos y cuenta Broker.
2. Ejecutar schema de base de datos y verificar buckets.
3. Validar catálogo, captura, auditoría, bóveda y PDF.
4. Cargar propiedades reales.
5. Ejecutar y verificar un backup.
6. Ejecutar un restore en entorno aislado.
7. Definir responsables operativos y procedimiento de incidentes.

### Métricas recomendadas

- tiempo hasta primera carga real;
- propiedades publicadas por semana;
- porcentaje de captaciones con auditoría;
- porcentaje con recaudos en bóveda;
- tiempo de recuperación probado;
- incidencias de disponibilidad;
- renovación y uso por módulo.

No se debe reportar “consultas” o “leads” automáticos: el contador actual de consultas es manual y no mide clics salientes de forma fiable.

---

## 8. Cobros

El proveedor debe definir métodos, moneda, fecha, renovación, impuestos y el proceso de cancelación antes de la venta. Zelle, Pago Móvil, Binance Pay o transferencia solo se ofrecen si están disponibles y se han validado sus requisitos.

La infraestructura incluida, sus límites y la titularidad de las cuentas Render/Supabase deben quedar expresados en el contrato.

---

## 9. Responsabilidades

### Proveedor

- entregar una versión funcional y documentada;
- proteger secretos de producción;
- ejecutar mantenimiento y actualizaciones;
- documentar cambios y limitaciones;
- mantener backups externos y restore drills;
- no prometer IA, offline ni certificación jurídica no implementadas.

### Cliente/agencia

- revisar y aprobar la información de cada inmueble;
- cargar evidencia antes del sello Documentos Verificados;
- administrar accesos del equipo;
- conservar dominio, base de datos y backups cuando sean de su titularidad;
- revisar términos de sus proveedores de infraestructura;
- asumir la responsabilidad jurídica y comercial de sus publicaciones.

---

## 10. Límites de afirmaciones comerciales

No afirmar:

- disponibilidad 24/7 si se usa Supabase Free;
- que un rollback de Git actualiza todas las agencias de forma simultánea;
- certificación jurídica por el sello Documentos Verificados;
- capacidad de una cantidad fija de propiedades sin medir foto, documento y uso;
- SLA de soporte no definido en contrato;
- backup externo automático, RPO/RTO o frecuencia de backup no contratada;
- IA generativa, preauditoría automática u offline.

---

## 11. Referencias de costos y operación

- [Render: precios](https://render.com/pricing)
- [Render: planes de compute](https://render.com/docs/compute-plans)
- [Render: deploys](https://render.com/docs/deploys)
- [Supabase: precios](https://supabase.com/pricing)
- [Supabase: backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase: pausa de proyectos Free](https://supabase.com/docs/guides/platform/free-project-pausing)
- `docs/IMPLEMENTACION-POR-CLIENTE.md`
