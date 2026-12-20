/**
 * ============================================================================
 * FILE: src/three/entities/createLogo.js
 * ROLE: 3D Centerpiece Emblem Entity (Pixacity Dual-Layer Glyph)
 * ============================================================================
 * Builds the sculpted 3D cel-shaded Pixacity emblem matched closely to
 * `src/assets/images/logo_transparent.png`:
 *   - Crisp front extruded orange glyph with screen-space ink outline
 *   - Stepped back/offset yellow layer showing inside the vertical slot,
 *     along the right flank, and beneath both feet
 *   - Tight, zero-self-intersection bevels & centered rotational pivot
 * ============================================================================
 */

import * as THREE from 'three';
import { COLORS } from '../../config/sceneConfig';
import { addSmoothNormals } from '../utils/geometryUtils';
import {
  createHeroCelMaterial,
  createScreenOutlineMaterial,
  createOutlineMaterial
} from '../materials/celMaterials';

/**
 * Generates the exact 2D vector path matching `logo_transparent.png`.
 * Uses crisp rounded corners so the bevel never pinches or self-intersects.
 */
function createLogoShape(scaleX = 1, scaleY = 1, extendLeftFoot = 0, extendRightFoot = 0) {
  const s = new THREE.Shape();
  const r = 0.06;

  // Start just above the bottom-left outer foot corner
  s.moveTo(-0.82 * scaleX, (-1.27 - extendLeftFoot + r) * scaleY);

  // Left outer edge rising straight to the crisp pinch waist, then flaring up
  s.lineTo(-0.575 * scaleX, -0.37 * scaleY);
  s.lineTo(-0.805 * scaleX, (1.37 - r) * scaleY);

  // Top-left bar cap (slightly tilted up-right like the emblem mark)
  s.quadraticCurveTo(
    -0.808 * scaleX,
    1.43 * scaleY,
    (-0.745) * scaleX,
    1.436 * scaleY
  );
  s.lineTo((-0.245) * scaleX, 1.48 * scaleY);
  s.quadraticCurveTo(
    -0.186 * scaleX,
    1.485 * scaleY,
    -0.186 * scaleX,
    (1.42) * scaleY
  );

  // Dead-vertical inner top slot down to U-curve
  s.lineTo(-0.186 * scaleX, -0.15 * scaleY);
  s.quadraticCurveTo(
    -0.096 * scaleX,
    -0.31 * scaleY,
    -0.006 * scaleX,
    -0.15 * scaleY
  );

  // Dead-vertical inner top slot up to the taller right pillar
  s.lineTo(-0.006 * scaleX, 1.66 * scaleY);
  s.quadraticCurveTo(
    -0.006 * scaleX,
    1.72 * scaleY,
    0.055 * scaleX,
    1.726 * scaleY
  );

  // Top-right bar cap
  s.lineTo(0.645 * scaleX, 1.778 * scaleY);
  s.quadraticCurveTo(
    0.708 * scaleX,
    1.782 * scaleY,
    0.702 * scaleX,
    1.715 * scaleY
  );

  // Right outer edge tapering cleanly to the pinch waist, flaring to right foot
  s.lineTo(0.32 * scaleX, -0.37 * scaleY);
  s.lineTo(0.542 * scaleX, (-1.26 - extendRightFoot + r) * scaleY);

  // Bottom-right foot cap
  s.quadraticCurveTo(
    0.55 * scaleX,
    (-1.26 - extendRightFoot) * scaleY,
    0.485 * scaleX,
    (-1.26 - extendRightFoot) * scaleY
  );
  s.lineTo(0.025 * scaleX, (-1.26 - extendRightFoot) * scaleY);
  s.quadraticCurveTo(
    -0.035 * scaleX,
    (-1.26 - extendRightFoot) * scaleY,
    -0.035 * scaleX,
    (-1.20 - extendRightFoot) * scaleY
  );

  // Inner bottom notch rising up cleanly between both feet
  s.lineTo(-0.035 * scaleX, -0.89 * scaleY);
  s.quadraticCurveTo(
    -0.12 * scaleX,
    -0.75 * scaleY,
    -0.205 * scaleX,
    -0.89 * scaleY
  );

  // Inner bottom notch down to left foot cap
  s.lineTo(-0.205 * scaleX, (-1.21 - extendLeftFoot) * scaleY);
  s.quadraticCurveTo(
    -0.205 * scaleX,
    (-1.27 - extendLeftFoot) * scaleY,
    -0.265 * scaleX,
    (-1.27 - extendLeftFoot) * scaleY
  );
  s.lineTo(-0.76 * scaleX, (-1.27 - extendLeftFoot) * scaleY);
  s.quadraticCurveTo(
    -0.828 * scaleX,
    (-1.27 - extendLeftFoot) * scaleY,
    -0.82 * scaleX,
    (-1.27 - extendLeftFoot + r) * scaleY
  );

  s.closePath();
  return s;
}

/**
 * Creates the 3D Pixacity logo group and adds it to the scene.
 * Computes the combined bounding box so rotation orbits its true visual center.
 */
export function createLogo(scene, resolutionUniform) {
  const logoGroup = new THREE.Group();
  const pivotInner = new THREE.Group();
  logoGroup.add(pivotInner);
  scene.add(logoGroup);

  // 1. Crisp Front Orange 3D Glyph (tight bevel eliminates crease self-intersection)
  const frontGeo = new THREE.ExtrudeGeometry(createLogoShape(1.0, 1.0), {
    depth: 0.28,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.024,
    bevelThickness: 0.024,
    curveSegments: 28
  });
  addSmoothNormals(frontGeo);

  const orangeMat = createHeroCelMaterial(
    COLORS.logoOrange.highlight,
    COLORS.logoOrange.mid,
    COLORS.logoOrange.shadow,
    COLORS.logoOrange.rim
  );
  const inkOutlineMat = resolutionUniform
    ? createScreenOutlineMaterial(COLORS.inkOutline, 2.7, resolutionUniform)
    : createOutlineMaterial(COLORS.inkOutline, 0.04);

  const frontMesh = new THREE.Mesh(frontGeo, orangeMat);
  const frontOutline = new THREE.Mesh(frontGeo, inkOutlineMat);
  const frontGroup = new THREE.Group();
  frontGroup.add(frontMesh, frontOutline);
  // Placed cleanly in front of the yellow back layer with slight overlap
  frontGroup.position.set(0, 0, 0.04);
  pivotInner.add(frontGroup);

  // 2. Stepped Back Yellow 3D Layer (extended subtly lower like logo_transparent.png)
  const backGeo = new THREE.ExtrudeGeometry(createLogoShape(1.0, 1.0, 0.26, 0.04), {
    depth: 0.32,
    bevelEnabled: true,
    bevelSegments: 4,
    steps: 1,
    bevelSize: 0.024,
    bevelThickness: 0.024,
    curveSegments: 28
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
  // Offset slightly right & down so the yellow shows cleanly inside the slot,
  // along the right side, and beneath both feet at resting & spun angles.
  backGroup.position.set(0.115, -0.14, -0.26);
  pivotInner.add(backGroup);

  // Center pivot strictly around combined mesh bounding box
  pivotInner.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(pivotInner);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  bbox.getCenter(center);
  bbox.getSize(size);
  pivotInner.position.sub(center);

  logoGroup.position.set(0, 0.5, 0.8);

  return { logoGroup, yellowMat, logoSize: size };
}
