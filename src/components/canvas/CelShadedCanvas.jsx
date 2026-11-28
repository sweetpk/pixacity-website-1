/**
 * ============================================================================
 * FILE: src/components/canvas/CelShadedCanvas.jsx
 * ROLE: Interactive 3D WebGL Scene Orchestrator
 * ============================================================================
 * Mounts the full-screen Three.js WebGL renderer, assembles the modular 3D
 * entities (Logo, Sun, Clouds, Particles) from `src/three/`, handles pointer
 * drag/click/parallax interactions, runs the animation loop, and adapts
 * camera framing across desktop, tablet, and mobile viewports.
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

    // --- 1. Scene, Camera & WebGL Renderer Setup ---
    const scene = new THREE.Scene();
    scene.background = null;

    const camera = new THREE.PerspectiveCamera(
      40,
      container.clientWidth / container.clientHeight,
      0.1,
      200
    );
    // Start slightly further back for a subtle cinematic ease-in
    camera.position.set(0, 0.25, 17.5);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(renderer.domElement);

    const resolutionUniform = {
      value: new THREE.Vector2(container.clientWidth, container.clientHeight)
    };

    // --- 2. Assemble Modular 3D Scene Entities ---
    const { logoGroup, yellowMat } = createLogo(scene);
    const { sunGroup, sunHaloRing } = createSun(scene, resolutionUniform);
    const { clouds } = createClouds(scene, camera, resolutionUniform);
    const { sparkles, moteGeo, motePhases, moteCount } = createParticles(scene, yellowMat);

    // Responsive layout state updated in handleResize
    let targetCamZ = 14.5;
    let baseLogoScale = 1.06;
    let baseLogoY = 0.35;

    // --- 3. Pointer Parallax, Drag Orbit & Gentle Click Spring ---
    let pointerX = 0;
    let pointerY = 0;
    let smoothPX = 0;
    let smoothPY = 0;
    let isDragging = false;
    let dragRotY = 0;
    let dragRotX = 0;
    let prevX = 0;
    let prevY = 0;
    let dragDist = 0;
    let bounceT = 1.0;

    const onPointerMove = (e) => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      pointerX = (e.clientX / w) * 2 - 1;
      pointerY = -(e.clientY / h) * 2 + 1;

      if (isDragging) {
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
      isDragging = true;
      dragDist = 0;
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const onPointerUp = () => {
      if (isDragging && dragDist < 6) {
        // Gentle refined click bounce
        bounceT = 0.0;
      }
      isDragging = false;
    };

    window.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);

    // --- 4. Cinematic Animation Loop ---
    const clock = new THREE.Clock();
    let animId;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      // Smooth camera entrance toward responsive targetCamZ
      camera.position.z += (targetCamZ - camera.position.z) * 0.045;

      // Smooth pointer inertia
      smoothPX += (pointerX - smoothPX) * 0.05;
      smoothPY += (pointerY - smoothPY) * 0.05;

      // Subtle camera parallax
      camera.position.x = smoothPX * 0.45;
      camera.position.y = 0.2 + smoothPY * 0.25;
      camera.lookAt(0, 0.2, 0);

      // Gentle return of drag rotation when released
      if (!isDragging) {
        dragRotY *= 0.94;
        dragRotX *= 0.94;
      }

      // Heroic 3/4 resting tilt + smooth mouse tracking + calm levitation
      const targetY = -0.22 + smoothPX * 0.26 + dragRotY + Math.sin(t * 0.65) * 0.06;
      const targetX = 0.06 - smoothPY * 0.16 + dragRotX;

      logoGroup.rotation.y += (targetY - logoGroup.rotation.y) * 0.07;
      logoGroup.rotation.x += (targetX - logoGroup.rotation.x) * 0.07;
      logoGroup.position.y = baseLogoY + Math.sin(t * 1.45) * 0.13;

      // Subtle squash & stretch spring on click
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
      }

      // Seamless frustum-aware drifting cel clouds
      clouds.forEach((c) => {
        const hw = getHalfWidthAtZ(camera, c.z) * 1.32;
        c.mesh.position.x += c.speed * dt;
        c.mesh.position.y = c.baseY + Math.sin(t * 0.55 + c.phase) * 0.09;

        if (c.mesh.position.x > hw + 2.5) {
          c.mesh.position.x = -hw - 2.5;
        }
      });

      // Gentle sun halo pulse
      const haloScale = 1 + Math.sin(t * 1.1) * 0.045;
      sunHaloRing.scale.set(haloScale, haloScale, 1);

      // Sparkles float & spin softly
      sparkles.forEach((sp) => {
        sp.mesh.position.y = sp.baseY + Math.sin(t * 1.3 + sp.phase) * 0.14;
        sp.mesh.rotation.y = t * 0.55 + sp.phase;
        sp.mesh.rotation.z = Math.sin(t * 0.7 + sp.phase) * 0.12;
      });

      // Drift golden sunlit motes gently upward & across
      const posArr = moteGeo.attributes.position.array;
      for (let i = 0; i < moteCount; i++) {
        posArr[i * 3] += 0.004;
        posArr[i * 3 + 1] += Math.sin(t * 0.8 + motePhases[i]) * 0.002;
        if (posArr[i * 3] > 9) posArr[i * 3] = -9;
      }
      moteGeo.attributes.position.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    // --- 5. Responsive Resize (Desktop, Tablet, Mobile Portrait & Landscape) ---
    let lastAspect = container.clientWidth / Math.max(1, container.clientHeight);
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;

      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      resolutionUniform.value.set(w, h);

      // Responsive camera distance, logo scale & vertical offset
      targetCamZ = aspect < 0.85 ? 14.5 + (0.85 - aspect) * 7.5 : h < 500 ? 15.8 : 14.5;
      baseLogoScale = h < 500 ? 0.72 : aspect < 0.7 ? 0.88 : aspect < 1.0 ? 0.96 : 1.06;
      baseLogoY = h < 500 ? 0.52 : aspect < 0.7 ? 0.42 : 0.35;
      logoGroup.scale.setScalar(baseLogoScale);

      // Keep sun visibly framed in upper-right sky across narrow mobile & wide desktop
      const sunHW = getHalfWidthAtZ(camera, -19, targetCamZ);
      sunGroup.position.set(
        Math.min(8.4, sunHW * 0.54),
        h < 500 ? 4.3 : aspect < 0.7 ? 5.6 : 5.1,
        -19
      );
      sunGroup.scale.setScalar(aspect < 0.7 ? 0.85 : 1.0);

      // Keep sparkles framed comfortably around the logo
      sparkles.forEach((sp) => {
        const spHW = getHalfWidthAtZ(camera, sp.z, targetCamZ);
        sp.mesh.position.x =
          Math.sign(sp.nx) * Math.min(Math.abs(sp.maxX), spHW * Math.abs(sp.nx));
      });

      // Scale cloud puffs proportionally on narrow portrait viewports and re-spread on big aspect shifts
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
    };

    handleResize();
    // Snap initial camera Z slightly further back from targetCamZ for smooth entrance
    camera.position.z = targetCamZ + 2.8;
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      if (renderer.domElement && container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing z-0 touch-none"
    />
  );
}
