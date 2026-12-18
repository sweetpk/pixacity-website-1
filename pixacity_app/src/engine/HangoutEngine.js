import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAMES_PORTAL_CONFIG, SCREEN_CONFIG } from '../config/hangoutSpaceConfig.js';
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
import { GameStationManager } from './games/GameStationManager.js';
import { appSound } from '../media/AppSoundEngine.js';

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
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.className = 'block w-full h-full touch-none-strict outline-none';
    container.appendChild(this.renderer.domElement);

    const isMobilePerf = Boolean(options.isMobile || options.isMobileDevice);
    this.isMobilePerf = isMobilePerf;
    this.lighting = setupHangoutLighting(this.scene, this.quality, isMobilePerf);
    this.collision = new CollisionSystem();
    this.seating = new SeatingManager(this.scene, {
      allowPodiumShare: !options.isMobileDevice,
    });
    this.gameStations = new GameStationManager(this.scene);
    this.screenDisplay = new ScreenDisplayManager(this.quality === 'low', isMobilePerf);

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
    this.isLocalHost = false;
    this.localAvatar = null;
    this.localAnimator = null;
    this.localProfile = null;
    this._localSpawnSeq = 0;

    /** @type {Map<string, { peerId: string, instance: object, animator: AvatarAnimator, targetPos: THREE.Vector3, targetYaw: number, animState: string, profile: object }>} */
    this.remoteAvatars = new Map();
    this._remoteSpawnSeq = new Map();
    this._contextLost = false;

    this.localMotionScratch = null;
    this._localSpatialPose = { x: 0, y: 0, z: 0, listenerYaw: 0 };
    this._remotePositionsMap = new Map();
    this._remoteMotionScratch = {
      animState: 'idle',
      isMoving: false,
      isRunning: false,
      jumpHeight: 0,
      velocityY: 0,
    };

    this.environmentRoot = null;
    this.environmentDrawCalls = 0;
    this.lastNearestSeatId = null;
    this.lastNearestGameId = null;
    this._arbitratedNearestGame = null;
    this.lastNearPodium = false;
    this.lastNearPortal = false;
    this._localTagCache = { name: '', isHost: false, isMuted: false, isSpeaking: false };
    this._frustum = new THREE.Frustum();
    this._projScreenMatrix = new THREE.Matrix4();
    this.renderPaused = false;
    this.rafId = null;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.disposed = false;
    this._smoothedDt = 1 / 60;
    this._shadowDirtyFrames = 3;
    this._lastSpatialUpdateMs = 0;
    this._footstepTimer = 0.08;
    this._wasGrounded = true;
    this._frameId = 0;
    this._cullSphere = new THREE.Sphere(new THREE.Vector3(), 1.25);
    this._drsFrames = 0;
    this._drsTime = 0;
    this._drsHighStreak = 0;
    this._localTransformScratch = {
      position: { x: 0, y: 0, z: 0 },
      yaw: 0,
      animState: 'idle',
    };

    if (typeof window !== 'undefined') {
      window.__PIXACITY_PERF__ = () => ({
        drawCalls: this.renderer?.info?.render?.calls ?? 0,
        triangles: this.renderer?.info?.render?.triangles ?? 0,
        geometries: this.renderer?.info?.memory?.geometries ?? 0,
        textures: this.renderer?.info?.memory?.textures ?? 0,
        envMeshes: this.environmentDrawCalls,
        quality: this.quality,
        isMobilePerf: this.isMobilePerf,
      });
    }

    const portalGeo = new THREE.RingGeometry(0.68, 0.84, 32);
    portalGeo.rotateX(-Math.PI / 2);
    const portalMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.portalRing = new THREE.Mesh(portalGeo, portalMat);
    this.portalRing.position.set(9.15, 0.025, -4.8);
    this.portalRing.visible = false;
    this.scene.add(this.portalRing);

    this._onResize = this._handleResize.bind(this);
    this._onContextLost = (e) => {
      e.preventDefault();
      this._contextLost = true;
    };
    this._onContextRestored = () => {
      this._contextLost = false;
      this.lastTime = performance.now();
      this._shadowDirtyFrames = 3;
      if (this.renderer.shadowMap) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    };
    window.addEventListener('resize', this._onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this._onContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this._onContextRestored, false);
  }

  _applyQualityPixelRatio(quality) {
    const dpr = window.devicePixelRatio || 1;
    const isMobile = Boolean(this.options.isMobile || this.options.isMobileDevice);
    const cap = isMobile
      ? quality === 'low'
        ? 0.9
        : quality === 'medium'
          ? 1.2
          : 1.4
      : quality === 'low'
        ? 1.0
        : quality === 'medium'
          ? 1.5
          : 2.0;
    this._capDpr = Math.min(dpr, cap);
    this._minDpr = isMobile ? 0.72 : 0.85;
    this._currentDpr = this._capDpr;
    this.renderer.setPixelRatio(this._currentDpr);
  }

  setQuality(quality) {
    this.quality = quality;
    this._applyQualityPixelRatio(quality);
    this.lighting.setQuality(quality);
    this.screenDisplay.setLowPower(quality === 'low');
    this._shadowDirtyFrames = 2;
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
    if (this.disposed) {
      envGltf.scene?.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose?.();
          if (Array.isArray(child.material)) {
            for (const m of child.material) m?.dispose?.();
          } else {
            child.material?.dispose?.();
          }
        }
      });
      return;
    }

    this.environmentRoot = envGltf.scene;
    const removedProps = [];
    const podiumMeshes = [];
    const staticEntries = [];
    const extraCameraBoxes = [];
    const clonedGlassMaterials = new Map();
    const replacedGlassSourceMats = new Set();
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
            replacedGlassSourceMats.add(child.material);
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
      prop.geometry?.dispose?.();
      if (Array.isArray(prop.material)) {
        for (const m of prop.material) m?.dispose?.();
      } else {
        prop.material?.dispose?.();
      }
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

    // Recompute final world matrices and super-merge static meshes with baked vertex colors
    // (~140 -> ~7 draw calls) while preserving materials, glass transparency, emissive glow & shadows.
    this.environmentRoot.updateMatrixWorld(true);
    const optimizedRoot = new THREE.Group();
    optimizedRoot.name = 'HangoutSpace_Optimized';

    if (screenMesh) {
      optimizedRoot.attach(screenMesh);
    }

    const bucketMaterials = {
      emissive: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }),
      glass: new THREE.MeshStandardMaterial({
        color: 0xd8eeff,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        roughness: 0.06,
        metalness: 0.05,
      }),
      matte: this.isMobilePerf
        ? new THREE.MeshPhongMaterial({
            vertexColors: true,
            shininess: 10,
            specular: new THREE.Color(0x161412),
          })
        : new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.84,
            metalness: 0.0,
          }),
      metallic: new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.82,
        roughness: 0.36,
      }),
      glossy: new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.05,
        roughness: 0.28,
      }),
    };

    const buckets = new Map();
    const unmergeable = [];
    const disposedSourceMats = new Set();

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

      const castShadow = entry.castShadow && (maxDim > 0.45 || volume > 0.018);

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

      const srcMat = mesh.material;
      let category = 'matte';
      if (entry.isEmissive) {
        category = 'emissive';
      } else if (entry.isGlass) {
        category = 'glass';
      } else if ((srcMat.metalness ?? 0) > 0.2) {
        category = 'metallic';
      } else if ((srcMat.roughness ?? 1) < 0.55) {
        category = 'glossy';
      }

      const bucketKey = `${category}|${castShadow ? 1 : 0}|${entry.receiveShadow ? 1 : 0}`;
      let bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          category,
          material: bucketMaterials[category],
          castShadow,
          receiveShadow: entry.receiveShadow,
          items: [],
        };
        buckets.set(bucketKey, bucket);
      }

      const bakeColor = new THREE.Color(1, 1, 1);
      if (category === 'emissive') {
        const em = srcMat.emissive;
        const hasEm = em && em.r + em.g + em.b > 0.01;
        bakeColor.copy(hasEm ? em : srcMat.color || bakeColor);
        const strength = Math.max(0.5, Number(srcMat.emissiveIntensity ?? 1));
        bakeColor.multiplyScalar(strength);
      } else if (srcMat.color) {
        bakeColor.copy(srcMat.color);
      }

      bucket.items.push({ mesh, bakeColor });
    }

    for (const bucket of buckets.values()) {
      const { category, material, castShadow, receiveShadow, items } = bucket;
      const isGlass = category === 'glass';

      let anyIndexed = false;
      let anyNonIndexed = false;
      for (const item of items) {
        if (item.mesh.geometry.index) anyIndexed = true;
        else anyNonIndexed = true;
      }

      const mustConvertNonIndexed = anyIndexed && anyNonIndexed;
      const preparedGeoms = [];

      for (const { mesh, bakeColor } of items) {
        const cloned =
          mustConvertNonIndexed && mesh.geometry.index
            ? mesh.geometry.toNonIndexed()
            : mesh.geometry.clone();

        for (const attr of Object.keys(cloned.attributes)) {
          if (attr !== 'position' && attr !== 'normal') {
            cloned.deleteAttribute(attr);
          }
        }
        if (!cloned.attributes.normal) {
          cloned.computeVertexNormals();
        }
        cloned.applyMatrix4(mesh.matrixWorld);

        if (!isGlass) {
          const vertCount = cloned.attributes.position.count;
          const colors = new Float32Array(vertCount * 3);
          for (let i = 0; i < vertCount; i += 1) {
            colors[i * 3] = bakeColor.r;
            colors[i * 3 + 1] = bakeColor.g;
            colors[i * 3 + 2] = bakeColor.b;
          }
          cloned.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }

        preparedGeoms.push(cloned);
      }

      const merged =
        preparedGeoms.length === 1 ? preparedGeoms[0] : mergeGeometries(preparedGeoms, false);
      if (preparedGeoms.length > 1) {
        for (const g of preparedGeoms) g.dispose();
      }

      if (merged) {
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        for (const { mesh } of items) {
          if (mesh.material && !Array.isArray(mesh.material)) {
            disposedSourceMats.add(mesh.material);
          }
          mesh.geometry.dispose();
          mesh.removeFromParent();
        }
        const mergedMesh = new THREE.Mesh(merged, material);
        mergedMesh.name = `SuperMerged_${category}_${castShadow ? 'cast' : 'nocast'}`;
        mergedMesh.castShadow = castShadow;
        mergedMesh.receiveShadow = receiveShadow;
        mergedMesh.matrixAutoUpdate = false;
        mergedMesh.updateMatrix();
        optimizedRoot.add(mergedMesh);
      } else {
        for (const { mesh } of items) {
          mesh.castShadow = castShadow;
          mesh.receiveShadow = receiveShadow;
          optimizedRoot.attach(mesh);
        }
      }
    }

    for (const m of replacedGlassSourceMats) {
      m?.dispose?.();
    }
    const usedBucketCats = new Set();
    for (const bucket of buckets.values()) {
      usedBucketCats.add(bucket.category);
    }
    for (const [cat, mat] of Object.entries(bucketMaterials)) {
      if (!usedBucketCats.has(cat)) {
        mat.dispose?.();
      }
    }
    for (const m of disposedSourceMats) {
      if (!Object.values(bucketMaterials).includes(m)) {
        m.dispose?.();
      }
    }
    for (const m of unmergeable) {
      optimizedRoot.attach(m);
    }

    let envMeshCount = 0;
    optimizedRoot.traverse((obj) => {
      if (obj.isMesh) envMeshCount += 1;
    });
    this.environmentDrawCalls = envMeshCount;
    this._shadowDirtyFrames = 3;

    this.environmentRoot = optimizedRoot;
    this.collision.setExtraCameraBoxes(extraCameraBoxes);
    this.scene.add(this.environmentRoot);
    this.screenDisplay.attachToEnvironment(this.environmentRoot);

    onProgress?.(65, 'Preparing 3D Avatars...');
    await preloadAllAvatars();
    if (this.disposed) return;
    this.renderer.compile?.(this.scene, this.camera);
    onProgress?.(100, 'Ready');
  }

  async spawnLocalPlayer({ peerId, spawn, profile }) {
    const seq = ++this._localSpawnSeq;
    this.localPeerId = peerId;
    this.isLocalHost = Boolean(profile?.isHost);
    this.localProfile = profile;
    this.playerController.setSpawn(spawn);

    if (this.localAvatar) {
      this.scene.remove(this.localAvatar.root);
      this.localAvatar.dispose();
      this.localAvatar = null;
    }

    const avatarInst = await createAvatarInstance(profile.avatar, {
      name: profile.name,
      isHost: profile.isHost,
      isMuted: !profile.micEnabled,
      isSpeaking: false,
      showNametag: true,
      castShadow: true,
    });
    if (this.disposed || this._localSpawnSeq !== seq) {
      avatarInst.dispose();
      return;
    }
    this.localAvatar = avatarInst;
    this.localAvatar.root.position.copy(this.playerController.position);
    this.localAvatar.root.rotation.y = this.playerController.yaw;
    this.scene.add(this.localAvatar.root);
    this.localAnimator = new AvatarAnimator(this.localAvatar);
    this._shadowDirtyFrames = 2;
  }

  updateLocalProfileMeta(meta) {
    if (typeof meta?.isHost === 'boolean') {
      this.isLocalHost = meta.isHost;
    }
    if (!meta || !this.localAvatar?.nametag) return;
    if (this.localProfile) {
      Object.assign(this.localProfile, meta);
    } else {
      this.localProfile = { ...meta };
    }
    if (this.renderPaused) return;
    const nextName = this.localProfile.name;
    const nextHost = Boolean(this.localProfile.isHost);
    const nextMuted = Boolean(!this.localProfile.micEnabled || this.localProfile.mutedByHost);
    const nextSpeaking = Boolean(this.localProfile.isSpeaking);
    const lc = this._localTagCache;
    if (
      lc.name === nextName &&
      lc.isHost === nextHost &&
      lc.isMuted === nextMuted &&
      lc.isSpeaking === nextSpeaking
    ) {
      return;
    }
    lc.name = nextName;
    lc.isHost = nextHost;
    lc.isMuted = nextMuted;
    lc.isSpeaking = nextSpeaking;
    this.localAvatar.nametag.update(lc);
  }

  async syncRemoteParticipant(participant) {
    if (!participant || participant.peerId === this.localPeerId || this.disposed) return;
    const seq = (this._remoteSpawnSeq.get(participant.peerId) || 0) + 1;
    this._remoteSpawnSeq.set(participant.peerId, seq);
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
        if (
          this.disposed ||
          this._remoteSpawnSeq.get(participant.peerId) !== seq ||
          this.remoteAvatars.get(participant.peerId) !== existing
        ) {
          rebuilt.dispose();
          return;
        }
        rebuilt.root.position.copy(existing.targetPos);
        rebuilt.root.rotation.y = existing.targetYaw;
        this.scene.add(rebuilt.root);
        existing.instance = rebuilt;
        existing.animator.setAvatarInstance(rebuilt);
        this._shadowDirtyFrames = 2;
      } else {
        applyAvatarColors(existing.instance, participant.avatar?.colors);
      }

      existing.profile = participant;
      if (this.renderPaused) {
        existing._dirtyMeta = true;
      } else {
        existing._dirtyMeta = false;
        existing.instance.nametag?.update({
          name: participant.name,
          isHost: Boolean(participant.isHost),
          isMuted: Boolean(!participant.micEnabled || participant.mutedByHost),
          isSpeaking: Boolean(participant.isSpeaking),
        });
      }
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
    if (this.disposed || this._remoteSpawnSeq.get(participant.peerId) !== seq) {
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
    this._shadowDirtyFrames = 2;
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
    this._remoteSpawnSeq.set(peerId, (this._remoteSpawnSeq.get(peerId) || 0) + 1);
    const entry = this.remoteAvatars.get(peerId);
    if (!entry) return;
    this.scene.remove(entry.instance.root);
    entry.instance.dispose();
    this.remoteAvatars.delete(peerId);
    this._remotePositionsMap.delete(peerId);
    this._shadowDirtyFrames = 2;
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

  isNearPortal() {
    return this.lastNearPortal;
  }

  getNearestGameStation() {
    return this._arbitratedNearestGame;
  }

  getNearestGameSpotIdx() {
    return this._arbitratedNearestGame ? this.gameStations.nearestSpotIdx : null;
  }

  setGameStationsState(gameTables, highScores, participants) {
    this.gameStations.updateStationsState(gameTables, highScores, participants);
  }

  snapLocalToSpot(spot) {
    this.playerController.snapToSpot(spot);
    if (this.localAvatar) {
      this.localAvatar.root.position.copy(this.playerController.position);
      this.localAvatar.root.rotation.y = this.playerController.yaw;
      this._shadowDirtyFrames = 2;
    }
  }

  setRenderPaused(paused) {
    const next = Boolean(paused);
    if (this.renderPaused === next) return;
    this.renderPaused = next;
    if (next) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.lighting?.sunLight?.shadow?.map) {
        this.lighting.sunLight.shadow.map.dispose();
        this.lighting.sunLight.shadow.map = null;
      }
      if (!this._pausedSpatialInterval) {
        this._pausedSpatialInterval = window.setInterval(() => {
          if (!this.disposed && this.renderPaused) {
            this.options.onFrameSpatialUpdate?.(
              this.getLocalSpatialPose(),
              this.getRemotePositions()
            );
          }
        }, 250);
      }
    } else {
      if (this._pausedSpatialInterval) {
        clearInterval(this._pausedSpatialInterval);
        this._pausedSpatialInterval = null;
      }
      if (this.localProfile) {
        this.updateLocalProfileMeta(this.localProfile);
      }
      for (const entry of this.remoteAvatars.values()) {
        if (entry._dirtyMeta) {
          entry._dirtyMeta = false;
          entry.instance.nametag?.update({
            name: entry.profile.name,
            isHost: Boolean(entry.profile.isHost),
            isMuted: Boolean(!entry.profile.micEnabled || entry.profile.mutedByHost),
            isSpeaking: Boolean(entry.profile.isSpeaking),
          });
        }
      }
      this.lastTime = performance.now();
      this._shadowDirtyFrames = 2;
      this.start();
    }
  }

  setScreenStream(stream, presenterName = '') {
    this.screenDisplay.setStream(stream, presenterName);
  }

  getLocalTransform() {
    const t = this._localTransformScratch;
    t.position.x = Math.round(this.playerController.position.x * 1000) * 0.001;
    t.position.y = Math.round(this.playerController.position.y * 1000) * 0.001;
    t.position.z = Math.round(this.playerController.position.z * 1000) * 0.001;
    t.yaw = Math.round(this.playerController.yaw * 1000) * 0.001;
    t.animState = this.playerController.animState;
    return t;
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
    if (this.disposed || this.renderPaused || this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);
      this._frameId = (this._frameId + 1) | 0;

      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
      this.lastTime = now;

      // Keep spatial voice chat updated even while 3D rendering is paused for a 2D mini-game
      if (this.renderPaused || this._contextLost) {
        if (now - this._lastSpatialUpdateMs >= 50) {
          this._lastSpatialUpdateMs = now;
          this.options.onFrameSpatialUpdate?.(
            this.getLocalSpatialPose(),
            this.getRemotePositions()
          );
        }
        return;
      }

      if (rawDt > 0.045) {
        this._smoothedDt = rawDt;
      } else {
        this._smoothedDt = this._smoothedDt * 0.5 + rawDt * 0.5;
      }
      const dt = this._smoothedDt;
      this.elapsed += dt;

      // Adaptive Dynamic Resolution Scaling (DRS) for low-mid end devices
      this._drsFrames += 1;
      this._drsTime += rawDt;
      if (this._drsTime >= 1.2) {
        const avgFps = this._drsFrames / this._drsTime;
        this._drsFrames = 0;
        this._drsTime = 0;
        if (avgFps < 45 && this._currentDpr > this._minDpr) {
          this._currentDpr = Math.max(this._minDpr, this._currentDpr - 0.1);
          this._drsHighStreak = 0;
          this.renderer.setPixelRatio(this._currentDpr);
        } else if (avgFps > 56 && this._currentDpr < this._capDpr) {
          this._drsHighStreak += 1;
          if (this._drsHighStreak >= 2) {
            this._currentDpr = Math.min(this._capDpr, this._currentDpr + 0.08);
            this._drsHighStreak = 0;
            this.renderer.setPixelRatio(this._currentDpr);
          }
        } else {
          this._drsHighStreak = 0;
        }
      }

      this.lighting.update(this.elapsed);
      this.playerController.update(dt, this.camera);
      this.camera.updateMatrixWorld();
      this._projScreenMatrix.multiplyMatrices(
        this.camera.projectionMatrix,
        this.camera.matrixWorldInverse
      );
      this._frustum.setFromProjectionMatrix(this._projScreenMatrix);

      if (this.localAvatar && this.localAnimator) {
        this.localAvatar.root.position.copy(this.playerController.position);
        this.localAvatar.root.rotation.y = this.playerController.yaw;
        const motion = this.playerController.getMotionSnapshot();
        this.localAnimator.update(dt, motion);
        const groundedNow = this.playerController.grounded && !this.playerController.seatedSeat;
        if (!this._wasGrounded && groundedNow && motion.velocityY < -1.8) {
          appSound.playLand();
        } else if (this._wasGrounded && !this.playerController.grounded && motion.velocityY > 2.2) {
          appSound.playJump();
        }
        this._wasGrounded = groundedNow;
        if (groundedNow && motion.isMoving && this.playerController.seatGlideTimer <= 0) {
          this._footstepTimer -= dt;
          if (this._footstepTimer <= 0) {
            this._footstepTimer = motion.isRunning ? 0.30 : 0.44;
            appSound.playFootstep(motion.isRunning);
          }
        } else {
          this._footstepTimer = 0.08;
        }
        if (
          motion.isMoving ||
          !this.playerController.grounded ||
          this.playerController.seatGlideTimer > 0 ||
          this.localAnimator.landSquash > 0.01
        ) {
          this._shadowDirtyFrames = Math.max(this._shadowDirtyFrames, 1);
        }
      }

      // Interpolate remote avatars cleanly + frustum cull & distance animation LOD
      const interpAlpha = 1 - Math.exp(-12 * dt);
      const rm = this._remoteMotionScratch;
      const camPos = this.camera.position;
      const lodDistSq = this.isMobilePerf || this.quality !== 'high' ? 121 : 256;
      let remoteIdx = 0;
      for (const entry of this.remoteAvatars.values()) {
        const idx = remoteIdx++;
        const dx = entry.targetPos.x - entry.instance.root.position.x;
        const dz = entry.targetPos.z - entry.instance.root.position.z;
        const horizDistSq = dx * dx + dz * dz;
        entry.instance.root.position.lerp(entry.targetPos, interpAlpha);
        let diff = entry.targetYaw - entry.instance.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        entry.instance.root.rotation.y += diff * interpAlpha;

        const pos = entry.instance.root.position;
        this._cullSphere.center.set(pos.x, pos.y + 0.95, pos.z);
        if (!this._frustum.intersectsSphere(this._cullSphere)) {
          continue;
        }
        const cdx = pos.x - camPos.x;
        const cdy = pos.y - camPos.y;
        const cdz = pos.z - camPos.z;
        const distSq = cdx * cdx + cdy * cdy + cdz * cdz;
        let animDt = dt;
        if (distSq > lodDistSq) {
          if (((this._frameId + idx) & 1) !== 0) continue;
          animDt = dt * 2;
        }

        const isSeated = entry.animState === 'sit' || entry.animState === 'sit_barstool';
        const isAir = entry.animState === 'jump' || entry.animState === 'fall';
        const isMoving =
          !isSeated &&
          (entry.animState === 'walk' || entry.animState === 'run' || horizDistSq > 0.000625);
        rm.animState = entry.animState;
        rm.isMoving = isMoving;
        rm.isRunning = entry.animState === 'run';
        rm.jumpHeight = isAir ? 0.35 : 0;
        rm.velocityY = entry.animState === 'jump' ? 3.8 : entry.animState === 'fall' ? -2.0 : 0;
        entry.animator.update(animDt, rm);
        if (isMoving || isAir || entry.animator.landSquash > 0.01) {
          this._shadowDirtyFrames = Math.max(this._shadowDirtyFrames, 1);
        }
      }

      // Nearest seat, Game Station, Podium & Games Portal proximity check (strict mutual exclusion)
      const isSeated = Boolean(this.playerController.seatedSeat);
      const pPos = this.playerController.position;
      let nearPortal = false;
      if (!isSeated && this.isLocalHost) {
        const pdx = pPos.x - GAMES_PORTAL_CONFIG.pos[0];
        const pdz = pPos.z - GAMES_PORTAL_CONFIG.pos[2];
        const pr = GAMES_PORTAL_CONFIG.interactRadius;
        nearPortal = pdx * pdx + pdz * pdz <= pr * pr;
      }

      if (this.portalRing) {
        this.portalRing.visible = nearPortal;
        if (nearPortal) {
          const pulse = 1 + Math.sin(this.elapsed * 4.2) * 0.06;
          this.portalRing.scale.set(pulse, 1, pulse);
        }
      }

      let finalSeat = null;
      let nearPodium = false;
      let finalGame = null;

      if (nearPortal) {
        this.seating.setRingVisible(false);
        this.gameStations.setRingVisible(false);
        this.seating.podiumRing.visible = false;
      } else {
        const seatRes = this.seating.update(
          this.elapsed,
          pPos,
          this.localPeerId,
          isSeated,
          this.collision
        );
        finalSeat = seatRes.nearestSeat;
        nearPodium = seatRes.nearPodium;

        if (nearPodium) {
          finalSeat = null;
          this.seating.setRingVisible(false);
          this.gameStations.setRingVisible(false);
        } else {
          finalGame = this.gameStations.update(
            this.elapsed,
            pPos,
            isSeated
          );
          if (finalSeat && finalGame) {
            const seatDistSq =
              (pPos.x - finalSeat.seatPos[0]) ** 2 + (pPos.z - finalSeat.seatPos[2]) ** 2;
            const gameTarget = this.gameStations.getActiveSpotFor(finalGame, pPos)?.spot || {
              x: finalGame.pos[0],
              z: finalGame.pos[2],
            };
            const gameDistSq = (pPos.x - gameTarget.x) ** 2 + (pPos.z - gameTarget.z) ** 2;

            if (gameDistSq <= seatDistSq) {
              finalSeat = null;
              this.seating.setRingVisible(false);
            } else {
              finalGame = null;
              this.gameStations.setRingVisible(false);
            }
          }
        }
      }

      this._arbitratedNearestGame = finalGame;

      const nextSeatId = finalSeat?.id || null;
      if (nextSeatId !== this.lastNearestSeatId) {
        this.lastNearestSeatId = nextSeatId;
        this.options.onNearestSeatChanged?.(finalSeat || null);
      }
      if (nearPodium !== this.lastNearPodium) {
        this.lastNearPodium = nearPodium;
        this.options.onNearPodiumChanged?.(nearPodium);
      }
      if (nearPortal !== this.lastNearPortal) {
        this.lastNearPortal = nearPortal;
        this.options.onNearPortalChanged?.(nearPortal);
      }

      const nextGameId = finalGame?.id || null;
      if (nextGameId !== this.lastNearestGameId) {
        this.lastNearestGameId = nextGameId;
        this.options.onNearestGameChanged?.(finalGame || null);
      }

      // Update Screen_Display canvas only when visible inside frustum (or streaming video)
      this.screenDisplay.update(now, this._frustum);

      // Update spatial audio positions at 20 Hz (smoothness handled by 80ms Web Audio ramp)
      if (now - this._lastSpatialUpdateMs >= 50) {
        this._lastSpatialUpdateMs = now;
        this.options.onFrameSpatialUpdate?.(
          this.getLocalSpatialPose(),
          this.getRemotePositions()
        );
      }

      // Smart shadow caching: re-render shadow map when active, throttled to 30Hz on mobile
      if (this._shadowDirtyFrames > 0) {
        if (!this.isMobilePerf || (this._frameId & 1) === 0) {
          this.renderer.shadowMap.needsUpdate = true;
          this._shadowDirtyFrames -= 1;
        }
      }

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
    if (this._pausedSpatialInterval) {
      clearInterval(this._pausedSpatialInterval);
      this._pausedSpatialInterval = null;
    }
    window.removeEventListener('resize', this._onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this._onContextLost, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this._onContextRestored, false);
    this.playerController.dispose();
    this.seating.dispose();
    this.gameStations.dispose();
    this.screenDisplay.dispose();
    this.lighting.dispose();
    if (this.portalRing) {
      this.portalRing.geometry?.dispose?.();
      this.portalRing.material?.dispose?.();
      this.scene.remove(this.portalRing);
      this.portalRing = null;
    }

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
          if (Array.isArray(child.material)) {
            for (const m of child.material) m?.dispose?.();
          } else {
            child.material?.dispose?.();
          }
        }
      });
    }

    if (typeof window !== 'undefined' && window.__PIXACITY_PERF__) {
      delete window.__PIXACITY_PERF__;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
