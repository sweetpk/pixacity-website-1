import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getAvatarModelConfig, sanitizeAvatarConfig } from '../../config/avatars.js';

const loader = new GLTFLoader();
const templateCache = new Map();
const loadingPromises = new Map();
const TMP_RGB = { r: 0, g: 0, b: 0 };
const _skelMeshInv = new THREE.Matrix4();
const _skelPrefix = new THREE.Matrix4();
const _skelOffset = new THREE.Matrix4();
const _skelIdentity = new THREE.Matrix4();

function normalizeBoneKey(name) {
  return String(name || '')
    .replace(/([a-z0-9])_?([LR])$/, '$1.$2')
    .replace('_', '.');
}

function adjustHexBrightness(hex, amount) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return c;
}

function writeColorToPaletteSlot(paletteData, slotIndex, color) {
  if (slotIndex < 0 || !color) return;
  color.getRGB(TMP_RGB, THREE.SRGBColorSpace);
  const offset = slotIndex * 4;
  paletteData[offset] = Math.min(255, Math.max(0, Math.round(TMP_RGB.r * 255)));
  paletteData[offset + 1] = Math.min(255, Math.max(0, Math.round(TMP_RGB.g * 255)));
  paletteData[offset + 2] = Math.min(255, Math.max(0, Math.round(TMP_RGB.b * 255)));
  paletteData[offset + 3] = 255;
}

function buildMergedSkinnedTemplate(root) {
  const skinnedMeshes = [];
  root.traverse((child) => {
    if (child.isSkinnedMesh && child.geometry && child.material && !Array.isArray(child.material)) {
      skinnedMeshes.push(child);
    }
  });
  if (skinnedMeshes.length < 2) return null;

  const baseSkeleton = skinnedMeshes[0].skeleton;
  if (!baseSkeleton || !skinnedMeshes.every((m) => m.skeleton === baseSkeleton)) {
    return null;
  }

  const slotOrder = [];
  const defaultSlotColors = new Map();

  for (const mesh of skinnedMeshes) {
    const matName = mesh.material.name || 'Mat_Skin';
    if (!defaultSlotColors.has(matName)) {
      slotOrder.push(matName);
      defaultSlotColors.set(
        matName,
        mesh.material.color ? mesh.material.color.clone() : new THREE.Color(0xffffff)
      );
    }
  }

  const slotCount = slotOrder.length;
  const requiredAttrs = new Set(['position', 'normal', 'skinIndex', 'skinWeight']);
  let anyIndexed = false;
  let anyNonIndexed = false;

  for (const m of skinnedMeshes) {
    const g = m.geometry;
    for (const req of requiredAttrs) {
      if (!g.attributes[req]) return null;
    }
    if (g.index) anyIndexed = true;
    else anyNonIndexed = true;
  }

  const mustConvertNonIndexed = anyIndexed && anyNonIndexed;
  const preparedGeoms = [];

  for (const mesh of skinnedMeshes) {
    const g = mustConvertNonIndexed && mesh.geometry.index
      ? mesh.geometry.toNonIndexed()
      : mesh.geometry.clone();

    for (const k of Object.keys(g.attributes)) {
      if (!requiredAttrs.has(k)) {
        g.deleteAttribute(k);
      }
    }

    const vertCount = g.attributes.position.count;
    const matName = mesh.material.name || 'Mat_Skin';
    const slotIdx = slotOrder.indexOf(matName);
    const u = (slotIdx + 0.5) / slotCount;
    const uvArr = new Float32Array(vertCount * 2);
    for (let i = 0; i < vertCount; i += 1) {
      uvArr[i * 2] = u;
      uvArr[i * 2 + 1] = 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    preparedGeoms.push(g);
  }

  const mergedGeometry = mergeGeometries(preparedGeoms, false);
  for (const g of preparedGeoms) g.dispose();
  if (!mergedGeometry) return null;

  mergedGeometry.computeBoundingBox();
  mergedGeometry.computeBoundingSphere();

  return {
    mergedGeometry,
    slotOrder,
    defaultSlotColors,
  };
}

export async function preloadAvatarModel(modelId) {
  const config = getAvatarModelConfig(modelId);
  if (templateCache.has(config.id)) {
    return templateCache.get(config.id);
  }
  if (loadingPromises.has(config.id)) {
    return loadingPromises.get(config.id);
  }

  const promise = loader.loadAsync(config.path).then((gltf) => {
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
    const mergedTemplate = buildMergedSkinnedTemplate(root);

    const entry = {
      modelId: config.id,
      scene: root,
      groundOffsetY: -minY,
      mergedTemplate,
    };
    templateCache.set(config.id, entry);
    loadingPromises.delete(config.id);
    return entry;
  }).catch((err) => {
    loadingPromises.delete(config.id);
    throw err;
  });

  loadingPromises.set(config.id, promise);
  return promise;
}

export async function preloadAllAvatars() {
  await Promise.all([preloadAvatarModel('boy'), preloadAvatarModel('girl')]);
}

export function applyAvatarColors(avatarInstance, rawColors) {
  if (!avatarInstance) return;
  const safe = sanitizeAvatarConfig({ modelId: avatarInstance.modelId, colors: rawColors });
  const c = safe.colors;
  const sig = `${c.hair}|${c.overshirt}|${c.undershirt}|${c.pants}|${c.shoes}`;
  if (avatarInstance._lastColorSig === sig) return;
  avatarInstance._lastColorSig = sig;

  if (avatarInstance.paletteState) {
    const { slotOrder, paletteData, paletteTexture } = avatarInstance.paletteState;
    const setSlot = (matName, hex, lightnessShift = 0) => {
      const idx = slotOrder.indexOf(matName);
      if (idx < 0) return;
      const color = lightnessShift === 0 ? new THREE.Color(hex) : adjustHexBrightness(hex, lightnessShift);
      writeColorToPaletteSlot(paletteData, idx, color);
    };

    setSlot('Mat_Hair', c.hair);
    setSlot('Mat_RedShirt', c.overshirt);
    setSlot('Mat_WhiteShirt', c.undershirt);
    setSlot('Mat_Pants', c.pants);
    setSlot('Mat_PantCuffs', c.pants, 0.07);
    setSlot('Mat_Shoes', c.shoes);
    paletteTexture.needsUpdate = true;
    return;
  }

  if (!avatarInstance.materialsByName) return;

  const setMat = (matName, hex, lightnessShift = 0) => {
    const mats = avatarInstance.materialsByName.get(matName);
    if (!mats) return;
    const color = lightnessShift === 0 ? new THREE.Color(hex) : adjustHexBrightness(hex, lightnessShift);
    for (const mat of mats) {
      if (mat.color) {
        mat.color.copy(color);
      }
    }
  };

  setMat('Mat_Hair', c.hair);
  setMat('Mat_RedShirt', c.overshirt);
  setMat('Mat_WhiteShirt', c.undershirt);
  setMat('Mat_Pants', c.pants);
  setMat('Mat_PantCuffs', c.pants, 0.07);
  setMat('Mat_Shoes', c.shoes);
}

function drawNametagCanvas(canvas, { name, isHost, isMuted, isSpeaking }) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const label = String(name || 'Guest').slice(0, 20);
  const display = `${isHost ? '★ ' : ''}${label}${isMuted ? '  🔇' : ''}`;

  ctx.font = '700 28px "Plus Jakarta Sans", Inter, -apple-system, sans-serif';
  const metrics = ctx.measureText(display);
  const pillW = Math.min(w - 20, Math.max(120, metrics.width + 48));
  const pillH = 54;
  const x = (w - pillW) / 2;
  const y = (h - pillH) / 2;
  const r = pillH / 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, r);
  ctx.fillStyle = isSpeaking ? '#fff9d6' : 'rgba(255, 255, 255, 0.96)';
  ctx.fill();

  ctx.lineWidth = isSpeaking ? 4.5 : 3;
  ctx.strokeStyle = isSpeaking ? '#0ea5e9' : '#111111';
  ctx.stroke();

  ctx.fillStyle = '#111111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, w / 2, h / 2 + 1, pillW - 28);
  ctx.restore();
}

export function createNametagSprite(initialState) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;

  drawNametagCanvas(canvas, initialState);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.55, 0.29, 1);
  sprite.position.set(0, 2.02, 0);

  let lastSignature = JSON.stringify(initialState);

  function update(nextState) {
    const sig = JSON.stringify(nextState);
    if (sig === lastSignature) return;
    lastSignature = sig;
    drawNametagCanvas(canvas, nextState);
    texture.needsUpdate = true;
  }

  function dispose() {
    texture.dispose();
    material.dispose();
  }

  return { sprite, update, dispose };
}

function measureBoneLocalY(root, bone, offsetY = 0) {
  if (!bone) return 0;
  const v = new THREE.Vector3(0, offsetY, 0);
  bone.localToWorld(v);
  return v.y - root.position.y;
}

export async function createAvatarInstance(avatarConfig, options = {}) {
  const safe = sanitizeAvatarConfig(avatarConfig);
  const template = await preloadAvatarModel(safe.modelId);

  const root = new THREE.Group();
  root.name = `Avatar_${safe.modelId}`;

  const modelClone = SkeletonUtils.clone(template.scene);
  modelClone.position.y = template.groundOffsetY;
  root.add(modelClone);

  const materialsByName = new Map();
  const bonesByName = new Map();
  const restQuats = new Map();
  const restPositions = new Map();
  const clonedSkinnedMeshes = [];
  const unmergedSkeletons = new Set();

  const shouldMerge =
    options.mergeSkinnedMeshes !== false && Boolean(template.mergedTemplate);

  modelClone.traverse((child) => {
    if (child.isBone) {
      const key = normalizeBoneKey(child.name);
      bonesByName.set(key, child);
      restQuats.set(key, child.quaternion.clone());
      restPositions.set(key, child.position.clone());
    }

    if (child.isMesh) {
      if (shouldMerge && child.isSkinnedMesh) {
        clonedSkinnedMeshes.push(child);
        return;
      }
      if (!shouldMerge && child.isSkinnedMesh && child.skeleton) {
        unmergedSkeletons.add(child.skeleton);
      }

      child.castShadow = options.castShadow !== false;
      child.receiveShadow = options.receiveShadow !== false;

      const cloneMat = (mat) => {
        if (!mat) return mat;
        const cloned = mat.clone();
        const key = cloned.name || 'Unnamed';
        if (!materialsByName.has(key)) {
          materialsByName.set(key, []);
        }
        materialsByName.get(key).push(cloned);
        return cloned;
      };

      if (Array.isArray(child.material)) {
        child.material = child.material.map(cloneMat);
      } else if (child.material) {
        child.material = cloneMat(child.material);
      }
    }
  });

  let paletteState = null;
  let mergedSkeleton = null;

  if (shouldMerge && clonedSkinnedMeshes.length > 0 && clonedSkinnedMeshes[0].skeleton) {
    const first = clonedSkinnedMeshes[0];
    const clonedSkeleton = first.skeleton;
    mergedSkeleton = clonedSkeleton;
    const clonedBindMatrix = first.bindMatrix.clone();
    const { mergedGeometry, slotOrder, defaultSlotColors } = template.mergedTemplate;

    for (const m of clonedSkinnedMeshes) {
      m.removeFromParent();
    }

    const paletteData = new Uint8Array(slotOrder.length * 4);
    for (let i = 0; i < slotOrder.length; i += 1) {
      writeColorToPaletteSlot(paletteData, i, defaultSlotColors.get(slotOrder[i]));
    }

    const paletteTexture = new THREE.DataTexture(
      paletteData,
      slotOrder.length,
      1,
      THREE.RGBAFormat
    );
    paletteTexture.colorSpace = THREE.SRGBColorSpace;
    paletteTexture.minFilter = THREE.NearestFilter;
    paletteTexture.magFilter = THREE.NearestFilter;
    paletteTexture.generateMipmaps = false;
    paletteTexture.needsUpdate = true;

    const paletteMat = new THREE.MeshStandardMaterial({
      map: paletteTexture,
      roughness: 0.9,
      metalness: 0.0,
    });

    const mergedSkinned = new THREE.SkinnedMesh(mergedGeometry, paletteMat);
    mergedSkinned.name = `Avatar_${safe.modelId}_Merged`;
    mergedSkinned.castShadow = options.castShadow !== false;
    mergedSkinned.receiveShadow = options.receiveShadow !== false;
    mergedSkinned.frustumCulled = false;
    mergedSkinned.bindMode = THREE.DetachedBindMode;
    mergedSkinned.bind(clonedSkeleton, clonedBindMatrix);
    clonedSkeleton.update = function updateLocalSkeleton() {
      const bones = this.bones;
      const boneInverses = this.boneInverses;
      const boneMatrices = this.boneMatrices;
      const boneTexture = this.boneTexture;
      _skelMeshInv.copy(mergedSkinned.matrixWorld).invert();
      _skelPrefix.multiplyMatrices(mergedSkinned.bindMatrix, _skelMeshInv);
      for (let i = 0, il = bones.length; i < il; i += 1) {
        const matrix = bones[i] ? bones[i].matrixWorld : _skelIdentity;
        _skelOffset.multiplyMatrices(_skelPrefix, matrix).multiply(boneInverses[i]);
        _skelOffset.toArray(boneMatrices, i * 16);
      }
      if (boneTexture !== null) {
        boneTexture.needsUpdate = true;
      }
    };
    modelClone.add(mergedSkinned);

    paletteState = {
      slotOrder,
      paletteData,
      paletteTexture,
      paletteMat,
    };
  }

  // Measure rest foot clearances once per template in root-local space
  let footRestMetrics = template.footRestMetrics;
  if (!footRestMetrics) {
    root.updateMatrixWorld(true);
    footRestMetrics = {
      heelL: measureBoneLocalY(root, bonesByName.get('Foot.L')),
      ballL: measureBoneLocalY(root, bonesByName.get('Toe.L')),
      tipL: measureBoneLocalY(root, bonesByName.get('Toe.L'), 0.085),
      heelR: measureBoneLocalY(root, bonesByName.get('Foot.R')),
      ballR: measureBoneLocalY(root, bonesByName.get('Toe.R')),
      tipR: measureBoneLocalY(root, bonesByName.get('Toe.R'), 0.085),
    };
    template.footRestMetrics = footRestMetrics;
  }

  let nametag = null;
  if (options.showNametag !== false) {
    nametag = createNametagSprite({
      name: options.name || 'Guest',
      isHost: Boolean(options.isHost),
      isMuted: Boolean(options.isMuted),
      isSpeaking: Boolean(options.isSpeaking),
    });
    root.add(nametag.sprite);
  }

  const instance = {
    modelId: safe.modelId,
    root,
    modelClone,
    materialsByName,
    paletteState,
    skeleton: mergedSkeleton,
    bonesByName,
    restQuats,
    restPositions,
    footRestMetrics,
    nametag,
    _lastColorSig: '',
    dispose() {
      nametag?.dispose();
      mergedSkeleton?.dispose?.();
      for (const skel of unmergedSkeletons) {
        skel?.dispose?.();
      }
      unmergedSkeletons.clear();
      if (paletteState) {
        paletteState.paletteTexture.dispose();
        paletteState.paletteMat.dispose();
      }
      for (const mats of materialsByName.values()) {
        for (const m of mats) m.dispose();
      }
    },
  };

  applyAvatarColors(instance, safe.colors);
  return instance;
}
