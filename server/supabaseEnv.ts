import dotenv from 'dotenv';

// Supabase configuration is deliberately independent from session/auth
// configuration. Loading dotenv here keeps backup/restore utilities and the
// storage adapter usable without requiring SESSION_SECRET at import time.
dotenv.config({ quiet: true });

export interface SupabaseEnv {
  url: string;
  serviceRoleKey: string;
  storageBucket: string;
  vaultBucket: string;
}

export function stripWrappingQuotes(value: string | undefined): string {
  let trimmed = (value ?? '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function normalizeSupabaseUrl(rawValue: string | undefined): string {
  const cleaned = stripWrappingQuotes(rawValue);
  if (!cleaned) return '';

  const dashboardMatch = cleaned.match(
    /https?:\/\/(?:app\.)?supabase\.com\/(?:dashboard\/)?project\/([a-z0-9]{15,30})(?:\/|$)/i
  );
  if (dashboardMatch) {
    return `https://${dashboardMatch[1].toLowerCase()}.supabase.co`;
  }

  const supaDomainMatch = cleaned.match(
    /https?:\/\/([a-z0-9-]+\.supabase\.co)/i
  );
  if (supaDomainMatch && supaDomainMatch[1].toLowerCase() !== 'app.supabase.co') {
    return `https://${supaDomainMatch[1].toLowerCase()}`;
  }

  if (/^[a-z0-9]{15,30}$/i.test(cleaned)) {
    return `https://${cleaned.toLowerCase()}.supabase.co`;
  }

  try {
    const withProtocol = /^https?:\/\//i.test(cleaned)
      ? cleaned
      : `https://${cleaned}`;
    const parsed = new URL(withProtocol);
    if (parsed.hostname.endsWith('.supabase.co')) {
      return parsed.origin;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

export function isLikelyAnonSupabaseKey(rawKey: string | undefined): boolean {
  const key = stripWrappingQuotes(rawKey);
  if (!key) return false;
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8')
      ) as { role?: string };
      return payload.role === 'anon';
    } catch {
      return false;
    }
  }
  return false;
}

export function readSupabaseEnv(): SupabaseEnv {
  return {
    url: normalizeSupabaseUrl(process.env.SUPABASE_URL),
    serviceRoleKey: stripWrappingQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY),
    storageBucket:
      stripWrappingQuotes(process.env.SUPABASE_STORAGE_BUCKET) ||
      'property-media',
    vaultBucket:
      stripWrappingQuotes(process.env.SUPABASE_VAULT_BUCKET) || 'property-vault',
  };
}

export function getSupabaseConfigDiagnostic(): {
  hasRawUrl: boolean;
  hasNormalizedUrl: boolean;
  hasKey: boolean;
  isAnonKey: boolean;
} {
  const rawUrl = stripWrappingQuotes(process.env.SUPABASE_URL);
  const normalizedUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const key = stripWrappingQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return {
    hasRawUrl: Boolean(rawUrl),
    hasNormalizedUrl: Boolean(normalizedUrl),
    hasKey: Boolean(key),
    isAnonKey: isLikelyAnonSupabaseKey(key),
  };
}

export function isSupabaseConfigured(): boolean {
  const env = readSupabaseEnv();
  return Boolean(env.url && env.serviceRoleKey);
}
