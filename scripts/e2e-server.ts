import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const isolatedRoot = fs.mkdtempSync(
  path.join(os.tmpdir(), 'catastrave-e2e-')
);

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET =
  'e2e-session-secret-that-is-at-least-32-characters-long';
process.env.DEPLOYMENT_MODE = 'dedicated';
process.env.BROKER_ADMIN_PASSCODE = '';
process.env.TENANT_INVITE_CODE = '';
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.PORT = process.env.E2E_PORT || '4173';

// server/config.ts resolves .data from process.cwd(). Chdir before importing
// the application guarantees that E2E data never touches the real .data.
process.chdir(isolatedRoot);

const { app } = await import('../server');
const { initStore } = await import('../server/store');

await initStore();

const distPath = path.join(projectRoot, 'dist');
app.use(express.static(distPath, { maxAge: 0 }));
app.get('*', (_request, response) => {
  response.sendFile(path.join(distPath, 'index.html'));
});

const port = Number(process.env.PORT);
const server = app.listen(port, '127.0.0.1', () => {
  console.log(`E2E server ready on http://127.0.0.1:${port}`);
});

function shutdown(): void {
  server.close(() => {
    fs.rmSync(isolatedRoot, { recursive: true, force: true });
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
