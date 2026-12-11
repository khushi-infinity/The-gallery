export type ThemePolarity = 'light' | 'dark';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HslColor {
  h: number;
  s: number;
  l: number;
}

export interface PaletteSwatch {
  name: string;
  hex: string;
  role: string;
  contrastOnCanvas: number;
}

export interface VisualTheme {
  id: string;
  name: string;
  polarity: ThemePolarity;
  canvas: string;
  surface: string;
  surfaceElevated: string;
  ink: string;
  inkMuted: string;
  border: string;
  accent: string;
  accentInk: string;
  petalTint: string;
  swatches: PaletteSwatch[];
}

export type PlateCategory =
  | 'All'
  | 'Park Life'
  | 'Canopy'
  | 'Sky & Light'
  | 'Details';

export interface GalleryPlate {
  id: string;
  plateNumber: string;
  title: string;
  subtitle: string;
  category: Exclude<PlateCategory, 'All'>;
  imageUrl: string;
  alt: string;
  year: string;
  location: string;
  medium: string;
  camera: string;
  dimensions: string;
  aspect: 'wide' | 'portrait' | 'landscape';
  imageScaleClass?: string;
  poem: string;
  isCustom?: boolean;
}

export interface PetalParticle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftX: number;
  phase: number;
  rotation: number;
  rotationSpeed: number;
  opacity: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const toHex = (n: number) =>
    clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const int = Number.parseInt(normalized, 16);
  if (Number.isNaN(int)) {
    return { r: 30, g: 21, b: 26 };
  }
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255,
  };
}

export function rgbToHsl({ r, g, b }: RgbColor): HslColor {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: Math.round(l * 1000) / 10 };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;

  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }

  return {
    h: Math.round((h / 6) * 360),
    s: Math.round(s * 1000) / 10,
    l: Math.round(l * 1000) / 10,
  };
}

export function hslToRgb({ h, s, l }: HslColor): RgbColor {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;

  if (sn === 0) {
    const gray = Math.round(ln * 255);
    return { r: gray, g: gray, b: gray };
  }

  const hue2rgb = (p: number, q: number, t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;

  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

export function hslToHex(hsl: HslColor): string {
  return rgbToHex(hslToRgb(hsl));
}

export function getRelativeLuminance(rgb: RgbColor): number {
  const toLinear = (channel: number) => {
    const c = clamp(channel, 0, 255) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexToRgb(hexA));
  const lumB = getRelativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function ensureContrast(
  targetHsl: HslColor,
  againstHex: string,
  minRatio: number,
  direction: 'darker' | 'lighter',
): string {
  let candidate: HslColor = { ...targetHsl };
  let hex = hslToHex(candidate);

  for (let step = 0; step < 96; step++) {
    if (getContrastRatio(hex, againstHex) >= minRatio) {
      return hex;
    }
    candidate = {
      ...candidate,
      l:
        direction === 'darker'
          ? clamp(candidate.l - 1.5, 4, 96)
          : clamp(candidate.l + 1.5, 4, 96),
    };
    hex = hslToHex(candidate);
  }

  return direction === 'darker' ? '#120C10' : '#FCF8F9';
}

export function namePigment(hex: string): string {
  const { h, s, l } = rgbToHsl(hexToRgb(hex));

  if (l <= 14) return s < 15 ? 'Canopy Bark' : 'Midnight Plum';
  if (l >= 91) return s < 14 ? 'Petal Cotton' : 'Blush Mist';
  if (s < 11) {
    if (l < 35) return 'Dappled Shade';
    if (l < 62) return 'Stone Path';
    return 'Morning Haze';
  }

  if (h < 18 || h >= 346) return l < 42 ? 'Deep Rosehip' : 'Zinnia Coral';
  if (h < 46) return l < 42 ? 'Sunlit Bark' : 'Golden Pollen';
  if (h < 78) return l < 45 ? 'Canopy Moss' : 'Sunbeam Grass';
  if (h < 162) return l < 36 ? 'Cubbon Foliage' : 'Park Fern';
  if (h < 210) return l < 38 ? 'Shadow Pine' : 'Morning Air';
  if (h < 252) return l < 42 ? 'Bengaluru Sky' : 'Azure Canopy';
  if (h < 298) return l < 40 ? 'Twilight Mauve' : 'Lavender Bloom';
  return l < 42 ? 'Tabebuia Crimson' : 'Trumpet Petal';
}

function colorDistance(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Pure deterministic theme synthesis from RGB pixel samples.
 * Enforces 60-30-10 neutral/structural/accent balance and WCAG AA contrast.
 */
export function synthesizeThemeFromSamples(
  samples: RgbColor[],
  polarity: ThemePolarity,
  themeName = 'Custom Blossom Study',
  themeId = 'custom',
): VisualTheme {
  const validSamples =
    samples.length > 0 ? samples : [{ r: 168, g: 36, b: 94 }];

  const buckets = new Map<
    string,
    { count: number; rSum: number; gSum: number; bSum: number }
  >();

  for (const px of validSamples) {
    const key = `${px.r >> 4}-${px.g >> 4}-${px.b >> 4}`;
    const current = buckets.get(key);
    if (current) {
      current.count += 1;
      current.rSum += px.r;
      current.gSum += px.g;
      current.bSum += px.b;
    } else {
      buckets.set(key, { count: 1, rSum: px.r, gSum: px.g, bSum: px.b });
    }
  }

  const rankedClusters = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .map((bucket) => ({
      count: bucket.count,
      rgb: {
        r: Math.round(bucket.rSum / bucket.count),
        g: Math.round(bucket.gSum / bucket.count),
        b: Math.round(bucket.bSum / bucket.count),
      },
    }));

  const distinctPigments: RgbColor[] = [];
  for (const cluster of rankedClusters) {
    if (distinctPigments.length >= 5) break;
    const isDistinct = distinctPigments.every(
      (existing) => colorDistance(existing, cluster.rgb) >= 34,
    );
    if (isDistinct) {
      distinctPigments.push(cluster.rgb);
    }
  }
  while (distinctPigments.length < 5) {
    const base = distinctPigments[0] ?? validSamples[0];
    const baseHsl = rgbToHsl(base);
    const offsetL = clamp(18 + distinctPigments.length * 16, 12, 88);
    distinctPigments.push(
      hslToRgb({
        h: baseHsl.h,
        s: clamp(baseHsl.s * 0.65, 6, 48),
        l: offsetL,
      }),
    );
  }

  // Prefer expressive blossom or sky hues over pure dark/white areas
  const sortedByChroma = [...distinctPigments]
    .map((rgb) => ({ rgb, hsl: rgbToHsl(rgb) }))
    .sort((a, b) => {
      const scoreA = a.hsl.s * (1 - Math.abs(a.hsl.l - 50) / 62);
      const scoreB = b.hsl.s * (1 - Math.abs(b.hsl.l - 50) / 62);
      return scoreB - scoreA;
    });

  const primaryHsl = sortedByChroma[0]?.hsl ?? { h: 334, s: 52, l: 44 };
  const baseHue = primaryHsl.h;
  const neutralSat = clamp(primaryHsl.s * 0.12, 2, 5);
  const accentSat = clamp(primaryHsl.s, 26, 62);

  const isLight = polarity === 'light';

  const canvas = hslToHex({
    h: baseHue,
    s: neutralSat,
    l: isLight ? 97.5 : 6.5,
  });

  const surface = hslToHex({
    h: baseHue,
    s: clamp(neutralSat + 2, 3, 7),
    l: isLight ? 93.5 : 11,
  });

  const surfaceElevated = hslToHex({
    h: baseHue,
    s: clamp(neutralSat * 0.6, 1, 4),
    l: isLight ? 99.6 : 14.5,
  });

  const border = hslToHex({
    h: baseHue,
    s: clamp(neutralSat + 3, 3, 9),
    l: isLight ? 86 : 21,
  });

  const ink = ensureContrast(
    { h: baseHue, s: clamp(neutralSat + 4, 4, 14), l: isLight ? 11 : 94 },
    canvas,
    10.5,
    isLight ? 'darker' : 'lighter',
  );

  const inkMuted = ensureContrast(
    { h: baseHue, s: clamp(neutralSat + 5, 4, 14), l: isLight ? 35 : 70 },
    canvas,
    4.8,
    isLight ? 'darker' : 'lighter',
  );

  const accent = ensureContrast(
    {
      h: baseHue,
      s: accentSat,
      l: isLight ? 37 : 76,
    },
    canvas,
    4.6,
    isLight ? 'darker' : 'lighter',
  );

  const accentLum = getRelativeLuminance(hexToRgb(accent));
  const accentInk = accentLum > 0.34 ? '#120C10' : '#FCF8F9';

  const petalTint = hslToHex({
    h: primaryHsl.h,
    s: clamp(primaryHsl.s, 36, 70),
    l: isLight ? 68 : 74,
  });

  const swatchRoles = [
    'Canopy Tone',
    'Shadow Depth',
    'Blossom Midtone',
    'Light Wash',
    'Focal Accent',
  ];

  const rawSwatches = [
    ...distinctPigments.slice(0, 4).map((rgb) => rgbToHex(rgb)),
    accent,
  ];

  const seenHex = new Set<string>();
  const swatches: PaletteSwatch[] = rawSwatches.map((hex, index) => {
    let resolvedHex = hex;
    if (seenHex.has(resolvedHex)) {
      const shifted = rgbToHsl(hexToRgb(hex));
      resolvedHex = hslToHex({
        h: shifted.h,
        s: clamp(shifted.s, 4, 52),
        l: clamp(((shifted.l + 18 * (index + 1)) % 80) + 12, 12, 88),
      });
    }
    seenHex.add(resolvedHex);
    return {
      name: namePigment(resolvedHex),
      hex: resolvedHex,
      role: swatchRoles[index] ?? 'Tonal Note',
      contrastOnCanvas: getContrastRatio(resolvedHex, canvas),
    };
  });

  return {
    id: themeId,
    name: themeName,
    polarity,
    canvas,
    surface,
    surfaceElevated,
    ink,
    inkMuted,
    border,
    accent,
    accentInk,
    petalTint,
    swatches,
  };
}

export function detectPreferredPolarity(samples: RgbColor[]): ThemePolarity {
  if (samples.length === 0) return 'light';
  const avgLum =
    samples.reduce((sum, px) => sum + getRelativeLuminance(px), 0) /
    samples.length;
  return avgLum < 0.2 ? 'dark' : 'light';
}

export function filterPlates(
  plates: GalleryPlate[],
  category: PlateCategory,
): GalleryPlate[] {
  if (category === 'All') return plates;
  return plates.filter((plate) => plate.category === category);
}

export function getNextPlateIndex(
  currentIndex: number,
  direction: 1 | -1,
  total: number,
): number {
  if (total <= 0) return 0;
  return (currentIndex + direction + total) % total;
}

export function formatContrastRatio(ratio: number): string {
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Pure deterministic step for falling Tabebuia blossom petals.
 * Wraps cleanly at viewport bounds so petals continuously drift without leaks.
 */
export function stepPetal(
  petal: PetalParticle,
  dtSeconds: number,
  viewportWidth: number,
  viewportHeight: number,
): PetalParticle {
  const safeDt = clamp(dtSeconds, 0, 0.05);
  const nextPhase = petal.phase + safeDt * 1.4;
  let nextY = petal.y + petal.speedY * safeDt;
  let nextX = petal.x + (petal.driftX + Math.sin(nextPhase) * 18) * safeDt;

  if (nextY > viewportHeight + petal.size * 2) {
    nextY = -petal.size * 2;
    nextX = ((nextX % viewportWidth) + viewportWidth) % viewportWidth;
  }
  if (nextX > viewportWidth + petal.size * 2) {
    nextX = -petal.size * 2;
  } else if (nextX < -petal.size * 2) {
    nextX = viewportWidth + petal.size * 2;
  }

  return {
    ...petal,
    x: nextX,
    y: nextY,
    phase: nextPhase,
    rotation: petal.rotation + petal.rotationSpeed * safeDt,
  };
}

export function samplePixelsFromImage(
  img: HTMLImageElement,
  gridSize = 24,
): RgbColor[] {
  const canvas = document.createElement('canvas');
  canvas.width = gridSize;
  canvas.height = gridSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, gridSize, gridSize);
  const { data } = ctx.getImageData(0, 0, gridSize, gridSize);
  const samples: RgbColor[] = [];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;
    samples.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
  }
  return samples;
}
