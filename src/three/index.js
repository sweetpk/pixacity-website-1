/**
 * ============================================================================
 * FILE: src/three/index.js
 * ROLE: Barrel Exports for 3D Three.js Modules
 * ============================================================================
 * Re-exports utilities, shader materials, and scene entities so new 3D scenes
 * or components can import everything cleanly from `src/three`.
 * ============================================================================
 */

export { addSmoothNormals, getHalfWidthAtZ } from './utils/geometryUtils';
export {
  createScreenOutlineMaterial,
  createOutlineMaterial,
  createHeroCelMaterial,
  createCloudMaterial
} from './materials/celMaterials';
export { createLogo } from './entities/createLogo';
export { createSun } from './entities/createSun';
export { createClouds } from './entities/createClouds';
export { createParticles } from './entities/createParticles';
