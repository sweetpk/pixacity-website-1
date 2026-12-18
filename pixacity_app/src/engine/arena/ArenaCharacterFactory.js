import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  applyAvatarColors,
  preloadAllAvatars,
  preloadAvatarModel,
} from '../avatars/AvatarFactory.js';

const _skelMeshInv = new THREE.Matrix4();
const _skelPrefix = new THREE.Matrix4();
const _skelOffset = new THREE.Matrix4();
const _skelIdentity = new THREE.Matrix4();

export const LIMB_ZONES = {
  head: {
    bones: ['Head'],
    rootBone: 'Head',
    stumpParent: 'Neck',
    radius: 0.11,
  },
  leftArm: {
    bones: ['UpperArm.L', 'Forearm.L', 'Hand.L', 'Fingers.L', 'Thumb.L'],
    rootBone: 'UpperArm.L',
    stumpParent: 'Shoulder.L',
    radius: 0.068,
  },
  rightArm: {
    bones: ['UpperArm.R', 'Forearm.R', 'Hand.R', 'Fingers.R', 'Thumb.R'],
    rootBone: 'UpperArm.R',
    stumpParent: 'Shoulder.R',
    radius: 0.068,
  },
  leftLeg: {
    bones: ['UpperLeg.L', 'LowerLeg.L', 'Foot.L', 'Toe.L'],
    rootBone: 'UpperLeg.L',
    stumpParent: 'Hips',
    radius: 0.09,
  },
  rightLeg: {
    bones: ['UpperLeg.R', 'LowerLeg.R', 'Foot.R', 'Toe.R'],
    rootBone: 'UpperLeg.R',
    stumpParent: 'Hips',
    radius: 0.09,
  },
};

function normalizeBoneKey(name) {
  return String(name || '')
    .replace(/([a-z0-9])_?([LR])$/, '$1.$2')
    .replace('_', '.');
}

function writeColorToSlot(paletteData, slotIndex, color) {
  if (slotIndex < 0 || !color) return;
  const rgb = { r: 0, g: 0, b: 0 };
  color.getRGB(rgb, THREE.SRGBColorSpace);
  const off = slotIndex * 4;
  paletteData[off] = Math.min(255, Math.max(0, Math.round(rgb.r * 255)));
  paletteData[off + 1] = Math.min(255, Math.max(0, Math.round(rgb.g * 255)));
  paletteData[off + 2] = Math.min(255, Math.max(0, Math.round(rgb.b * 255)));
  paletteData[off + 3] = 255;
}

// Shared PBR gore materials for stumps & severed marrow (no cel-shading)
export const GORE_FLESH_MAT = new THREE.MeshStandardMaterial({
  color: 0x9b0a12,
  emissive: 0x2a0004,
  roughness: 0.55,
  metalness: 0.05,
});

export const GORE_BONE_MAT = new THREE.MeshStandardMaterial({
  color: 0xf0e4c8,
  roughness: 0.65,
  metalness: 0.02,
});

/**
 * Arena-ready character factory reusing Pixacity's customized boy.glb & girl.glb
 * as single-draw-call PBR SkinnedMeshes, with pre-extracted anatomical limb chunks
 * for Blood-ON dismemberment and clean disposal.
 */
export class ArenaCharacterFactory {
  constructor(quality = 'high') {
    this.quality = quality;
    this.templates = {};
    this.goreGeos = {};
    this.disposed = false;
  }

  async load() {
    await preloadAllAvatars();
    if (this.disposed) return;
    const [boyTpl, girlTpl] = await Promise.all([
      preloadAvatarModel('boy'),
      preloadAvatarModel('girl'),
    ]);
    if (this.disposed) return;
    this.templates.boy = this._prepareArenaTemplate('boy', boyTpl);
    this.templates.girl = this._prepareArenaTemplate('girl', girlTpl);
  }

  _getGoreGeos(zoneName, radius) {
    if (!this.goreGeos[zoneName]) {
      this.goreGeos[zoneName] = {
        capFlesh: new THREE.SphereGeometry(radius * 0.72, 8, 6),
        capBone: new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, radius * 0.65, 6),
        stumpFlesh: new THREE.SphereGeometry(radius * 0.78, 8, 6),
        stumpBone: new THREE.CylinderGeometry(radius * 0.2, radius * 0.22, radius * 0.75, 6),
      };
    }
    return this.goreGeos[zoneName];
  }

  _prepareArenaTemplate(modelId, baseTpl) {
    const root = baseTpl.scene;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const rawHeight = Math.max(0.1, box.max.y - box.min.y);
    const scaleFactor = Math.abs(rawHeight - 1.76) > 0.08 ? 1.76 / rawHeight : 1.0;

    let footZ = 0;
    let toeZ = 0;
    const primaryBones = {};
    let firstSkinned = null;

    root.traverse((obj) => {
      if (obj.isSkinnedMesh && !firstSkinned) {
        firstSkinned = obj;
      }
      if (obj.isBone) {
        const key = normalizeBoneKey(obj.name);
        if (!primaryBones[key]) primaryBones[key] = obj;
        const wp = new THREE.Vector3();
        if (key === 'Foot.L') {
          obj.getWorldPosition(wp);
          footZ = wp.z;
        } else if (key === 'Toe.L') {
          obj.getWorldPosition(wp);
          toeZ = wp.z;
        }
      }
    });

    // Thaye-Thaye combat convention: yaw = 0 faces -Z
    const faceFlipY = toeZ - footZ > 0 ? Math.PI : 0;

    const limbSubGeoms = this._extractLimbGeometries(
      baseTpl.mergedTemplate?.mergedGeometry,
      firstSkinned,
      primaryBones,
      baseTpl.groundOffsetY,
      scaleFactor,
      faceFlipY
    );

    return {
      modelId,
      baseTpl,
      scaleFactor,
      faceFlipY,
      limbSubGeoms,
    };
  }

  _extractLimbGeometries(
    mergedGeo,
    firstSkinned,
    primaryBones,
    groundOffsetY,
    scaleFactor,
    faceFlipY
  ) {
    const result = {};
    if (!mergedGeo || !firstSkinned?.skeleton) {
      for (const [zoneName, cfg] of Object.entries(LIMB_ZONES)) {
        result[zoneName] = { geometry: null, radius: cfg.radius };
      }
      return result;
    }

    const posAttr = mergedGeo.attributes.position;
    const normAttr = mergedGeo.attributes.normal;
    const uvAttr = mergedGeo.attributes.uv;
    const siAttr = mergedGeo.attributes.skinIndex;
    const swAttr = mergedGeo.attributes.skinWeight;
    const idxAttr = mergedGeo.index;
    const bones = firstSkinned.skeleton.bones;

    const boneToZone = new Map();
    bones.forEach((b, idx) => {
      const key = normalizeBoneKey(b.name);
      for (const [zoneName, cfg] of Object.entries(LIMB_ZONES)) {
        if (cfg.bones.includes(key)) {
          boneToZone.set(idx, zoneName);
        }
      }
    });

    // Build combined world transform matching character root (faceFlipY + groundOffsetY + scaleFactor)
    const rootWrap = new THREE.Matrix4().makeRotationY(faceFlipY);
    const scaleMat = new THREE.Matrix4().makeScale(scaleFactor, scaleFactor, scaleFactor);
    const groundMat = new THREE.Matrix4().makeTranslation(0, groundOffsetY, 0);
    firstSkinned.updateMatrixWorld(true);
    const meshToArenaRoot = new THREE.Matrix4()
      .multiplyMatrices(rootWrap, scaleMat)
      .multiply(groundMat)
      .multiply(firstSkinned.matrixWorld);
    const normMat = new THREE.Matrix3().getNormalMatrix(meshToArenaRoot);

    const buckets = {};
    for (const z of Object.keys(LIMB_ZONES)) {
      buckets[z] = { pos: [], norm: [], uv: [] };
    }

    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();
    const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;

    for (let t = 0; t < triCount; t += 1) {
      const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
      const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

      const zoneScores = {};
      for (const vi of [i0, i1, i2]) {
        const si = [siAttr.getX(vi), siAttr.getY(vi), siAttr.getZ(vi), siAttr.getW(vi)];
        const sw = [swAttr.getX(vi), swAttr.getY(vi), swAttr.getZ(vi), swAttr.getW(vi)];
        for (let k = 0; k < 4; k += 1) {
          const z = boneToZone.get(si[k]);
          if (z && sw[k] > 0) {
            zoneScores[z] = (zoneScores[z] || 0) + sw[k];
          }
        }
      }

      let bestZone = null;
      let bestScore = 1.15;
      for (const [z, sc] of Object.entries(zoneScores)) {
        if (sc > bestScore) {
          bestScore = sc;
          bestZone = z;
        }
      }
      if (!bestZone) continue;

      const b = buckets[bestZone];
      for (const vi of [i0, i1, i2]) {
        vTmp.fromBufferAttribute(posAttr, vi).applyMatrix4(meshToArenaRoot);
        nTmp.fromBufferAttribute(normAttr, vi).applyMatrix3(normMat).normalize();
        b.pos.push(vTmp.x, vTmp.y, vTmp.z);
        b.norm.push(nTmp.x, nTmp.y, nTmp.z);
        if (uvAttr) {
          b.uv.push(uvAttr.getX(vi), uvAttr.getY(vi));
        } else {
          b.uv.push(0.5, 0.5);
        }
      }
    }

    for (const [zoneName, cfg] of Object.entries(LIMB_ZONES)) {
      const data = buckets[zoneName];
      if (!data || data.pos.length === 0) {
        result[zoneName] = { geometry: null, radius: cfg.radius };
        continue;
      }
      const rootBone = primaryBones[cfg.rootBone];
      const pivot = new THREE.Vector3();
      if (rootBone) {
        rootBone.getWorldPosition(pivot);
        pivot.applyMatrix4(
          new THREE.Matrix4().multiplyMatrices(rootWrap, scaleMat).multiply(groundMat)
        );
      }

      for (let i = 0; i < data.pos.length; i += 3) {
        data.pos[i] -= pivot.x;
        data.pos[i + 1] -= pivot.y;
        data.pos[i + 2] -= pivot.z;
      }

      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(data.norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      g.computeBoundingSphere();
      result[zoneName] = { geometry: g, radius: cfg.radius };
    }

    return result;
  }

  /**
   * Creates an independent 1-draw-call PBR rigged avatar for Arena combat.
   */
  createCharacter(avatarConfig, reusedPaletteState = null) {
    const modelId = avatarConfig?.modelId === 'girl' ? 'girl' : 'boy';
    const tpl = this.templates[modelId] || this.templates.boy;
    const baseTpl = tpl.baseTpl;

    const root = new THREE.Group();
    root.name = `ArenaAvatar_${modelId}`;

    const modelWrap = new THREE.Group();
    modelWrap.rotation.y = tpl.faceFlipY;
    modelWrap.scale.setScalar(tpl.scaleFactor);
    root.add(modelWrap);

    const modelClone = SkeletonUtils.clone(baseTpl.scene);
    modelClone.position.y = baseTpl.groundOffsetY;
    modelWrap.add(modelClone);

    const bones = {};
    const restPose = {};
    const clonedSkinnedMeshes = [];

    modelClone.traverse((child) => {
      if (child.isBone) {
        const key = normalizeBoneKey(child.name);
        if (!bones[key]) {
          bones[key] = child;
          restPose[key] = {
            pos: child.position.clone(),
            quat: child.quaternion.clone(),
            scale: child.scale.clone(),
          };
        }
      } else if (child.isMesh && child.isSkinnedMesh) {
        clonedSkinnedMeshes.push(child);
      }
    });

    let paletteState = null;
    let skinnedMesh = null;

    if (baseTpl.mergedTemplate && clonedSkinnedMeshes.length > 0 && clonedSkinnedMeshes[0].skeleton) {
      const first = clonedSkinnedMeshes[0];
      const clonedSkeleton = first.skeleton;
      const clonedBindMatrix = first.bindMatrix.clone();
      const { mergedGeometry, slotOrder, defaultSlotColors } = baseTpl.mergedTemplate;

      for (const m of clonedSkinnedMeshes) {
        m.removeFromParent();
      }

      if (reusedPaletteState && reusedPaletteState.paletteMat && reusedPaletteState.paletteTexture) {
        paletteState = reusedPaletteState;
      } else {
        const paletteData = new Uint8Array(slotOrder.length * 4);
        for (let i = 0; i < slotOrder.length; i += 1) {
          writeColorToSlot(paletteData, i, defaultSlotColors.get(slotOrder[i]));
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
          roughness: 0.78,
          metalness: 0.04,
        });

        paletteState = {
          slotOrder,
          paletteData,
          paletteTexture,
          paletteMat,
        };
      }

      skinnedMesh = new THREE.SkinnedMesh(mergedGeometry, paletteState.paletteMat);
      skinnedMesh.name = `ArenaAvatar_${modelId}_Merged`;
      skinnedMesh.castShadow = this.quality !== 'low';
      skinnedMesh.receiveShadow = this.quality !== 'low';
      skinnedMesh.frustumCulled = false;
      skinnedMesh.bindMode = THREE.DetachedBindMode;
      skinnedMesh.bind(clonedSkeleton, clonedBindMatrix);
      clonedSkeleton.update = function updateLocalSkeleton() {
        const bones = this.bones;
        const boneInverses = this.boneInverses;
        const boneMatrices = this.boneMatrices;
        const boneTexture = this.boneTexture;
        _skelMeshInv.copy(skinnedMesh.matrixWorld).invert();
        _skelPrefix.multiplyMatrices(skinnedMesh.bindMatrix, _skelMeshInv);
        for (let i = 0, il = bones.length; i < il; i += 1) {
          const matrix = bones[i] ? bones[i].matrixWorld : _skelIdentity;
          _skelOffset.multiplyMatrices(_skelPrefix, matrix).multiply(boneInverses[i]);
          _skelOffset.toArray(boneMatrices, i * 16);
        }
        if (boneTexture !== null) {
          boneTexture.needsUpdate = true;
        }
      };
      modelClone.add(skinnedMesh);
    }

    root.updateMatrixWorld(true);

    // Weapon mount points attached directly to right & left hand bones
    const weaponMount = new THREE.Group();
    const handWorldScale = new THREE.Vector3(1, 1, 1);
    if (bones['Hand.R']) {
      bones['Hand.R'].add(weaponMount);
      bones['Hand.R'].getWorldScale(handWorldScale);
    }

    const leftWeaponMount = new THREE.Group();
    const leftHandWorldScale = new THREE.Vector3(1, 1, 1);
    if (bones['Hand.L']) {
      bones['Hand.L'].add(leftWeaponMount);
      bones['Hand.L'].getWorldScale(leftHandWorldScale);
    }

    const inst = {
      modelId,
      root,
      modelWrap,
      modelClone,
      skinnedMesh,
      skinnedMeshes: skinnedMesh ? [skinnedMesh] : [],
      skeleton: skinnedMesh?.skeleton || null,
      paletteState,
      bones,
      restPose,
      weaponMount,
      handWorldScale,
      leftWeaponMount,
      leftHandWorldScale,
      template: tpl,
      severedZones: new Set(),
      stumpNodes: [],
    };

    if (!reusedPaletteState && avatarConfig?.colors) {
      applyAvatarColors(inst, avatarConfig.colors);
    }

    return inst;
  }

  /**
   * Builds a standalone PBR mesh group for a severed limb using the avatar's palette texture.
   */
  createSeveredLimbMesh(charInst, zoneName) {
    const sub = charInst.template?.limbSubGeoms?.[zoneName];
    if (!sub || !sub.geometry) return null;

    const group = new THREE.Group();
    const mat = charInst.paletteState?.paletteMat || charInst.skinnedMesh?.material;
    if (mat) {
      const limbMesh = new THREE.Mesh(sub.geometry, mat);
      limbMesh.castShadow = this.quality === 'high';
      limbMesh.receiveShadow = this.quality !== 'low';
      group.add(limbMesh);
    }

    const gg = this._getGoreGeos(zoneName, sub.radius);
    const cap = new THREE.Mesh(gg.capFlesh, GORE_FLESH_MAT);
    cap.scale.set(1, 0.55, 1);
    const boneNub = new THREE.Mesh(gg.capBone, GORE_BONE_MAT);
    group.add(cap, boneNub);
    return group;
  }

  /**
   * Severs a limb or head on the 25-bone rig and attaches a PBR gore stump cap.
   */
  severLimbOnSkeleton(charInst, zoneName) {
    if (!charInst || charInst.severedZones.has(zoneName)) return false;
    const cfg = LIMB_ZONES[zoneName];
    if (!cfg) return false;
    const primaryRoot = charInst.bones[cfg.rootBone];
    if (!primaryRoot) return false;

    charInst.severedZones.add(zoneName);
    primaryRoot.scale.set(0.0001, 0.0001, 0.0001);

    const parentBone = charInst.bones[cfg.stumpParent] || primaryRoot.parent;
    if (parentBone) {
      const gg = this._getGoreGeos(zoneName, cfg.radius);
      const stump = new THREE.Group();
      const flesh = new THREE.Mesh(gg.stumpFlesh, GORE_FLESH_MAT);
      const bone = new THREE.Mesh(gg.stumpBone, GORE_BONE_MAT);

      const ws = new THREE.Vector3();
      parentBone.getWorldScale(ws);
      const invS = ws.x > 1e-5 ? 1.0 / ws.x : 1.0;
      stump.scale.setScalar(invS);

      const wp = new THREE.Vector3();
      primaryRoot.getWorldPosition(wp);
      parentBone.worldToLocal(wp);
      stump.position.copy(wp);

      stump.add(flesh, bone);
      parentBone.add(stump);
      charInst.stumpNodes.push(stump);
    }

    return true;
  }

  disposeCharacter(charInst, keepPalette = false) {
    if (!charInst) return;
    charInst.skeleton?.dispose?.();
    if (!keepPalette && charInst.paletteState) {
      charInst.paletteState.paletteTexture?.dispose?.();
      charInst.paletteState.paletteMat?.dispose?.();
    }
  }

  dispose() {
    this.disposed = true;
    for (const tpl of Object.values(this.templates)) {
      if (tpl.limbSubGeoms) {
        for (const sub of Object.values(tpl.limbSubGeoms)) {
          sub.geometry?.dispose?.();
        }
      }
    }
    this.templates = {};
    for (const gg of Object.values(this.goreGeos)) {
      gg.capFlesh?.dispose?.();
      gg.capBone?.dispose?.();
      gg.stumpFlesh?.dispose?.();
      gg.stumpBone?.dispose?.();
    }
    this.goreGeos = {};
  }
}
