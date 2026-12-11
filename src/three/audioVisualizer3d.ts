import * as THREE from 'three';
import { avenueCenterX, createSeededRandom, RING_CENTER_Z, type WorldFormation } from './worldMath';
import type { AudioReactiveFrame } from '../utils/musicTheory';

export interface AudioVisualizer3DHandle {
  group: THREE.Group;
  update: (
    elapsed: number,
    dt: number,
    cameraX: number,
    cameraZ: number,
    formation: WorldFormation,
    audio: AudioReactiveFrame
  ) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

interface MoteState {
  angle: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
  zOffset: number;
}

/**
 * Sculptural 3D audio-reactive botanical & light elements woven into Cubbon Park:
 * 1. 48-reed Floating Luminous Blossom Halo floating gently in the canopy ahead/above
 * 2. Expanding Bass Beat Ripple Rings glowing softly over the dappled avenue surface
 * 3. 110 Dancing Musical Firefly Motes rising from the meadow in sync with treble & mid peaks
 */
export function createAudioVisualizer3D(): AudioVisualizer3DHandle {
  const group = new THREE.Group();

  // 1. 48-Reed Floating Harmonic Halo (24 symmetric frequency pairs)
  const reedCount = 48;
  const reedGeo = new THREE.CylinderGeometry(0.032, 0.045, 1.0, 6);
  const reedMat = new THREE.MeshStandardMaterial({
    color: '#ffe3f1',
    emissive: '#f27bb6',
    emissiveIntensity: 0.75,
    roughness: 0.25,
    metalness: 0.65,
    transparent: true,
    opacity: 0.92,
  });

  const haloMesh = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  haloMesh.frustumCulled = false;

  const haloPalette = ['#f8b8d8', '#ef82b8', '#ffd8e9', '#e66ba8', '#ffcf9e'];
  for (let i = 0; i < reedCount; i++) {
    _color.set(haloPalette[i % haloPalette.length]);
    haloMesh.setColorAt(i, _color);
  }
  if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true;

  const haloGroup = new THREE.Group();
  haloGroup.add(haloMesh);
  group.add(haloGroup);

  // 2. Three Concentric Bass-Pulse Ground Ripple Rings along the avenue ahead of walker
  const rippleGeo = new THREE.RingGeometry(0.88, 1.0, 48);
  rippleGeo.rotateX(-Math.PI / 2);

  const ripples: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    phase: number;
  }> = [];

  for (let r = 0; r < 3; r++) {
    const mat = new THREE.MeshBasicMaterial({
      color: r === 1 ? '#ffd0a6' : '#f799c8',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(rippleGeo, mat);
    mesh.position.y = 0.075;
    group.add(mesh);
    ripples.push({ mesh, mat, phase: r / 3 });
  }

  // 3. 110 Glowing Musical Firefly Motes drifting through the avenue & canopy
  const moteCount = 110;
  const moteGeo = new THREE.OctahedronGeometry(0.065, 0);
  const moteMat = new THREE.MeshBasicMaterial({
    color: '#ffe8f5',
    transparent: true,
    opacity: 0.85,
  });
  const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  motesMesh.frustumCulled = false;

  const rand = createSeededRandom(88421);
  const moteStates: MoteState[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteStates.push({
      angle: rand() * Math.PI * 2,
      radius: 1.5 + rand() * 11.5,
      baseY: 0.7 + rand() * 5.2,
      speed: 0.35 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      zOffset: 4 - rand() * 28,
    });
    _color.set(i % 3 === 0 ? '#ffd89e' : '#ffb8df');
    motesMesh.setColorAt(i, _color);
  }
  if (motesMesh.instanceColor) motesMesh.instanceColor.needsUpdate = true;
  group.add(motesMesh);

  let visAlpha = 0;
  let rippleClock = 0;

  const update = (
    elapsed: number,
    dt: number,
    cameraX: number,
    cameraZ: number,
    formation: WorldFormation,
    audio: AudioReactiveFrame
  ) => {
    const stepDt = Math.min(dt, 0.085);
    const targetVis = audio.active ? 1 : 0;
    visAlpha += (targetVis - visAlpha) * (1 - Math.exp(-5.5 * stepDt));

    group.visible = visAlpha > 0.015;
    if (!group.visible) return;

    // Position the Floating Harmonic Halo gracefully inside the upper clearing
    const haloZ = formation === 'ring' ? RING_CENTER_Z : cameraZ - 14.5;
    const haloX = avenueCenterX(haloZ);
    const haloRadius = formation === 'ring' ? 7.8 : 4.2;
    const haloY = formation === 'ring' ? 5.9 : 5.3;

    haloGroup.position.set(haloX, haloY + Math.sin(elapsed * 0.9) * 0.16, haloZ);
    haloGroup.rotation.y = elapsed * 0.24;

    reedMat.opacity = visAlpha * (0.65 + audio.overall * 0.35);
    reedMat.emissiveIntensity = 0.55 + audio.beatPulse * 1.45 + audio.treble * 0.6;

    const bars = audio.bars;
    const barLen = bars.length;

    for (let i = 0; i < reedCount; i++) {
      // Mirror 24 bars across 48 reeds for natural botanical radial symmetry
      const mirroredIdx = i < barLen ? i : reedCount - 1 - i;
      const energy = bars[mirroredIdx % barLen] || 0;

      const angle = (i / reedCount) * Math.PI * 2;
      const r = haloRadius + audio.beatPulse * 0.45 + energy * 0.35;
      const height = Math.max(0.18, (0.28 + energy * 2.45 + audio.beatPulse * 0.4) * visAlpha);

      _dummy.position.set(Math.cos(angle) * r, height * 0.25, Math.sin(angle) * r);
      _dummy.rotation.set(0, -angle, Math.sin(elapsed * 1.4 + i * 0.3) * 0.12);
      _dummy.scale.set(1 + audio.bass * 0.35, height, 1 + audio.bass * 0.35);
      _dummy.updateMatrix();
      haloMesh.setMatrixAt(i, _dummy.matrix);
    }
    haloMesh.instanceMatrix.needsUpdate = true;

    // Expanding Beat Ripple Rings resting gently over the dappled park promenade
    rippleClock += stepDt * (0.42 + audio.bass * 0.95);
    const rippleCenterZ = formation === 'ring' ? RING_CENTER_Z : cameraZ - 9.5;
    const rippleCenterX = avenueCenterX(rippleCenterZ);

    for (let r = 0; r < ripples.length; r++) {
      const rp = ripples[r];
      const life = (rippleClock + rp.phase) % 1;
      const maxRad = formation === 'ring' ? 11.5 : 4.2;
      const rad = 0.6 + life * maxRad;
      rp.mesh.position.set(rippleCenterX, 0.08 + r * 0.004, rippleCenterZ);
      rp.mesh.scale.set(rad, 1, rad);
      const fade = Math.sin(life * Math.PI);
      rp.mat.opacity = visAlpha * fade * (0.14 + audio.beatPulse * 0.46);
    }

    // Dancing Musical Firefly Motes around the walker & blossoms
    moteMat.opacity = visAlpha * (0.45 + audio.treble * 0.5 + audio.mid * 0.2);
    const anchorZ = formation === 'ring' ? RING_CENTER_Z : cameraZ;
    const anchorX = formation === 'ring' ? avenueCenterX(RING_CENTER_Z) : cameraX;

    for (let i = 0; i < moteCount; i++) {
      const m = moteStates[i];
      const bandEnergy = bars[i % barLen] || 0;
      const a = m.angle + elapsed * m.speed * (0.45 + audio.mid * 0.7);
      const y = m.baseY + Math.sin(elapsed * 1.6 + m.phase) * 0.55 + bandEnergy * 1.2;
      const x =
        formation === 'ring'
          ? anchorX + Math.cos(a) * m.radius
          : avenueCenterX(anchorZ + m.zOffset) + Math.cos(a) * Math.min(7.5, m.radius);
      const z =
        formation === 'ring'
          ? anchorZ + Math.sin(a) * m.radius
          : anchorZ + m.zOffset + Math.sin(a) * 1.8;

      const s = (0.55 + bandEnergy * 1.55 + audio.beatPulse * 0.55) * visAlpha;
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(elapsed + m.phase, elapsed * 0.7, 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      motesMesh.setMatrixAt(i, _dummy.matrix);
    }
    motesMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    reedGeo.dispose();
    reedMat.dispose();
    rippleGeo.dispose();
    ripples.forEach((r) => r.mat.dispose());
    moteGeo.dispose();
    moteMat.dispose();
  };

  return { group, update, dispose };
}
