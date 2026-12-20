/**
 * ============================================================================
 * FILE: src/components/canvas/CelShadedCanvas.jsx
 * ROLE: Interactive 3D WebGL Scene Orchestrator
 * ============================================================================
 * Mounts the Three.js WebGL renderer inside the hero sky, assembles the
 * modular 3D entities (Logo, Sun, Clouds, Particles) from `src/three/`,
 * dynamically frames the 3D emblem inside the open sky between the header and
 * hero card, supports smooth touch + mouse drag orbit with inertia & tap
 * bounce (while preserving vertical page scrolling outside the emblem), pauses
 * when scrolled off-screen, respects `prefers-reduced-motion`, and degrades
 * safely if WebGL initialization fails.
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
  const logoHitRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    const logoHitEl = logoHitRef.current;
    if (!container) return undefined;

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
    camera.position.set(0, 0, 14.5);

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
    const { logoGroup, yellowMat, logoSize } = createLogo(scene, resolutionUniform);
    const { sunGroup, sunHaloRing } = createSun(scene, resolutionUniform);
    const { clouds } = createClouds(scene, camera, resolutionUniform);
    const { sparkles, moteGeo, motePhases, moteCount } = createParticles(scene, yellowMat);

    // Responsive layout state updated in handleResize / syncLogoFraming
    const LOGO_Z = 0.8;
    const CAM_LOOK_Y = 0;
    const REST_ROT_X = 0.05;
    const REST_ROT_Y = -0.22;

    let targetCamZ = 14.5;
    let baseLogoScale = 0.82;
    let baseLogoY = 1.4;

    const projectBox = new THREE.Vector3();
    const updateLogoHitZone = () => {
      if (!logoHitEl) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);

      const savedPos = camera.position.clone();
      camera.position.set(0, CAM_LOOK_Y, targetCamZ);
      camera.lookAt(0, CAM_LOOK_Y, 0);
      camera.updateMatrixWorld();

      const halfW = (logoSize.x * baseLogoScale) / 2;
      const halfH = (logoSize.y * baseLogoScale) / 2;

      projectBox.set(0, baseLogoY + halfH, LOGO_Z).project(camera);
      const topPx = (1 - projectBox.y) * 0.5 * h;
      projectBox.set(0, baseLogoY - halfH, LOGO_Z).project(camera);
      const bottomPx = (1 - projectBox.y) * 0.5 * h;
      projectBox.set(-halfW, baseLogoY, LOGO_Z).project(camera);
      const leftPx = (projectBox.x + 1) * 0.5 * w;
      projectBox.set(halfW, baseLogoY, LOGO_Z).project(camera);
      const rightPx = (projectBox.x + 1) * 0.5 * w;

      camera.position.copy(savedPos);
      camera.lookAt(0, CAM_LOOK_Y, 0);
      camera.updateMatrixWorld();

      const padX = 36;
      const padY = 28;
      const boxLeft = Math.max(0, leftPx - padX);
      const boxTop = Math.max(0, topPx - padY);
      const boxWidth = Math.min(w - boxLeft, rightPx - leftPx + padX * 2);
      const boxHeight = Math.min(h - boxTop, bottomPx - topPx + padY * 2);

      logoHitEl.style.left = `${boxLeft}px`;
      logoHitEl.style.top = `${boxTop}px`;
      logoHitEl.style.width = `${Math.max(96, boxWidth)}px`;
      logoHitEl.style.height = `${Math.max(128, boxHeight)}px`;
    };

    // --- 3. Pointer & Touch Drag Orbit, Inertia Spin & Tap Spring ---
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    let isDragging = false;
    let activePointerId = null;
    let dragRotY = 0;
    let dragRotX = 0;
    let velRotY = 0;
    let velRotX = 0;
    let prevX = 0;
    let prevY = 0;
    let prevMoveTime = 0;
    let dragDist = 0;
    let bounceT = 1.0;
    let settleDelay = 0;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    let isInViewport = true;
    let animId = null;
    let isMounted = true;

    const renderStaticFrame = () => {
      camera.position.set(0, CAM_LOOK_Y, targetCamZ);
      camera.lookAt(0, CAM_LOOK_Y, 0);
      logoGroup.rotation.set(REST_ROT_X, REST_ROT_Y, 0);
      logoGroup.position.set(0, baseLogoY, LOGO_Z);
      logoGroup.scale.setScalar(baseLogoScale);
      sunHaloRing.scale.set(1, 1, 1);
      sparkles.forEach((sp) => {
        sp.mesh.rotation.set(0.08, 0.2, 0);
        sp.mesh.scale.setScalar(sp.baseScale);
      });
      renderer.render(scene, camera);
    };

    const startDrag = (e) => {
      if (prefersReducedMotion) return;
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

      activePointerId = e.pointerId;
      isDragging = true;
      dragDist = 0;
      prevX = e.clientX;
      prevY = e.clientY;
      prevMoveTime = performance.now();
      velRotX = 0;
      velRotY = 0;
      settleDelay = 1.1;

      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Safe fallback if browser declines pointer capture
        }
      }
    };

    const onContainerPointerDown = (e) => {
      // Allow native vertical scrolling when a touch gesture starts OUTSIDE the logo hit zone
      if (e.pointerType === 'touch') return;
      startDrag(e);
    };

    const onLogoPointerDown = (e) => {
      // Directly on the 3D emblem: enable full X/Y drag on BOTH touch & mouse!
      e.stopPropagation();
      startDrag(e);
    };

    const onPointerMove = (e) => {
      if (prefersReducedMotion) return;

      if (e.pointerType !== 'touch') {
        const rect = container.getBoundingClientRect();
        const w = rect.width || window.innerWidth;
        const h = rect.height || window.innerHeight;
        pointerX = ((e.clientX - rect.left) / w) * 2 - 1;
        pointerY = -((e.clientY - rect.top) / h) * 2 + 1;
      }

      if (isDragging && e.pointerId === activePointerId) {
        if (e.pointerType === 'touch' && e.cancelable) {
          e.preventDefault();
        }
        const now = performance.now();
        const dtMs = Math.max(8, now - prevMoveTime);
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        dragDist += Math.abs(dx) + Math.abs(dy);

        const sens = e.pointerType === 'touch' ? 0.0145 : 0.0105;
        const dRotY = dx * sens;
        const dRotX = dy * sens;
        dragRotY += dRotY;
        dragRotX = Math.max(-0.85, Math.min(0.85, dragRotX + dRotX));

        // Capture angular velocity for tactile release inertia
        velRotY = (dRotY / dtMs) * 16.67;
        velRotX = (dRotX / dtMs) * 16.67;

        prevX = e.clientX;
        prevY = e.clientY;
        prevMoveTime = now;
      }
    };

    const onPointerUp = (e) => {
      if (e.pointerId !== activePointerId) return;
      if (!prefersReducedMotion && dragDist < 8) {
        bounceT = 0.0;
        velRotX = 0;
        velRotY = 0;
      } else {
        // Clamp flick speed so spin stays playful and readable
        velRotY = Math.max(-0.22, Math.min(0.22, velRotY));
        velRotX = Math.max(-0.12, Math.min(0.12, velRotX));
        settleDelay = 0.85;
      }
      isDragging = false;
      activePointerId = null;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    container.addEventListener('pointerdown', onContainerPointerDown);
    if (logoHitEl) {
      logoHitEl.addEventListener('pointerdown', onLogoPointerDown);
    }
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

      camera.position.z += (targetCamZ - camera.position.z) * 0.05;

      smoothPX += (pointerX - smoothPX) * 0.05;
      smoothPY += (pointerY - smoothPY) * 0.05;

      camera.position.x = smoothPX * 0.35;
      camera.position.y = CAM_LOOK_Y + smoothPY * 0.18;
      camera.lookAt(0, CAM_LOOK_Y, 0);

      if (!isDragging) {
        // Apply brief release momentum before easing back to resting pose
        if (Math.abs(velRotY) > 0.0005 || Math.abs(velRotX) > 0.0005) {
          dragRotY += velRotY * (dt * 60);
          dragRotX = Math.max(-0.85, Math.min(0.85, dragRotX + velRotX * (dt * 60)));
          const friction = Math.pow(0.92, dt * 60);
          velRotY *= friction;
          velRotX *= friction;
        }
        if (settleDelay > 0) {
          settleDelay -= dt;
        } else {
          // Shortest-angle unwind back toward 0 offset (smoothly handles full 360° spins!)
          const wrappedY = ((dragRotY + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          dragRotY = wrappedY * Math.pow(0.93, dt * 60);
          dragRotX *= Math.pow(0.92, dt * 60);
        }
      }

      const targetY = REST_ROT_Y + smoothPX * 0.22 + dragRotY + Math.sin(t * 0.65) * 0.05;
      const targetX = REST_ROT_X - smoothPY * 0.14 + dragRotX;

      const follow = isDragging ? 0.28 : 0.09;
      logoGroup.rotation.y += (targetY - logoGroup.rotation.y) * follow;
      logoGroup.rotation.x += (targetX - logoGroup.rotation.x) * follow;
      logoGroup.position.y = baseLogoY + Math.sin(t * 1.45) * 0.085;

      if (bounceT < 1.0) {
        bounceT = Math.min(1.0, bounceT + dt * 1.9);
        const decay = Math.exp(-bounceT * 5.0);
        const osc = Math.sin(bounceT * Math.PI * 3.5);
        const s = osc * decay * 0.13;
        logoGroup.scale.set(
          baseLogoScale * (1 + s * 0.65),
          baseLogoScale * (1 - s),
          baseLogoScale * (1 + s * 0.65)
        );
      } else {
        logoGroup.scale.setScalar(baseLogoScale);
      }

      clouds.forEach((c) => {
        const hw = getHalfWidthAtZ(camera, c.z) * 1.32;
        c.mesh.position.x += c.speed * dt;
        c.mesh.position.y = c.baseY + Math.sin(t * 0.55 + c.phase) * 0.08;

        if (c.mesh.position.x > hw + 2.5) {
          c.mesh.position.x = -hw - 2.5;
        }
      });

      const haloScale = 1 + Math.sin(t * 1.1) * 0.045;
      sunHaloRing.scale.set(haloScale, haloScale, 1);

      // Keep 4-point cel sparkles facing forward with gentle tilt & twinkle
      sparkles.forEach((sp) => {
        sp.mesh.position.y = sp.baseY + Math.sin(t * 1.3 + sp.phase) * 0.12;
        sp.mesh.rotation.y = Math.sin(t * 0.85 + sp.phase) * 0.3;
        sp.mesh.rotation.x = Math.cos(t * 0.65 + sp.phase) * 0.16;
        sp.mesh.rotation.z = Math.sin(t * 0.55 + sp.phase) * 0.14;
        const twinkle = 0.88 + 0.13 * Math.sin(t * 1.9 + sp.phase);
        sp.mesh.scale.setScalar(sp.baseScale * twinkle);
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

    // --- 5. Responsive Resize & Dynamic Unobstructed Logo Framing ---
    let lastAspect = initialW / initialH;
    let lastW = 0;
    let lastH = 0;

    const computeLogoFraming = (w, h) => {
      const heroRect = container.getBoundingClientRect();
      const headerEl = document.querySelector('header > div');
      const heroCardEl = document.getElementById('hero-card');

      const topSafePx = headerEl
        ? Math.max(0, headerEl.getBoundingClientRect().bottom - heroRect.top)
        : 76;
      const bottomSafePx = heroCardEl
        ? Math.min(h, heroCardEl.getBoundingClientRect().top - heroRect.top)
        : h * 0.6;

      // Vertical open sky band in pixels between navbar bottom and hero card top
      const bandTop = topSafePx + 14;
      const bandBottom = Math.max(bandTop + 120, bottomSafePx - 14);
      const bandHeightPx = bandBottom - bandTop;
      const bandCenterPx = (bandTop + bandBottom) * 0.5;

      const distToLogo = targetCamZ - LOGO_Z;
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const frustumHeightAtLogo = 2 * Math.tan(vFovRad / 2) * distToLogo;
      const frustumWidthAtLogo = frustumHeightAtLogo * (w / h);
      const worldPerPx = frustumHeightAtLogo / h;

      // Desired visual height of the emblem (~78% of open sky band, capped cleanly)
      const desiredWorldH = Math.max(
        1.55,
        Math.min(bandHeightPx * worldPerPx * 0.78, frustumWidthAtLogo * 0.58)
      );
      baseLogoScale = Math.min(0.95, desiredWorldH / Math.max(0.1, logoSize.y));

      // Map pixel Y center straight to world Y at the logo's depth
      const ndcY = 1 - (bandCenterPx / h) * 2;
      baseLogoY = CAM_LOOK_Y + ndcY * (frustumHeightAtLogo * 0.5);

      logoGroup.position.set(0, baseLogoY, LOGO_Z);
      logoGroup.scale.setScalar(baseLogoScale);
      updateLogoHitZone();
    };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;

      if (w !== lastW || h !== lastH) {
        lastW = w;
        lastH = h;
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        resolutionUniform.value.set(w, h);
      }

      const isShortLandscape = h < 540;
      targetCamZ = aspect < 0.85 ? 14.5 + (0.85 - aspect) * 6.5 : isShortLandscape ? 16.0 : 14.5;

      // Frame the 3D emblem directly inside the unobstructed sky window
      computeLogoFraming(w, h);

      // Position sun cleanly in the upper-right sky clear of clouds & navbar
      const sunHW = getHalfWidthAtZ(camera, -19, targetCamZ);
      const sunDist = targetCamZ - -19;
      const sunHalfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * sunDist;
      sunGroup.position.set(
        Math.min(7.8, sunHW * (aspect < 0.7 ? 0.5 : 0.52)),
        sunHalfH * (isShortLandscape ? 0.48 : aspect < 0.7 ? 0.5 : 0.52),
        -19
      );
      sunGroup.scale.setScalar(aspect < 0.7 ? 0.82 : isShortLandscape ? 0.78 : 1.0);

      sparkles.forEach((sp) => {
        const spHW = getHalfWidthAtZ(camera, sp.z, targetCamZ);
        sp.mesh.position.x =
          Math.sign(sp.nx) * Math.min(Math.abs(sp.maxX), spHW * Math.abs(sp.nx));
        // Anchor sparkles near the logo's vertical band so they always frame the emblem
        const offsetMult =
          sp.phase === 0 ? 0.72 : sp.phase === 2.1 ? 0.42 : sp.phase === 4.0 ? -0.52 : -0.66;
        sp.baseY = baseLogoY + offsetMult * (baseLogoScale / 0.82);
        sp.mesh.position.y = sp.baseY;
      });

      const cloudScaleMult = aspect < 0.65 ? 0.68 : aspect < 0.95 ? 0.82 : 0.94;
      const aspectChangedSignificantly = Math.abs(aspect - lastAspect) > 0.12;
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
    // Re-measure once fonts/card layout settle on initial load
    const settleTimer = window.setTimeout(handleResize, 180);
    camera.position.z = prefersReducedMotion ? targetCamZ : targetCamZ + 1.8;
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
      const heroCardEl = document.getElementById('hero-card');
      if (heroCardEl) resizeObserver.observe(heroCardEl);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      isMounted = false;
      window.clearTimeout(settleTimer);
      stopLoop();
      if (observer) observer.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      motionQuery.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onContainerPointerDown);
      if (logoHitEl) {
        logoHitEl.removeEventListener('pointerdown', onLogoPointerDown);
      }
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
    >
      {/* Dedicated interactive touch hit-zone synced directly over the 3D emblem */}
      <div
        ref={logoHitRef}
        className="absolute z-[2] touch-none cursor-grab active:cursor-grabbing select-none"
        style={{ WebkitTapHighlightColor: 'transparent' }}
      />
    </div>
  );
}
