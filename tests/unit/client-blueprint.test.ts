import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  normalizeClientSlug,
  renderClientBlueprint,
} from '../../scripts/create-client-blueprint';

const template = fs.readFileSync(
  new URL('../../render.yaml', import.meta.url),
  'utf8'
);

describe('client Render blueprint', () => {
  it('accepts only safe lowercase slugs', () => {
    expect(normalizeClientSlug(' Inmoxyz ')).toBe('inmoxyz');
    expect(() => normalizeClientSlug('Inmo XYZ')).toThrow();
    expect(() => normalizeClientSlug('../inmoxyz')).toThrow();
    expect(() => normalizeClientSlug('inmo--xyz')).toThrow();
  });

  it('generates unique service and disk names without secrets', () => {
    const result = renderClientBlueprint(template, 'inmoxyz');

    expect(result).toContain('    name: catastrave-inmoxyz\n');
    expect(result).toContain('      name: catastrave-inmoxyz-data\n');
    expect(result).not.toContain('    name: catastrave\n');
    expect(result).not.toContain('SUPABASE_SERVICE_ROLE_KEY:');
  });
});
