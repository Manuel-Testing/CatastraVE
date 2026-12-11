import type { BrandConfig } from '../types/property';

export const DEFAULT_PRIMARY_COLOR = '#0A192F';
export const DEFAULT_ACCENT_COLOR = '#059669';

export interface BrandColorPreset {
  id: string;
  name: string;
  primaryColor: string;
  accentColor: string;
}

export const BRAND_COLOR_PRESETS: BrandColorPreset[] = [
  {
    id: 'architectural',
    name: 'Azul Arquitectónico & Esmeralda',
    primaryColor: '#0A192F',
    accentColor: '#059669',
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidiana & Dorado',
    primaryColor: '#14171F',
    accentColor: '#B45309',
  },
  {
    id: 'executive_burgundy',
    name: 'Vino Ejecutivo & Marfil',
    primaryColor: '#4A1525',
    accentColor: '#0F766E',
  },
  {
    id: 'graphite_cobalt',
    name: 'Grafito & Cobalto',
    primaryColor: '#1E293B',
    accentColor: '#1D4ED8',
  },
  {
    id: 'forest_copper',
    name: 'Bosque & Cobre',
    primaryColor: '#0F2E26',
    accentColor: '#C2410C',
  },
];

export function normalizeHexColor(
  value: unknown,
  fallback: string
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallback;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const safe = normalizeHexColor(hex, DEFAULT_PRIMARY_COLOR);
  const r = Number.parseInt(safe.slice(1, 3), 16);
  const g = Number.parseInt(safe.slice(3, 5), 16);
  const b = Number.parseInt(safe.slice(5, 7), 16);
  return [r, g, b];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function mixHexColors(
  hexA: string,
  hexB: string,
  weightB: number
): string {
  const [r1, g1, b1] = hexToRgbTuple(hexA);
  const [r2, g2, b2] = hexToRgbTuple(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbTupleToHex(
    r1 + (r2 - r1) * w,
    g1 + (g2 - g1) * w,
    b1 + (b2 - b1) * w
  );
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(
  foregroundHex: string,
  backgroundHex: string
): number {
  const foreground = getRelativeLuminance(foregroundHex);
  const background = getRelativeLuminance(backgroundHex);
  const lighter = Math.max(foreground, background);
  const darker = Math.min(foreground, background);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastTextColor(bgHex: string): string {
  const dark = '#0F172A';
  const light = '#FFFFFF';
  return getContrastRatio(dark, bgHex) >= getContrastRatio(light, bgHex)
    ? dark
    : light;
}

export function getMutedContrastTextColor(bgHex: string): string {
  const dark = '#1E293B';
  const light = '#E2E8F0';
  return getContrastRatio(dark, bgHex) >= getContrastRatio(light, bgHex)
    ? dark
    : light;
}

export function applyBrandThemeToRoot(brand?: Partial<BrandConfig>): void {
  if (typeof document === 'undefined') return;
  const primary = normalizeHexColor(
    brand?.primaryColor,
    DEFAULT_PRIMARY_COLOR
  );
  const accent = normalizeHexColor(
    brand?.accentColor,
    DEFAULT_ACCENT_COLOR
  );

  const primaryHover = mixHexColors(primary, '#FFFFFF', 0.12);
  const primaryDark = mixHexColors(primary, '#000000', 0.25);
  const primaryMid = mixHexColors(primary, '#FFFFFF', 0.22);
  const primaryContrast = getContrastTextColor(primary);
  const primaryMutedText = getMutedContrastTextColor(primary);

  const accentHover = mixHexColors(accent, '#FFFFFF', 0.12);
  const accentDark = mixHexColors(accent, '#000000', 0.16);
  const accentSoft = mixHexColors(accent, '#FFFFFF', 0.9);
  const accentSoftText = mixHexColors(accent, '#000000', 0.25);
  const accentOnDark =
    getRelativeLuminance(accent) < 0.28
      ? mixHexColors(accent, '#FFFFFF', 0.52)
      : accent;
  const accentContrast = getContrastTextColor(accent);

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--color-navy-950', primaryDark);
  rootStyle.setProperty('--color-navy-900', primary);
  rootStyle.setProperty('--color-navy-800', primaryHover);
  rootStyle.setProperty('--color-navy-700', primaryMid);

  rootStyle.setProperty('--brand-primary', primary);
  rootStyle.setProperty('--brand-primary-hover', primaryHover);
  rootStyle.setProperty('--brand-primary-dark', primaryDark);
  rootStyle.setProperty('--brand-primary-contrast', primaryContrast);
  rootStyle.setProperty('--brand-primary-muted', primaryMutedText);

  rootStyle.setProperty('--brand-accent', accent);
  rootStyle.setProperty('--brand-accent-hover', accentHover);
  rootStyle.setProperty('--brand-accent-dark', accentDark);
  rootStyle.setProperty('--brand-accent-soft', accentSoft);
  rootStyle.setProperty('--brand-accent-text', accentSoftText);
  rootStyle.setProperty('--brand-accent-on-dark', accentOnDark);
  rootStyle.setProperty('--brand-accent-contrast', accentContrast);
}
