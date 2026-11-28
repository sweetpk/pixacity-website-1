/**
 * ============================================================================
 * FILE: src/three/entities/createClouds.js
 * ROLE: 3D Ghibli-Style Cel-Shaded Cumulus Clouds
 * ============================================================================
 * Builds 14 multi-layered cel-shaded clouds distributed across 3 depth tiers
 * (`far`, `mid`, `near`) using shared sphere geometry and consistent
 * screen-space pixel outlines.
 * ============================================================================
 */

import * as THREE from 'three';
import { COLORS, CLOUD_ARCHETYPES, CLOUD_DEFS } from '../../config/sceneConfig';
import { addSmoothNormals, getHalfWidthAtZ } from '../utils/geometryUtils';
import { createCloudMaterial, createScreenOutlineMaterial } from '../materials/celMaterials';

export function createClouds(scene, camera, resolutionUniform) {
  // Pre-build smooth unit sphere geometry once for fast instancing
  const baseSphereGeo = new THREE.SphereGeometry(1, 24, 24);
  addSmoothNormals(baseSphereGeo);

  // Depth-layered cloud materials with consistent screen-space pixel outlines
  const farCloudMat = createCloudMaterial(
    COLORS.clouds.far.highlight,
    COLORS.clouds.far.shadow,
    1.0
  );
  const farOutlineMat = createScreenOutlineMaterial(
    COLORS.clouds.far.outline,
    COLORS.clouds.far.outlineWidth,
    resolutionUniform
  );

  const midCloudMat = createCloudMaterial(
    COLORS.clouds.mid.highlight,
    COLORS.clouds.mid.shadow,
    1.0
  );
  const midOutlineMat = createScreenOutlineMaterial(
    COLORS.clouds.mid.outline,
    COLORS.clouds.mid.outlineWidth,
    resolutionUniform
  );

  const nearCloudMat = createCloudMaterial(
    COLORS.clouds.near.highlight,
    COLORS.clouds.near.shadow,
    1.0
  );
  const nearOutlineMat = createScreenOutlineMaterial(
    COLORS.clouds.near.outline,
    COLORS.clouds.near.outlineWidth,
    resolutionUniform
  );

  const createCloudInstance = (archetypeIdx, scale, layer) => {
    const specs = CLOUD_ARCHETYPES[archetypeIdx % CLOUD_ARCHETYPES.length];
    const group = new THREE.Group();

    const mat = layer === 'far' ? farCloudMat : layer === 'near' ? nearCloudMat : midCloudMat;
    const outMat =
      layer === 'far' ? farOutlineMat : layer === 'near' ? nearOutlineMat : midOutlineMat;

    specs.forEach((p) => {
      const puff = new THREE.Group();
      const mesh = new THREE.Mesh(baseSphereGeo, mat);
      const outline = new THREE.Mesh(baseSphereGeo, outMat);
      puff.add(mesh, outline);
      puff.position.set(p.x, p.y, p.z);
      puff.scale.set(p.rx, p.ry, p.rz);
      group.add(puff);
    });

    group.scale.setScalar(scale);
    return group;
  };

  const clouds = CLOUD_DEFS.map((def) => {
    const mesh = createCloudInstance(def.arch, def.scale, def.layer);
    const hw = getHalfWidthAtZ(camera, def.z, 14.5);
    mesh.position.set(def.nx * hw, def.y, def.z);
    scene.add(mesh);
    return {
      mesh,
      nx: def.nx,
      baseScale: def.scale,
      baseY: def.y,
      z: def.z,
      speed: def.speed,
      phase: def.phase,
      parallaxFactor: def.layer === 'near' ? 0.55 : def.layer === 'mid' ? 0.28 : 0.12
    };
  });

  return { clouds };
}
