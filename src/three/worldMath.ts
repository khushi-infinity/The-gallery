export type WorldFormation = 'avenue' | 'ring';

export type AtmosphereId = 'morning' | 'azure' | 'sunburst' | 'dusk';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FramePlacement {
  index: number;
  position: Vec3;
  rotationY: number;
  width: number;
  height: number;
  side: -1 | 1;
}

export interface CameraTargetPose {
  eye: Vec3;
  lookAt: Vec3;
}

export interface WorldAtmosphereConfig {
  id: AtmosphereId;
  label: string;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: Vec3;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  lampGlow: number;
  exposure: number;
  petalTint: string;
  hudSurface: string;
  hudBorder: string;
  hudText: string;
  hudMuted: string;
  hudAccent: string;
  hudAccentInk: string;
}

export const AVENUE_START_Z = 10;
export const AVENUE_END_Z = -134;
export const AVENUE_LENGTH = AVENUE_START_Z - AVENUE_END_Z; // 144m strolling path
export const RING_CENTER_Z = -4;
export const RING_RADIUS = 14.5;

/**
 * Deterministic curved centerline X(z) of the Cubbon Park blossoming avenue.
 */
export function avenueCenterX(z: number): number {
  return Math.sin(z * 0.042) * 3.8 + Math.cos(z * 0.019) * 1.4;
}

/**
 * Derivative dX/dz of the avenue centerline, useful for orienting props and camera tangent.
 */
export function avenueTangentX(z: number): number {
  return Math.cos(z * 0.042) * 3.8 * 0.042 - Math.sin(z * 0.019) * 1.4 * 0.019;
}

/**
 * Gentle park meadow elevation outside the flat asphalt promenade.
 * The central avenue strip (|dx| <= 4.4) stays perfectly flush at y = 0.
 */
export function groundHeightAt(x: number, z: number): number {
  const cx = avenueCenterX(z);
  const distFromCenter = Math.abs(x - cx);
  if (distFromCenter <= 4.4) {
    return 0;
  }
  const t = Math.min(1, (distFromCenter - 4.4) / 14);
  const smooth = t * t * (3 - 2 * t);
  const undulation =
    (Math.sin(x * 0.11 + z * 0.09) * 0.45 + Math.cos(z * 0.07 - x * 0.05) * 0.35 + 0.55) *
    smooth;
  return Math.max(0, undulation);
}

/**
 * Deterministic pseudo-random generator (Mulberry32) so tree groves, petals, and
 * placements look organic while staying 100% reproducible across sessions and tests.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute world placement for all N Cubbon Park photo portals in either
 * "avenue" (staggered gently along both sides of the curved avenue) or
 * "ring" (a levitating 360-degree sanctuary halo around RING_CENTER_Z).
 */
export function computeFramePlacement(
  index: number,
  total: number,
  aspect: 'portrait' | 'landscape' | 'wide',
  formation: WorldFormation
): FramePlacement {
  const safeTotal = Math.max(1, total);
  const width = aspect === 'portrait' ? 2.55 : aspect === 'wide' ? 3.85 : 3.45;
  const height = aspect === 'portrait' ? 3.4 : aspect === 'wide' ? 2.2 : 2.58;
  const side: -1 | 1 = index % 2 === 0 ? -1 : 1;

  if (formation === 'ring') {
    const angle = (index / safeTotal) * Math.PI * 2 - Math.PI / 2;
    const centerX = avenueCenterX(RING_CENTER_Z);
    const x = centerX + Math.cos(angle) * RING_RADIUS;
    const z = RING_CENTER_Z + Math.sin(angle) * RING_RADIUS;
    // Slight rhythmic vertical wave around eye level
    const y = 2.75 + Math.sin(index * 1.15) * 0.28;
    // Face inward toward the center of the ring
    const rotationY = Math.atan2(centerX - x, RING_CENTER_Z - z);
    return {
      index,
      position: { x, y, z },
      rotationY,
      width,
      height,
      side,
    };
  }

  // Avenue Walk formation: staggered along the curved avenue from z = -1.5 down to z = -125
  const startFrameZ = -1.5;
  const spacing = 7.25;
  const z = startFrameZ - index * spacing;
  const centerX = avenueCenterX(z);
  const lateralOffset = side * (3.75 + (index % 3) * 0.35);
  const x = centerX + lateralOffset;
  const y = 2.58 + (index % 2 === 0 ? 0.16 : -0.06);

  // Angle slightly inward toward the approaching walker on the avenue
  const lookTargetZ = z + 5.6;
  const lookTargetX = avenueCenterX(lookTargetZ);
  const rotationY = Math.atan2(lookTargetX - x, lookTargetZ - z);

  return {
    index,
    position: { x, y, z },
    rotationY,
    width,
    height,
    side,
  };
}

/**
 * Computes the cruising camera eye and lookAt point for a normalized progress t in [0, 1].
 */
export function computeCruiseCamera(
  progress: number,
  formation: WorldFormation,
  yawOffset = 0,
  pitchOffset = 0
): CameraTargetPose {
  const clampedProgress = clamp(progress, 0, 1);

  if (formation === 'ring') {
    const centerX = avenueCenterX(RING_CENTER_Z);
    // Stand serenely near the sanctuary center and pan 360° across the glowing front faces
    const viewAngle = -Math.PI / 2 + clampedProgress * Math.PI * 2 + yawOffset;
    const eyeRadius = 1.6;
    const eyeX = centerX - Math.cos(viewAngle) * eyeRadius;
    const eyeZ = RING_CENTER_Z - Math.sin(viewAngle) * eyeRadius;
    const eyeY = 2.55;
    const lookX = centerX + Math.cos(viewAngle) * RING_RADIUS;
    const lookZ = RING_CENTER_Z + Math.sin(viewAngle) * RING_RADIUS;
    const lookY = clamp(2.65 + pitchOffset * 3.6, 1.0, 6.2);
    return {
      eye: { x: eyeX, y: eyeY, z: eyeZ },
      lookAt: { x: lookX, y: lookY, z: lookZ },
    };
  }

  // Avenue Walk cruising camera — stays squarely on the open central promenade
  const z = AVENUE_START_Z - clampedProgress * (AVENUE_LENGTH - 12);
  const x = avenueCenterX(z);
  const eyeY = 2.35;

  const lookAheadDist = 14;
  const aheadZ = z - lookAheadDist;
  const aheadX = avenueCenterX(aheadZ);

  const baseYaw = Math.atan2(aheadX - x, aheadZ - z);
  const finalYaw = baseYaw + clamp(yawOffset, -0.85, 0.85);
  const lookX = x + Math.sin(finalYaw) * lookAheadDist;
  const lookZ = z + Math.cos(finalYaw) * lookAheadDist;
  const lookY = clamp(2.5 + pitchOffset * 3.6, 0.85, 6.4);

  return {
    eye: { x, y: eyeY, z },
    lookAt: { x: lookX, y: lookY, z: lookZ },
  };
}

/**
 * Computes the ideal cinematic camera pose directly in front of a focused 3D photo portal,
 * framing the photograph cleanly in the upper-center viewport above the bottom whisper card.
 */
export function computeFrameFocusCamera(
  placement: FramePlacement,
  viewportAspect = 16 / 9
): CameraTargetPose {
  const baseDistance = Math.max(placement.height * 1.48, placement.width * 1.18);
  const narrowBoost = viewportAspect < 1 ? 1.42 : 1.0;
  const dist = baseDistance * narrowBoost;

  const normalX = Math.sin(placement.rotationY);
  const normalZ = Math.cos(placement.rotationY);

  return {
    eye: {
      x: placement.position.x + normalX * dist,
      y: placement.position.y - 0.36,
      z: placement.position.z + normalZ * dist,
    },
    lookAt: {
      x: placement.position.x,
      y: placement.position.y - 0.52,
      z: placement.position.z,
    },
  };
}

/**
 * Maps a frame index back to its approximate avenue progress [0, 1] so returning
 * from a focused photo keeps the camera smoothly positioned nearby.
 */
export function progressForFrameIndex(index: number, total: number, formation: WorldFormation): number {
  const safeTotal = Math.max(1, total);
  if (formation === 'ring') {
    return ((index % safeTotal) + safeTotal) % safeTotal / safeTotal;
  }
  const placement = computeFramePlacement(index, safeTotal, 'landscape', 'avenue');
  const desiredZ = placement.position.z + 6.4;
  return clamp((AVENUE_START_Z - desiredZ) / (AVENUE_LENGTH - 12), 0, 1);
}

/**
 * Frame-rate independent exponential damping helper.
 */
export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  const clampedDt = Math.min(Math.max(dt, 0), 0.1);
  return current + (target - current) * (1 - Math.exp(-lambda * clampedDt));
}

/**
 * Shortest-angle damped interpolation in radians.
 */
export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const clampedDt = Math.min(Math.max(dt, 0), 0.1);
  return current + diff * (1 - Math.exp(-lambda * clampedDt));
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export const WORLD_ATMOSPHERES: Record<AtmosphereId, WorldAtmosphereConfig> = {
  morning: {
    id: 'morning',
    label: 'Morning',
    skyTop: '#8db4d9',
    skyHorizon: '#f5dbe5',
    skyBottom: '#e5cfd8',
    fogColor: '#f3dce6',
    fogDensity: 0.0135,
    sunColor: '#fff2e2',
    sunIntensity: 2.45,
    sunPosition: { x: 26, y: 34, z: 18 },
    hemiSkyColor: '#d9e8f8',
    hemiGroundColor: '#5c664e',
    hemiIntensity: 1.05,
    rimColor: '#f6a8cc',
    rimIntensity: 0.72,
    lampGlow: 0.12,
    exposure: 1.08,
    petalTint: '#f29bc1',
    hudSurface: 'rgba(252, 246, 249, 0.94)',
    hudBorder: 'rgba(130, 52, 88, 0.2)',
    hudText: '#23151c',
    hudMuted: '#634956',
    hudAccent: '#a8245e',
    hudAccentInk: '#fff7fa',
  },
  azure: {
    id: 'azure',
    label: 'Azure',
    skyTop: '#2d6dc4',
    skyHorizon: '#a8cef2',
    skyBottom: '#d9e8f4',
    fogColor: '#b7d4ee',
    fogDensity: 0.0115,
    sunColor: '#fffaf0',
    sunIntensity: 2.75,
    sunPosition: { x: -24, y: 42, z: 22 },
    hemiSkyColor: '#8dc2f8',
    hemiGroundColor: '#4c6348',
    hemiIntensity: 1.12,
    rimColor: '#f08db9',
    rimIntensity: 0.65,
    lampGlow: 0.05,
    exposure: 1.06,
    petalTint: '#f48fc0',
    hudSurface: 'rgba(246, 250, 255, 0.94)',
    hudBorder: 'rgba(32, 82, 149, 0.22)',
    hudText: '#141d29',
    hudMuted: '#465872',
    hudAccent: '#1f5499',
    hudAccentInk: '#f6faff',
  },
  sunburst: {
    id: 'sunburst',
    label: 'Sunburst',
    skyTop: '#c4838a',
    skyHorizon: '#f8d2ad',
    skyBottom: '#e5b89e',
    fogColor: '#f2cba8',
    fogDensity: 0.0155,
    sunColor: '#ffd18c',
    sunIntensity: 3.1,
    sunPosition: { x: 18, y: 15, z: -64 },
    hemiSkyColor: '#f7cfa8',
    hemiGroundColor: '#5c4b3c',
    hemiIntensity: 0.95,
    rimColor: '#ffae7d',
    rimIntensity: 1.05,
    lampGlow: 0.45,
    exposure: 1.12,
    petalTint: '#f7a5bd',
    hudSurface: 'rgba(253, 247, 240, 0.94)',
    hudBorder: 'rgba(143, 49, 80, 0.22)',
    hudText: '#261815',
    hudMuted: '#684e46',
    hudAccent: '#963150',
    hudAccentInk: '#fff7f2',
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    skyTop: '#161124',
    skyHorizon: '#4e2742',
    skyBottom: '#261422',
    fogColor: '#361b30',
    fogDensity: 0.0175,
    sunColor: '#f398c2',
    sunIntensity: 1.35,
    sunPosition: { x: -28, y: 18, z: -48 },
    hemiSkyColor: '#6f426b',
    hemiGroundColor: '#251a24',
    hemiIntensity: 0.85,
    rimColor: '#ff96c9',
    rimIntensity: 1.15,
    lampGlow: 2.3,
    exposure: 1.05,
    petalTint: '#f3a4cb',
    hudSurface: 'rgba(26, 17, 25, 0.94)',
    hudBorder: 'rgba(235, 154, 192, 0.24)',
    hudText: '#f8edf3',
    hudMuted: '#c5a8b6',
    hudAccent: '#e68ab6',
    hudAccentInk: '#1a1017',
  },
};

export const ATMOSPHERE_ORDER: AtmosphereId[] = ['morning', 'azure', 'sunburst', 'dusk'];
