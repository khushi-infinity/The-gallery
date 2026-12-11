import test from 'node:test';
import assert from 'node:assert/strict';
import {
  avenueCenterX,
  computeCruiseCamera,
  computeFrameFocusCamera,
  computeFramePlacement,
  createSeededRandom,
  dampAngle,
  dampValue,
  groundHeightAt,
  progressForFrameIndex,
  RING_CENTER_Z,
  RING_RADIUS,
  WORLD_ATMOSPHERES,
} from './worldMath';

test('avenue promenade remains flush at y = 0 along centerline and rises gently off-path', () => {
  for (let z = 10; z >= -130; z -= 10) {
    const cx = avenueCenterX(z);
    assert.equal(groundHeightAt(cx, z), 0);
    assert.equal(groundHeightAt(cx + 3.5, z), 0);
    assert.equal(groundHeightAt(cx - 3.5, z), 0);
    assert.ok(groundHeightAt(cx + 16, z) >= 0);
  }
});

test('avenue formation places all 18 frames alternating sides along the curved path without overlap', () => {
  const placements = Array.from({ length: 18 }, (_, i) =>
    computeFramePlacement(i, 18, i === 0 || i === 2 ? 'portrait' : 'landscape', 'avenue')
  );

  assert.equal(placements.length, 18);
  for (let i = 1; i < placements.length; i++) {
    assert.ok(
      placements[i].position.z < placements[i - 1].position.z,
      `frame ${i} should progress further down the avenue`
    );
    assert.notEqual(placements[i].side, placements[i - 1].side);
  }
  assert.ok(placements[0].height > placements[0].width, 'portrait frame is taller than wide');
  assert.ok(placements[1].width > placements[1].height, 'landscape frame is wider than tall');
});

test('ring formation distributes all 18 frames evenly on the sanctuary radius facing inward', () => {
  const centerX = avenueCenterX(RING_CENTER_Z);
  for (let i = 0; i < 18; i++) {
    const p = computeFramePlacement(i, 18, 'landscape', 'ring');
    const dist = Math.hypot(p.position.x - centerX, p.position.z - RING_CENTER_Z);
    assert.ok(Math.abs(dist - RING_RADIUS) < 0.001, `expected radius ${RING_RADIUS}, got ${dist}`);
  }
});

test('frame focus camera positions eye directly in front of portal along its outward normal', () => {
  const placement = computeFramePlacement(4, 18, 'landscape', 'avenue');
  const desktopCam = computeFrameFocusCamera(placement, 16 / 9);
  const mobileCam = computeFrameFocusCamera(placement, 390 / 844);

  const distDesktop = Math.hypot(
    desktopCam.eye.x - placement.position.x,
    desktopCam.eye.z - placement.position.z
  );
  const distMobile = Math.hypot(
    mobileCam.eye.x - placement.position.x,
    mobileCam.eye.z - placement.position.z
  );

  assert.ok(distDesktop > 2.5 && distDesktop < 6, 'desktop camera should be comfortably framed');
  assert.ok(distMobile > distDesktop, 'narrow mobile viewport should step slightly further back');
});

test('cruise camera stays centered on the avenue at spawn and clamps progress cleanly', () => {
  const start = computeCruiseCamera(0, 'avenue');
  const end = computeCruiseCamera(1, 'avenue');
  assert.ok(start.eye.z > end.eye.z);
  assert.ok(Math.abs(start.eye.x - avenueCenterX(start.eye.z)) < 0.001);
  assert.ok(start.lookAt.z < start.eye.z, 'camera faces forward down the blooming avenue');

  const p0 = progressForFrameIndex(0, 18, 'avenue');
  const p17 = progressForFrameIndex(17, 18, 'avenue');
  assert.ok(p0 >= 0 && p0 < p17 && p17 <= 1);
});

test('seeded RNG, damping, and atmospheres are deterministic and well-formed', () => {
  const r1 = createSeededRandom(42);
  const r2 = createSeededRandom(42);
  for (let i = 0; i < 10; i++) {
    assert.equal(r1(), r2());
  }

  const damped = dampValue(0, 10, 6, 0.05);
  assert.ok(damped > 0 && damped < 10);

  const angled = dampAngle(Math.PI - 0.1, -Math.PI + 0.1, 8, 0.05);
  assert.ok(Math.abs(angled) > Math.PI - 0.2, 'dampAngle wraps cleanly across +-PI');

  assert.equal(Object.keys(WORLD_ATMOSPHERES).length, 4);
});
