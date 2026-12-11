import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPreferredPolarity,
  filterPlates,
  formatContrastRatio,
  getContrastRatio,
  getNextPlateIndex,
  stepPetal,
  synthesizeThemeFromSamples,
  type GalleryPlate,
} from './themeEngine';

test('getContrastRatio computes WCAG contrast accurately for Cubbon Pink palette', () => {
  assert.equal(getContrastRatio('#FFFFFF', '#000000'), 21);
  assert.ok(getContrastRatio('#A8245E', '#FCF8F9') >= 5.5);
  assert.ok(getContrastRatio('#1E151A', '#FCF8F9') >= 14);
});

test('synthesizeThemeFromSamples guarantees WCAG AA contrast on pink, sky, and dark canopy inputs', () => {
  const inputs = [
    [{ r: 235, g: 130, b: 175 }], // soft pink petals
    [{ r: 85, g: 148, b: 222 }], // bengaluru azure sky
    [{ r: 28, g: 16, b: 24 }], // deep night canopy
    [{ r: 255, g: 245, b: 248 }], // bright petal haze
  ];

  for (const samples of inputs) {
    for (const polarity of ['light', 'dark'] as const) {
      const theme = synthesizeThemeFromSamples(samples, polarity, 'Cubbon Test');
      const inkContrast = getContrastRatio(theme.ink, theme.canvas);
      const mutedContrast = getContrastRatio(theme.inkMuted, theme.canvas);
      const accentContrast = getContrastRatio(theme.accent, theme.canvas);
      const accentBtnContrast = getContrastRatio(theme.accentInk, theme.accent);

      assert.ok(inkContrast >= 7);
      assert.ok(mutedContrast >= 4.5);
      assert.ok(accentContrast >= 4.5);
      assert.ok(accentBtnContrast >= 4.5);
      assert.equal(theme.swatches.length, 5);
      assert.ok(theme.petalTint.startsWith('#'));
    }
  }
});

test('detectPreferredPolarity selects dark for deep canopy shade and light for bright blossoms', () => {
  assert.equal(
    detectPreferredPolarity([
      { r: 24, g: 14, b: 22 },
      { r: 38, g: 22, b: 34 },
    ]),
    'dark',
  );
  assert.equal(
    detectPreferredPolarity([
      { r: 235, g: 165, b: 196 },
      { r: 160, g: 195, b: 235 },
    ]),
    'light',
  );
});

test('filterPlates and getNextPlateIndex handle 18-frame gallery wraparound', () => {
  const samplePlates: GalleryPlate[] = [
    {
      id: '1',
      plateNumber: '01',
      title: 'Avenue',
      subtitle: 'S',
      category: 'Park Life',
      imageUrl: '/a.jpg',
      alt: 'A',
      year: '2026',
      location: 'Cubbon Park',
      medium: 'Digital',
      camera: '35mm',
      dimensions: '3:4',
      aspect: 'portrait',
      poem: 'P',
    },
    {
      id: '2',
      plateNumber: '02',
      title: 'Canopy',
      subtitle: 'S',
      category: 'Canopy',
      imageUrl: '/b.jpg',
      alt: 'B',
      year: '2026',
      location: 'Cubbon Park',
      medium: 'Digital',
      camera: '35mm',
      dimensions: '4:3',
      aspect: 'landscape',
      poem: 'P',
    },
  ];

  assert.equal(filterPlates(samplePlates, 'All').length, 2);
  assert.equal(filterPlates(samplePlates, 'Park Life').length, 1);
  assert.equal(getNextPlateIndex(0, -1, 18), 17);
  assert.equal(getNextPlateIndex(17, 1, 18), 0);
  assert.equal(formatContrastRatio(6.512), '6.51:1');
});

test('stepPetal advances downward and wraps cleanly at viewport bottom', () => {
  const p = stepPetal(
    {
      x: 120,
      y: 895,
      size: 8,
      speedY: 40,
      driftX: 10,
      phase: 0,
      rotation: 0,
      rotationSpeed: 0.5,
      opacity: 0.4,
    },
    0.05,
    1440,
    900,
  );
  assert.ok(p.y >= 895);

  const wrapped = stepPetal(
    {
      x: 120,
      y: 920,
      size: 8,
      speedY: 40,
      driftX: 10,
      phase: 0,
      rotation: 0,
      rotationSpeed: 0.5,
      opacity: 0.4,
    },
    0.05,
    1440,
    900,
  );
  assert.equal(wrapped.y, -16);
});
