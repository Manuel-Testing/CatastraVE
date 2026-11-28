import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { PORT } from './server/config';
import { serveMediaFile } from './server/media';
import {
  apiNotFoundHandler,
  asyncHandler,
  globalErrorHandler,
} from './server/middleware/auth';
import { adminRouter } from './server/routes/admin';
import { aiRouter } from './server/routes/ai';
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
  resolveTenant,
} from './server/store';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers & asset cache headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()'
  );

  if (req.path.startsWith('/src/assets/images/')) {
    res.setHeader(
      'Cache-Control',
      'public, max-age=86400, stale-while-revalidate=604800'
    );
  }
  next();
});

app.use(express.json({ limit: '15mb' }));

// Health check & static uploaded media route
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, storage: getStorageDiagnostic() });
});

app.get('/api/media/:filename', serveMediaFile);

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
    const hostHeader =
      typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : req.headers.host;
    const tenant = resolveTenant(tenantQuery, hostHeader);
    const envPasscodeConfigured = Boolean(
      process.env.BROKER_ADMIN_PASSCODE?.trim()
    );
    const tenantCreationEnabled = Boolean(
      process.env.TENANT_INVITE_CODE?.trim()
    );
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
      },
    });
  })
);

// Modular API routers
app.use('/api/auth', authRouter);
app.use('/api/properties', propertiesRouter);
app.use('/api/admin', adminRouter);
app.use('/api', aiRouter);

// Always return JSON 404 for unknown /api/* endpoints instead of SPA HTML
app.use('/api', apiNotFoundHandler);

// Global JSON error handler (catches malformed JSON, payload limit 413, async errors)
app.use(globalErrorHandler);

async function startServer() {
  await initStore();

  if (process.env.NODE_ENV !== 'production') {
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

startServer();
