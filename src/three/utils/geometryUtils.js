/**
 * ============================================================================
 * FILE: src/three/utils/geometryUtils.js
 * ROLE: 3D Geometry & Camera Frustum Utilities
 * ============================================================================
 * Provides reusable math and geometry helpers for Three.js meshes:
 *   - addSmoothNormals: Computes angle-weighted smooth vertex normals stored
 *     in `aSmoothNormal` so inverted-hull cel outlines never split at edges.
 *   - getHalfWidthAtZ: Computes the visible horizontal half-width of the
 *     camera frustum at any depth Z for responsive layout positioning.
 * ============================================================================
 */

import * as THREE from 'three';

/**
 * Computes angle-weighted smooth normals and attaches them as `aSmoothNormal`
 * on the given BufferGeometry. Keeps standard `normal` intact for crisp
 * flat/beveled cel-shading while allowing gap-free outline extrusion.
 */
export function addSmoothNormals(geometry) {
  const posAttr = geometry.attributes.position;
  const index = geometry.index;
  const map = new Map();

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const ba = new THREE.Vector3();
  const bc = new THREE.Vector3();
  const ca = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();

  const keyOf = (v) => `${v.x.toFixed(4)}_${v.y.toFixed(4)}_${v.z.toFixed(4)}`;
  const addWeighted = (v, n, weight) => {
    const key = keyOf(v);
    let acc = map.get(key);
    if (!acc) {
      acc = new THREE.Vector3();
      map.set(key, acc);
    }
    acc.x += n.x * weight;
    acc.y += n.y * weight;
    acc.z += n.z * weight;
  };

  const triCount = index ? index.count / 3 : posAttr.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    pA.fromBufferAttribute(posAttr, i0);
    pB.fromBufferAttribute(posAttr, i1);
    pC.fromBufferAttribute(posAttr, i2);

    ab.subVectors(pB, pA);
    ac.subVectors(pC, pA);
    faceNormal.crossVectors(ab, ac);
    const len = faceNormal.length();
    if (len < 1e-10) continue;
    faceNormal.divideScalar(len);

    ba.subVectors(pA, pB);
    bc.subVectors(pC, pB);
    ca.subVectors(pA, pC);
    cb.subVectors(pB, pC);

    const angleA = ab.angleTo(ac);
    const angleB = ba.angleTo(bc);
    const angleC = ca.angleTo(cb);

    addWeighted(pA, faceNormal, angleA);
    addWeighted(pB, faceNormal, angleB);
    addWeighted(pC, faceNormal, angleC);
  }

  const smoothNormals = new Float32Array(posAttr.count * 3);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    pA.fromBufferAttribute(posAttr, i);
    const acc = map.get(keyOf(pA));
    if (acc && acc.lengthSq() > 1e-10) {
      tmp.copy(acc).normalize();
    } else {
      tmp.set(0, 0, 1);
    }
    smoothNormals[i * 3] = tmp.x;
    smoothNormals[i * 3 + 1] = tmp.y;
    smoothNormals[i * 3 + 2] = tmp.z;
  }

  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothNormals, 3));
  return geometry;
}

/**
 * Returns the horizontal half-width visible in the camera frustum at depth `z`.
 */
export function getHalfWidthAtZ(camera, z, camZ = camera.position.z) {
  const dist = camZ - z;
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const halfHeight = Math.tan(vFov / 2) * dist;
  return halfHeight * camera.aspect;
}
