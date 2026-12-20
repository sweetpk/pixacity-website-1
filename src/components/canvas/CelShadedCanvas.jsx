/**
 * ============================================================================
 * FILE: src/components/canvas/CelShadedCanvas.jsx
 * ROLE: Interactive 3D WebGL Scene Orchestrator
 * ============================================================================
 * Mounts the Three.js WebGL renderer inside the hero sky, assembles the
 * modular 3D entities (Logo, Sun, Clouds, Particles) from `src/three/`,
 * dynamically frames the 3D emblem inside the open sky above `#hero-content`,
 * supports unified-state touch + mouse drag orbit with smooth inertia and
 * shortest-arc critically-damped spring return (zero backward unwind snap),
 * pauses off-screen, and respects `prefers-reduced-motion`.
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

function shortestAngleDelta(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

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

    // Responsive layout state updated in handleResize / computeLogoFraming
    const LOGO_Z = 0.8;
    const CAM_LOOK_Y = 0;
    const BASE_REST_ROT_X = 0.05;
    const BASE_REST_ROT_Y = -0.22;

    let targetCamZ = 14.5;
    let baseLogoScale = 0.92;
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

      const padX = 40;
      const padY = 40;
      const boxLeft = Math.max(0, leftPx - padX);
      const boxTop = Math.max(0, topPx - padY);
      const boxWidth = Math.min(w - boxLeft, rightPx - leftPx + padX * 2);
      const boxHeight = Math.min(h - boxTop, bottomPx - topPx + padY * 2);

      logoHitEl.style.left = `${boxLeft}px`;
      logoHitEl.style.top = `${boxTop}px`;
      logoHitEl.style.width = `${Math.max(104, boxWidth)}px`;
      logoHitEl.style.height = `${Math.max(136, boxHeight)}px`;
    };

    // --- 3. Unified Rotation State, Touch/Mouse Drag & Critically-Damped Return ---
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;

    let rotY = BASE_REST_ROT_Y;
    let rotX = BASE_REST_ROT_X;
    let targetDragRotY = BASE_REST_ROT_Y;
    let targetDragRotX = BASE_REST_ROT_X;
    let velY = 0;
    let velX = 0;

    let isDragging = false;
    let activePointerId = null;
    let captureEl = null;
    let prevX = 0;
    let prevY = 0;
    let prevMoveTime = 0;
    let dragDist = 0;
    let coastTimer = 0;
    let bounceT = 1.0;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    let isInViewport = true;
    let animId = null;
    let isMounted = true;

    const renderStaticFrame = () => {
      camera.position.set(0, CAM_LOOK_Y, targetCamZ);
      camera.lookAt(0, CAM_LOOK_Y, 0);
      logoGroup.rotation.set(BASE_REST_ROT_X, BASE_REST_ROT_Y, 0);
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
      captureEl = e.currentTarget || null;
      isDragging = true;
      dragDist = 0;
      prevX = e.clientX;
      prevY = e.clientY;
      prevMoveTime = performance.now();
      targetDragRotY = rotY;
      targetDragRotX = rotX;
      velY = 0;
      velX = 0;
      coastTimer = 0;

      if (captureEl && captureEl.setPointerCapture) {
        try {
          captureEl.setPointerCapture(e.pointerId);
        } catch {
          // Safe fallback if browser declines pointer capture
        }
      }
    };

    const onContainerPointerDown = (e) => {
      // Preserve native vertical page scrolling on touch devices outside the logo hit zone
      if (e.pointerType === 'touch') return;
      startDrag(e);
    };

    const onLogoPointerDown = (e) => {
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
        const dtSec = Math.max(0.008, Math.min(0.1, (now - prevMoveTime) / 1000));
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        dragDist += Math.abs(dx) + Math.abs(dy);

        const sens = e.pointerType === 'touch' ? 0.014 : 0.0105;
        const dRotY = dx * sens;
        const dRotX = dy * sens;
        targetDragRotY += dRotY;
        targetDragRotX = Math.max(-0.85, Math.min(0.85, targetDragRotX + dRotX));

        // Exponentially smooth velocity in rad/sec so brief pauses clear fling
        const instVelY = dRotY / dtSec;
        const instVelX = dRotX / dtSec;
        velY = velY * 0.4 + instVelY * 0.6;
        velX = velX * 0.4 + instVelX * 0.6;

        prevX = e.clientX;
        prevY = e.clientY;
        prevMoveTime = now;
      }
    };

    const endDrag = (e) => {
      if (!isDragging || (e && e.pointerId !== undefined && e.pointerId !== activePointerId)) {
        return;
      }

      const idleSinceMove = performance.now() - prevMoveTime;
      if (!prefersReducedMotion && dragDist < 8) {
        bounceT = 0.0;
        velX = 0;
        velY = 0;
        coastTimer = 0;
      } else if (idleSinceMove > 90) {
        // User paused before releasing: zero unintended fling
        velX = 0;
        velY = 0;
        coastTimer = 0.12;
      } else {
        // Clamp flick angular speed (rad/s) for clean playful spin
        velY = Math.max(-7.5, Math.min(7.5, velY));
        velX = Math.max(-3.5, Math.min(3.5, velX));
        coastTimer = 0.35;
      }

      if (captureEl && captureEl.releasePointerCapture && activePointerId !== null) {
        try {
          if (captureEl.hasPointerCapture?.(activePointerId)) {
            captureEl.releasePointerCapture(activePointerId);
          }
        } catch {
          // Ignore release errors
        }
      }

      isDragging = false;
      activePointerId = null;
      captureEl = null;
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    container.addEventListener('pointerdown', onContainerPointerDown);
    if (logoHitEl) {
      logoHitEl.addEventListener('pointerdown', onLogoPointerDown);
      logoHitEl.addEventListener('lostpointercapture', endDrag);
    }
    container.addEventListener('lostpointercapture', endDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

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

      camera.position.z += (targetCamZ - camera.position.z) * (1 - Math.exp(-6 * dt));

      // Gently freeze hover parallax while dragging so pointer doesn't fight drag
      if (!isDragging) {
        smoothPX += (pointerX - smoothPX) * (1 - Math.exp(-5 * dt));
        smoothPY += (pointerY - smoothPY) * (1 - Math.exp(-5 * dt));
      }

      camera.position.x = smoothPX * 0.32;
      camera.position.y = CAM_LOOK_Y + smoothPY * 0.16;
      camera.lookAt(0, CAM_LOOK_Y, 0);

      const restY = BASE_REST_ROT_Y + smoothPX * 0.2 + Math.sin(t * 0.65) * 0.045;
      const restX = BASE_REST_ROT_X - smoothPY * 0.12;

      if (isDragging) {
        // Decay stored velocity if finger/mouse holds still before release
        if (performance.now() - prevMoveTime > 45) {
          const holdDecay = Math.exp(-16 * dt);
          velY *= holdDecay;
          velX *= holdDecay;
        }
        const follow = 1 - Math.exp(-26 * dt);
        rotY += (targetDragRotY - rotY) * follow;
        rotX += (targetDragRotX - rotX) * follow;
      } else {
        const speed = Math.hypot(velY, velX);
        if (coastTimer > 0 && speed > 0.25) {
          // Brief smooth inertia coast after a flick
          coastTimer = Math.max(0, coastTimer - dt);
          rotY += velY * dt;
          rotX = Math.max(-0.85, Math.min(0.85, rotX + velX * dt));
          const friction = Math.exp(-5.5 * dt);
          velY *= friction;
          velX *= friction;
        } else {
          // Critically-damped spring along the SHORTEST signed angular path
          coastTimer = 0;
          const omega = 6.2;
          const deltaY = shortestAngleDelta(rotY, restY);
          const deltaX = restX - rotX;

          const accelY = omega * omega * deltaY - 2 * omega * velY;
          const accelX = omega * omega * deltaX - 2 * omega * velX;
          velY += accelY * dt;
          velX += accelX * dt;
          rotY += velY * dt;
          rotX += velX * dt;

          // Keep rotY normalized neatly once close to rest
          if (Math.abs(deltaY) < 0.002 && Math.abs(velY) < 0.005) {
            rotY = restY;
            velY = 0;
          }
          if (Math.abs(deltaX) < 0.002 && Math.abs(velX) < 0.005) {
            rotX = restX;
            velX = 0;
          }
        }
      }

      logoGroup.rotation.y = rotY;
      logoGroup.rotation.x = rotX;
      logoGroup.position.y = baseLogoY + Math.sin(t * 1.4) * 0.08;

      // Subtle, crisp tap bounce (max 9% squash & stretch so logo never distorts)
      if (bounceT < 1.0) {
        bounceT = Math.min(1.0, bounceT + dt * 2.1);
        const decay = Math.exp(-bounceT * 5.2);
        const osc = Math.sin(bounceT * Math.PI * 3.0);
        const s = osc * decay * 0.09;
        logoGroup.scale.set(
          baseLogoScale * (1 + s * 0.6),
          baseLogoScale * (1 - s),
          baseLogoScale * (1 + s * 0.6)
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
      const heroContentEl = document.getElementById('hero-content');

      // Use scroll-invariant measurements: header is fixed (use its viewport height/bottom),
      // heroContent is in-flow inside hero (subtract heroRect.top, independent of scrollY).
      const rawHeaderBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 76;
      const topSafePx = Math.max(52, Math.min(h * 0.34, rawHeaderBottom));

      const rawHeroContentTop = heroContentEl
        ? heroContentEl.getBoundingClientRect().top - heroRect.top
        : h * 0.62;
      const isShortLandscape = h < 540;
      const minBandHeight = isShortLandscape ? 86 : 130;
      const bottomSafePx = Math.max(
        topSafePx + minBandHeight,
        Math.min(h - 16, rawHeroContentTop)
      );

      const bandTop = topSafePx + (isShortLandscape ? 6 : 14);
      const bandBottom = Math.max(bandTop + minBandHeight - 16, bottomSafePx - (isShortLandscape ? 8 : 14));
      const bandHeightPx = bandBottom - bandTop;
      const bandCenterPx = (bandTop + bandBottom) * 0.5;

      const distToLogo = targetCamZ - LOGO_Z;
      const vFovRad = THREE.MathUtils.degToRad(camera.fov);
      const frustumHeightAtLogo = 2 * Math.tan(vFovRad / 2) * distToLogo;
      const frustumWidthAtLogo = frustumHeightAtLogo * (w / h);
      const worldPerPx = frustumHeightAtLogo / h;

      // Bigger, prouder centerpiece emblem (~84% of open sky band height)
      const desiredWorldH = Math.max(
        1.55,
        Math.min(bandHeightPx * worldPerPx * 0.84, frustumWidthAtLogo * 0.62)
      );
      baseLogoScale = Math.min(1.18, desiredWorldH / Math.max(0.1, logoSize.y));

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

      computeLogoFraming(w, h);

      // Position sun cleanly in the upper-right sky clear of clouds & navbar
      const sunHW = getHalfWidthAtZ(camera, -19, targetCamZ);
      const sunDist = targetCamZ - -19;
      const sunHalfH = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * sunDist;
      sunGroup.position.set(
        Math.min(8.2, sunHW * (aspect < 0.7 ? 0.5 : 0.54)),
        sunHalfH * (isShortLandscape ? 0.48 : aspect < 0.7 ? 0.52 : 0.54),
        -19
      );
      sunGroup.scale.setScalar(aspect < 0.7 ? 0.84 : isShortLandscape ? 0.78 : 1.04);

      sparkles.forEach((sp) => {
        const spHW = getHalfWidthAtZ(camera, sp.z, targetCamZ);
        sp.mesh.position.x =
          Math.sign(sp.nx) * Math.min(Math.abs(sp.maxX), spHW * Math.abs(sp.nx));
        const offsetMult =
          sp.phase === 0 ? 0.76 : sp.phase === 2.1 ? 0.46 : sp.phase === 4.0 ? -0.56 : -0.7;
        sp.baseY = baseLogoY + offsetMult * (baseLogoScale / 0.88);
        sp.mesh.position.y = sp.baseY;
      });

      const cloudScaleMult = aspect < 0.65 ? 0.68 : aspect < 0.95 ? 0.84 : 0.96;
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
    const settleTimer = window.setTimeout(handleResize, 180);
    camera.position.z = prefersReducedMotion ? targetCamZ : targetCamZ + 1.4;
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
      const heroContentEl = document.getElementById('hero-content');
      if (heroContentEl) resizeObserver.observe(heroContentEl);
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
      container.removeEventListener('lostpointercapture', endDrag);
      if (logoHitEl) {
        logoHitEl.removeEventListener('pointerdown', onLogoPointerDown);
        logoHitEl.removeEventListener('lostpointercapture', endDrag);
      }
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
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
