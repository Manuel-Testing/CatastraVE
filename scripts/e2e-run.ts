import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const testTempDir = path.join(projectRoot, '.tmp-test');
fs.mkdirSync(testTempDir, { recursive: true });

const result = spawnSync(
  process.execPath,
  [path.join(projectRoot, 'node_modules', 'playwright', 'cli.js'), 'test'],
  {
    cwd: projectRoot,
    env: {
      ...process.env,
      TEMP: testTempDir,
      TMP: testTempDir,
      TMPDIR: testTempDir,
    },
    stdio: 'inherit',
  }
);

process.exit(result.status ?? 1);
