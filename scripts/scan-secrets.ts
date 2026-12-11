import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

const ignoredDirectories = new Set([
  '.git',
  '.bun-cache',
  '.playwright-browsers',
  '.tmp',
  '.tmp-test',
  '.acl-reports',
  'node_modules',
  'dist',
  'coverage',
  'backups',
  '.data',
  'playwright-report',
  'test-results',
]);

const ignoredFiles = new Set(['bun.lock', 'bun.lockb']);
const findings: Array<{ file: string; line: number; rule: string }> = [];

interface Rule {
  name: string;
  expression: RegExp;
  validate?: (match: RegExpExecArray) => boolean;
}

const rules: Rule[] = [
  {
    name: 'GitHub token',
    expression:
      /\b(?:gh[pousr]_[A-Za-z0-9]{30,255}|github_pat_[A-Za-z0-9_]{50,255})\b/g,
  },
  {
    name: 'AWS access key',
    expression: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  },
  {
    name: 'Slack token',
    expression: /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g,
  },
  {
    name: 'Private key',
    expression: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g,
  },
  {
    name: 'Credential in URL',
    expression: /\bhttps?:\/\/[^\s/:@]+:[^\s/@]+@/g,
  },
];

function shouldIgnoreFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/');
  const basename = path.basename(normalized);
  if (ignoredFiles.has(basename)) return true;
  if (basename === '.env') return true;
  return false;
}

function looksLikePlaceholder(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized.length < 12) return true;
  return [
    'example',
    'placeholder',
    'replace',
    'change-me',
    'your-',
    'your_',
    '<',
    'test-',
    'test_',
    'e2e-session-secret',
    'local-development',
    'dummy',
    'fake',
    'not-a-real',
  ].some((marker) => normalized.includes(marker));
}

function scanGenericSecretAssignments(content: string, filePath: string): void {
  if (filePath.startsWith('tests/')) return;
  const lines = content.split(/\r?\n/);
  const assignment =
    /\b(?:SESSION_SECRET|BROKER_ADMIN_PASSCODE|TENANT_INVITE_CODE|SUPABASE_SERVICE_ROLE_KEY|API_KEY|ACCESS_TOKEN|PASSWORD)\b\s*[:=]\s*["']([^"']{12,})["']/gi;

  lines.forEach((line, index) => {
    const match = assignment.exec(line);
    assignment.lastIndex = 0;
    if (!match || looksLikePlaceholder(match[1])) return;
    findings.push({
      file: '',
      line: index + 1,
      rule: `Posible ${match[0].split(/[:=]/)[0].trim()} en texto`,
    });
  });
}

function scanText(filePath: string, content: string): void {
  for (const rule of rules) {
    const expression = new RegExp(rule.expression.source, rule.expression.flags);
    let match: RegExpExecArray | null;
    while ((match = expression.exec(content)) !== null) {
      if (rule.validate && !rule.validate(match)) continue;
      const line = content.slice(0, match.index).split(/\r?\n/).length;
      findings.push({ file: filePath, line, rule: rule.name });
      if (match[0].length === 0) expression.lastIndex += 1;
    }
  }
  scanGenericSecretAssignments(content, filePath);
}

function walk(directory: string): void {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name)) continue;
      walk(path.join(directory, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;

    const absolutePath = path.join(directory, entry.name);
    if (shouldIgnoreFile(absolutePath)) continue;

    let content: string;
    try {
      const buffer = fs.readFileSync(absolutePath);
      if (buffer.length > 2 * 1024 * 1024) continue;
      if (buffer.includes(0)) continue;
      content = buffer.toString('utf8');
    } catch {
      continue;
    }

    const relativePath = path.relative(projectRoot, absolutePath).replace(/\\/g, '/');
    const before = findings.length;
    scanText(relativePath, content);
    for (let index = before; index < findings.length; index += 1) {
      if (!findings[index].file) findings[index].file = relativePath;
    }
  }
}

walk(projectRoot);

if (findings.length > 0) {
  console.error('Se detectaron posibles secretos en el árbol de trabajo:');
  for (const finding of findings) {
    console.error(`- ${finding.file}:${finding.line} [${finding.rule}]`);
  }
  process.exitCode = 1;
} else {
  console.log('Secret scan completado: no se encontraron patrones de credenciales.');
}
