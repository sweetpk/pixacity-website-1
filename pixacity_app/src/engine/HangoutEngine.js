import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getZoneAt, SCREEN_CONFIG } from '../config/hangoutSpaceConfig.js';
import { setupHangoutLighting } from './lighting/setupHangoutLighting.js';
import {
  applyAvatarColors,
  createAvatarInstance,
  preloadAllAvatars,
} from './avatars/AvatarFactory.js';
import { AvatarAnimator } from './avatars/AvatarAnimator.js';
import { CollisionSystem } from './physics/CollisionSystem.js';
import { PlayerController } from './physics/PlayerController.js';
import { SeatingManager } from './seating/SeatingManager.js';
import { ScreenDisplayManager } from './screen/ScreenDisplayManager.js';

export class HangoutEngine {
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;
    this.quality = options.quality || (options.isMobile ? 'medium' : 'high');

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      160
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this._applyQualityPixelRatio(this.quality);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.className = 'block w-full h-full touch-none-strict outline-none';
    container.appendChild(this.renderer.domElement);

    this.lighting = setupHangoutLighting(this.scene, this.quality);
    this.collision = new CollisionSystem();
    this.seating = new SeatingManager(this.scene, {
      allowPodiumShare: !options.isMobileDevice,
    });
    this.screenDisplay = new ScreenDisplayManager(this.quality === 'low');

    this.playerController = new PlayerController(this.renderer.domElement, this.collision, {
      isTouchDevice: options.isTouchDevice,
      onInteractPressed: () => options.onInteractRequested?.(),
      onStandRequested: () => options.onStandRequested?.(),
      onToggleMicRequested: () => options.onToggleMicRequested?.(),
      onToggleFreeLookRequested: () => options.onToggleFreeLookRequested?.(),
      onFreeLookChanged: (freeLook) => options.onFreeLookChanged?.(freeLook),
      onPointerLockChange: (locked) => options.onPointerLockChange?.(locked),
    });

    this.localPeerId = null;
    this.localAvatar = null;
    this.localAnimator = null;
    this.localProfile = null;

    /** @type {Map<string, { peerId: string, instance: object, animator: AvatarAnimator, targetPos: THREE.Vector3, targetYaw: number, animState: string, profile: object }>} */
    this.remoteAvatars = new Map();

    this.localMotionScratch = null;
    this._localSpatialPose = { x: 0, y: 0, z: 0, listenerYaw: 0 };
    this._remotePositionsMap = new Map();

    this.environmentRoot = null;
    this.cameraObstacleMeshes = [];
    this.lastZone = '';
    this.lastNearestSeatId = null;
    this.lastNearPodium = false;
    this.rafId = null;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.disposed = false;

    this._onResize = this._handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _applyQualityPixelRatio(quality) {
    const dpr = window.devicePixelRatio || 1;
    const isMobile = Boolean(this.options.isMobile || this.options.isMobileDevice);
    const cap = isMobile
      ? quality === 'low'
        ? 0.9
        : quality === 'medium'
          ? 1.25
          : 1.65
      : quality === 'low'
        ? 1.0
        : quality === 'medium'
          ? 1.5
          : 2.0;
    this.renderer.setPixelRatio(Math.min(dpr, cap));
  }

  setQuality(quality) {
    this.quality = quality;
    this._applyQualityPixelRatio(quality);
    this.lighting.setQuality(quality);
    this.screenDisplay.setLowPower(quality === 'low');
  }

  setCameraSensitivity(val) {
    this.playerController.setSensitivity(val);
  }

  setInputDisabled(disabled) {
    this.playerController.setInputDisabled(disabled);
  }

  requestPointerLock() {
    this.playerController.requestPointerLock();
  }

  exitPointerLock() {
    this.playerController.exitPointerLock();
  }

  setJoystick(x, y, sprint = false) {
    this.playerController.setJoystick(x, y, sprint);
  }

  rotateCamera(dx, dy) {
    this.playerController.rotateCamera(dx, dy);
  }

  triggerJump() {
    this.playerController.triggerJump();
  }

  setPresentationFreeLook(freeLook) {
    this.playerController.setPresentationFreeLook(freeLook);
  }

  async load(onProgress) {
    onProgress?.(10, 'Loading Hangout Space...');
    const gltfLoader = new GLTFLoader();
    const envGltf = await gltfLoader.loadAsync('./models/hangout_space.glb');
    if (this.disposed) return;

    this.environmentRoot = envGltf.scene;
    const removedProps = [];
    const podiumMeshes = [];
    const staticEntries = [];
    const extraCameraBoxes = [];
    const clonedGlassMaterials = new Map();
    let screenMesh = null;

    this.environmentRoot.updateMatrixWorld(true);

    const worldBox = new THREE.Box3();
    const boxSize = new THREE.Vector3();

    this.environmentRoot.traverse((child) => {
      if (!child.isMesh) return;
      const n = child.name || '';
      const matName = String(child.material?.name || '');

      // Remove beanbags and floor poufs in front of the sofa
      if (n.startsWith('Beanbag_') || n.startsWith('FloorPouf_')) {
        removedProps.push(child);
        return;
      }

      if (n.startsWith('Podium_')) {
        podiumMeshes.push(child);
      }

      if (n === SCREEN_CONFIG.meshName || n.startsWith(SCREEN_CONFIG.meshName)) {
        child.castShadow = false;
        child.receiveShadow = false;
        screenMesh = child;
        return;
      }

      // Match ONLY actual glass panes (never GlassWall_Mullion / HeaderBeam / TopTrack)
      const isGlass =
        matName === 'Mat_Window_Glass' ||
        n.startsWith('GlassPane_') ||
        n.startsWith('SlidingDoor_Pane') ||
        n.startsWith('Balcony_Glass') ||
        n === 'Pastry_Dome' ||
        n === 'Grinder_Hopper';

      const isEmissive =
        matName.includes('Emissive') ||
        n.includes('Bulb') ||
        n.includes('LED') ||
        n.includes('Neon') ||
        n.includes('Halo') ||
        n.includes('Flame') ||
        n.includes('Embers') ||
        n === 'Games_Space_Portal';

      if (isGlass) {
        child.castShadow = false;
        child.receiveShadow = false;
        if (child.material && !Array.isArray(child.material)) {
          let sharedGlass = clonedGlassMaterials.get(child.material.uuid);
          if (!sharedGlass) {
            sharedGlass = child.material.clone();
            sharedGlass.transparent = true;
            sharedGlass.opacity = 0.14;
            sharedGlass.depthWrite = false;
            sharedGlass.roughness = 0.06;
            sharedGlass.needsUpdate = true;
            clonedGlassMaterials.set(child.material.uuid, sharedGlass);
          }
          child.material = sharedGlass;
        }
        staticEntries.push({
          mesh: child,
          isGlass: true,
          isEmissive: false,
          castShadow: false,
          receiveShadow: false,
          isThinDecor: false,
        });
        return;
      }

      if (isEmissive) {
        child.castShadow = false;
        child.receiveShadow = false;
        staticEntries.push({
          mesh: child,
          isGlass: false,
          isEmissive: true,
          castShadow: false,
          receiveShadow: false,
          isThinDecor: false,
        });
        return;
      }

      // Ensure all solid opaque environment meshes stay opaque and depth-writing
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          m.transparent = false;
          m.opacity = 1.0;
          m.depthWrite = true;
        }
      }

      const isThinDecor =
        n.includes('Rug') ||
        n.includes('String') ||
        n.includes('Cord') ||
        n.includes('Lamp') ||
        n.includes('Plant') ||
        n.includes('Leaf');

      staticEntries.push({
        mesh: child,
        isGlass: false,
        isEmissive: false,
        castShadow: true,
        receiveShadow: true,
        isThinDecor,
      });
    });

    for (const prop of removedProps) {
      prop.removeFromParent();
    }

    // Reorient & reposition the Presenter Podium so it sits naturally on the front-right
    // of the stage deck facing the presenter standing behind it (away from the back wall).
    if (podiumMeshes.length > 0) {
      this.environmentRoot.updateMatrixWorld(true);
      const podiumGroup = new THREE.Group();
      podiumGroup.name = 'Presenter_Podium_Group';
      podiumGroup.position.set(4.25, 0.2, -6.45);
      this.environmentRoot.add(podiumGroup);
      podiumGroup.updateMatrixWorld(true);
      for (const m of podiumMeshes) {
        podiumGroup.attach(m);
      }
      podiumGroup.rotation.y = Math.PI;
      podiumGroup.position.set(4.15, 0.2, -6.18);
      podiumGroup.updateMatrixWorld(true);
    }

    // Recompute final world matrices and merge static meshes by (material, shadow, transparency)
    // to reduce ~2,200 WebGL draw calls down to ~60-80 while preserving exact visuals.
    this.environmentRoot.updateMatrixWorld(true);
    const optimizedRoot = new THREE.Group();
    optimizedRoot.name = 'HangoutSpace_Optimized';

    if (screenMesh) {
      optimizedRoot.attach(screenMesh);
    }

    const buckets = new Map();
    const unmergeable = [];

    for (const entry of staticEntries) {
      const { mesh } = entry;
      if (!mesh.geometry || !mesh.material || Array.isArray(mesh.material)) {
        unmergeable.push(mesh);
        continue;
      }

      worldBox.setFromObject(mesh);
      worldBox.getSize(boxSize);
      const maxDim = Math.max(boxSize.x, boxSize.y, boxSize.z);
      const volume = boxSize.x * boxSize.y * boxSize.z;

      // Skip shadow casting for tiny tabletop decor (<45cm & tiny volume) to trim shadow draw calls
      const castShadow =
        entry.castShadow && (maxDim > 0.45 || volume > 0.018);

      // Extract large overhead/partition wall boxes not already covered by walk colliders
      if (!entry.isGlass && !entry.isEmissive && !entry.isThinDecor && worldBox.max.y > 1.8 && volume > 0.35) {
        const isFloorPlate = boxSize.x > 6 && boxSize.z > 4 && worldBox.max.y < 0.5;
        const isCeilingPlate = boxSize.x > 6 && boxSize.z > 4 && worldBox.min.y > 3.6;
        if (!isFloorPlate && !isCeilingPlate) {
          extraCameraBoxes.push({
            minX: worldBox.min.x,
            maxX: worldBox.max.x,
            minY: worldBox.min.y,
            maxY: worldBox.max.y,
            minZ: worldBox.min.z,
            maxZ: worldBox.max.z,
          });
        }
      }

      const key = `${mesh.material.uuid}|${castShadow ? 1 : 0}|${entry.receiveShadow ? 1 : 0}|${entry.isGlass ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          material: mesh.material,
          castShadow,
          receiveShadow: entry.receiveShadow,
          isGlass: entry.isGlass,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(mesh);
    }

    for (const bucket of buckets.values()) {
      const { meshes, material, castShadow, receiveShadow, isGlass } = bucket;
      if (meshes.length === 1) {
        const single = meshes[0];
        single.castShadow = castShadow;
        single.receiveShadow = receiveShadow;
        optimizedRoot.attach(single);
        single.matrixAutoUpdate = false;
        single.updateMatrix();
        continue;
      }

      // Find shared vertex attributes across this bucket and match indexed/non-indexed format
      let commonAttrs = null;
      let anyIndexed = false;
      let anyNonIndexed = false;
      for (const m of meshes) {
        const g = m.geometry;
        const keys = Object.keys(g.attributes);
        if (!commonAttrs) {
          commonAttrs = new Set(keys);
        } else {
          for (const k of Array.from(commonAttrs)) {
            if (!g.attributes[k]) commonAttrs.delete(k);
          }
        }
        if (g.index) anyIndexed = true;
        else anyNonIndexed = true;
      }

      const mustConvertNonIndexed = anyIndexed && anyNonIndexed;
      const clonedGeoms = [];
      for (const m of meshes) {
        const cloned = mustConvertNonIndexed && m.geometry.index
          ? m.geometry.toNonIndexed()
          : m.geometry.clone();
        for (const k of Object.keys(cloned.attributes)) {
          if (!commonAttrs.has(k)) {
            cloned.deleteAttribute(k);
          }
        }
        cloned.applyMatrix4(m.matrixWorld);
        clonedGeoms.push(cloned);
      }

      const merged = mergeGeometries(clonedGeoms, false);
      for (const g of clonedGeoms) g.dispose();

      if (merged) {
        for (const m of meshes) {
          m.geometry.dispose();
          m.removeFromParent();
        }
        const mergedMesh = new THREE.Mesh(merged, material);
        mergedMesh.name = isGlass ? 'Merged_Glass' : `Merged_${material.name || 'Static'}`;
        mergedMesh.castShadow = castShadow;
        mergedMesh.receiveShadow = receiveShadow;
        mergedMesh.matrixAutoUpdate = false;
        mergedMesh.updateMatrix();
        optimizedRoot.add(mergedMesh);
      } else {
        for (const m of meshes) {
          m.castShadow = castShadow;
          m.receiveShadow = receiveShadow;
          optimizedRoot.attach(m);
        }
      }
    }

    for (const m of unmergeable) {
      optimizedRoot.attach(m);
    }

    this.environmentRoot = optimizedRoot;
    this.collision.setExtraCameraBoxes(extraCameraBoxes);
    this.scene.add(this.environmentRoot);
    this.screenDisplay.attachToEnvironment(this.environmentRoot);

    onProgress?.(65, 'Preparing 3D Avatars...');
    await preloadAllAvatars();
    onProgress?.(100, 'Ready');
  }

  async spawnLocalPlayer({ peerId, spawn, profile }) {
    this.localPeerId = peerId;
    this.localProfile = profile;
    this.playerController.setSpawn(spawn);

    if (this.localAvatar) {
      this.scene.remove(this.localAvatar.root);
      this.localAvatar.dispose();
    }

    this.localAvatar = await createAvatarInstance(profile.avatar, {
      name: profile.name,
      isHost: profile.isHost,
      isMuted: !profile.micEnabled,
      isSpeaking: false,
      showNametag: true,
      castShadow: true,
    });
    this.localAvatar.root.position.copy(this.playerController.position);
    this.localAvatar.root.rotation.y = this.playerController.yaw;
    this.scene.add(this.localAvatar.root);
    this.localAnimator = new AvatarAnimator(this.localAvatar);
  }

  updateLocalProfileMeta(meta) {
    if (!this.localAvatar?.nametag) return;
    this.localProfile = { ...this.localProfile, ...meta };
    this.localAvatar.nametag.update({
      name: this.localProfile.name,
      isHost: Boolean(this.localProfile.isHost),
      isMuted: Boolean(!this.localProfile.micEnabled || this.localProfile.mutedByHost),
      isSpeaking: Boolean(this.localProfile.isSpeaking),
    });
  }

  async syncRemoteParticipant(participant) {
    if (!participant || participant.peerId === this.localPeerId) return;
    const existing = this.remoteAvatars.get(participant.peerId);

    if (existing) {
      const prevModel = existing.instance.modelId;
      const nextModel = participant.avatar?.modelId || prevModel;
      if (prevModel !== nextModel) {
        this.scene.remove(existing.instance.root);
        existing.instance.dispose();
        const rebuilt = await createAvatarInstance(participant.avatar, {
          name: participant.name,
          isHost: participant.isHost,
          isMuted: !participant.micEnabled || participant.mutedByHost,
          isSpeaking: participant.isSpeaking,
        });
        rebuilt.root.position.copy(existing.targetPos);
        rebuilt.root.rotation.y = existing.targetYaw;
        this.scene.add(rebuilt.root);
        existing.instance = rebuilt;
        existing.animator.setAvatarInstance(rebuilt);
      } else {
        applyAvatarColors(existing.instance, participant.avatar?.colors);
      }

      existing.profile = participant;
      existing.instance.nametag?.update({
        name: participant.name,
        isHost: Boolean(participant.isHost),
        isMuted: Boolean(!participant.micEnabled || participant.mutedByHost),
        isSpeaking: Boolean(participant.isSpeaking),
      });
      return;
    }

    const pos = participant.position || { x: 0, y: 0, z: 0.65 };
    const yaw = participant.yaw ?? Math.PI;
    const instance = await createAvatarInstance(participant.avatar, {
      name: participant.name,
      isHost: participant.isHost,
      isMuted: !participant.micEnabled || participant.mutedByHost,
      isSpeaking: participant.isSpeaking,
    });
    if (this.disposed) {
      instance.dispose();
      return;
    }

    instance.root.position.set(pos.x, pos.y, pos.z);
    instance.root.rotation.y = yaw;
    this.scene.add(instance.root);

    this.remoteAvatars.set(participant.peerId, {
      peerId: participant.peerId,
      instance,
      animator: new AvatarAnimator(instance),
      targetPos: new THREE.Vector3(pos.x, pos.y, pos.z),
      targetYaw: yaw,
      animState: participant.animState || 'idle',
      profile: participant,
    });
  }

  updateRemoteTransform(peerId, transform) {
    const entry = this.remoteAvatars.get(peerId);
    if (!entry || !transform) return;
    if (transform.position) {
      entry.targetPos.set(
        Number(transform.position.x) || 0,
        Number(transform.position.y) || 0,
        Number(transform.position.z) || 0
      );
    }
    if (typeof transform.yaw === 'number') {
      entry.targetYaw = transform.yaw;
    }
    if (transform.animState) {
      entry.animState = transform.animState;
    }
  }

  removeRemoteParticipant(peerId) {
    const entry = this.remoteAvatars.get(peerId);
    if (!entry) return;
    this.scene.remove(entry.instance.root);
    entry.instance.dispose();
    this.remoteAvatars.delete(peerId);
    this._remotePositionsMap.delete(peerId);
  }

  setSeatOccupancy(occupancy) {
    this.seating.setOccupancyMap(occupancy);
  }

  enterSeat(seatId) {
    const seat = this.seating.getSeat(seatId);
    if (!seat) return false;
    this.playerController.enterSeat(seat);
    return true;
  }

  exitSeat(seatId = null) {
    const seat = seatId ? this.seating.getSeat(seatId) : null;
    this.playerController.exitSeat(seat);
  }

  getNearestAvailableSeat() {
    return this.seating.nearestAvailable;
  }

  isNearPodium() {
    return this.seating.nearPodium;
  }

  setScreenStream(stream, presenterName = '') {
    this.screenDisplay.setStream(stream, presenterName);
  }

  getLocalTransform() {
    return {
      position: {
        x: Number(this.playerController.position.x.toFixed(3)),
        y: Number(this.playerController.position.y.toFixed(3)),
        z: Number(this.playerController.position.z.toFixed(3)),
      },
      yaw: Number(this.playerController.yaw.toFixed(3)),
      animState: this.playerController.animState,
    };
  }

  getLocalSpatialPose() {
    this._localSpatialPose.x = this.playerController.position.x;
    this._localSpatialPose.y = this.playerController.position.y;
    this._localSpatialPose.z = this.playerController.position.z;
    this._localSpatialPose.listenerYaw = this.playerController.camYaw;
    return this._localSpatialPose;
  }

  getRemotePositions() {
    for (const [peerId, entry] of this.remoteAvatars.entries()) {
      let coords = this._remotePositionsMap.get(peerId);
      if (!coords) {
        coords = { x: 0, y: 0, z: 0 };
        this._remotePositionsMap.set(peerId, coords);
      }
      coords.x = entry.instance.root.position.x;
      coords.y = entry.instance.root.position.y;
      coords.z = entry.instance.root.position.z;
    }
    return this._remotePositionsMap;
  }

  start() {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
      this.lastTime = now;
      this.elapsed += dt;

      this.lighting.update(this.elapsed);
      this.playerController.update(dt, this.camera);

      if (this.localAvatar && this.localAnimator) {
        this.localAvatar.root.position.copy(this.playerController.position);
        this.localAvatar.root.rotation.y = this.playerController.yaw;
        this.localAnimator.update(dt, this.playerController.getMotionSnapshot());
      }

      // Interpolate remote avatars smoothly and derive locomotion motion
      const interpAlpha = 1 - Math.exp(-12 * dt);
      for (const entry of this.remoteAvatars.values()) {
        const horizDist = Math.hypot(
          entry.targetPos.x - entry.instance.root.position.x,
          entry.targetPos.z - entry.instance.root.position.z
        );
        entry.instance.root.position.lerp(entry.targetPos, interpAlpha);
        let diff = entry.targetYaw - entry.instance.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        entry.instance.root.rotation.y += diff * interpAlpha;

        const isSeated = entry.animState === 'sit' || entry.animState === 'sit_barstool';
        const isAir = entry.animState === 'jump' || entry.animState === 'fall';
        const isMoving =
          !isSeated &&
          (entry.animState === 'walk' || entry.animState === 'run' || horizDist > 0.025);
        entry.animator.update(dt, {
          animState: entry.animState,
          isMoving,
          isRunning: entry.animState === 'run',
          jumpHeight: isAir ? 0.35 : 0,
          velocityY: entry.animState === 'jump' ? 3.8 : entry.animState === 'fall' ? -2.0 : 0,
        });
      }

      // Nearest seat & Podium proximity check
      const isSeated = Boolean(this.playerController.seatedSeat);
      const { nearestSeat, nearPodium } = this.seating.update(
        this.elapsed,
        this.playerController.position,
        this.localPeerId,
        isSeated,
        this.collision
      );
      const nextSeatId = nearestSeat?.id || null;
      if (nextSeatId !== this.lastNearestSeatId) {
        this.lastNearestSeatId = nextSeatId;
        this.options.onNearestSeatChanged?.(nearestSeat || null);
      }
      if (nearPodium !== this.lastNearPodium) {
        this.lastNearPodium = nearPodium;
        this.options.onNearPodiumChanged?.(nearPodium);
      }

      // Zone label update
      const zone = getZoneAt(this.playerController.position.x, this.playerController.position.z);
      if (zone !== this.lastZone) {
        this.lastZone = zone;
        this.options.onZoneChanged?.(zone);
      }

      // Update Screen_Display canvas
      this.screenDisplay.update(now);

      // Update spatial audio positions
      this.options.onFrameSpatialUpdate?.(
        this.getLocalSpatialPose(),
        this.getRemotePositions()
      );

      this.renderer.render(this.scene, this.camera);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  _handleResize() {
    if (!this.container || this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  dispose() {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this._onResize);
    this.playerController.dispose();
    this.seating.dispose();
    this.screenDisplay.dispose();
    this.lighting.dispose();

    if (this.localAvatar) {
      this.localAvatar.dispose();
    }
    for (const entry of this.remoteAvatars.values()) {
      entry.instance.dispose();
    }
    this.remoteAvatars.clear();

    if (this.environmentRoot) {
      this.environmentRoot.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose?.();
        }
      });
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
