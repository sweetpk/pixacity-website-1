/**
 * ============================================================================
 * FILE: src/components/canvas/CelShadedCanvas.jsx
 * ROLE: Interactive 3D WebGL Scene Orchestrator
 * ============================================================================
 * Mounts the Three.js WebGL renderer inside the hero sky, assembles the
 * modular 3D entities (Logo, Sun, Clouds, Particles) from `src/three/`,
 * handles non-touch orbit drag / click bounce / pointer parallax, pauses when
 * scrolled off-screen, respects `prefers-reduced-motion`, and degrades safely
 * to the CSS sky backdrop if WebGL initialization fails.
 * ============================================================================
 */

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  getHalfWidthAtZ,
  createLogo,
  createSun,
  createClouds,
  createParticles
} from '../../three';

export default function CelShadedCanvas() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch {
      return undefined;
    }

    // --- 1. Scene, Camera & WebGL Renderer Setup ---
    const scene = new THREE.Scene();
    scene.background = null;

    const initialW = Math.max(1, container.clientWidth);
    const initialH = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, initialW / initialH, 0.1, 200);
    camera.position.set(0, 0.25, 17.5);

    renderer.setSize(initialW, initialH);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const resolutionUniform = {
      value: new THREE.Vector2(initialW, initialH)
    };

    // --- 2. Assemble Modular 3D Scene Entities ---
    const { logoGroup, yellowMat } = createLogo(scene);
    const { sunGroup, sunHaloRing } = createSun(scene, resolutionUniform);
    const { clouds } = createClouds(scene, camera, resolutionUniform);
    const { sparkles, moteGeo, motePhases, moteCount } = createParticles(scene, yellowMat);

    // Responsive layout state updated in handleResize
    let targetCamZ = 14.5;
    let baseLogoScale = 0.88;
    let baseLogoY = 1.45;

    // --- 3. Pointer Parallax, Non-Touch Drag Orbit & Tap/Click Spring ---
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    let isDragging = false;
    let activePointerId = null;
    let dragRotY = 0;
    let dragRotX = 0;
    let prevX = 0;
    let prevY = 0;
    let dragDist = 0;
    let bounceT = 1.0;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    let isInViewport = true;
    let animId = null;
    let isMounted = true;

    const renderStaticFrame = () => {
      camera.position.set(0, 0.2, targetCamZ);
      camera.lookAt(0, 0.2, 0);
      logoGroup.rotation.set(0.06, -0.22, 0);
      logoGroup.position.y = baseLogoY;
      logoGroup.scale.setScalar(baseLogoScale);
      sunHaloRing.scale.set(1, 1, 1);
      renderer.render(scene, camera);
    };

    const onPointerMove = (e) => {
      if (prefersReducedMotion || e.pointerType === 'touch') return;
      const rect = container.getBoundingClientRect();
      const w = rect.width || window.innerWidth;
      const h = rect.height || window.innerHeight;
      pointerX = ((e.clientX - rect.left) / w) * 2 - 1;
      pointerY = -((e.clientY - rect.top) / h) * 2 + 1;

      if (isDragging && e.pointerId === activePointerId) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        dragDist += Math.abs(dx) + Math.abs(dy);
        dragRotY += dx * 0.009;
        dragRotX += dy * 0.009;
        dragRotX = Math.max(-0.55, Math.min(0.55, dragRotX));
        prevX = e.clientX;
        prevY = e.clientY;
      }
    };

    const onPointerDown = (e) => {
      if (prefersReducedMotion) return;
      activePointerId = e.pointerId;
      dragDist = 0;
      prevX = e.clientX;
      prevY = e.clientY;
      // Preserve native vertical page scrolling on touch devices
      isDragging = e.pointerType !== 'touch';
    };

    const onPointerUp = (e) => {
      if (e.pointerId !== activePointerId) return;
      if (!prefersReducedMotion && dragDist < 6) {
        bounceT = 0.0;
      }
      isDragging = false;
      activePointerId = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    // --- 4. Animation Loop (Paused Off-Screen or Under Reduced Motion) ---
    const clock = new THREE.Clock();

    const stopLoop = () => {
      if (animId !== null) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    };

    const animate = () => {
      if (!isMounted || prefersReducedMotion || !isInViewport) {
        animId = null;
        return;
      }

      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      camera.position.z += (targetCamZ - camera.position.z) * 0.045;

      smoothPX += (pointerX - smoothPX) * 0.05;
      smoothPY += (pointerY - smoothPY) * 0.05;

      camera.position.x = smoothPX * 0.45;
      camera.position.y = 0.2 + smoothPY * 0.25;
      camera.lookAt(0, 0.2, 0);

      if (!isDragging) {
        dragRotY *= 0.94;
        dragRotX *= 0.94;
      }

      const targetY = -0.22 + smoothPX * 0.26 + dragRotY + Math.sin(t * 0.65) * 0.06;
      const targetX = 0.06 - smoothPY * 0.16 + dragRotX;

      logoGroup.rotation.y += (targetY - logoGroup.rotation.y) * 0.07;
      logoGroup.rotation.x += (targetX - logoGroup.rotation.x) * 0.07;
      logoGroup.position.y = baseLogoY + Math.sin(t * 1.45) * 0.11;

      if (bounceT < 1.0) {
        bounceT = Math.min(1.0, bounceT + dt * 1.8);
        const decay = Math.exp(-bounceT * 5.0);
        const osc = Math.sin(bounceT * Math.PI * 3.5);
        const s = osc * decay * 0.14;
        logoGroup.scale.set(
          baseLogoScale * (1 + s * 0.7),
          baseLogoScale * (1 - s),
          baseLogoScale * (1 + s * 0.7)
        );
      } else {
        logoGroup.scale.setScalar(baseLogoScale);
      }

      clouds.forEach((c) => {
        const hw = getHalfWidthAtZ(camera, c.z) * 1.32;
        c.mesh.position.x += c.speed * dt;
        c.mesh.position.y = c.baseY + Math.sin(t * 0.55 + c.phase) * 0.09;

        if (c.mesh.position.x > hw + 2.5) {
          c.mesh.position.x = -hw - 2.5;
        }
      });

      const haloScale = 1 + Math.sin(t * 1.1) * 0.045;
      sunHaloRing.scale.set(haloScale, haloScale, 1);

      sparkles.forEach((sp) => {
        sp.mesh.position.y = sp.baseY + Math.sin(t * 1.3 + sp.phase) * 0.14;
        sp.mesh.rotation.y = t * 0.55 + sp.phase;
        sp.mesh.rotation.z = Math.sin(t * 0.7 + sp.phase) * 0.12;
      });

      const posArr = moteGeo.attributes.position.array;
      for (let i = 0; i < moteCount; i++) {
        posArr[i * 3] += 0.004;
        posArr[i * 3 + 1] += Math.sin(t * 0.8 + motePhases[i]) * 0.002;
        if (posArr[i * 3] > 9) posArr[i * 3] = -9;
      }
      moteGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };

    const startLoop = () => {
      if (prefersReducedMotion) {
        stopLoop();
        renderStaticFrame();
        return;
      }
      if (isInViewport && animId === null) {
        clock.getDelta();
        animate();
      }
    };

    // --- 5. Responsive Resize (Desktop, Tablet, Mobile Portrait & Landscape) ---
    let lastAspect = initialW / initialH;
    let lastW = 0;
    let lastH = 0;
    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      const aspect = w / h;

      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      resolutionUniform.value.set(w, h);

      // Keep the 3D emblem framed in the upper-middle sky above the hero card
      const isShortLandscape = h < 540;
      targetCamZ = aspect < 0.85 ? 14.5 + (0.85 - aspect) * 7.5 : isShortLandscape ? 16.0 : 14.5;
      baseLogoScale = isShortLandscape ? 0.56 : aspect < 0.65 ? 0.78 : aspect < 1.0 ? 0.86 : 0.9;
      baseLogoY = isShortLandscape ? 1.45 : aspect < 0.65 ? 1.68 : 1.42;
      logoGroup.scale.setScalar(baseLogoScale);

      const sunHW = getHalfWidthAtZ(camera, -19, targetCamZ);
      sunGroup.position.set(
        Math.min(8.4, sunHW * 0.54),
        isShortLandscape ? 4.4 : aspect < 0.7 ? 5.6 : 5.1,
        -19
      );
      sunGroup.scale.setScalar(aspect < 0.7 ? 0.85 : 1.0);

      sparkles.forEach((sp) => {
        const spHW = getHalfWidthAtZ(camera, sp.z, targetCamZ);
        sp.mesh.position.x =
          Math.sign(sp.nx) * Math.min(Math.abs(sp.maxX), spHW * Math.abs(sp.nx));
      });

      const cloudScaleMult = aspect < 0.65 ? 0.72 : aspect < 0.95 ? 0.86 : 1.0;
      const aspectChangedSignificantly = Math.abs(aspect - lastAspect) > 0.15;
      clouds.forEach((c) => {
        c.mesh.scale.setScalar(c.baseScale * cloudScaleMult);
        if (aspectChangedSignificantly) {
          const hw = getHalfWidthAtZ(camera, c.z, targetCamZ);
          c.mesh.position.x = c.nx * hw;
        }
      });
      lastAspect = aspect;

      if (prefersReducedMotion) {
        renderStaticFrame();
      }
    };

    handleResize();
    camera.position.z = prefersReducedMotion ? targetCamZ : targetCamZ + 2.6;
    startLoop();

    const onMotionChange = (e) => {
      prefersReducedMotion = e.matches;
      startLoop();
    };
    motionQuery.addEventListener('change', onMotionChange);

    let observer;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isInViewport = entry ? entry.isIntersecting : true;
          if (isInViewport) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(container);
    }

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      isMounted = false;
      stopLoop();
      if (observer) observer.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      motionQuery.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full z-0 touch-pan-y cursor-grab active:cursor-grabbing"
    />
  );
}
