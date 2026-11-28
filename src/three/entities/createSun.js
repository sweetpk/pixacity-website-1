/**
 * ============================================================================
 * FILE: src/three/entities/createSun.js
 * ROLE: 3D Atmospheric Cel-Shaded Sun Entity
 * ============================================================================
 * Creates the upper-right cel-shaded sun assembly:
 *   - Soft radial atmospheric bloom shader plane
 *   - Solid cel-shaded sun disc with screen-space ink outline
 *   - Pulsing warm outer halo ring
 * ============================================================================
 */

import * as THREE from 'three';
import { COLORS } from '../../config/sceneConfig';
import { addSmoothNormals } from '../utils/geometryUtils';
import { createScreenOutlineMaterial } from '../materials/celMaterials';

export function createSun(scene, resolutionUniform) {
  const sunGroup = new THREE.Group();

  // 1. Soft outer atmospheric bloom glow (radial shader)
  const glowGeo = new THREE.PlaneGeometry(14, 14);
  const glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(COLORS.sun.glow) }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float dist = length(vUv - 0.5) * 2.0;
        float alpha = pow(max(0.0, 1.0 - dist), 2.3) * 0.65;
        gl_FragColor = vec4(uColor, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false
  });
  const glowPlane = new THREE.Mesh(glowGeo, glowMat);
  sunGroup.add(glowPlane);

  // 2. Crisp inner cel sun disc with matching screen-space ink outline
  const sunDiscGeo = new THREE.SphereGeometry(1.15, 36, 36);
  addSmoothNormals(sunDiscGeo);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: COLORS.sun.disc });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  const sunOutline = new THREE.Mesh(
    sunDiscGeo,
    createScreenOutlineMaterial(COLORS.sun.outline, 2.2, resolutionUniform)
  );
  sunGroup.add(sunDisc, sunOutline);

  // 3. Warm pulsing halo ring
  const sunHaloRingGeo = new THREE.RingGeometry(1.28, 1.54, 48);
  const sunHaloRingMat = new THREE.MeshBasicMaterial({
    color: COLORS.sun.haloRing,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide
  });
  const sunHaloRing = new THREE.Mesh(sunHaloRingGeo, sunHaloRingMat);
  sunGroup.add(sunHaloRing);

  sunGroup.position.set(8.4, 5.1, -19);
  scene.add(sunGroup);

  return { sunGroup, sunHaloRing };
}
