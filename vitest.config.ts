import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const projectRoot = import.meta.dirname;
const testTempDir = path.join(projectRoot, '.tmp-test');
fs.mkdirSync(testTempDir, { recursive: true });
process.env.TEMP = testTempDir;
process.env.TMP = testTempDir;
process.env.TMPDIR = testTempDir;

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: [
      'tests/unit/**/*.test.ts',
      'tests/integration/**/*.test.ts',
    ],
    setupFiles: ['tests/setup/test-env.ts'],
    fileParallelism: false,
    pool: 'threads',
    maxWorkers: 1,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'html'],
      reportsDirectory: path.join(projectRoot, 'coverage'),
      include: [
        'server/security.ts',
        'server/supabaseEnv.ts',
        'scripts/backup-common.ts',
        'server/routes/properties.ts',
      ],
      exclude: ['**/*.d.ts'],
      thresholds: {
        lines: 75,
        functions: 75,
        statements: 75,
        branches: 70,
      },
    },
  },
});
