import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getAvatarModelConfig, sanitizeAvatarConfig } from '../../config/avatars.js';

const loader = new GLTFLoader();
const templateCache = new Map();
const loadingPromises = new Map();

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

    const entry = {
      modelId: config.id,
      scene: root,
      groundOffsetY: -minY,
    };
    templateCache.set(config.id, entry);
    loadingPromises.delete(config.id);
    return entry;
  });

  loadingPromises.set(config.id, promise);
  return promise;
}

export async function preloadAllAvatars() {
  await Promise.all([preloadAvatarModel('boy'), preloadAvatarModel('girl')]);
}

export function applyAvatarColors(avatarInstance, rawColors) {
  if (!avatarInstance?.materialsByName) return;
  const safe = sanitizeAvatarConfig({ modelId: avatarInstance.modelId, colors: rawColors });
  const c = safe.colors;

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

  modelClone.traverse((child) => {
    if (child.isBone) {
      const key = normalizeBoneKey(child.name);
      bonesByName.set(key, child);
      restQuats.set(key, child.quaternion.clone());
      restPositions.set(key, child.position.clone());
    }

    if (child.isMesh) {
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

  // Measure rest foot clearances in root-local space for grounded walk/run IK
  root.updateMatrixWorld(true);
  const footRestMetrics = {
    heelL: measureBoneLocalY(root, bonesByName.get('Foot.L')),
    ballL: measureBoneLocalY(root, bonesByName.get('Toe.L')),
    tipL: measureBoneLocalY(root, bonesByName.get('Toe.L'), 0.085),
    heelR: measureBoneLocalY(root, bonesByName.get('Foot.R')),
    ballR: measureBoneLocalY(root, bonesByName.get('Toe.R')),
    tipR: measureBoneLocalY(root, bonesByName.get('Toe.R'), 0.085),
  };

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
    bonesByName,
    restQuats,
    restPositions,
    footRestMetrics,
    nametag,
    dispose() {
      nametag?.dispose();
      for (const mats of materialsByName.values()) {
        for (const m of mats) m.dispose();
      }
    },
  };

  applyAvatarColors(instance, safe.colors);
  return instance;
}
