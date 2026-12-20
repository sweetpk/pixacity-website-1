/**
 * ============================================================================
 * FILE: src/three/entities/createParticles.js
 * ROLE: 3D Floating Star Sparkles & Sunlit Dust Motes
 * ============================================================================
 * Creates the ambient atmospheric details around the centerpiece emblem:
 *   - 4 extruded 8-point cel-shaded yellow star sparkles with ink outlines
 *   - 26 drifting golden sunlit dust motes
 * ============================================================================
 */

import * as THREE from 'three';
import { COLORS, SPARKLE_CONFIGS, MOTE_CONFIG } from '../../config/sceneConfig';
import { addSmoothNormals } from '../utils/geometryUtils';
import { createOutlineMaterial } from '../materials/celMaterials';

export function createParticles(scene, yellowMat) {
  // 1. Extruded 8-point cel-shaded star sparkles
  const sparkles = [];
  const starShape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 0.22 : 0.075;
    const a = (i * Math.PI) / 4;
    if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  starShape.closePath();

  const sparkleGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.015,
    bevelThickness: 0.015
  });
  sparkleGeo.center();
  sparkleGeo.computeVertexNormals();
  addSmoothNormals(sparkleGeo);

  const sparkleOutlineMat = createOutlineMaterial(COLORS.inkOutline, 0.014);

  SPARKLE_CONFIGS.forEach((cfg) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(sparkleGeo, yellowMat));
    g.add(new THREE.Mesh(sparkleGeo, sparkleOutlineMat));
    g.position.set(cfg.maxX, cfg.y, cfg.z);
    g.scale.setScalar(cfg.scale);
    scene.add(g);
    sparkles.push({
      mesh: g,
      maxX: cfg.maxX,
      nx: cfg.nx,
      baseY: cfg.y,
      baseScale: cfg.scale,
      z: cfg.z,
      phase: cfg.phase
    });
  });

  // 2. Sparse delicate golden sunlit motes drifting gently
  const moteCount = MOTE_CONFIG.count;
  const motePositions = new Float32Array(moteCount * 3);
  const motePhases = [];
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * MOTE_CONFIG.spreadX;
    motePositions[i * 3 + 1] = (Math.random() - 0.5) * MOTE_CONFIG.spreadY;
    motePositions[i * 3 + 2] = MOTE_CONFIG.minZ + Math.random() * MOTE_CONFIG.rangeZ;
    motePhases.push(Math.random() * Math.PI * 2);
  }

  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: COLORS.motes.color,
    size: MOTE_CONFIG.size,
    transparent: true,
    opacity: MOTE_CONFIG.opacity
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);

  return { sparkles, motes, moteGeo, motePhases, moteCount };
}
