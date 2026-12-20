import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { PORT } from './server/config';
import { serverEnv } from './server/env';
import { isSupabaseEnabled } from './server/supabase';
import { serveMediaFile } from './server/media';
import {
  apiNotFoundHandler,
  asyncHandler,
  globalErrorHandler,
  requireAuth,
  type AuthenticatedRequest,
} from './server/middleware/auth';
import { adminRouter } from './server/routes/admin';
import { authRouter } from './server/routes/auth';
import { propertiesRouter } from './server/routes/properties';
import {
  flushStoreSync,
  flushSupabaseSync,
  getBrandConfig,
  getPublicProperties,
  getStorageDiagnostic,
  hasBrokerAccount,
  initStore,
  getMediaAccessForTenant,
  resolveTenant,
  resolveTenantForRequest,
} from './server/store';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', serverEnv.trustProxyHops);

// Security headers & asset cache headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()'
  );
  res.setHeader('X-Frame-Options', 'DENY');
  if (serverEnv.isProduction) {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains'
    );
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https: wss:"
    );
  }

  if (req.path.startsWith('/src/assets/images/')) {
    res.setHeader(
      'Cache-Control',
      'public, max-age=86400, stale-while-revalidate=604800'
    );
  }
  next();
});

app.use(express.json({ limit: '15mb' }));

// Liveness always reports that the process is running. Readiness exposes
// whether durable persistence is currently healthy.
app.get('/api/health', (_req, res) => {
  const storage = getStorageDiagnostic();
  res.json({
    ok: true,
    status: storage.degraded ? 'degraded' : 'ok',
    storage,
  });
});

app.get('/api/ready', (_req, res) => {
  const storage = getStorageDiagnostic();
  const ready = !storage.degraded;
  res.status(ready ? 200 : 503).json({
    ok: ready,
    status: ready ? 'ready' : 'not_ready',
    storage,
  });
});

app.get('/api/media/:filename', (req, res) => {
  const tenantQuery =
    typeof req.query.oficina === 'string'
      ? req.query.oficina
      : typeof req.query.tenant === 'string'
        ? req.query.tenant
        : undefined;
  const tenant = resolveTenantForRequest(
    tenantQuery,
    req.hostname,
    serverEnv.allowTenantQuerySelector,
    serverEnv.tenantBaseDomain
  );
  if (!tenant) {
    res.status(421).json({ error: 'Host de agencia no autorizado.' });
    return;
  }
  const mediaUrl = `/api/media/${req.params.filename}`;
  const access = getMediaAccessForTenant(mediaUrl, tenant.id);
  if (!access) {
    res.status(404).json({ error: 'Imagen no encontrada.' });
    return;
  }

  const sendImage = () => {
    serveMediaFile(req, res);
  };
  if (access.isPublic) {
    sendImage();
    return;
  }

  requireAuth(req as AuthenticatedRequest, res, () => {
    const user = (req as AuthenticatedRequest).authUser;
    if (
      !user || user.tenantId !== tenant.id ||
      (user.role !== 'broker' && !access.ownerIds.includes(user.sub))
    ) {
      res.status(404).json({ error: 'Imagen no encontrada.' });
      return;
    }
    sendImage();
  });
});

// Consolidated bootstrap endpoint (1 fast round-trip on load, supports ?oficina=<slug>)
app.get(
  '/api/bootstrap',
  asyncHandler((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const tenantQuery =
      typeof req.query.oficina === 'string'
        ? req.query.oficina
        : typeof req.query.tenant === 'string'
          ? req.query.tenant
          : undefined;
    // Express considers X-Forwarded-Host only when the remote proxy is trusted.
    const tenant = resolveTenantForRequest(
      tenantQuery,
      req.hostname,
      serverEnv.allowTenantQuerySelector,
      serverEnv.tenantBaseDomain
    );
    if (!tenant) {
      res.status(421).json({ error: 'Host de agencia no autorizado.' });
      return;
    }
    const envPasscodeConfigured = Boolean(serverEnv.brokerAdminPasscode);
    const tenantCreationEnabled =
      serverEnv.deploymentMode === 'shared' &&
      Boolean(serverEnv.tenantInviteCode);
    res.json({
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
      },
      brandConfig: getBrandConfig(tenant.id),
      properties: getPublicProperties(tenant.id),
      authStatus: {
        brokerClaimed: hasBrokerAccount(tenant.id),
        envPasscodeConfigured,
        tenantCreationEnabled,
        ssoEnabled: serverEnv.ssoEnabled && isSupabaseEnabled(),
      },
    });
  })
);

// Modular API routers
app.use('/api/auth', authRouter);
app.use('/api/properties', propertiesRouter);
app.use('/api/admin', adminRouter);

// Always return JSON 404 for unknown /api/* endpoints instead of SPA HTML
app.use('/api', apiNotFoundHandler);

// Global JSON error handler (catches malformed JSON, payload limit 413, async errors)
app.use(globalErrorHandler);

export async function startServer() {
  await initStore();

  if (!serverEnv.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.includes('/assets/')) {
            res.setHeader(
              'Cache-Control',
              'public, max-age=31536000, immutable'
            );
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = async () => {
    flushStoreSync();
    await flushSupabaseSync();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
  process.on('unhandledRejection', (reason) => {
    console.error('[UnhandledRejection]', reason);
  });
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  startServer().catch((error) => {
    console.error('[Startup] No se pudo iniciar CatastraVE:', error);
    process.exitCode = 1;
  });
}
