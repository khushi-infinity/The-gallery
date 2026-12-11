import * as THREE from 'three';
import type { GalleryPlate } from '../utils/themeEngine';
import type { AudioReactiveFrame } from '../utils/musicTheory';
import {
  computeFramePlacement,
  dampAngle,
  dampValue,
  groundHeightAt,
  type FramePlacement,
  type WorldFormation,
} from './worldMath';

export interface PortalEntry {
  index: number;
  plate: GalleryPlate;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  photoMaterial: THREE.MeshStandardMaterial;
  trimMaterial: THREE.MeshStandardMaterial;
  shadowMesh: THREE.Mesh;
  currentPlacement: FramePlacement;
  targetPlacement: FramePlacement;
  floatPhase: number;
  hoverAmount: number;
}

export interface PhotoPortalsHandle {
  group: THREE.Group;
  hitTargets: THREE.Mesh[];
  entries: PortalEntry[];
  setFormation: (formation: WorldFormation) => void;
  getPlacement: (index: number) => FramePlacement;
  update: (
    elapsed: number,
    dt: number,
    hoveredIndex: number | null,
    focusedIndex: number | null,
    duskGlow: number,
    audio?: AudioReactiveFrame
  ) => void;
  dispose: () => void;
}

/**
 * Stages all 18 Cubbon Park photographs as sculptural 5-part 3D Memory Portals
 * (photo canvas + 4-rail rosewood outer frame + brushed brass inner trim +
 * linen back plate + grounded contact shadow disc).
 */
export function createPhotoPortals(
  plates: GalleryPlate[],
  contactShadowTexture: THREE.Texture,
  maxAnisotropy: number,
  initialFormation: WorldFormation,
  onTextureReady?: () => void
): PhotoPortalsHandle {
  const group = new THREE.Group();
  const hitTargets: THREE.Mesh[] = [];
  const entries: PortalEntry[] = [];
  const loadedTextures: THREE.Texture[] = [];

  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  const woodMaterial = new THREE.MeshStandardMaterial({
    color: '#2d1c22',
    roughness: 0.52,
    metalness: 0.08,
  });

  const backMaterial = new THREE.MeshStandardMaterial({
    color: '#20151a',
    roughness: 0.88,
    metalness: 0.02,
  });

  const shadowMaterial = new THREE.MeshBasicMaterial({
    map: contactShadowTexture,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const baseShadowGeo = new THREE.PlaneGeometry(3.2, 2.2);
  baseShadowGeo.rotateX(-Math.PI / 2);

  plates.forEach((plate, index) => {
    const placement = computeFramePlacement(index, plates.length, plate.aspect, initialFormation);
    const { width, height } = placement;

    const root = new THREE.Group();
    root.position.set(placement.position.x, placement.position.y, placement.position.z);
    root.rotation.y = placement.rotationY;

    // Load the real Cubbon Park photograph with crisp SRGB fidelity
    const photoTex = loader.load(
      plate.imageUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = aniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        onTextureReady?.();
      },
      undefined,
      () => {
        onTextureReady?.();
      }
    );
    photoTex.colorSpace = THREE.SRGBColorSpace;
    photoTex.anisotropy = aniso;
    loadedTextures.push(photoTex);

    // 1. Primary Photograph Plane (front & rear faces so walking past or orbiting never shows a blank slab)
    const photoMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: photoTex,
      emissive: '#ffffff',
      emissiveMap: photoTex,
      emissiveIntensity: 0.14,
      roughness: 0.62,
      metalness: 0.0,
    });
    const photoGeo = new THREE.PlaneGeometry(width, height);
    const photoMesh = new THREE.Mesh(photoGeo, photoMaterial);
    photoMesh.position.z = 0.056;
    photoMesh.userData.frameIndex = index;
    root.add(photoMesh);
    hitTargets.push(photoMesh);

    const rearPhotoMesh = new THREE.Mesh(photoGeo, photoMaterial);
    rearPhotoMesh.position.z = -0.028;
    rearPhotoMesh.rotation.y = Math.PI;
    rearPhotoMesh.userData.frameIndex = index;
    root.add(rearPhotoMesh);
    hitTargets.push(rearPhotoMesh);

    // 2. Sculpted Archival Core Plate tucked cleanly between front & rear photographs
    const backGeo = new THREE.BoxGeometry(width + 0.08, height + 0.08, 0.055);
    const backMesh = new THREE.Mesh(backGeo, backMaterial);
    backMesh.position.z = 0.014;
    backMesh.castShadow = true;
    root.add(backMesh);

    // 3. Brushed Rose-Brass Inner Fillet Trim (catches RoomEnvironment highlights + hover glow)
    const trimMaterial = new THREE.MeshStandardMaterial({
      color: '#d8b08c',
      emissive: '#e98bb8',
      emissiveIntensity: 0.06,
      roughness: 0.24,
      metalness: 0.84,
    });
    const trimDepth = 0.075;
    const trimThickness = 0.028;

    const hTrimGeo = new THREE.BoxGeometry(width + trimThickness * 2, trimThickness, trimDepth);
    const vTrimGeo = new THREE.BoxGeometry(trimThickness, height + trimThickness * 2, trimDepth);

    const topTrim = new THREE.Mesh(hTrimGeo, trimMaterial);
    topTrim.position.set(0, height / 2 + trimThickness / 2, 0.036);
    root.add(topTrim);

    const botTrim = new THREE.Mesh(hTrimGeo, trimMaterial);
    botTrim.position.set(0, -(height / 2 + trimThickness / 2), 0.036);
    root.add(botTrim);

    const leftTrim = new THREE.Mesh(vTrimGeo, trimMaterial);
    leftTrim.position.set(-(width / 2 + trimThickness / 2), 0, 0.036);
    root.add(leftTrim);

    const rightTrim = new THREE.Mesh(vTrimGeo, trimMaterial);
    rightTrim.position.set(width / 2 + trimThickness / 2, 0, 0.036);
    root.add(rightTrim);

    // 4. Outer Rosewood Architectural Frame Rails (gives crisp silhouette depth)
    const railThick = 0.075;
    const railDepth = 0.11;
    const hRailGeo = new THREE.BoxGeometry(width + (trimThickness + railThick) * 2, railThick, railDepth);
    const vRailGeo = new THREE.BoxGeometry(railThick, height + trimThickness * 2, railDepth);

    const topRail = new THREE.Mesh(hRailGeo, woodMaterial);
    topRail.position.set(0, height / 2 + trimThickness + railThick / 2, 0.02);
    topRail.castShadow = true;
    root.add(topRail);

    const botRail = new THREE.Mesh(hRailGeo, woodMaterial);
    botRail.position.set(0, -(height / 2 + trimThickness + railThick / 2), 0.02);
    botRail.castShadow = true;
    root.add(botRail);

    const leftRail = new THREE.Mesh(vRailGeo, woodMaterial);
    leftRail.position.set(-(width / 2 + trimThickness + railThick / 2), 0, 0.02);
    leftRail.castShadow = true;
    root.add(leftRail);

    const rightRail = new THREE.Mesh(vRailGeo, woodMaterial);
    rightRail.position.set(width / 2 + trimThickness + railThick / 2, 0, 0.02);
    rightRail.castShadow = true;
    root.add(rightRail);

    // 5. Soft Contact Shadow Grounding Disc on the park floor below
    const shadowMesh = new THREE.Mesh(baseShadowGeo, shadowMaterial);
    const floorY = groundHeightAt(placement.position.x, placement.position.z);
    shadowMesh.position.set(placement.position.x, floorY + 0.06, placement.position.z);
    group.add(shadowMesh);

    group.add(root);

    entries.push({
      index,
      plate,
      root,
      hitMesh: photoMesh,
      photoMaterial,
      trimMaterial,
      shadowMesh,
      currentPlacement: {
        ...placement,
        position: { ...placement.position },
      },
      targetPlacement: {
        ...placement,
        position: { ...placement.position },
      },
      floatPhase: index * 0.87,
      hoverAmount: 0,
    });
  });

  const setFormation = (formation: WorldFormation) => {
    entries.forEach((entry) => {
      entry.targetPlacement = computeFramePlacement(
        entry.index,
        entries.length,
        entry.plate.aspect,
        formation
      );
    });
  };

  const getPlacement = (index: number): FramePlacement => {
    const safeIdx = ((index % entries.length) + entries.length) % entries.length;
    return entries[safeIdx].targetPlacement;
  };

  const update = (
    elapsed: number,
    dt: number,
    hoveredIndex: number | null,
    focusedIndex: number | null,
    duskGlow: number,
    audio?: AudioReactiveFrame
  ) => {
    const audioActive = audio?.active ?? false;
    const beatPulse = audioActive ? audio!.beatPulse : 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const cur = e.currentPlacement;
      const tgt = e.targetPlacement;

      cur.position.x = dampValue(cur.position.x, tgt.position.x, 4.4, dt);
      cur.position.y = dampValue(cur.position.y, tgt.position.y, 4.4, dt);
      cur.position.z = dampValue(cur.position.z, tgt.position.z, 4.4, dt);
      cur.rotationY = dampAngle(cur.rotationY, tgt.rotationY, 4.6, dt);

      const isFocused = focusedIndex === e.index;
      const isHovered = hoveredIndex === e.index;
      const targetHover = isFocused ? 1 : isHovered ? 0.72 : 0;
      e.hoverAmount = dampValue(e.hoverAmount, targetHover, 9.0, dt);

      const bandEnergy = audioActive ? audio!.bars[i % audio!.bars.length] || 0 : 0;
      const musicLift = isFocused ? beatPulse * 0.025 : bandEnergy * 0.24 + beatPulse * 0.08;

      // Gentle levitating hover breath + musical frequency lift
      const floatAmp = isFocused ? 0.025 : 0.095;
      const floatY = Math.sin(elapsed * 0.95 + e.floatPhase) * floatAmp + musicLift;
      const tiltZ = isFocused
        ? 0
        : Math.cos(elapsed * 0.65 + e.floatPhase) * (0.012 + bandEnergy * 0.018);

      e.root.position.set(
        cur.position.x,
        cur.position.y + floatY + e.hoverAmount * 0.06,
        cur.position.z
      );
      e.root.rotation.set(0, cur.rotationY, tiltZ);

      const scale = 1 + e.hoverAmount * 0.035 + (isFocused ? 0 : beatPulse * 0.026);
      e.root.scale.setScalar(scale);

      // Keep photographs luminous & make brushed rose-brass trims dance with each frequency band
      e.photoMaterial.emissiveIntensity =
        0.14 + duskGlow * 0.22 + e.hoverAmount * 0.09 + bandEnergy * 0.08;
      e.trimMaterial.emissiveIntensity =
        0.05 + duskGlow * 0.24 + e.hoverAmount * 0.55 + bandEnergy * 1.15 + beatPulse * 0.45;

      // Ground contact shadow follows horizontal morph cleanly
      const floorY = groundHeightAt(cur.position.x, cur.position.z);
      e.shadowMesh.position.set(cur.position.x, floorY + 0.06, cur.position.z);
      e.shadowMesh.rotation.y = cur.rotationY;
    }
  };

  const dispose = () => {
    loadedTextures.forEach((t) => t.dispose());
    woodMaterial.dispose();
    backMaterial.dispose();
    shadowMaterial.dispose();
    baseShadowGeo.dispose();
    entries.forEach((e) => {
      e.photoMaterial.dispose();
      e.trimMaterial.dispose();
      e.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
    });
  };

  return {
    group,
    hitTargets,
    entries,
    setFormation,
    getPlacement,
    update,
    dispose,
  };
}
