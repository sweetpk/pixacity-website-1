import React, { memo, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Dices, Footprints, MicOff, Sparkles, Star, User } from 'lucide-react';
import {
  applyAvatarColors,
  createAvatarInstance,
} from '../../engine/avatars/AvatarFactory.js';
import { AvatarAnimator } from '../../engine/avatars/AvatarAnimator.js';

const POSE_OPTIONS = [
  { id: 'idle', label: 'Idle', Icon: User },
  { id: 'walk', label: 'Walk', Icon: Footprints },
  { id: 'jump', label: 'Bounce', Icon: Sparkles },
];

const SPARKLE_COUNT = 10;

export const AvatarPreviewCanvas = memo(function AvatarPreviewCanvas({
  avatarConfig,
  compact = false,
  displayName = '',
  isHost = false,
  micEnabled = true,
  isSpeaking = false,
  reactionKey = 0,
  onRandomize = null,
}) {
  const containerRef = useRef(null);
  const [poseMode, setPoseMode] = useState('idle');
  const [modelLoading, setModelLoading] = useState(true);
  const [hasDragged, setHasDragged] = useState(false);

  const stateRef = useRef({
    scene: null,
    avatar: null,
    animator: null,
    modelId: null,
    compact,
    onCompactChange: null,
    baseYaw: 0,
    swayTime: 0,
    spinVelocity: 0,
    hopTimer: 0,
    popScale: 1,
    poseMode: 'idle',
    idleTime: 0,
    bounceCooldown: 0.8,
    dragging: false,
    lastX: 0,
    requestSeq: 0,
    prevReactionKey: reactionKey,
  });

  useEffect(() => {
    stateRef.current.compact = compact;
    stateRef.current.onCompactChange?.();
  }, [compact]);

  useEffect(() => {
    stateRef.current.poseMode = poseMode;
    if (poseMode === 'jump') {
      stateRef.current.hopTimer = 0.52;
      stateRef.current.bounceCooldown = 1.05;
    }
  }, [poseMode]);

  useEffect(() => {
    if (reactionKey !== stateRef.current.prevReactionKey) {
      stateRef.current.prevReactionKey = reactionKey;
      stateRef.current.hopTimer = 0.52;
    }
  }, [reactionKey]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      25
    );

    const updateCameraFraming = (w, h) => {
      const isCompactNow = stateRef.current.compact;
      const aspect = w / Math.max(1, h);
      const baseZ = isCompactNow ? 4.05 : 3.92;
      const z = aspect < 0.78 ? baseZ / Math.max(0.55, aspect / 0.78) : baseZ;
      camera.aspect = aspect;
      camera.position.set(0, isCompactNow ? 1.24 : 1.18, z);
      camera.lookAt(0, isCompactNow ? 1.04 : 0.98, 0);
      camera.updateProjectionMatrix();
    };
    updateCameraFraming(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      stencil: false,
      powerPreference: 'default',
    });
    renderer.setSize(container.clientWidth, container.clientHeight, false);
    const maxDpr = stateRef.current.compact ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.domElement.className =
      'absolute inset-0 block w-full h-full touch-none-strict cursor-grab active:cursor-grabbing';
    container.appendChild(renderer.domElement);

    // Bright cel-friendly studio lighting
    const hemi = new THREE.HemisphereLight(0xffffff, 0x56a8ee, 1.45);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff2d2, 2.3);
    key.position.set(2.4, 3.4, 3.2);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x9be0ff, 1.25);
    rim.position.set(-2.6, 2.0, -2.5);
    scene.add(rim);

    // Layered Cel-Shaded Pixacity Turntable Stage
    const stageGroup = new THREE.Group();
    const disposables = [];

    const topGeo = new THREE.CylinderGeometry(0.62, 0.64, 0.06, 28);
    const topMat = new THREE.MeshStandardMaterial({
      color: 0xfff9ec,
      roughness: 0.7,
      metalness: 0.04,
    });
    const topDisk = new THREE.Mesh(topGeo, topMat);
    topDisk.position.y = -0.03;
    stageGroup.add(topDisk);
    disposables.push(topGeo, topMat);

    const rimBandGeo = new THREE.CylinderGeometry(0.68, 0.7, 0.075, 28);
    const rimBandMat = new THREE.MeshStandardMaterial({
      color: 0xffd500,
      roughness: 0.48,
      metalness: 0.06,
    });
    const rimBand = new THREE.Mesh(rimBandGeo, rimBandMat);
    rimBand.position.y = -0.068;
    stageGroup.add(rimBand);
    disposables.push(rimBandGeo, rimBandMat);

    const inkRingGeo = new THREE.CylinderGeometry(0.715, 0.735, 0.036, 28);
    const inkRingMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const inkRing = new THREE.Mesh(inkRingGeo, inkRingMat);
    inkRing.position.y = -0.105;
    stageGroup.add(inkRing);
    disposables.push(inkRingGeo, inkRingMat);

    // Subtle ground contact shadow beneath the avatar's feet
    const shadowGeo = new THREE.CircleGeometry(0.36, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x111111,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.002;
    stageGroup.add(contactShadow);
    disposables.push(shadowGeo, shadowMat);

    scene.add(stageGroup);

    // Single InstancedMesh for all 10 floating sparkles (1 draw call instead of 10)
    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARKLE_COUNT);
    const sparkDummy = new THREE.Object3D();
    const sparkGoldColor = new THREE.Color(0xffd500);
    const sparkWhiteColor = new THREE.Color(0xffffff);
    const sparkles = [];
    for (let i = 0; i < SPARKLE_COUNT; i += 1) {
      const angle = (i / SPARKLE_COUNT) * Math.PI * 2;
      const radius = 0.72 + (i % 3) * 0.18;
      const baseY = 0.25 + (i % 5) * 0.34;
      const scale = 0.65 + (i % 3) * 0.32;
      const phase = i * 0.9;
      sparkles.push({ angle, radius, baseY, scale, phase });
      sparkMesh.setColorAt(i, i % 2 === 0 ? sparkGoldColor : sparkWhiteColor);
      sparkDummy.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      sparkDummy.scale.setScalar(scale);
      sparkDummy.rotation.set(0, 0, 0);
      sparkDummy.updateMatrix();
      sparkMesh.setMatrixAt(i, sparkDummy.matrix);
    }
    if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    sparkMesh.instanceMatrix.needsUpdate = true;
    scene.add(sparkMesh);
    disposables.push(sparkGeo, sparkMat, sparkMesh);

    stateRef.current.scene = scene;

    const onPointerDown = (e) => {
      stateRef.current.dragging = true;
      stateRef.current.spinVelocity = 0;
      stateRef.current.lastX = e.clientX;
      setHasDragged(true);
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e) => {
      if (!stateRef.current.dragging) return;
      const dx = e.clientX - stateRef.current.lastX;
      stateRef.current.lastX = e.clientX;
      stateRef.current.baseYaw += dx * 0.013;
      stateRef.current.spinVelocity = THREE.MathUtils.clamp(dx * 0.24, -12, 12);
    };
    const onPointerUp = (e) => {
      if (!stateRef.current.dragging) return;
      stateRef.current.dragging = false;
      if (renderer.domElement.hasPointerCapture?.(e.pointerId)) {
        renderer.domElement.releasePointerCapture(e.pointerId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const nextDpr = stateRef.current.compact ? 1.5 : 2;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, nextDpr));
      updateCameraFraming(w, h);
      renderer.setSize(w, h, false);
    };
    stateRef.current.onCompactChange = onResize;
    window.addEventListener('resize', onResize);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(container);

    let rafId = null;
    let last = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) * 0.001));
      last = now;

      const st = stateRef.current;
      st.idleTime += dt;

      // Orbit sparkles gently around the avatar (single InstancedMesh update)
      for (let i = 0; i < SPARKLE_COUNT; i += 1) {
        const sp = sparkles[i];
        const a = sp.angle + st.idleTime * 0.28;
        sparkDummy.position.set(
          Math.cos(a) * sp.radius,
          sp.baseY + Math.sin(st.idleTime * 1.9 + sp.phase) * 0.06,
          Math.sin(a) * sp.radius
        );
        sparkDummy.scale.setScalar(sp.scale);
        sparkDummy.rotation.set(st.idleTime * 0.8 + sp.phase, st.idleTime * 1.4 + sp.phase, 0);
        sparkDummy.updateMatrix();
        sparkMesh.setMatrixAt(i, sparkDummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;

      if (!st.dragging) {
        if (Math.abs(st.spinVelocity) > 0.02) {
          st.baseYaw += st.spinVelocity * dt;
          st.spinVelocity *= Math.exp(-5.4 * dt);
        } else {
          st.spinVelocity = 0;
          st.swayTime += dt;
        }
      }
      const swayOffset = Math.sin(st.swayTime * 0.8) * 0.13;

      // Periodic bounce when in 'jump' pose preview mode
      if (st.poseMode === 'jump' && st.hopTimer <= 0) {
        st.bounceCooldown -= dt;
        if (st.bounceCooldown <= 0) {
          st.hopTimer = 0.52;
          st.bounceCooldown = 0.95;
        }
      }

      let jumpHeight = 0;
      let velocityY = 0;
      if (st.hopTimer > 0) {
        st.hopTimer = Math.max(0, st.hopTimer - dt);
        const progress = 1 - st.hopTimer / 0.52;
        const peak = 0.2;
        jumpHeight = 4 * peak * progress * (1 - progress);
        velocityY = (4 * peak * (1 - 2 * progress)) / 0.52;
      }

      const shadowFactor = THREE.MathUtils.clamp(1 - jumpHeight * 0.9, 0.52, 1);
      contactShadow.scale.setScalar(shadowFactor);
      shadowMat.opacity = 0.16 * shadowFactor;

      if (st.avatar && st.animator) {
        // Smooth pop-in scale when switching model
        if (st.popScale < 1) {
          st.popScale = Math.min(1, st.popScale + dt * 4.5);
          const eased = 1 - Math.pow(1 - st.popScale, 3);
          st.avatar.root.scale.setScalar(0.85 + 0.15 * eased);
        }

        st.avatar.root.rotation.y = st.baseYaw + swayOffset;
        st.avatar.root.position.y = jumpHeight;

        const isHopping = jumpHeight > 0.025;
        let motion = 'idle';
        if (isHopping) {
          motion = {
            animState: velocityY >= 0 ? 'jump' : 'fall',
            isMoving: false,
            jumpHeight,
            velocityY,
          };
        } else if (st.poseMode === 'walk') {
          motion = {
            animState: 'walk',
            isMoving: true,
            isRunning: false,
            jumpHeight: 0,
            velocityY: 0,
          };
        }

        st.animator.update(dt, motion);
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      stateRef.current.requestSeq += 1;
      stateRef.current.dragging = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (stateRef.current.avatar) {
        scene.remove(stateRef.current.avatar.root);
        stateRef.current.avatar.dispose();
        stateRef.current.avatar = null;
      }
      stateRef.current.scene = null;
      stateRef.current.animator = null;
      stateRef.current.modelId = null;
      stateRef.current.onCompactChange = null;
      for (const item of disposables) {
        item.dispose?.();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const st = stateRef.current;
    if (!st.scene) return;

    if (st.avatar && st.modelId === avatarConfig.modelId) {
      applyAvatarColors(st.avatar, avatarConfig.colors);
      return;
    }

    const seq = ++st.requestSeq;
    setModelLoading(true);
    createAvatarInstance(avatarConfig, {
      showNametag: false,
      castShadow: false,
      receiveShadow: false,
    })
      .then((instance) => {
        if (seq !== stateRef.current.requestSeq || !stateRef.current.scene) {
          instance.dispose();
          return;
        }
        if (stateRef.current.avatar) {
          stateRef.current.scene.remove(stateRef.current.avatar.root);
          stateRef.current.avatar.dispose();
        }
        stateRef.current.avatar = instance;
        stateRef.current.animator = new AvatarAnimator(instance);
        stateRef.current.modelId = avatarConfig.modelId;
        stateRef.current.popScale = 0.01;
        stateRef.current.hopTimer = 0.42;
        instance.root.scale.setScalar(0.85);
        const swayOffset = Math.sin(stateRef.current.swayTime * 0.8) * 0.13;
        instance.root.rotation.y = stateRef.current.baseYaw + swayOffset;
        stateRef.current.scene.add(instance.root);
        setModelLoading(false);
      })
      .catch(() => {
        if (seq === stateRef.current.requestSeq) {
          setModelLoading(false);
        }
      });
  }, [avatarConfig]);

  const handleCyclePose = () => {
    setPoseMode((prev) => {
      const idx = POSE_OPTIONS.findIndex((p) => p.id === prev);
      return POSE_OPTIONS[(idx + 1) % POSE_OPTIONS.length].id;
    });
  };

  const activePose = POSE_OPTIONS.find((p) => p.id === poseMode) || POSE_OPTIONS[0];
  const PoseIcon = activePose.Icon;
  const trimmedName = String(displayName || '').trim().slice(0, 18);

  return (
    <div
      className={`relative w-full h-full ${
        compact ? 'min-h-0' : 'min-h-[210px]'
      } rounded-2xl overflow-hidden bg-[linear-gradient(180deg,#0b76ec_0%,#38a7ff_58%,#c7eaff_100%)] border-[2.5px] border-[#111111] shadow-[4px_4px_0_#111111]`}
    >
      {/* Subtle sky halftone inside preview stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 pix-halftone-sky opacity-50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(255,246,184,0.45)_0%,rgba(255,246,184,0)_70%)]"
      />

      <div ref={containerRef} className="absolute inset-0 z-10 w-full h-full overflow-hidden" />

      {/* Top-Left: Pose Preview Cycle Pill */}
      <button
        type="button"
        onClick={handleCyclePose}
        title="Switch avatar preview pose"
        aria-label={`Pose: ${activePose.label}. Click to cycle`}
        className={`absolute z-20 ${
          compact ? 'top-1.5 left-1.5 px-2 py-0.5 text-[10px]' : 'top-2.5 left-2.5 px-2.5 py-1 text-[11px]'
        } rounded-full bg-white/95 hover:bg-[#fff9d6] border-2 border-[#111111] shadow-[2px_2px_0_#111111] font-extrabold text-[#111111] inline-flex items-center gap-1 cursor-pointer transition`}
      >
        <PoseIcon className={compact ? 'w-3 h-3 text-[#0662d1]' : 'w-3.5 h-3.5 text-[#0662d1]'} />
        <span>{activePose.label}</span>
      </button>

      {/* Top-Right: Optional Quick Randomize Button */}
      {onRandomize && (
        <button
          type="button"
          data-no-sfx
          onClick={onRandomize}
          title="Randomize look"
          aria-label="Randomize avatar look"
          className={`absolute z-20 ${
            compact ? 'top-1.5 right-1.5 w-7 h-7' : 'top-2.5 right-2.5 w-8 h-8'
          } rounded-full bg-[#ffd500] hover:bg-[#ffdf38] border-2 border-[#111111] shadow-[2px_2px_0_#111111] text-[#111111] flex items-center justify-center cursor-pointer transition active:translate-y-[1px]`}
        >
          <Dices className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </button>
      )}

      {/* Top-Center: Live In-World Nametag Preview Pill */}
      <div
        className={`pointer-events-none absolute z-20 left-1/2 -translate-x-1/2 max-w-[66%] ${
          compact ? 'top-1.5' : 'top-2.5'
        }`}
      >
        <div
          className={`rounded-full border-2 inline-flex items-center gap-1 px-2.5 ${
            compact ? 'py-0.5 text-[10px]' : 'py-1 text-xs'
          } font-extrabold text-[#111111] whitespace-nowrap truncate max-w-full shadow-[2px_2px_0_#111111] transition-colors ${
            isSpeaking
              ? 'bg-[#fff9d6] border-[#0ea5e9] speaking-pulse'
              : 'bg-white/95 border-[#111111]'
          }`}
        >
          {isHost && <Star className="w-3 h-3 text-[#f59e0b] fill-[#f59e0b] shrink-0" />}
          <span className="truncate">{trimmedName || 'Your Name'}</span>
          {!micEnabled && <MicOff className="w-3 h-3 text-[#ef4444] shrink-0" />}
        </div>
      </div>

      {/* Loading 3D Model Shimmer */}
      {modelLoading && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-full bg-white/95 border-2 border-[#111111] shadow-[3px_3px_0_#111111] px-3 py-1.5 inline-flex items-center gap-2 text-[11px] font-extrabold text-[#111111]">
            <span className="w-3.5 h-3.5 border-2 border-[#111111]/25 border-t-[#111111] rounded-full animate-spin" />
            Loading 3D avatar...
          </div>
        </div>
      )}

      {/* Bottom-Center: Drag Hint Pill */}
      <span
        className={`pointer-events-none absolute z-20 bottom-2 left-1/2 -translate-x-1/2 text-[10px] font-extrabold text-[#111111] bg-white/90 border-[1.5px] border-[#111111] px-2.5 py-0.5 rounded-full whitespace-nowrap transition-opacity duration-300 ${
          hasDragged ? 'opacity-45' : 'opacity-100'
        }`}
      >
        Drag to spin
      </span>
    </div>
  );
});
