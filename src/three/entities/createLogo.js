/**
 * ============================================================================
 * FILE: src/three/entities/createLogo.js
 * ROLE: 3D Centerpiece Emblem Entity (Pixacity Dual-Layer Glyph)
 * ============================================================================
 * Builds the sculpted 3D cel-shaded Pixacity emblem consisting of:
 *   - Front extruded orange glyph with ink outline
 *   - Offset back extruded yellow layer with ink outline
 * Also returns `yellowMat` so matching accent entities (like sparkles) can
 * share the same shader material instance.
 * ============================================================================
 */

import * as THREE from 'three';
import { COLORS } from '../../config/sceneConfig';
import { addSmoothNormals } from '../utils/geometryUtils';
import { createHeroCelMaterial, createOutlineMaterial } from '../materials/celMaterials';

/**
 * Generates the 2D vector path for the Pixacity emblem.
 */
function createLogoShape(scaleX = 1, scaleY = 1) {
  const s = new THREE.Shape();
  // Left foot
  s.moveTo(-0.92 * scaleX, -1.58 * scaleY);
  s.lineTo(-0.58 * scaleX, -0.45 * scaleY);
  s.lineTo(-0.92 * scaleX, 1.72 * scaleY);
  // Top-left bar cap
  s.quadraticCurveTo(-0.92 * scaleX, 1.84 * scaleY, -0.78 * scaleX, 1.85 * scaleY);
  s.lineTo(-0.34 * scaleX, 1.90 * scaleY);
  s.quadraticCurveTo(-0.24 * scaleX, 1.90 * scaleY, -0.24 * scaleX, 1.78 * scaleY);
  // Inner top slot down
  s.lineTo(-0.22 * scaleX, -0.05 * scaleY);
  s.quadraticCurveTo(-0.07 * scaleX, -0.18 * scaleY, 0.08 * scaleX, -0.05 * scaleY);
  // Inner top slot up to taller right pillar
  s.lineTo(0.10 * scaleX, 2.02 * scaleY);
  s.quadraticCurveTo(0.10 * scaleX, 2.14 * scaleY, 0.22 * scaleX, 2.15 * scaleY);
  // Top-right bar cap
  s.lineTo(0.86 * scaleX, 2.22 * scaleY);
  s.quadraticCurveTo(0.98 * scaleX, 2.22 * scaleY, 0.96 * scaleX, 2.08 * scaleY);
  // Right outer edge down to waist pinch
  s.lineTo(0.48 * scaleX, -0.42 * scaleY);
  // Flare to bottom-right foot
  s.lineTo(0.76 * scaleX, -1.48 * scaleY);
  s.quadraticCurveTo(0.76 * scaleX, -1.58 * scaleY, 0.64 * scaleX, -1.58 * scaleY);
  s.lineTo(0.18 * scaleX, -1.54 * scaleY);
  s.quadraticCurveTo(0.08 * scaleX, -1.54 * scaleY, 0.07 * scaleX, -1.44 * scaleY);
  // Bottom notch up
  s.lineTo(0.05 * scaleX, -1.04 * scaleY);
  s.quadraticCurveTo(-0.08 * scaleX, -0.92 * scaleY, -0.21 * scaleX, -1.04 * scaleY);
  // Bottom notch down to left foot
  s.lineTo(-0.23 * scaleX, -1.62 * scaleY);
  s.quadraticCurveTo(-0.24 * scaleX, -1.72 * scaleY, -0.35 * scaleX, -1.72 * scaleY);
  s.lineTo(-0.82 * scaleX, -1.69 * scaleY);
  s.quadraticCurveTo(-0.93 * scaleX, -1.68 * scaleY, -0.92 * scaleX, -1.58 * scaleY);
  s.closePath();
  return s;
}

/**
 * Creates the 3D Pixacity logo group and adds it to the scene.
 */
export function createLogo(scene) {
  const logoGroup = new THREE.Group();
  scene.add(logoGroup);

  // 1. Front Orange 3D Glyph
  const frontGeo = new THREE.ExtrudeGeometry(createLogoShape(1.0, 1.0), {
    depth: 0.42,
    bevelEnabled: true,
    bevelSegments: 8,
    steps: 1,
    bevelSize: 0.052,
    bevelThickness: 0.052,
    curveSegments: 36
  });
  addSmoothNormals(frontGeo);

  const orangeMat = createHeroCelMaterial(
    COLORS.logoOrange.highlight,
    COLORS.logoOrange.mid,
    COLORS.logoOrange.shadow,
    COLORS.logoOrange.rim
  );
  const inkOutlineMat = createOutlineMaterial(COLORS.inkOutline, 0.044);

  const frontMesh = new THREE.Mesh(frontGeo, orangeMat);
  const frontOutline = new THREE.Mesh(frontGeo, inkOutlineMat);
  const frontGroup = new THREE.Group();
  frontGroup.add(frontMesh, frontOutline);
  frontGroup.position.set(0, 0, 0.24);
  logoGroup.add(frontGroup);

  // 2. Back/Offset Yellow 3D Layer
  const backGeo = new THREE.ExtrudeGeometry(createLogoShape(1.01, 1.01), {
    depth: 0.48,
    bevelEnabled: true,
    bevelSegments: 8,
    steps: 1,
    bevelSize: 0.055,
    bevelThickness: 0.055,
    curveSegments: 36
  });
  addSmoothNormals(backGeo);

  const yellowMat = createHeroCelMaterial(
    COLORS.logoYellow.highlight,
    COLORS.logoYellow.mid,
    COLORS.logoYellow.shadow,
    COLORS.logoYellow.rim
  );
  const backMesh = new THREE.Mesh(backGeo, yellowMat);
  const backOutline = new THREE.Mesh(backGeo, inkOutlineMat);
  const backGroup = new THREE.Group();
  backGroup.add(backMesh, backOutline);
  backGroup.position.set(0.18, -0.22, -0.24);
  logoGroup.add(backGroup);

  logoGroup.position.set(0, 0.35, 0.8);

  return { logoGroup, yellowMat };
}
