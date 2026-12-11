import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BRAND_COLOR_PRESETS,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PRIMARY_COLOR,
  getContrastRatio,
  getContrastTextColor,
} from '../../src/utils/brandTheme';

function readBrandCss(): string {
  return fs.readFileSync(
    fileURLToPath(new URL('../../src/index.css', import.meta.url)),
    'utf8'
  );
}

describe('brand contrast', () => {
  it('keeps readable text on every primary and accent brand preset', () => {
    for (const preset of BRAND_COLOR_PRESETS) {
      const primaryText = getContrastTextColor(preset.primaryColor);
      const accentText = getContrastTextColor(preset.accentColor);

      expect(
        getContrastRatio(primaryText, preset.primaryColor),
        `${preset.name} primary`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(accentText, preset.accentColor),
        `${preset.name} accent`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the default CSS palette aligned with runtime brand defaults', () => {
    const css = readBrandCss();

    expect(css).toContain(`--brand-primary: ${DEFAULT_PRIMARY_COLOR};`);
    expect(css).toContain(`--brand-accent: ${DEFAULT_ACCENT_COLOR};`);
    expect(
      getContrastRatio('#FFFFFF', DEFAULT_PRIMARY_COLOR)
    ).toBeGreaterThanOrEqual(7);
    expect(
      getContrastRatio('#34D399', DEFAULT_PRIMARY_COLOR)
    ).toBeGreaterThanOrEqual(4.5);
  });
});
