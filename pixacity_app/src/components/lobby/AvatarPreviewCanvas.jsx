import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  applyAvatarColors,
  createAvatarInstance,
} from '../../engine/avatars/AvatarFactory.js';
import { AvatarAnimator } from '../../engine/avatars/AvatarAnimator.js';

export function AvatarPreviewCanvas({ avatarConfig, compact = false }) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    scene: null,
    avatar: null,
    animator: null,
    modelId: null,
    yaw: 0.0,
    dragging: false,
    lastX: 0,
    requestSeq: 0,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      20
    );
    camera.position.set(0, 1.12, 3.15);
    camera.lookAt(0, 0.88, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.className = 'block w-full h-full touch-none-strict cursor-grab active:cursor-grabbing';
    container.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x62a8e8, 1.35);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(2.2, 3.2, 3.0);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x9bd8ff, 1.1);
    rim.position.set(-2.5, 2.0, -2.5);
    scene.add(rim);

    // Sunny sky pedestal
    const pedGeo = new THREE.CylinderGeometry(0.58, 0.64, 0.06, 28);
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
    });
    const pedestal = new THREE.Mesh(pedGeo, pedMat);
    pedestal.position.y = -0.03;
    scene.add(pedestal);

    stateRef.current.scene = scene;

    const onPointerDown = (e) => {
      stateRef.current.dragging = true;
      stateRef.current.lastX = e.clientX;
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };
    const onPointerMove = (e) => {
      if (!stateRef.current.dragging) return;
      const dx = e.clientX - stateRef.current.lastX;
      stateRef.current.lastX = e.clientX;
      stateRef.current.yaw += dx * 0.012;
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
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(container);

    let rafId = null;
    let last = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;
      if (stateRef.current.avatar && stateRef.current.animator) {
        stateRef.current.avatar.root.rotation.y = stateRef.current.yaw;
        stateRef.current.animator.update(dt, 'idle');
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
      pedGeo.dispose();
      pedMat.dispose();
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
    createAvatarInstance(avatarConfig, {
      showNametag: false,
      castShadow: false,
      receiveShadow: false,
    }).then((instance) => {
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
      instance.root.rotation.y = stateRef.current.yaw;
      stateRef.current.scene.add(instance.root);
    });
  }, [avatarConfig]);

  return (
    <div
      className={`relative w-full h-full ${
        compact ? 'min-h-0' : 'min-h-[140px]'
      } rounded-2xl overflow-hidden bg-[linear-gradient(180deg,#0d7ef0_0%,#5db8ff_60%,#bce5ff_100%)] border-2 border-[#111111] shadow-[4px_4px_0_#111111]`}
    >
      <div ref={containerRef} className="w-full h-full" />
      <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] font-bold text-[#111111] bg-white/90 border border-[#111111] px-2 py-0.5 rounded-full whitespace-nowrap">
        Drag to rotate
      </span>
    </div>
  );
}
