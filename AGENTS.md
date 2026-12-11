# AGENTS.md

## Propósito

Este archivo mantiene el contexto técnico mínimo para otro agente que trabaje
sobre CatastraVE. Antes de modificar código, lee `package.json`,
`tsconfig.json`, `vitest.config.ts`, `README.md` y `SECURITY.md`.

## Estado actual

- El working tree puede contener cambios sin commit; ejecuta
  `git status --short` antes de editar.
- Las correcciones de media, login y backup están implementadas en el
  working tree actual.
- Falta automatizar una copia externa de backups a Supabase Storage/S3.

## Stack y runner

- Runtime: Node `>=24` (`package.json#engines`).
- Package manager canónico: Bun `1.4.4` (`package.json#packageManager`).
- Frontend: React, TypeScript y Vite.
- Backend: Express y TypeScript.
- Persistencia: estado en memoria + espejo local `.data/store.json`,
  con sincronización a Supabase.
- Tests: Vitest; smoke E2E con Playwright.

No mezcles `npm install` y `bun install` sobre el mismo `node_modules`.

## Comandos canónicos

```bash
bun install --frozen-lockfile
bun run typecheck
bun run test
bun run test:coverage
bun run build
bun run test:e2e
bun audit
bun run security:secrets
```

Los tests de integración y Playwright usan `.tmp-test/` local para evitar
`EPERM` en Windows.

## Seguridad actual

- `/api/media/:filename` valida que el archivo esté referenciado por el
  tenant resuelto por host/query antes de servirlo.
- El PATCH genérico no puede otorgar `Documentos Verificados` sin auditoría
  aprobada y documento privado.
- Las sesiones por cookie usan CSRF por `req.hostname`/`req.protocol` y
  `SameSite=Lax`.
- Contraseñas: scrypt asincrónico y `timingSafeEqual`.
- Login: inexistentes e inactivos ejecutan scrypt antes de responder.
- Supabase se lee por páginas de 1.000 filas con `.range()`.
- Un remoto vacío no reemplaza un espejo local poblado sin override explícito.
- Backups: AES-256-GCM + manifest SHA-256. Producción exige
  `BACKUP_DIR` y `BACKUP_ENCRYPTION_KEY`.

Consulta `SECURITY.md` para la evidencia, las pruebas y las limitaciones.

## Pendientes comerciales/técnicos

- Automatizar copia externa cifrada de backups a Supabase Storage/S3.
- Ejecutar restore drill recurrente en proyecto aislado.
- Definir RPO/RTO con medición real.
- No prometer MFA, offline/PWA, IA, SLA 24/7 ni certificación jurídica.
- No escalar horizontalmente el estado actual de un solo escritor.

## Convenciones

- TypeScript estricto; no usar `any` sin justificar.
- Imports de Node con prefijo `node:`.
- Tests unitarios en `tests/unit/*.test.ts`.
- Tests de integración en `tests/integration/*.test.ts`.
- No introducir `os.tmpdir()` en tests de integración.
- No modificar `AdminDashboard.tsx` sin autorización explícita.
- No crear commits ni push sin pedido explícito.

## Fuentes de verdad

- `README.md`: uso, stack, scripts y configuración.
- `SECURITY.md`: invariantes y limitaciones.
- `docs/ARQUITECTURA-OPERATIVA.md`: operación, persistencia y despliegue.
- `docs/IMPLEMENTACION-POR-CLIENTE.md`: alta y recuperación por agencia.
- `roadmap.md`: trabajo pendiente y decisiones comerciales.
- `package.json`: scripts, dependencias y runner.
- `.env.example`: variables locales.
- `render.yaml`: variables y disco persistente de Render.
