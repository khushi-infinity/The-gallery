import * as THREE from 'three';
import {
  AVENUE_END_Z,
  AVENUE_START_Z,
  avenueCenterX,
  avenueTangentX,
  createSeededRandom,
  groundHeightAt,
} from './worldMath';
import type { ProceduralTextureBundle } from './proceduralTextures';

export interface FallingPetalState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  swayPhase: number;
  swayAmp: number;
  scale: number;
}

export interface ParkEnvironmentHandle {
  group: THREE.Group;
  blossomMaterial: THREE.MeshStandardMaterial;
  lampGlobeMaterial: THREE.MeshStandardMaterial;
  lampLights: THREE.PointLight[];
  fallingPetalsMesh: THREE.InstancedMesh;
  fallingPetalsMaterial: THREE.MeshStandardMaterial;
  update: (
    elapsed: number,
    dt: number,
    cameraZ: number,
    petalsEnabled: boolean,
    audioBassBoost?: number
  ) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Builds the undulating emerald park meadow that extends naturally to the horizon
 * without any hard indoor walls or floating voids.
 */
function buildMeadowTerrain(textures: ProceduralTextureBundle): THREE.Mesh {
  const width = 260;
  const depth = 300;
  const geo = new THREE.PlaneGeometry(width, depth, 72, 90);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) - 62;
    pos.setZ(i, z);
    pos.setY(i, groundHeightAt(x, z));
  }
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: textures.meadowColor,
    roughness: 0.92,
    metalness: 0.0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the curved dappled park avenue promenade and raised sandstone kerbs
 * offset slightly above y = 0 (+0.03) so there is zero Z-fighting.
 */
function buildCurvedAvenue(textures: ProceduralTextureBundle): THREE.Group {
  const group = new THREE.Group();
  const zStart = AVENUE_START_Z + 28;
  const zEnd = AVENUE_END_Z - 36;
  const segments = 128;
  const halfWidth = 3.5;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = zStart + (zEnd - zStart) * t;
    const cx = avenueCenterX(z);
    const slope = avenueTangentX(z);
    const invLen = 1 / Math.hypot(1, slope);
    const nx = invLen;
    const nz = -slope * invLen;

    positions.push(cx - nx * halfWidth, 0.035, z - nz * halfWidth);
    positions.push(cx + nx * halfWidth, 0.035, z + nz * halfWidth);

    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segments) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      // Upward (+Y) counter-clockwise winding as z progresses negatively
      indices.push(a, b, c, b, d, c);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.avenueColor,
    roughnessMap: textures.avenueRoughness,
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Raised warm sandstone kerbs flanking both sides of the curved avenue
  const kerbMat = new THREE.MeshStandardMaterial({
    color: '#c7b8b3',
    roughness: 0.84,
    metalness: 0.04,
  });

  for (const side of [-1, 1] as const) {
    const kerbPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const z = zStart + (zEnd - zStart) * t;
      const cx = avenueCenterX(z);
      kerbPts.push(new THREE.Vector3(cx + side * (halfWidth + 0.14), 0.09, z));
    }
    const curve = new THREE.CatmullRomCurve3(kerbPts);
    const kerbGeo = new THREE.TubeGeometry(curve, 96, 0.13, 6, false);
    const kerbMesh = new THREE.Mesh(kerbGeo, kerbMat);
    kerbMesh.receiveShadow = true;
    group.add(kerbMesh);
  }

  return group;
}

/**
 * Builds composite multi-part Tabebuia rosea blooming trees along the avenue and
 * outer park grove, plus emerald background canopy trees.
 * Uses composite TubeGeometry trunks + primary boughs + root flares, and collects
 * all blossom puffs into a single high-performance InstancedMesh with color variety.
 */
function buildTabebuiaGrove(textures: ProceduralTextureBundle): {
  group: THREE.Group;
  blossomMaterial: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const rand = createSeededRandom(908172);

  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.barkColor,
    color: '#463539',
    roughness: 0.94,
    metalness: 0.0,
  });

  const blossomTransforms: Array<{
    pos: THREE.Vector3;
    scale: THREE.Vector3;
    rot: THREE.Euler;
    colorHex: string;
  }> = [];

  const emeraldTransforms: Array<{
    pos: THREE.Vector3;
    scale: THREE.Vector3;
    rot: THREE.Euler;
    colorHex: string;
  }> = [];

  const pinkPalette = [
    '#f4a3c7',
    '#ea83b5',
    '#f9c5dc',
    '#dd6ca4',
    '#e993be',
    '#f1b2d0',
    '#cf5c96',
  ];

  const emeraldPalette = ['#2d4d35', '#365b3d', '#26432e', '#3e6643'];

  const createTree = (
    baseX: number,
    baseZ: number,
    leanInwardSign: number,
    scale: number,
    isEmeraldBackdrop: boolean
  ) => {
    const baseY = groundHeightAt(baseX, baseZ);
    const treeGroup = new THREE.Group();
    treeGroup.position.set(baseX, baseY, baseZ);

    const trunkH = (5.4 + rand() * 2.4) * scale;
    const leanX = leanInwardSign * (0.9 + rand() * 1.15) * scale;
    const leanZ = (rand() - 0.5) * 1.1 * scale;

    // 1. Primary sculpted curved trunk
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.15, 0),
      new THREE.Vector3(leanX * 0.28, trunkH * 0.36, leanZ * 0.3),
      new THREE.Vector3(leanX * 0.72, trunkH * 0.72, leanZ * 0.7),
      new THREE.Vector3(leanX, trunkH, leanZ),
    ]);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 8, 0.32 * scale, 7, false);
    const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
    trunkMesh.castShadow = !isEmeraldBackdrop;
    trunkMesh.receiveShadow = true;
    treeGroup.add(trunkMesh);

    // 2. Root flare collar (grounding the trunk flush into the meadow)
    const flareGeo = new THREE.ConeGeometry(0.62 * scale, 1.15 * scale, 7);
    const flareMesh = new THREE.Mesh(flareGeo, barkMat);
    flareMesh.position.y = 0.48 * scale;
    treeGroup.add(flareMesh);

    // 3. Spreading secondary boughs arching over the avenue
    const boughCount = isEmeraldBackdrop ? 3 : 4;
    const crownOrigin = new THREE.Vector3(leanX, trunkH * 0.92, leanZ);

    for (let b = 0; b < boughCount; b++) {
      const angle = (b / boughCount) * Math.PI * 2 + rand() * 0.65;
      const reach = (2.6 + rand() * 2.4) * scale;
      const biasX = b === 0 ? leanInwardSign * 2.4 * scale : 0;
      const endX = crownOrigin.x + Math.cos(angle) * reach + biasX;
      const endY = crownOrigin.y + (1.4 + rand() * 1.8) * scale;
      const endZ = crownOrigin.z + Math.sin(angle) * reach;

      const midX = (crownOrigin.x + endX) * 0.5 + (rand() - 0.5) * 0.6;
      const midY = (crownOrigin.y + endY) * 0.5 + 0.55 * scale;
      const midZ = (crownOrigin.z + endZ) * 0.5;

      const boughCurve = new THREE.CatmullRomCurve3([
        crownOrigin.clone(),
        new THREE.Vector3(midX, midY, midZ),
        new THREE.Vector3(endX, endY, endZ),
      ]);
      const boughGeo = new THREE.TubeGeometry(boughCurve, 6, 0.14 * scale, 6, false);
      const boughMesh = new THREE.Mesh(boughGeo, barkMat);
      boughMesh.castShadow = !isEmeraldBackdrop;
      treeGroup.add(boughMesh);

      // 4. Layered blossom clouds clustered organically around each bough tip
      const puffCount = isEmeraldBackdrop ? 3 : 5;
      for (let p = 0; p < puffCount; p++) {
        const px = baseX + endX + (rand() - 0.5) * 3.1 * scale;
        const py = baseY + endY + (rand() - 0.35) * 1.7 * scale;
        const pz = baseZ + endZ + (rand() - 0.5) * 3.1 * scale;
        const rx = (1.35 + rand() * 1.25) * scale;
        const ry = (0.88 + rand() * 0.72) * scale;
        const rz = (1.3 + rand() * 1.2) * scale;

        const targetList = isEmeraldBackdrop ? emeraldTransforms : blossomTransforms;
        const pal = isEmeraldBackdrop ? emeraldPalette : pinkPalette;
        targetList.push({
          pos: new THREE.Vector3(px, py, pz),
          scale: new THREE.Vector3(rx, ry, rz),
          rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
          colorHex: pal[Math.floor(rand() * pal.length)],
        });
      }
    }

    // Center crown cap so the canopy feels full and buoyant
    const crownCapPuffs = isEmeraldBackdrop ? 2 : 4;
    for (let c = 0; c < crownCapPuffs; c++) {
      const targetList = isEmeraldBackdrop ? emeraldTransforms : blossomTransforms;
      const pal = isEmeraldBackdrop ? emeraldPalette : pinkPalette;
      targetList.push({
        pos: new THREE.Vector3(
          baseX + crownOrigin.x + (rand() - 0.5) * 2.8 * scale,
          baseY + crownOrigin.y + (1.7 + rand() * 1.6) * scale,
          baseZ + crownOrigin.z + (rand() - 0.5) * 2.8 * scale
        ),
        scale: new THREE.Vector3(
          (1.6 + rand() * 1.1) * scale,
          (1.0 + rand() * 0.65) * scale,
          (1.5 + rand() * 1.1) * scale
        ),
        rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
        colorHex: pal[Math.floor(rand() * pal.length)],
      });
    }

    group.add(treeGroup);
  };

  // Hero avenue-lining Tabebuia trees arching gracefully overhead
  for (let z = AVENUE_START_Z + 6; z >= AVENUE_END_Z - 14; z -= 10.5) {
    const cx = avenueCenterX(z);
    // Left side tree
    createTree(cx - (6.8 + rand() * 2.4), z + (rand() - 0.5) * 3.2, 1, 0.96 + rand() * 0.28, false);
    // Right side tree (staggered)
    createTree(
      cx + (6.8 + rand() * 2.4),
      z - 4.8 + (rand() - 0.5) * 3.2,
      -1,
      0.95 + rand() * 0.3,
      false
    );
  }

  // Midground pink & deep emerald Cubbon Park grove (natural outdoor perimeter)
  for (let z = AVENUE_START_Z + 18; z >= AVENUE_END_Z - 26; z -= 14) {
    const cx = avenueCenterX(z);
    for (const side of [-1, 1] as const) {
      const dist = 16 + rand() * 18;
      const isEmerald = rand() < 0.56;
      createTree(
        cx + side * dist,
        z + (rand() - 0.5) * 8,
        -side * 0.35,
        1.15 + rand() * 0.45,
        isEmerald
      );
    }
  }

  // Far horizon closing grove behind the avenue end so you never see a void edge
  const endCx = avenueCenterX(AVENUE_END_Z - 26);
  for (let i = -4; i <= 4; i++) {
    createTree(
      endCx + i * 7.5 + (rand() - 0.5) * 2.5,
      AVENUE_END_Z - 26 - Math.abs(i) * 2.2 - rand() * 6,
      0,
      1.2 + rand() * 0.35,
      Math.abs(i) % 2 === 1
    );
  }

  // Build single InstancedMesh for all pink Tabebuia blossom clouds (smooth detail=2)
  const blossomGeo = new THREE.IcosahedronGeometry(1, 2);
  // Subtle organic displacement on the blossom unit sphere so puffs read as soft botanical clusters
  const bPos = blossomGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const bump = 1 + 0.13 * Math.sin(vx * 4.6 + vy * 3.4) * Math.cos(vz * 4.4);
    bPos.setXYZ(i, vx * bump, vy * bump, vz * bump);
  }
  blossomGeo.computeVertexNormals();

  const blossomMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.72,
    metalness: 0.0,
    emissive: '#3b1528',
    emissiveIntensity: 0.16,
  });

  const pinkMesh = new THREE.InstancedMesh(blossomGeo, blossomMat, blossomTransforms.length);
  pinkMesh.castShadow = true;
  pinkMesh.receiveShadow = true;
  blossomTransforms.forEach((item, idx) => {
    _dummy.position.copy(item.pos);
    _dummy.rotation.copy(item.rot);
    _dummy.scale.copy(item.scale);
    _dummy.updateMatrix();
    pinkMesh.setMatrixAt(idx, _dummy.matrix);
    _color.set(item.colorHex);
    pinkMesh.setColorAt(idx, _color);
  });
  pinkMesh.instanceMatrix.needsUpdate = true;
  if (pinkMesh.instanceColor) pinkMesh.instanceColor.needsUpdate = true;
  pinkMesh.computeBoundingSphere();
  pinkMesh.frustumCulled = false;
  group.add(pinkMesh);

  // Build single InstancedMesh for deep emerald background trees
  const emeraldMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.86,
    metalness: 0.0,
  });
  const emeraldMesh = new THREE.InstancedMesh(blossomGeo, emeraldMat, emeraldTransforms.length);
  emeraldTransforms.forEach((item, idx) => {
    _dummy.position.copy(item.pos);
    _dummy.rotation.copy(item.rot);
    _dummy.scale.copy(item.scale);
    _dummy.updateMatrix();
    emeraldMesh.setMatrixAt(idx, _dummy.matrix);
    _color.set(item.colorHex);
    emeraldMesh.setColorAt(idx, _color);
  });
  emeraldMesh.instanceMatrix.needsUpdate = true;
  if (emeraldMesh.instanceColor) emeraldMesh.instanceColor.needsUpdate = true;
  emeraldMesh.computeBoundingSphere();
  emeraldMesh.frustumCulled = false;
  group.add(emeraldMesh);

  return { group, blossomMaterial: blossomMat };
}

/**
 * Builds composite Cubbon Park heritage props along the avenue:
 * - Vintage wrought-iron lamps with glowing glass lanterns
 * - Classic park benches (cast-iron frames + warm timber slats)
 * - Heritage dark-green iron fence segments with amber marigold border blooms (Frame 14 motif)
 */
function buildHeritageParkProps(): {
  group: THREE.Group;
  lampGlobeMaterial: THREE.MeshStandardMaterial;
  lampLights: THREE.PointLight[];
} {
  const group = new THREE.Group();
  const lampLights: THREE.PointLight[] = [];

  const ironMat = new THREE.MeshStandardMaterial({
    color: '#1f2b24',
    roughness: 0.42,
    metalness: 0.78,
  });

  const brassTrimMat = new THREE.MeshStandardMaterial({
    color: '#b8945e',
    roughness: 0.34,
    metalness: 0.82,
  });

  const timberMat = new THREE.MeshStandardMaterial({
    color: '#6b4735',
    roughness: 0.78,
    metalness: 0.04,
  });

  const lampGlobeMaterial = new THREE.MeshStandardMaterial({
    color: '#fff4dc',
    emissive: '#ffcf86',
    emissiveIntensity: 0.15,
    roughness: 0.25,
    metalness: 0.05,
  });

  const marigoldMat = new THREE.MeshStandardMaterial({
    color: '#e88b2e',
    roughness: 0.68,
    metalness: 0.0,
  });

  const zinniaMat = new THREE.MeshStandardMaterial({
    color: '#e65a8e',
    roughness: 0.64,
    metalness: 0.0,
  });

  // Reusable primitive geometries for composite props
  const plinthGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.55, 8);
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.08, 3.65, 8);
  const collarGeo = new THREE.TorusGeometry(0.11, 0.028, 6, 12);
  const globeGeo = new THREE.SphereGeometry(0.22, 12, 10);
  const capGeo = new THREE.ConeGeometry(0.28, 0.24, 8);

  // Heritage lamp posts every 18m alternating sides
  let lampIdx = 0;
  for (let z = 4; z >= AVENUE_END_Z + 8; z -= 18) {
    const side = lampIdx % 2 === 0 ? -1 : 1;
    const cx = avenueCenterX(z);
    const x = cx + side * 4.55;
    const y = groundHeightAt(x, z);

    const lamp = new THREE.Group();
    lamp.position.set(x, y, z);

    const plinth = new THREE.Mesh(plinthGeo, ironMat);
    plinth.position.y = 0.275;
    lamp.add(plinth);

    const pole = new THREE.Mesh(poleGeo, ironMat);
    pole.position.y = 2.25;
    pole.castShadow = true;
    lamp.add(pole);

    const collar = new THREE.Mesh(collarGeo, brassTrimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 4.02;
    lamp.add(collar);

    const globe = new THREE.Mesh(globeGeo, lampGlobeMaterial);
    globe.position.y = 4.24;
    lamp.add(globe);

    const cap = new THREE.Mesh(capGeo, ironMat);
    cap.position.y = 4.52;
    lamp.add(cap);

    // Keep point lights lean (only 4 hero lamps along the prime visible corridor)
    if (lampIdx < 4) {
      const pt = new THREE.PointLight('#ffca84', 0.25, 16, 1.8);
      pt.position.set(0, 4.15, 0);
      lamp.add(pt);
      lampLights.push(pt);
    }

    group.add(lamp);
    lampIdx++;
  }

  // Composite park benches (2 cast-iron leg frames + 3 seat slats + 2 backrest slats = 7 parts)
  const benchLegGeo = new THREE.BoxGeometry(0.08, 0.5, 0.56);
  const benchBackPostGeo = new THREE.BoxGeometry(0.07, 0.55, 0.06);
  const slatGeo = new THREE.BoxGeometry(1.75, 0.055, 0.14);

  let benchIdx = 0;
  for (let z = -6; z >= AVENUE_END_Z + 14; z -= 24) {
    const side = benchIdx % 2 === 0 ? 1 : -1;
    const cx = avenueCenterX(z);
    const x = cx + side * 4.85;
    const y = groundHeightAt(x, z);

    const bench = new THREE.Group();
    bench.position.set(x, y, z);
    bench.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;

    for (const lx of [-0.68, 0.68]) {
      const leg = new THREE.Mesh(benchLegGeo, ironMat);
      leg.position.set(lx, 0.25, 0);
      bench.add(leg);

      const post = new THREE.Mesh(benchBackPostGeo, ironMat);
      post.position.set(lx, 0.68, -0.24);
      post.rotation.x = -0.18;
      bench.add(post);
    }

    for (let s = 0; s < 3; s++) {
      const seatSlat = new THREE.Mesh(slatGeo, timberMat);
      seatSlat.position.set(0, 0.49, -0.16 + s * 0.16);
      seatSlat.castShadow = true;
      bench.add(seatSlat);
    }

    for (let b = 0; b < 2; b++) {
      const backSlat = new THREE.Mesh(slatGeo, timberMat);
      backSlat.position.set(0, 0.68 + b * 0.18, -0.23 - b * 0.03);
      backSlat.rotation.x = Math.PI / 2 - 0.18;
      bench.add(backSlat);
    }

    group.add(bench);
    benchIdx++;
  }

  // Heritage green iron railings & marigold/zinnia garden accents near park borders
  const postGeo = new THREE.CylinderGeometry(0.04, 0.045, 1.05, 6);
  const railGeo = new THREE.BoxGeometry(0.045, 0.045, 3.6);
  const flowerGeo = new THREE.DodecahedronGeometry(0.11, 0);

  for (let z = 0; z >= AVENUE_END_Z + 12; z -= 22) {
    for (const side of [-1, 1] as const) {
      const cx = avenueCenterX(z);
      const x = cx + side * 5.65;
      const y = groundHeightAt(x, z);

      const fence = new THREE.Group();
      fence.position.set(x, y, z);
      fence.rotation.y = Math.atan(avenueTangentX(z));

      for (const pz of [-1.75, 0, 1.75]) {
        const post = new THREE.Mesh(postGeo, ironMat);
        post.position.set(0, 0.52, pz);
        fence.add(post);
      }

      const topRail = new THREE.Mesh(railGeo, ironMat);
      topRail.position.set(0, 0.88, 0);
      fence.add(topRail);

      const midRail = new THREE.Mesh(railGeo, ironMat);
      midRail.position.set(0, 0.46, 0);
      fence.add(midRail);

      // Marigold & coral-pink zinnia cluster nestled at fence foot
      for (let f = 0; f < 5; f++) {
        const fl = new THREE.Mesh(flowerGeo, f % 2 === 0 ? marigoldMat : zinniaMat);
        fl.position.set(
          -side * 0.24 + (f - 2) * 0.06,
          0.14 + (f % 3) * 0.07,
          -1.2 + f * 0.6
        );
        fence.add(fl);
      }

      group.add(fence);
    }
  }

  return { group, lampGlobeMaterial, lampLights };
}

/**
 * Creates a sculpted curved 3D Tabebuia petal geometry (not a flat box!)
 * for both the swirling falling petals and fallen ground carpet accents.
 */
function createPetalGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.1);
  shape.bezierCurveTo(0.085, -0.05, 0.095, 0.055, 0, 0.12);
  shape.bezierCurveTo(-0.095, 0.055, -0.085, -0.05, 0, -0.1);

  const geo = new THREE.ShapeGeometry(shape, 4);
  // Subtle organic cup curve so light catches both sides
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, (x * x + y * y) * 2.2);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the entire 3D Cubbon Park outdoor world: meadow, curved avenue,
 * composite Tabebuia trees, heritage park props, and 380 swirling 3D petals.
 */
export function createParkEnvironment(
  textures: ProceduralTextureBundle
): ParkEnvironmentHandle {
  const group = new THREE.Group();

  const meadow = buildMeadowTerrain(textures);
  group.add(meadow);

  const avenue = buildCurvedAvenue(textures);
  group.add(avenue);

  const { group: grove, blossomMaterial } = buildTabebuiaGrove(textures);
  group.add(grove);

  const { group: propsGroup, lampGlobeMaterial, lampLights } = buildHeritageParkProps();
  group.add(propsGroup);

  // Swirling 3D falling Tabebuia petals (recycled smoothly around cameraZ)
  const petalCount = 380;
  const petalGeo = createPetalGeometry();
  const fallingPetalsMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.52,
    metalness: 0.02,
    side: THREE.DoubleSide,
    emissive: '#4d1a34',
    emissiveIntensity: 0.15,
  });

  const fallingPetalsMesh = new THREE.InstancedMesh(petalGeo, fallingPetalsMaterial, petalCount);
  fallingPetalsMesh.frustumCulled = false;

  const rand = createSeededRandom(55123);
  const tints = ['#f7b0d2', '#ee88ba', '#fde0ee', '#e472aa', '#f5a1c9'];
  const states: FallingPetalState[] = [];

  for (let i = 0; i < petalCount; i++) {
    const z = AVENUE_START_Z + 8 - rand() * 56;
    const cx = avenueCenterX(z);
    states.push({
      x: cx + (rand() - 0.5) * 22,
      y: 0.6 + rand() * 11.5,
      z,
      vx: (rand() - 0.5) * 0.4,
      vy: -(0.38 + rand() * 0.46),
      vz: (rand() - 0.5) * 0.35,
      rotX: rand() * Math.PI * 2,
      rotY: rand() * Math.PI * 2,
      rotZ: rand() * Math.PI * 2,
      spinX: (rand() - 0.5) * 2.1,
      spinY: (rand() - 0.5) * 1.9,
      spinZ: (rand() - 0.5) * 2.2,
      swayPhase: rand() * Math.PI * 2,
      swayAmp: 0.35 + rand() * 0.65,
      scale: 0.8 + rand() * 0.95,
    });
    _color.set(tints[i % tints.length]);
    fallingPetalsMesh.setColorAt(i, _color);
  }
  if (fallingPetalsMesh.instanceColor) fallingPetalsMesh.instanceColor.needsUpdate = true;
  group.add(fallingPetalsMesh);

  const update = (
    elapsed: number,
    dt: number,
    cameraZ: number,
    petalsEnabled: boolean,
    audioBassBoost = 0
  ) => {
    fallingPetalsMesh.visible = petalsEnabled;
    if (!petalsEnabled) return;

    const stepDt = Math.min(dt, 0.08);
    const swirlMult = 1 + audioBassBoost * 1.75;
    const windX = (Math.sin(elapsed * 0.42) * 0.55 + 0.18) * swirlMult;

    for (let i = 0; i < petalCount; i++) {
      const p = states[i];
      p.y += p.vy * stepDt * (1 + audioBassBoost * 0.45);
      p.x += (p.vx + windX + Math.sin(elapsed * 1.15 + p.swayPhase) * p.swayAmp * swirlMult) * stepDt;
      p.z += (p.vz + Math.cos(elapsed * 0.85 + p.swayPhase) * 0.25 * swirlMult) * stepDt;

      p.rotX += p.spinX * stepDt * swirlMult;
      p.rotY += p.spinY * stepDt * swirlMult;
      p.rotZ += p.spinZ * stepDt * swirlMult;

      // Recycle petals gracefully into the canopy window surrounding the walker
      if (p.y < 0.18 || Math.abs(p.z - cameraZ) > 34) {
        const nextZ = cameraZ + 12 - ((i * 7.31 + elapsed * 3.1) % 44);
        const cx = avenueCenterX(nextZ);
        p.z = nextZ;
        p.x = cx + (Math.sin(i * 12.7 + elapsed) * 0.5) * 24;
        p.y = p.y < 0.18 ? 9.5 + (i % 5) * 0.9 : 1.2 + (i % 9) * 1.1;
      }

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
      _dummy.scale.setScalar(p.scale * (1 + audioBassBoost * 0.22));
      _dummy.updateMatrix();
      fallingPetalsMesh.setMatrixAt(i, _dummy.matrix);
    }

    fallingPetalsMesh.instanceMatrix.needsUpdate = true;
  };

  // Run one initial layout pass so petals are immediately positioned on Frame 0
  update(0, 0.016, AVENUE_START_Z, true, 0);

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    group,
    blossomMaterial,
    lampGlobeMaterial,
    lampLights,
    fallingPetalsMesh,
    fallingPetalsMaterial,
    update,
    dispose,
  };
}
