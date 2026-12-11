import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GalleryPlate } from '../utils/themeEngine';
import type { CubbonMusicEngine } from '../utils/cubbonMusicEngine';
import { createEmptyAudioFrame } from '../utils/musicTheory';
import { createParkTextures, createSkyDome } from './proceduralTextures';
import { createParkEnvironment } from './parkProps';
import { createPhotoPortals } from './photoPortals';
import { createAudioVisualizer3D } from './audioVisualizer3d';
import {
  clamp,
  computeCruiseCamera,
  computeFrameFocusCamera,
  dampValue,
  progressForFrameIndex,
  WORLD_ATMOSPHERES,
  type AtmosphereId,
  type WorldFormation,
} from './worldMath';

export interface CubbonWorldCanvasProps {
  plates: GalleryPlate[];
  formation: WorldFormation;
  atmosphere: AtmosphereId;
  focusedIndex: number | null;
  autoGlide: boolean;
  petalsEnabled: boolean;
  musicPlaying: boolean;
  musicEngine: CubbonMusicEngine;
  progress: number;
  progressSeekNonce: number;
  onSelectFrame: (index: number | null) => void;
  onProgressSync: (progress: number) => void;
  onStopAutoGlide: () => void;
}

const _targetEye = new THREE.Vector3();
const _targetLook = new THREE.Vector3();
const _curEye = new THREE.Vector3();
const _curLook = new THREE.Vector3();
const _sunPosTarget = new THREE.Vector3();
const _colorTmp = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function CubbonWorldCanvas({
  plates,
  formation,
  atmosphere,
  focusedIndex,
  autoGlide,
  petalsEnabled,
  musicPlaying,
  musicEngine,
  progress,
  progressSeekNonce,
  onSelectFrame,
  onProgressSync,
  onStopAutoGlide,
}: CubbonWorldCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  // Store latest React state & callbacks in refs so the WebGL lifecycle never remounts
  const stateRef = useRef({
    formation,
    atmosphere,
    focusedIndex,
    autoGlide,
    petalsEnabled,
    musicPlaying,
    musicEngine,
    onSelectFrame,
    onProgressSync,
    onStopAutoGlide,
  });

  stateRef.current = {
    formation,
    atmosphere,
    focusedIndex,
    autoGlide,
    petalsEnabled,
    musicPlaying,
    musicEngine,
    onSelectFrame,
    onProgressSync,
    onStopAutoGlide,
  };

  // Internal progress & seek synchronization ref
  const navRef = useRef({
    progress,
    targetProgress: progress,
    yawOffset: 0,
    targetYawOffset: 0,
    pitchOffset: 0.04,
    targetPitchOffset: 0.04,
    lastSeekNonce: progressSeekNonce,
    lastFormation: formation,
    lastFocused: focusedIndex,
  });

  // Apply explicit slider seeks from the HUD
  if (navRef.current.lastSeekNonce !== progressSeekNonce) {
    navRef.current.lastSeekNonce = progressSeekNonce;
    navRef.current.targetProgress = clamp(progress, 0, 1);
  }

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = WORLD_ATMOSPHERES[stateRef.current.atmosphere].exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialAtmo = WORLD_ATMOSPHERES[stateRef.current.atmosphere];
    const fog = new THREE.FogExp2(initialAtmo.fogColor, initialAtmo.fogDensity);
    scene.fog = fog;
    scene.background = new THREE.Color(initialAtmo.fogColor);

    // Mandatory studio environment map on every device so brass frames & park iron catch real reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(50, width / Math.max(1, height), 0.15, 290);
    const initialPose = computeCruiseCamera(
      navRef.current.progress,
      stateRef.current.formation,
      0,
      0.04
    );
    _curEye.set(initialPose.eye.x, initialPose.eye.y, initialPose.eye.z);
    _curLook.set(initialPose.lookAt.x, initialPose.lookAt.y, initialPose.lookAt.z);
    camera.position.copy(_curEye);
    camera.lookAt(_curLook);

    // 3-point atmospheric outdoor lighting rig (warm sun key + cool hemisphere fill + rose canopy rim)
    const sunLight = new THREE.DirectionalLight(initialAtmo.sunColor, initialAtmo.sunIntensity);
    sunLight.position.set(
      initialAtmo.sunPosition.x,
      initialAtmo.sunPosition.y,
      initialAtmo.sunPosition.z
    );
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 140;
    sunLight.shadow.camera.left = -36;
    sunLight.shadow.camera.right = 36;
    sunLight.shadow.camera.top = 36;
    sunLight.shadow.camera.bottom = -36;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight(
      initialAtmo.hemiSkyColor,
      initialAtmo.hemiGroundColor,
      initialAtmo.hemiIntensity
    );
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(initialAtmo.rimColor, initialAtmo.rimIntensity);
    rimLight.position.set(-18, 12, -32);
    scene.add(rimLight);

    // Sky dome + procedural park textures + composite trees/props + 18 photo portals
    const sky = createSkyDome();
    scene.add(sky.mesh);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createParkTextures(maxAniso);

    // Soft backlit sun halo sprite drifting near the sun direction
    const sunSpriteMat = new THREE.SpriteMaterial({
      map: textures.sunHalo,
      color: initialAtmo.sunColor,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      fog: false,
    });
    const sunSprite = new THREE.Sprite(sunSpriteMat);
    sunSprite.scale.set(28, 28, 1);
    scene.add(sunSprite);

    const park = createParkEnvironment(textures);
    scene.add(park.group);

    const portals = createPhotoPortals(
      plates,
      textures.contactShadow,
      maxAniso,
      stateRef.current.formation
    );
    scene.add(portals.group);

    const visualizer3d = createAudioVisualizer3D();
    scene.add(visualizer3d.group);

    const audioFrame = createEmptyAudioFrame();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Input & raycasting state
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-9, -9);
    let hoveredIndex: number | null = null;
    let lastHoverRayTime = 0;

    let pointerDown = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let pointerTravel = 0;

    const pressedKeys = new Set<string>();

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const pickPortalAtPointer = (): number | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(portals.hitTargets, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.frameIndex;
        if (typeof idx === 'number') return idx;
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointerDown = true;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      pointerTravel = 0;
      updateNdc(e.clientX, e.clientY);
    };

    const handlePointerMove = (e: PointerEvent) => {
      updateNdc(e.clientX, e.clientY);

      if (pointerDown) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        pointerTravel += Math.hypot(dx, dy);

        if (pointerTravel > 4) {
          // Gentle look-around drag (in Ring mode, horizontal drag orbits smoothly!)
          if (stateRef.current.focusedIndex === null) {
            if (stateRef.current.formation === 'ring') {
              navRef.current.targetYawOffset += dx * 0.0042;
            } else {
              navRef.current.targetYawOffset = clamp(
                navRef.current.targetYawOffset + dx * 0.0032,
                -0.8,
                0.8
              );
            }
            navRef.current.targetPitchOffset = clamp(
              navRef.current.targetPitchOffset + dy * 0.0026,
              -0.38,
              0.45
            );
          }
        }
        return;
      }

      // Throttle hover raycast so cursor movement stays feather-light
      const now = performance.now();
      if (now - lastHoverRayTime > 48) {
        lastHoverRayTime = now;
        const hit = pickPortalAtPointer();
        hoveredIndex = hit;
        renderer.domElement.style.cursor = hit !== null ? 'pointer' : 'grab';
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 7) {
        updateNdc(e.clientX, e.clientY);
        const hit = pickPortalAtPointer();
        if (hit !== null) {
          stateRef.current.onSelectFrame(hit);
        } else if (stateRef.current.focusedIndex !== null) {
          stateRef.current.onSelectFrame(null);
        }
      }
      renderer.domElement.style.cursor = hoveredIndex !== null ? 'pointer' : 'grab';
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (stateRef.current.focusedIndex !== null) {
        // Gentle scroll while focused exits back to strolling
        stateRef.current.onSelectFrame(null);
      }
      if (stateRef.current.autoGlide) {
        stateRef.current.onStopAutoGlide();
      }
      const delta = clamp(e.deltaY * 0.00028, -0.055, 0.055);
      if (stateRef.current.formation === 'ring') {
        navRef.current.targetProgress = (navRef.current.targetProgress + delta + 1) % 1;
      } else {
        navRef.current.targetProgress = clamp(navRef.current.targetProgress + delta, 0, 1);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        pressedKeys.add(key);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);
    domEl.addEventListener('webglcontextlost', handleContextLost);

    // Loop pacing: rAF on GPUs, fenceSync + 80ms afterDraw() on software WebGL
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastProgressReportTime = 0;
    let currentDuskGlow = stateRef.current.atmosphere === 'dusk' ? 1 : 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.085);
      lastTime = now;
      elapsed += dt;

      const { formation: curFormation, atmosphere: curAtmoId, focusedIndex: curFocus } = stateRef.current;

      // Sync formation changes cleanly to 3D portals
      if (navRef.current.lastFormation !== curFormation) {
        navRef.current.lastFormation = curFormation;
        portals.setFormation(curFormation);
        // Reset yaw look bias gracefully when switching spatial mode
        navRef.current.targetYawOffset = 0;
        navRef.current.targetPitchOffset = 0.04;
      }

      // When exiting a focused frame, anchor stroll progress near that frame
      if (navRef.current.lastFocused !== null && curFocus === null) {
        navRef.current.targetProgress = progressForFrameIndex(
          navRef.current.lastFocused,
          plates.length,
          curFormation
        );
      }
      navRef.current.lastFocused = curFocus;

      // Keyboard navigation when cruising (WASD / Arrow keys)
      if (curFocus === null) {
        const forward =
          (pressedKeys.has('w') || pressedKeys.has('arrowup') ? 1 : 0) -
          (pressedKeys.has('s') || pressedKeys.has('arrowdown') ? 1 : 0);
        const turn =
          (pressedKeys.has('a') || pressedKeys.has('arrowleft') ? 1 : 0) -
          (pressedKeys.has('d') || pressedKeys.has('arrowright') ? 1 : 0);

        if (forward !== 0) {
          if (stateRef.current.autoGlide) stateRef.current.onStopAutoGlide();
          const step = forward * dt * (curFormation === 'ring' ? 0.1 : 0.068);
          navRef.current.targetProgress =
            curFormation === 'ring'
              ? (navRef.current.targetProgress + step + 1) % 1
              : clamp(navRef.current.targetProgress + step, 0, 1);
        }
        if (turn !== 0) {
          if (curFormation === 'ring') {
            navRef.current.targetYawOffset += turn * dt * 0.9;
          } else {
            navRef.current.targetYawOffset = clamp(
              navRef.current.targetYawOffset + turn * dt * 0.85,
              -0.8,
              0.8
            );
          }
        }

        // Gentle hands-free Auto-Glide down the avenue or around the Blossom Ring
        if (stateRef.current.autoGlide) {
          const glideSpeed = curFormation === 'ring' ? 0.028 : 0.019;
          navRef.current.targetProgress += glideSpeed * dt;
          if (navRef.current.targetProgress > 1) {
            navRef.current.targetProgress = 0;
            navRef.current.progress = 0;
          }
        }
      }

      // Smooth damped navigation progress & look offsets
      if (
        curFormation === 'ring' &&
        Math.abs(navRef.current.targetProgress - navRef.current.progress) > 0.5
      ) {
        navRef.current.progress = navRef.current.targetProgress;
      } else {
        navRef.current.progress = dampValue(
          navRef.current.progress,
          navRef.current.targetProgress,
          5.2,
          dt
        );
      }

      navRef.current.yawOffset = dampValue(
        navRef.current.yawOffset,
        navRef.current.targetYawOffset,
        6.5,
        dt
      );
      navRef.current.pitchOffset = dampValue(
        navRef.current.pitchOffset,
        navRef.current.targetPitchOffset,
        6.5,
        dt
      );

      // Compute camera target pose (either focused squarely on a photo portal or cruising the park)
      if (curFocus !== null) {
        const placement = portals.getPlacement(curFocus);
        const focusPose = computeFrameFocusCamera(placement, camera.aspect);
        _targetEye.set(focusPose.eye.x, focusPose.eye.y, focusPose.eye.z);
        _targetLook.set(focusPose.lookAt.x, focusPose.lookAt.y, focusPose.lookAt.z);
      } else {
        const cruisePose = computeCruiseCamera(
          navRef.current.progress,
          curFormation,
          navRef.current.yawOffset,
          navRef.current.pitchOffset
        );
        // Subtle organic walking breath
        const breathY = Math.sin(elapsed * 1.35) * 0.03;
        _targetEye.set(cruisePose.eye.x, cruisePose.eye.y + breathY, cruisePose.eye.z);
        _targetLook.set(cruisePose.lookAt.x, cruisePose.lookAt.y, cruisePose.lookAt.z);
      }

      const camLambda = curFocus !== null ? 7.4 : 5.4;
      _curEye.x = dampValue(_curEye.x, _targetEye.x, camLambda, dt);
      _curEye.y = dampValue(_curEye.y, _targetEye.y, camLambda, dt);
      _curEye.z = dampValue(_curEye.z, _targetEye.z, camLambda, dt);

      _curLook.x = dampValue(_curLook.x, _targetLook.x, camLambda + 1.0, dt);
      _curLook.y = dampValue(_curLook.y, _targetLook.y, camLambda + 1.0, dt);
      _curLook.z = dampValue(_curLook.z, _targetLook.z, camLambda + 1.0, dt);

      camera.position.copy(_curEye);
      camera.lookAt(_curLook);

      // Smoothly interpolate lighting, sky dome, fog, and lamp glow toward active atmosphere
      const atmo = WORLD_ATMOSPHERES[curAtmoId];
      const lerpAlpha = 1 - Math.exp(-6.2 * dt);

      _colorTmp.set(atmo.skyTop);
      sky.uniforms.uTopColor.value.lerp(_colorTmp, lerpAlpha);
      _colorTmp.set(atmo.skyHorizon);
      sky.uniforms.uHorizonColor.value.lerp(_colorTmp, lerpAlpha);
      _colorTmp.set(atmo.skyBottom);
      sky.uniforms.uBottomColor.value.lerp(_colorTmp, lerpAlpha);
      _colorTmp.set(atmo.sunColor);
      sky.uniforms.uSunColor.value.lerp(_colorTmp, lerpAlpha);

      _colorTmp.set(atmo.fogColor);
      fog.color.lerp(_colorTmp, lerpAlpha);
      if (scene.background instanceof THREE.Color) {
        scene.background.copy(fog.color);
      }
      fog.density = dampValue(fog.density, atmo.fogDensity, 3.4, dt);

      _colorTmp.set(atmo.sunColor);
      sunLight.color.lerp(_colorTmp, lerpAlpha);
      sunLight.intensity = dampValue(sunLight.intensity, atmo.sunIntensity, 3.4, dt);

      _sunPosTarget.set(
        atmo.sunPosition.x + _curEye.x * 0.25,
        atmo.sunPosition.y,
        atmo.sunPosition.z + _curEye.z * 0.45
      );
      sunLight.position.lerp(_sunPosTarget, lerpAlpha);
      sky.uniforms.uSunDir.value
        .set(atmo.sunPosition.x, atmo.sunPosition.y, atmo.sunPosition.z)
        .normalize();

      // Sample real-time FFT spectrum from CubbonMusicEngine (zero allocations)
      stateRef.current.musicEngine.sampleReactiveFrame(audioFrame, dt);
      const beat = audioFrame.active ? audioFrame.beatPulse : 0;
      const mid = audioFrame.active ? audioFrame.mid : 0;
      const treble = audioFrame.active ? audioFrame.treble : 0;

      // Anchor sky dome & backlit sun halo around camera (blooming softly with musical energy)
      sky.mesh.position.copy(_curEye);
      sunSprite.position
        .copy(sky.uniforms.uSunDir.value)
        .multiplyScalar(145)
        .add(_curEye);
      const haloScale = 28 + beat * 9.5 + mid * 4.5;
      sunSprite.scale.set(haloScale, haloScale, 1);
      sunSpriteMat.color.copy(sunLight.color);
      sunSpriteMat.opacity = dampValue(
        sunSpriteMat.opacity,
        (curAtmoId === 'sunburst' ? 0.82 : curAtmoId === 'dusk' ? 0.36 : 0.55) + beat * 0.24,
        4.5,
        dt
      );

      _colorTmp.set(atmo.hemiSkyColor);
      hemiLight.color.lerp(_colorTmp, lerpAlpha);
      _colorTmp.set(atmo.hemiGroundColor);
      hemiLight.groundColor.lerp(_colorTmp, lerpAlpha);
      hemiLight.intensity = dampValue(
        hemiLight.intensity,
        atmo.hemiIntensity + mid * 0.28,
        4.5,
        dt
      );

      _colorTmp.set(atmo.rimColor);
      rimLight.color.lerp(_colorTmp, lerpAlpha);
      rimLight.intensity = dampValue(
        rimLight.intensity,
        atmo.rimIntensity + beat * 1.15 + treble * 0.45,
        6.0,
        dt
      );

      renderer.toneMappingExposure = dampValue(
        renderer.toneMappingExposure,
        atmo.exposure + beat * 0.06,
        5.0,
        dt
      );

      // Tabebuia blossom canopy glows warmly with the music's harmonic breath
      park.blossomMaterial.emissiveIntensity = 0.16 + beat * 0.34 + mid * 0.18;

      // Heritage park lanterns pulse softly with the groove
      const lanternPulse = atmo.lampGlow + beat * (curAtmoId === 'dusk' ? 1.55 : 0.85);
      park.lampGlobeMaterial.emissiveIntensity = dampValue(
        park.lampGlobeMaterial.emissiveIntensity,
        lanternPulse,
        6.0,
        dt
      );
      for (let i = 0; i < park.lampLights.length; i++) {
        park.lampLights[i].intensity = dampValue(
          park.lampLights[i].intensity,
          lanternPulse * 2.2,
          6.0,
          dt
        );
      }

      currentDuskGlow = dampValue(currentDuskGlow, curAtmoId === 'dusk' ? 1 : 0, 5.0, dt);

      // Update swirling 3D petals, floating photo portals, and 3D harmonic canopy visualizer
      park.update(elapsed, dt, _curEye.z, stateRef.current.petalsEnabled, beat);
      portals.update(elapsed, dt, hoveredIndex, curFocus, currentDuskGlow, audioFrame);
      visualizer3d.update(elapsed, dt, _curEye.x, _curEye.z, curFormation, audioFrame);

      // Report normalized progress back to the HUD slider gently (max ~6Hz, never 60Hz setState)
      if (now - lastProgressReportTime > 170) {
        lastProgressReportTime = now;
        stateRef.current.onProgressSync(navRef.current.progress);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);

      domEl.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('webglcontextlost', handleContextLost);

      visualizer3d.dispose();
      portals.dispose();
      park.dispose();
      textures.dispose();
      sky.mesh.geometry.dispose();
      (sky.mesh.material as THREE.Material).dispose();
      sunSpriteMat.dispose();
      envTarget.dispose();
      renderer.dispose();

      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, [plates]);

  return (
    <div
      ref={mountRef}
      data-testid="cubbon-world-canvas"
      data-formation={formation}
      data-atmosphere={atmosphere}
      data-music-playing={musicPlaying ? 'true' : 'false'}
      data-focused-frame={focusedIndex !== null ? String(focusedIndex + 1) : 'none'}
      className="fixed inset-0 h-full w-full overflow-hidden select-none"
    />
  );
}
