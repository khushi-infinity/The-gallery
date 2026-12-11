import * as THREE from 'three';
import { createSeededRandom } from './worldMath';

export interface ProceduralTextureBundle {
  avenueColor: THREE.CanvasTexture;
  avenueRoughness: THREE.CanvasTexture;
  meadowColor: THREE.CanvasTexture;
  barkColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  sunHalo: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural texture');
  }
  return [canvas, ctx];
}

/**
 * Generates all procedural surface textures for the 3D Cubbon Park environment:
 * - Dappled sunlit asphalt promenade with scattered pink petals along edges
 * - Lush Cubbon emerald park meadow with subtle pink petal snow
 * - Dark furrowed Tabebuia tree bark
 * - Soft radial contact shadow & backlit sun glow sprite
 */
export function createParkTextures(maxAnisotropy: number): ProceduralTextureBundle {
  const rand = createSeededRandom(20260319);
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Avenue asphalt color + dappled morning light + fallen edge petals
  const [aveCanvas, aveCtx] = makeCanvas(512, 512);
  aveCtx.fillStyle = '#534c52';
  aveCtx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 9500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 64 + Math.floor(rand() * 38);
    const warm = Math.floor(rand() * 10);
    aveCtx.fillStyle = `rgba(${v + warm}, ${v}, ${v + 4}, 0.35)`;
    aveCtx.fillRect(x, y, 2, 2);
  }

  // Soft sunlit dappled patches down the center
  for (let i = 0; i < 42; i++) {
    const x = 60 + rand() * 392;
    const y = rand() * 512;
    const r = 24 + rand() * 64;
    const g = aveCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(248, 224, 232, 0.24)');
    g.addColorStop(1, 'rgba(248, 224, 232, 0)');
    aveCtx.fillStyle = g;
    aveCtx.beginPath();
    aveCtx.arc(x, y, r, 0, Math.PI * 2);
    aveCtx.fill();
  }

  // Fallen pink petals concentrated near kerb edges (x < 95 or x > 417)
  const petalColors = ['#f29ec4', '#e57eb0', '#fbd0e2', '#d7669c', '#f7b7d4'];
  for (let i = 0; i < 420; i++) {
    const onEdge = rand() < 0.74;
    const x = onEdge
      ? rand() < 0.5
        ? 8 + rand() * 98
        : 406 + rand() * 98
      : 90 + rand() * 332;
    const y = rand() * 512;
    aveCtx.save();
    aveCtx.translate(x, y);
    aveCtx.rotate(rand() * Math.PI * 2);
    aveCtx.fillStyle = petalColors[Math.floor(rand() * petalColors.length)];
    aveCtx.globalAlpha = 0.78;
    aveCtx.beginPath();
    aveCtx.ellipse(0, 0, 2.2 + rand() * 3.2, 1.2 + rand() * 1.8, 0, 0, Math.PI * 2);
    aveCtx.fill();
    aveCtx.restore();
  }

  // Faint weathered center stone/path sheen
  aveCtx.globalAlpha = 1;
  const edgeGradL = aveCtx.createLinearGradient(0, 0, 48, 0);
  edgeGradL.addColorStop(0, 'rgba(34, 26, 30, 0.36)');
  edgeGradL.addColorStop(1, 'rgba(34, 26, 30, 0)');
  aveCtx.fillStyle = edgeGradL;
  aveCtx.fillRect(0, 0, 48, 512);

  const edgeGradR = aveCtx.createLinearGradient(512, 0, 464, 0);
  edgeGradR.addColorStop(0, 'rgba(34, 26, 30, 0.36)');
  edgeGradR.addColorStop(1, 'rgba(34, 26, 30, 0)');
  aveCtx.fillStyle = edgeGradR;
  aveCtx.fillRect(464, 0, 48, 512);

  const avenueColor = new THREE.CanvasTexture(aveCanvas);
  avenueColor.colorSpace = THREE.SRGBColorSpace;
  avenueColor.wrapS = THREE.ClampToEdgeWrapping;
  avenueColor.wrapT = THREE.RepeatWrapping;
  avenueColor.repeat.set(1, 24);
  avenueColor.anisotropy = aniso;

  // 2. Avenue roughness map (linear NoColorSpace)
  const [roughCanvas, roughCtx] = makeCanvas(256, 256);
  roughCtx.fillStyle = '#c8c8c8';
  roughCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const v = 165 + Math.floor(rand() * 75);
    roughCtx.fillStyle = `rgb(${v},${v},${v})`;
    roughCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const avenueRoughness = new THREE.CanvasTexture(roughCanvas);
  avenueRoughness.wrapS = THREE.RepeatWrapping;
  avenueRoughness.wrapT = THREE.RepeatWrapping;
  avenueRoughness.repeat.set(1, 24);

  // 3. Cubbon emerald park grass speckled with fallen Tabebuia petals
  const [meadowCanvas, meadowCtx] = makeCanvas(512, 512);
  meadowCtx.fillStyle = '#3d5c3b';
  meadowCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 12000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const gShift = Math.floor(rand() * 34);
    meadowCtx.fillStyle =
      rand() > 0.45
        ? `rgba(${50 + gShift}, ${84 + gShift}, ${46 + Math.floor(gShift * 0.5)}, 0.48)`
        : `rgba(${34 + gShift}, ${62 + gShift}, ${36 + Math.floor(gShift * 0.4)}, 0.45)`;
    meadowCtx.fillRect(x, y, 2, 5);
  }

  // Sunlit mossy patches
  for (let i = 0; i < 36; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 20 + rand() * 55;
    const grad = meadowCtx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(116, 152, 86, 0.22)');
    grad.addColorStop(1, 'rgba(116, 152, 86, 0)');
    meadowCtx.fillStyle = grad;
    meadowCtx.beginPath();
    meadowCtx.arc(x, y, r, 0, Math.PI * 2);
    meadowCtx.fill();
  }

  // Pink petal snow scattered across the grass (echoing Frame 09)
  for (let i = 0; i < 520; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    meadowCtx.save();
    meadowCtx.translate(x, y);
    meadowCtx.rotate(rand() * Math.PI * 2);
    meadowCtx.fillStyle = petalColors[Math.floor(rand() * petalColors.length)];
    meadowCtx.globalAlpha = 0.72;
    meadowCtx.beginPath();
    meadowCtx.ellipse(0, 0, 2 + rand() * 3.1, 1.1 + rand() * 1.7, 0, 0, Math.PI * 2);
    meadowCtx.fill();
    meadowCtx.restore();
  }
  meadowCtx.globalAlpha = 1;

  const meadowColor = new THREE.CanvasTexture(meadowCanvas);
  meadowColor.colorSpace = THREE.SRGBColorSpace;
  meadowColor.wrapS = THREE.RepeatWrapping;
  meadowColor.wrapT = THREE.RepeatWrapping;
  meadowColor.repeat.set(36, 46);
  meadowColor.anisotropy = aniso;

  // 4. Furrowed dark Tabebuia bark texture
  const [barkCanvas, barkCtx] = makeCanvas(256, 256);
  barkCtx.fillStyle = '#332528';
  barkCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 256;
    const w = 1 + rand() * 4;
    barkCtx.fillStyle =
      rand() > 0.5 ? 'rgba(20, 14, 16, 0.45)' : 'rgba(76, 58, 60, 0.34)';
    barkCtx.fillRect(x, 0, w, 256);
  }
  for (let i = 0; i < 650; i++) {
    barkCtx.fillStyle = 'rgba(24, 17, 19, 0.25)';
    barkCtx.fillRect(rand() * 256, rand() * 256, 3, 14 + rand() * 24);
  }
  const barkColor = new THREE.CanvasTexture(barkCanvas);
  barkColor.colorSpace = THREE.SRGBColorSpace;
  barkColor.wrapS = THREE.RepeatWrapping;
  barkColor.wrapT = THREE.RepeatWrapping;
  barkColor.repeat.set(2, 4);

  // 5. Soft contact shadow disc
  const [shadowCanvas, shadowCtx] = makeCanvas(128, 128);
  const shGrad = shadowCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  shGrad.addColorStop(0, 'rgba(22, 12, 18, 0.55)');
  shGrad.addColorStop(0.55, 'rgba(22, 12, 18, 0.22)');
  shGrad.addColorStop(1, 'rgba(22, 12, 18, 0)');
  shadowCtx.fillStyle = shGrad;
  shadowCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // 6. Warm backlit sun halo sprite
  const [sunCanvas, sunCtx] = makeCanvas(256, 256);
  const sunGrad = sunCtx.createRadialGradient(128, 128, 4, 128, 128, 126);
  sunGrad.addColorStop(0, 'rgba(255, 250, 240, 0.95)');
  sunGrad.addColorStop(0.22, 'rgba(255, 224, 212, 0.58)');
  sunGrad.addColorStop(0.58, 'rgba(248, 182, 206, 0.18)');
  sunGrad.addColorStop(1, 'rgba(248, 182, 206, 0)');
  sunCtx.fillStyle = sunGrad;
  sunCtx.fillRect(0, 0, 256, 256);
  const sunHalo = new THREE.CanvasTexture(sunCanvas);
  sunHalo.colorSpace = THREE.SRGBColorSpace;

  return {
    avenueColor,
    avenueRoughness,
    meadowColor,
    barkColor,
    contactShadow,
    sunHalo,
    dispose: () => {
      avenueColor.dispose();
      avenueRoughness.dispose();
      meadowColor.dispose();
      barkColor.dispose();
      contactShadow.dispose();
      sunHalo.dispose();
    },
  };
}

/**
 * Creates a smooth vertical-gradient atmospheric sky dome with live uniforms
 * so lighting presets morph seamlessly between Morning, Azure, Sunburst, and Dusk.
 */
export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uBottomColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
} {
  const uniforms = {
    uTopColor: { value: new THREE.Color('#8db4d9') },
    uHorizonColor: { value: new THREE.Color('#f5dbe5') },
    uBottomColor: { value: new THREE.Color('#e5cfd8') },
    uSunDir: { value: new THREE.Vector3(0.45, 0.65, 0.35).normalize() },
    uSunColor: { value: new THREE.Color('#fff2e2') },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uBottomColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunDot, 12.0) * 0.34 + pow(sunDot, 96.0) * 0.55;
        sky += uSunColor * sunGlow;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const geometry = new THREE.SphereGeometry(240, 32, 20);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
