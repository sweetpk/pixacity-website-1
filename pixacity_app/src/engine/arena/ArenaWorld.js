import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ARENA_BOUNDS,
  ARENA_PICKUP_PADS,
  ARENA_PLAYER_RADIUS,
  ARENA_SPAWN_POINTS,
  ARENA_WAYPOINTS,
} from './arenaConfig.js';

let _cachedArenaGlbBuffer = null;
let _cachedCollisionGrid = null;

function shouldSkipCollisionMesh(name) {
  if (!name) return false;
  if (
    name.includes('Sky') ||
    name.includes('Cloud') ||
    name.includes('Foliage') ||
    name.includes('_Leaf_') ||
    name.includes('Leaf') ||
    name.includes('Leaves') ||
    name.includes('_Bloom_') ||
    name.startsWith('BuntingCable_') ||
    name.startsWith('BuntingFlag_') ||
    name.startsWith('BuntingBulb_') ||
    name.includes('Bunting') ||
    name.includes('Banner') ||
    (name.startsWith('Canopy_') && !name.includes('_Post')) ||
    name.includes('_Tie_') ||
    (name.includes('Tree_') && name.includes('Canopy')) ||
    name.startsWith('Chowk_PlanterBush') ||
    name.startsWith('Chowk_PlanterBloom') ||
    name.startsWith('ChaiTapri_Lantern') ||
    name.startsWith('ChaiTapri_Jar_') ||
    name.startsWith('ChaiTapri_Kulhad') ||
    name.startsWith('Auto_HeadlightGlow') ||
    name.startsWith('Auto_Tail') ||
    name.startsWith('Auto_FrontBlinker') ||
    name.includes('WindscreenGlass') ||
    name.includes('RearWindowGlass') ||
    name.startsWith('Auto_Wiper') ||
    name.startsWith('Auto_Mirror') ||
    name.includes('Bulb') ||
    name.includes('LanternGlow') ||
    name.startsWith('Center_Objective') ||
    name.startsWith('Spawn_') ||
    name.startsWith('Paving_') ||
    name.endsWith('_Inlay') ||
    name.endsWith('_FloorInlay')
  ) {
    return true;
  }
  return false;
}

/**
 * Small protruding hardware, trim, molding, clutter & ramp side curbs that should block
 * bullets/camera/ragdolls for visual fidelity, but NOT snag player capsules while moving.
 */
function shouldSkipMovementMesh(name) {
  if (!name) return false;
  if (
    name.includes('_Curb_') ||
    name.endsWith('DeckTopFloor') ||
    name.endsWith('Plinth_InnerFloor') ||
    name.endsWith('_TopTrim') ||
    name.endsWith('_CapA') ||
    name.endsWith('_CapB') ||
    name.includes('BalustradeCap_') ||
    name.startsWith('Divider_North_Cap') ||
    name.startsWith('Divider_South_Cap') ||
    name.startsWith('Divider_North_PillarCap') ||
    name.startsWith('Divider_South_PillarCap') ||
    name.startsWith('Divider_North_Urn') ||
    name.startsWith('Divider_South_Urn') ||
    name.includes('_ColCap_') ||
    name.includes('_Fascia_') ||
    name.includes('GatePull') ||
    name.includes('GateBar') ||
    name.includes('GateStrip') ||
    name.includes('GateThreshold') ||
    name.includes('_Stud_') ||
    name.includes('_ArchTrim_') ||
    name.includes('_Bowl_') ||
    name.includes('_Spice_') ||
    name.includes('_Bolt_') ||
    name.includes('_JarLid_') ||
    name.includes('_Kettle') ||
    name.includes('_BenchLeg_') ||
    name.includes('_MatkaNeck_') ||
    name.startsWith('Thela_Handle') ||
    name.startsWith('Thela_Hub_') ||
    name.startsWith('Thela_Fruit_') ||
    name.startsWith('Thela_SideRail_') ||
    name.startsWith('Thela_TireRim_') ||
    name.startsWith('Thela_UmbrellaTrim') ||
    name.startsWith('Auto_FrontBumperStay') ||
    name.startsWith('Auto_RearBumperStay') ||
    name.startsWith('Auto_SideGuard') ||
    name.startsWith('Auto_RoofGutter') ||
    name.startsWith('Auto_RearLouver') ||
    name.startsWith('Auto_FrontPlate') ||
    name.startsWith('Auto_RearPlate') ||
    name.startsWith('Auto_FareMeter') ||
    name.startsWith('Auto_HandleGrip') ||
    name.startsWith('Auto_HandlebarTube') ||
    name.startsWith('Auto_ForkStrut') ||
    name.startsWith('Auto_DoorSill') ||
    name.startsWith('Auto_DashShelf') ||
    name.startsWith('Auto_SteerColumn') ||
    name.startsWith('Auto_PassArmrest') ||
    name.startsWith('Auto_Headlight') ||
    name.startsWith('Auto_Signal') ||
    name.startsWith('Auto_Badge') ||
    name.startsWith('Auto_Emblem') ||
    name.startsWith('Auto_Mudguard') ||
    name.startsWith('Auto_Exhaust') ||
    name.startsWith('Auto_SpareTire')
  ) {
    return true;
  }
  return false;
}

/**
 * Loads arena_shooter_space.glb in crisp PBR Indian afternoon lighting,
 * super-merges static meshes into minimal draw calls for mobile performance,
 * builds a 2D spatial hash triangle grid for bullets/grenades/ragdolls,
 * and manages Health & Supply pickups + multi-level spawn/waypoint graphs.
 */
export class ArenaWorld {
  constructor(scene, quality = 'high', isMobile = false, renderer = null) {
    this.scene = scene;
    this.quality = quality;
    this.isMobile = Boolean(isMobile);
    this.renderer = renderer;
    this.disposed = false;

    this.root = null;
    this.skyDome = null;
    this._envRT = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.bounceLight = null;
    this.drawCallsCount = 0;

    this.spawns = ARENA_SPAWN_POINTS.map((s) => ({
      position: new THREE.Vector3(s.x, s.y, s.z),
      yaw: s.yaw,
    }));
    this.waypoints = ARENA_WAYPOINTS.map((w) => ({
      id: w.id,
      pos: new THREE.Vector3(w.x, w.y, w.z),
      links: [...w.links],
    }));

    this.pickups = [];
    this._pickupGroup = new THREE.Group();
    this._pickupGeos = [];
    this._pickupMats = [];
    this._healthIconInst?.dispose?.();
    this._supplyIconInst?.dispose?.();
    this._healthIconInst = null;
    this._supplyIconInst = null;
    this._pickupDummy = new THREE.Object3D();
    this.scene.add(this._pickupGroup);

    // 2D spatial hash grid for fast DDA raycast, 3D capsule collision & sphere push-out ([-18, 18] in 1.5m cells)
    this.cellSize = 1.5;
    this.gridMin = -18.0;
    this.gridDim = 24;
    this.grid = [];
    this.triCount = 0;
    this._triAx = null;
    this._triAy = null;
    this._triAz = null;
    this._triBx = null;
    this._triBy = null;
    this._triBz = null;
    this._triCx = null;
    this._triCy = null;
    this._triCz = null;
    this._triE1x = null;
    this._triE1y = null;
    this._triE1z = null;
    this._triE2x = null;
    this._triE2y = null;
    this._triE2z = null;
    this._triNx = null;
    this._triNy = null;
    this._triNz = null;
    this._triMinX = null;
    this._triMaxX = null;
    this._triMinY = null;
    this._triMaxY = null;
    this._triMinZ = null;
    this._triMaxZ = null;
    this._triMoveSolid = null;
    this._triStamp = null;
    this._stampId = 0;
    this._candBuf = [];
    this._wallCandBuf = [];

    // Zero-allocation scratch buffers
    this._closest = new THREE.Vector3();
    this._sphereCenter = new THREE.Vector3();
    this._h = new THREE.Vector3();
    this._yOffsets = [0, 0, 0];
    this._hsl = { h: 0, s: 0, l: 0 };
    this._camOrigin = new THREE.Vector3();
    this._camOffDir = new THREE.Vector3();
    this._camTestPos = new THREE.Vector3();
    this._camHit = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    this._camDistRes = { centerDist: 2.15, whiskerDist: 2.15, hardDist: 2.15, smoothDist: 2.15 };
    this._moveRes = { grounded: false };
    this._elapsed = 0;
  }

  async load() {
    const loader = new GLTFLoader();
    if (!_cachedArenaGlbBuffer) {
      const res = await fetch('./models/arena_shooter_space.glb');
      if (!res.ok) throw new Error(`Failed to fetch arena GLB (${res.status})`);
      _cachedArenaGlbBuffer = await res.arrayBuffer();
    }
    const gltf = await loader.parseAsync(_cachedArenaGlbBuffer, './models/');
    if (this.disposed) {
      gltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
          else obj.material?.dispose?.();
        }
      });
      return;
    }

    this._setupSkyAndLighting();
    this._setupEnvironmentIBL();
    this._buildMergedEnvironment(gltf.scene);
    this._buildPickups();
  }

  _setupEnvironmentIBL() {
    if (!this.renderer || this.quality === 'low') return;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader?.();

    const envScene = new THREE.Scene();
    const envGeo = new THREE.SphereGeometry(12, 16, 10);
    const envMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        sunDir: { value: new THREE.Vector3(-0.48, 0.62, 0.46).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 sunDir;
        void main() {
          float h = clamp(vDir.y, -1.0, 1.0);
          vec3 cGround  = vec3(0.88, 0.60, 0.30);
          vec3 cHorizon = vec3(1.00, 0.86, 0.54);
          vec3 cMidSky  = vec3(0.56, 0.80, 0.96);
          vec3 cZenith  = vec3(0.24, 0.58, 0.90);

          vec3 col = mix(cGround, cHorizon, smoothstep(-0.25, 0.04, h));
          col = mix(col, cMidSky, smoothstep(0.04, 0.38, h));
          col = mix(col, cZenith, smoothstep(0.38, 0.85, h));

          float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
          col += vec3(1.0, 0.88, 0.58) * pow(sunAmt, 14.0) * 0.68;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const envMesh = new THREE.Mesh(envGeo, envMat);
    envScene.add(envMesh);

    this._envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this._envRT.texture;
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = this.quality === 'high' ? 0.55 : 0.42;
    }

    envGeo.dispose();
    envMat.dispose();
    pmrem.dispose();
  }

  _setupSkyAndLighting() {
    // Vibrant golden sunlit Indian Chowk courtyard PBR atmosphere (zero cel-shading, zero daytime bulbs/point lights)
    this.scene.background = new THREE.Color(0xc2e2ff);
    this.scene.fog = new THREE.FogExp2(0xffe09c, 0.00155);

    const skyGeo = new THREE.SphereGeometry(115, 18, 12);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(-0.48, 0.62, 0.46).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldDir;
        uniform vec3 sunDir;
        void main() {
          float h = clamp(vWorldDir.y, -0.2, 1.0);
          vec3 cBelow   = vec3(0.950, 0.770, 0.460);
          vec3 cHorizon = vec3(1.000, 0.870, 0.560);
          vec3 cLowSky  = vec3(0.920, 0.890, 0.740);
          vec3 cMidSky  = vec3(0.540, 0.780, 0.960);
          vec3 cZenith  = vec3(0.240, 0.580, 0.900);

          float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0001);

          vec3 col = mix(cBelow, cHorizon, smoothstep(-0.15, 0.02, h));
          col = mix(col, cLowSky, smoothstep(0.02, 0.14, h));
          col = mix(col, cMidSky, smoothstep(0.14, 0.36, h));
          col = mix(col, cZenith, smoothstep(0.36, 0.72, h));
          col += vec3(1.0, 0.88, 0.50) * pow(sunAmt, 6.0) * 0.25;
          col += vec3(1.0, 0.92, 0.62) * pow(sunAmt, 26.0) * 0.46;
          col += vec3(1.0, 0.97, 0.84) * smoothstep(0.995, 0.9992, sunAmt) * 0.78;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.matrixAutoUpdate = false;
    this.skyDome.updateMatrix();
    this.scene.add(this.skyDome);

    this.hemiLight = new THREE.HemisphereLight(0xc8e4ff, 0xe09b52, 1.12);
    this.hemiLight.position.set(0, 14, 0);
    this.hemiLight.matrixAutoUpdate = false;
    this.hemiLight.updateMatrix();
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe3a3, 3.15);
    this.sunLight.position.set(-16.0, 23.0, 15.0);
    this.sunLight.target.position.set(1.5, 0.0, -1.5);
    this.sunLight.matrixAutoUpdate = false;
    this.sunLight.updateMatrix();
    this.sunLight.target.matrixAutoUpdate = false;
    this.sunLight.target.updateMatrix();
    const useShadows = this.quality !== 'low';
    this.sunLight.castShadow = useShadows;
    if (useShadows) {
      const shadowRes = this.isMobile || this.quality === 'medium' ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.camera.near = 6.0;
      this.sunLight.shadow.camera.far = 52.0;
      const sc = 20.0;
      this.sunLight.shadow.camera.left = -sc;
      this.sunLight.shadow.camera.right = sc;
      this.sunLight.shadow.camera.top = sc;
      this.sunLight.shadow.camera.bottom = -sc;
      this.sunLight.shadow.bias = -0.00045;
      this.sunLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.sunLight, this.sunLight.target);

    this.bounceLight = new THREE.DirectionalLight(0xffc66e, 0.72);
    this.bounceLight.position.set(14.0, 10.0, -14.0);
    this.bounceLight.matrixAutoUpdate = false;
    this.bounceLight.updateMatrix();
    this.scene.add(this.bounceLight);
  }

  _mergeStaticParts(items, bakeVertexColors = true) {
    if (!items || items.length === 0) return null;
    const prepared = [];
    let anyIdx = false;
    let anyNonIdx = false;
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].mesh.geometry.index) anyIdx = true;
      else anyNonIdx = true;
    }
    const toNonIdx = anyIdx && anyNonIdx;

    for (let i = 0; i < items.length; i += 1) {
      const { mesh, bakeColor } = items[i];
      const g = toNonIdx && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(mesh.matrixWorld);

      if (bakeVertexColors && bakeColor) {
        const vCount = g.attributes.position.count;
        const cols = new Float32Array(vCount * 3);
        const r = bakeColor.r;
        const gr = bakeColor.g;
        const b = bakeColor.b;
        for (let vi = 0; vi < vCount; vi += 1) {
          cols[vi * 3] = r;
          cols[vi * 3 + 1] = gr;
          cols[vi * 3 + 2] = b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      }
      prepared.push(g);
    }

    const merged = prepared.length === 1 ? prepared[0] : mergeGeometries(prepared, false);
    if (prepared.length > 1) {
      for (let i = 0; i < prepared.length; i += 1) prepared[i].dispose();
    }
    if (!merged) return null;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    for (let i = 0; i < items.length; i += 1) {
      const { mesh } = items[i];
      mesh.geometry?.dispose?.();
      if (!Array.isArray(mesh.material)) mesh.material?.dispose?.();
      mesh.removeFromParent();
    }
    return merged;
  }

  _buildMergedEnvironment(rawScene) {
    rawScene.updateMatrixWorld(true);
    const optimizedRoot = new THREE.Group();
    optimizedRoot.name = 'ArenaOptimizedRoot';

    // 1. Collect or reuse cached flat typed-array triangles for 2D DDA raycast & 3D capsule collision
    if (_cachedCollisionGrid) {
      const c = _cachedCollisionGrid;
      this.cellSize = c.cellSize;
      this.gridMin = c.gridMin;
      this.gridDim = c.gridDim;
      this.grid = c.grid;
      this.triCount = c.triCount;
      this._triAx = c.triAx;
      this._triAy = c.triAy;
      this._triAz = c.triAz;
      this._triBx = c.triBx;
      this._triBy = c.triBy;
      this._triBz = c.triBz;
      this._triCx = c.triCx;
      this._triCy = c.triCy;
      this._triCz = c.triCz;
      this._triE1x = c.triE1x;
      this._triE1y = c.triE1y;
      this._triE1z = c.triE1z;
      this._triE2x = c.triE2x;
      this._triE2y = c.triE2y;
      this._triE2z = c.triE2z;
      this._triNx = c.triNx;
      this._triNy = c.triNy;
      this._triNz = c.triNz;
      this._triMinX = c.triMinX;
      this._triMaxX = c.triMaxX;
      this._triMinY = c.triMinY;
      this._triMaxY = c.triMaxY;
      this._triMinZ = c.triMinZ;
      this._triMaxZ = c.triMaxZ;
      this._triMoveSolid = c.triMoveSolid;
      this._triStamp = new Int32Array(this.triCount);
    } else {
      this._collectTrianglesFromScene(rawScene);
      _cachedCollisionGrid = {
        cellSize: this.cellSize,
        gridMin: this.gridMin,
        gridDim: this.gridDim,
        grid: this.grid,
        triCount: this.triCount,
        triAx: this._triAx,
        triAy: this._triAy,
        triAz: this._triAz,
        triBx: this._triBx,
        triBy: this._triBy,
        triBz: this._triBz,
        triCx: this._triCx,
        triCy: this._triCy,
        triCz: this._triCz,
        triE1x: this._triE1x,
        triE1y: this._triE1y,
        triE1z: this._triE1z,
        triE2x: this._triE2x,
        triE2y: this._triE2y,
        triE2z: this._triE2z,
        triNx: this._triNx,
        triNy: this._triNy,
        triNz: this._triNz,
        triMinX: this._triMinX,
        triMaxX: this._triMaxX,
        triMinY: this._triMinY,
        triMaxY: this._triMaxY,
        triMinZ: this._triMinZ,
        triMaxZ: this._triMaxZ,
        triMoveSolid: this._triMoveSolid,
      };
    }

    // 2. Super-merge static opaque & glass meshes into minimal shaded PBR draw calls (unlit daytime bulbs)
    const buckets = new Map();
    const glassItems = [];
    const unmergeable = [];
    const hsl = this._hsl;

    rawScene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const n = obj.name || '';
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) return;

      const isGlass =
        n.includes('WindscreenGlass') ||
        n.includes('RearWindowGlass') ||
        n.startsWith('ChaiTapri_Jar_');

      if (isGlass) {
        if (!mat.map && !Array.isArray(obj.material)) {
          glassItems.push({ mesh: obj });
        } else {
          const glassMat = mat.clone();
          glassMat.transparent = true;
          glassMat.opacity = 0.24;
          glassMat.depthWrite = false;
          glassMat.roughness = 0.08;
          if (glassMat.emissive) {
            glassMat.emissive.setHex(0x000000);
            glassMat.emissiveIntensity = 0;
          }
          const replacedMat = obj.material;
          obj.material = glassMat;
          if (!Array.isArray(replacedMat)) replacedMat.dispose?.();
          obj.castShadow = false;
          obj.receiveShadow = false;
          unmergeable.push(obj);
        }
        return;
      }

      if (mat.map || mat.emissiveMap || Array.isArray(obj.material) || mat.transparent) {
        if (!Array.isArray(obj.material) && mat.emissive) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
        const noCast =
          n.startsWith('Ground_') ||
          n.includes('Floor') ||
          n.startsWith('Paving_') ||
          n.includes('Center_Objective') ||
          n.includes('Bulb') ||
          n.includes('Lantern');
        obj.castShadow = !noCast && this.quality !== 'low';
        obj.receiveShadow = this.quality !== 'low';
        unmergeable.push(obj);
        return;
      }

      // Daytime unlit fixtures (bunting bulbs, lanterns, auto headlights/taillights look like natural daylight glass/plastic)
      const isBulbOrLantern = n.includes('Bulb') || n.includes('LanternGlow') || n.includes('BuntingBulb');
      const isHeadlight = n.includes('HeadlightGlow');
      const isTailLight = n.includes('TailRed');

      let roughVal = Math.min(0.86, mat.roughness ?? 0.82);
      let metalVal = mat.metalness ?? 0.0;
      let bakeColor;

      if (isBulbOrLantern) {
        bakeColor = new THREE.Color(0xf4e8d0);
        roughVal = 0.35;
        metalVal = 0.05;
      } else if (isHeadlight) {
        bakeColor = new THREE.Color(0xdce7f2);
        roughVal = 0.18;
        metalVal = 0.2;
      } else if (isTailLight) {
        bakeColor = new THREE.Color(0xa82424);
        roughVal = 0.25;
        metalVal = 0.1;
      } else {
        bakeColor = mat.color ? mat.color.clone() : new THREE.Color(0xffffff);
        bakeColor.getHSL(hsl);
        if (hsl.s > 0.06) {
          hsl.s = Math.min(1.0, hsl.s * 1.14 + 0.02);
          hsl.l = Math.min(0.94, hsl.l * 1.04);
          bakeColor.setHSL(hsl.h, hsl.s, hsl.l);
        }
      }

      const roughBucket = Math.round(roughVal * 4) / 4;
      const metalBucket = Math.round(metalVal * 4) / 4;
      const castShadow =
        !isBulbOrLantern &&
        !isHeadlight &&
        !isTailLight &&
        !n.startsWith('Ground_') &&
        !n.includes('Floor') &&
        !n.startsWith('Paving_') &&
        !n.includes('Center_Objective') &&
        !n.startsWith('Bunting');
      const key = `${roughBucket}_${metalBucket}_${castShadow ? 1 : 0}_${mat.side ?? 0}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          roughness: roughBucket,
          metalness: metalBucket,
          castShadow,
          side: mat.side ?? THREE.FrontSide,
          items: [],
        };
        buckets.set(key, bucket);
      }
      bucket.items.push({ mesh: obj, bakeColor });
    });

    for (const bucket of buckets.values()) {
      const merged = this._mergeStaticParts(bucket.items, true);
      if (merged) {
        const stdMat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: bucket.roughness,
          metalness: bucket.metalness,
          side: bucket.side,
        });
        const mergedMesh = new THREE.Mesh(merged, stdMat);
        mergedMesh.castShadow = bucket.castShadow && this.quality !== 'low';
        mergedMesh.receiveShadow = this.quality !== 'low';
        mergedMesh.matrixAutoUpdate = false;
        mergedMesh.updateMatrix();
        optimizedRoot.add(mergedMesh);
      } else {
        for (const { mesh } of bucket.items) {
          mesh.castShadow = bucket.castShadow && this.quality !== 'low';
          mesh.receiveShadow = this.quality !== 'low';
          optimizedRoot.attach(mesh);
        }
      }
    }

    if (glassItems.length > 0) {
      const mergedGlass = this._mergeStaticParts(glassItems, false);
      if (mergedGlass) {
        const glMat = new THREE.MeshStandardMaterial({
          color: 0xd9f2ff,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          roughness: 0.08,
          metalness: 0.1,
        });
        const glMesh = new THREE.Mesh(mergedGlass, glMat);
        glMesh.name = 'MergedGlass';
        glMesh.castShadow = false;
        glMesh.receiveShadow = false;
        glMesh.matrixAutoUpdate = false;
        glMesh.updateMatrix();
        optimizedRoot.add(glMesh);
      } else {
        for (const { mesh } of glassItems) {
          optimizedRoot.attach(mesh);
        }
      }
    }

    for (const m of unmergeable) {
      optimizedRoot.attach(m);
    }

    let meshCount = 0;
    optimizedRoot.traverse((o) => {
      if (o.isMesh) {
        meshCount += 1;
        o.matrixAutoUpdate = false;
        o.updateMatrix();
      }
    });
    this.drawCallsCount = meshCount;
    this.root = optimizedRoot;
    this.root.matrixAutoUpdate = false;
    this.root.updateMatrix();
    this._pickupGroup.matrixAutoUpdate = false;
    this._pickupGroup.updateMatrix();
    this.scene.add(this.root);
  }

  _collectTrianglesFromScene(rawScene) {
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
    const nTmp = new THREE.Vector3();

    this.grid = Array.from({ length: this.gridDim * this.gridDim }, () => []);

    const ax = [];
    const ay = [];
    const az = [];
    const bx = [];
    const by = [];
    const bz = [];
    const cx = [];
    const cy = [];
    const cz = [];
    const e1x = [];
    const e1y = [];
    const e1z = [];
    const e2x = [];
    const e2y = [];
    const e2z = [];
    const nx = [];
    const ny = [];
    const nz = [];
    const minXs = [];
    const maxXs = [];
    const minYs = [];
    const maxYs = [];
    const minZs = [];
    const maxZs = [];
    const moveSolid = [];

    rawScene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      if (shouldSkipCollisionMesh(obj.name)) return;
      const isMoveSolid = shouldSkipMovementMesh(obj.name) ? 0 : 1;

      const geo = obj.geometry;
      const pos = geo.attributes.position;
      if (!pos) return;
      const idx = geo.index;
      const mat = obj.matrixWorld;
      const count = idx ? idx.count / 3 : pos.count / 3;

      for (let i = 0; i < count; i += 1) {
        const i0 = idx ? idx.getX(i * 3) : i * 3;
        const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
        const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

        vA.fromBufferAttribute(pos, i0).applyMatrix4(mat);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(mat);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(mat);

        edge1.subVectors(vB, vA);
        edge2.subVectors(vC, vA);
        nTmp.crossVectors(edge1, edge2);
        const lenSq = nTmp.lengthSq();
        if (lenSq < 1e-8) continue;
        nTmp.divideScalar(Math.sqrt(lenSq));

        const minX = Math.min(vA.x, vB.x, vC.x);
        const maxX = Math.max(vA.x, vB.x, vC.x);
        const minY = Math.min(vA.y, vB.y, vC.y);
        const maxY = Math.max(vA.y, vB.y, vC.y);
        const minZ = Math.min(vA.z, vB.z, vC.z);
        const maxZ = Math.max(vA.z, vB.z, vC.z);

        const triIndex = ax.length;
        ax.push(vA.x); ay.push(vA.y); az.push(vA.z);
        bx.push(vB.x); by.push(vB.y); bz.push(vB.z);
        cx.push(vC.x); cy.push(vC.y); cz.push(vC.z);
        e1x.push(edge1.x); e1y.push(edge1.y); e1z.push(edge1.z);
        e2x.push(edge2.x); e2y.push(edge2.y); e2z.push(edge2.z);
        nx.push(nTmp.x); ny.push(nTmp.y); nz.push(nTmp.z);
        minXs.push(minX);
        maxXs.push(maxX);
        minYs.push(minY);
        maxYs.push(maxY);
        minZs.push(minZ);
        maxZs.push(maxZ);
        moveSolid.push(isMoveSolid);

        const gx0 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((minX - this.gridMin) / this.cellSize)));
        const gx1 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((maxX - this.gridMin) / this.cellSize)));
        const gz0 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((minZ - this.gridMin) / this.cellSize)));
        const gz1 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((maxZ - this.gridMin) / this.cellSize)));

        for (let gz = gz0; gz <= gz1; gz += 1) {
          const row = gz * this.gridDim;
          for (let gx = gx0; gx <= gx1; gx += 1) {
            this.grid[row + gx].push(triIndex);
          }
        }
      }
    });

    this.triCount = ax.length;
    this._triAx = new Float32Array(ax);
    this._triAy = new Float32Array(ay);
    this._triAz = new Float32Array(az);
    this._triBx = new Float32Array(bx);
    this._triBy = new Float32Array(by);
    this._triBz = new Float32Array(bz);
    this._triCx = new Float32Array(cx);
    this._triCy = new Float32Array(cy);
    this._triCz = new Float32Array(cz);
    this._triE1x = new Float32Array(e1x);
    this._triE1y = new Float32Array(e1y);
    this._triE1z = new Float32Array(e1z);
    this._triE2x = new Float32Array(e2x);
    this._triE2y = new Float32Array(e2y);
    this._triE2z = new Float32Array(e2z);
    this._triNx = new Float32Array(nx);
    this._triNy = new Float32Array(ny);
    this._triNz = new Float32Array(nz);
    this._triMinX = new Float32Array(minXs);
    this._triMaxX = new Float32Array(maxXs);
    this._triMinY = new Float32Array(minYs);
    this._triMaxY = new Float32Array(maxYs);
    this._triMinZ = new Float32Array(minZs);
    this._triMaxZ = new Float32Array(maxZs);
    this._triMoveSolid = new Uint8Array(moveSolid);
    for (let c = 0; c < this.grid.length; c += 1) {
      this.grid[c] = new Uint32Array(this.grid[c]);
    }
    this._triStamp = new Int32Array(this.triCount);
  }

  _bakeColoredGeo(srcGeo, hexColor) {
    const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    const c = new THREE.Color(hexColor);
    const vCount = g.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i += 1) {
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  }

  _buildPickups() {
    const padGeo = new THREE.CylinderGeometry(0.42, 0.46, 0.08, 14);
    const hpBoxSrc = new THREE.BoxGeometry(0.38, 0.24, 0.28);
    const crossHSrc = new THREE.BoxGeometry(0.22, 0.07, 0.30);
    const crossVSrc = new THREE.BoxGeometry(0.07, 0.22, 0.30);
    const hpBoxGeo = this._bakeColoredGeo(hpBoxSrc, 0xf8fafc);
    const crossHGeo = this._bakeColoredGeo(crossHSrc, 0x22c55e);
    const crossVGeo = this._bakeColoredGeo(crossVSrc, 0x22c55e);
    hpBoxSrc.dispose();
    crossHSrc.dispose();
    crossVSrc.dispose();
    const healthIconGeo = mergeGeometries([hpBoxGeo, crossHGeo, crossVGeo], false);
    hpBoxGeo.dispose();
    crossHGeo.dispose();
    crossVGeo.dispose();

    const supBoxSrc = new THREE.BoxGeometry(0.36, 0.26, 0.32);
    const supBandSrc = new THREE.BoxGeometry(0.38, 0.07, 0.14);
    const supBoxGeo = this._bakeColoredGeo(supBoxSrc, 0x334155);
    const supBandGeo = this._bakeColoredGeo(supBandSrc, 0xfbbf24);
    supBoxSrc.dispose();
    supBandSrc.dispose();
    const supplyIconGeo = mergeGeometries([supBoxGeo, supBandGeo], false);
    supBoxGeo.dispose();
    supBandGeo.dispose();

    const baseParts = [];
    let healthCount = 0;
    let supplyCount = 0;
    for (let i = 0; i < ARENA_PICKUP_PADS.length; i += 1) {
      const def = ARENA_PICKUP_PADS[i];
      if (def.kind === 'health') healthCount += 1;
      else supplyCount += 1;
      const g = this._bakeColoredGeo(padGeo, def.kind === 'health' ? 0x16a34a : 0xd97706);
      g.translate(def.x, def.y + 0.04, def.z);
      baseParts.push(g);
    }
    padGeo.dispose();

    const mergedBasesGeo = mergeGeometries(baseParts, false);
    for (const g of baseParts) g.dispose();

    const baseMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x3a2a0a,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const baseMesh = new THREE.Mesh(mergedBasesGeo, baseMat);
    baseMesh.matrixAutoUpdate = false;
    baseMesh.updateMatrix();
    this._pickupGroup.add(baseMesh);

    const healthIconMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x10381b,
      emissiveIntensity: 0.38,
      roughness: 0.4,
    });
    const supplyIconMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      emissive: 0x382406,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.25,
    });

    this._healthIconInst = new THREE.InstancedMesh(healthIconGeo, healthIconMat, Math.max(1, healthCount));
    this._healthIconInst.frustumCulled = false;
    this._healthIconInst.matrixAutoUpdate = false;
    this._healthIconInst.updateMatrix();
    this._supplyIconInst = new THREE.InstancedMesh(supplyIconGeo, supplyIconMat, Math.max(1, supplyCount));
    this._supplyIconInst.frustumCulled = false;
    this._supplyIconInst.matrixAutoUpdate = false;
    this._supplyIconInst.updateMatrix();
    this._pickupGroup.add(this._healthIconInst, this._supplyIconInst);

    this._pickupGeos.push(mergedBasesGeo, healthIconGeo, supplyIconGeo);
    this._pickupMats.push(baseMat, healthIconMat, supplyIconMat);

    let hi = 0;
    let si = 0;
    for (let i = 0; i < ARENA_PICKUP_PADS.length; i += 1) {
      const def = ARENA_PICKUP_PADS[i];
      const isHealth = def.kind === 'health';
      const instMesh = isHealth ? this._healthIconInst : this._supplyIconInst;
      const instIndex = isHealth ? hi++ : si++;
      const pk = {
        id: def.id,
        kind: def.kind,
        position: new THREE.Vector3(def.x, def.y, def.z),
        respawnSec: def.respawnSec,
        active: true,
        wasActive: true,
        respawnTimer: 0,
        instMesh,
        instIndex,
        baseY: def.y + 0.48,
        rotY: i * 0.7,
        dirty: true,
        mesh: {
          get visible() {
            return pk.active;
          },
          set visible(v) {
            const next = Boolean(v);
            if (pk.active !== next) {
              pk.active = next;
              pk.dirty = true;
            } else if (!next) {
              pk.dirty = true;
            }
          },
        },
      };
      this.pickups.push(pk);
    }
    this.update(0);
  }

  update(dt) {
    this._elapsed += dt;
    const dummy = this._pickupDummy;
    let healthDirty = false;
    let supplyDirty = false;

    for (let i = 0; i < this.pickups.length; i += 1) {
      const pk = this.pickups[i];
      if (!pk.active) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.active = true;
          pk.respawnTimer = 0;
          pk.dirty = true;
        }
      }

      if (pk.active) {
        pk.rotY += dt * 1.9;
        const bobY = pk.baseY + Math.sin(this._elapsed * 3.2 + i) * 0.08;
        dummy.position.set(pk.position.x, bobY, pk.position.z);
        dummy.rotation.set(0, pk.rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pk.instMesh.setMatrixAt(pk.instIndex, dummy.matrix);
        pk.wasActive = true;
        pk.dirty = false;
        if (pk.kind === 'health') healthDirty = true;
        else supplyDirty = true;
      } else if (pk.dirty || pk.wasActive) {
        dummy.position.set(pk.position.x, -100, pk.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        pk.instMesh.setMatrixAt(pk.instIndex, dummy.matrix);
        pk.wasActive = false;
        pk.dirty = false;
        if (pk.kind === 'health') healthDirty = true;
        else supplyDirty = true;
      }
    }

    if (healthDirty && this._healthIconInst) this._healthIconInst.instanceMatrix.needsUpdate = true;
    if (supplyDirty && this._supplyIconInst) this._supplyIconInst.instanceMatrix.needsUpdate = true;
  }

  _collectCandidates(minX, maxX, minZ, maxZ) {
    this._candBuf.length = 0;
    if (!this._triStamp) return this._candBuf;

    this._stampId += 1;
    if (this._stampId >= 0x7fffffff) {
      this._triStamp.fill(0);
      this._stampId = 1;
    }
    const stamp = this._stampId;

    const gx0 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((minX - this.gridMin) / this.cellSize)));
    const gx1 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((maxX - this.gridMin) / this.cellSize)));
    const gz0 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((minZ - this.gridMin) / this.cellSize)));
    const gz1 = Math.max(0, Math.min(this.gridDim - 1, Math.floor((maxZ - this.gridMin) / this.cellSize)));

    for (let gz = gz0; gz <= gz1; gz += 1) {
      const row = gz * this.gridDim;
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const cell = this.grid[row + gx];
        for (let i = 0; i < cell.length; i += 1) {
          const ti = cell[i];
          if (this._triStamp[ti] !== stamp) {
            this._triStamp[ti] = stamp;
            this._candBuf.push(ti);
          }
        }
      }
    }
    return this._candBuf;
  }

  _sampleFloorTriY(px, pz, ti) {
    const ax = this._triAx[ti];
    const az = this._triAz[ti];
    const bx = this._triBx[ti];
    const bz = this._triBz[ti];
    const cx = this._triCx[ti];
    const cz = this._triCz[ti];

    const abx = bx - ax, abz = bz - az;
    const acx = cx - ax, acz = cz - az;
    const apx = px - ax, apz = pz - az;
    const d1 = abx * apx + abz * apz;
    const d2 = acx * apx + acz * apz;

    let sx, sz;
    if (d1 <= 0 && d2 <= 0) {
      sx = ax; sz = az;
    } else {
      const bpx = px - bx, bpz = pz - bz;
      const d3 = abx * bpx + abz * bpz;
      const d4 = acx * bpx + acz * bpz;
      if (d3 >= 0 && d4 <= d3) {
        sx = bx; sz = bz;
      } else {
        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) {
          const v = d1 / (d1 - d3);
          sx = ax + abx * v; sz = az + abz * v;
        } else {
          const cpx = px - cx, cpz = pz - cz;
          const d5 = abx * cpx + abz * cpz;
          const d6 = acx * cpx + acz * cpz;
          if (d6 >= 0 && d5 <= d6) {
            sx = cx; sz = cz;
          } else {
            const vb = d5 * d2 - d1 * d6;
            if (vb <= 0 && d2 >= 0 && d6 <= 0) {
              const w = d2 / (d2 - d6);
              sx = ax + acx * w; sz = az + acz * w;
            } else {
              const va = d3 * d6 - d5 * d4;
              if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
                const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
                sx = bx + (cx - bx) * w; sz = bz + (cz - bz) * w;
              } else {
                const denom = 1 / (va + vb + vc);
                const v = vb * denom;
                const w = vc * denom;
                sx = ax + abx * v + acx * w;
                sz = az + abz * v + acz * w;
              }
            }
          }
        }
      }
    }

    const dx = sx - px;
    const dz = sz - pz;
    const hDistSq = dx * dx + dz * dz;
    const ay = this._triAy[ti];
    const nx = this._triNx[ti];
    const ny = this._triNy[ti];
    const nz = this._triNz[ti];
    const rawY = ay - ((sx - ax) * nx + (sz - az) * nz) / ny;
    const minY = this._triMinY[ti];
    const maxY = this._triMaxY[ti];
    this._floorSampleHDistSq = hDistSq;
    return rawY < minY ? minY : rawY > maxY ? maxY : rawY;
  }

  /**
   * Moves character capsule using filtered GLB triangle-mesh collision, smooth net-normal wall sliding,
   * ramp climbing/descent, step-up clamping, and ceiling checks.
   */
  moveCharacter(pos, vel, radius = ARENA_PLAYER_RADIUS, height = 1.76, dt = 0.016, wasGrounded = false) {
    const stepHeight = 0.30;
    const prevY = pos.y;

    const horizDist = Math.hypot(vel.x * dt, vel.z * dt);
    const moveDist = Math.max(horizDist, Math.abs(vel.y * dt) * 0.75);
    const substeps = Math.max(1, Math.min(6, Math.ceil(moveDist / 0.14)));
    const subDt = dt / substeps;

    let grounded = false;
    let subGrounded = wasGrounded;

    const lowY = Math.min(stepHeight + radius * 0.85, Math.max(radius, height - radius));
    const headY = Math.max(lowY, height - radius);
    const midY = (lowY + headY) * 0.5;
    const yOffsets = this._yOffsets;
    yOffsets[0] = lowY;
    yOffsets[1] = midY;
    yOffsets[2] = headY;

    const closest = this._closest;
    const triAx = this._triAx;
    const triAy = this._triAy;
    const triAz = this._triAz;
    const triBx = this._triBx;
    const triBy = this._triBy;
    const triBz = this._triBz;
    const triCx = this._triCx;
    const triCy = this._triCy;
    const triCz = this._triCz;
    const triNy = this._triNy;
    const triMinX = this._triMinX;
    const triMaxX = this._triMaxX;
    const triMinY = this._triMinY;
    const triMaxY = this._triMaxY;
    const triMinZ = this._triMinZ;
    const triMaxZ = this._triMaxZ;
    const triMoveSolid = this._triMoveSolid;
    const rSq = radius * radius;
    const minBoundX = ARENA_BOUNDS.minX + radius;
    const maxBoundX = ARENA_BOUNDS.maxX - radius;
    const minBoundZ = ARENA_BOUNDS.minZ + radius;
    const maxBoundZ = ARENA_BOUNDS.maxZ - radius;

    for (let s = 0; s < substeps; s += 1) {
      pos.x += vel.x * subDt;
      pos.z += vel.z * subDt;
      pos.y += vel.y * subDt;

      if (pos.x < minBoundX) pos.x = minBoundX;
      else if (pos.x > maxBoundX) pos.x = maxBoundX;
      if (pos.z < minBoundZ) pos.z = minBoundZ;
      else if (pos.z > maxBoundZ) pos.z = maxBoundZ;

      const candidates = this._collectCandidates(
        pos.x - radius - 0.14,
        pos.x + radius + 0.14,
        pos.z - radius - 0.14,
        pos.z + radius + 0.14
      );

      // 1. Wall & obstacle sliding pass (pre-filter wall candidates on iter 0 + clean net-normal slide)
      if (triAx) {
        const preWallX = pos.x;
        const preWallZ = pos.z;
        const wallCands = this._wallCandBuf;
        wallCands.length = 0;
        const boxMinX = pos.x - radius;
        const boxMaxX = pos.x + radius;
        const boxMinZ = pos.z - radius;
        const boxMaxZ = pos.z + radius;
        const boxMinY = pos.y - 0.05;
        const boxMaxY = pos.y + height + 0.05;
        for (let ci = 0; ci < candidates.length; ci += 1) {
          const ti = candidates[ci];
          if (triMoveSolid && !triMoveSolid[ti]) continue;
          if (Math.abs(triNy[ti]) > 0.60) continue;
          if (triMaxX[ti] < boxMinX || triMinX[ti] > boxMaxX) continue;
          if (triMaxZ[ti] < boxMinZ || triMinZ[ti] > boxMaxZ) continue;
          if (triMaxY[ti] < boxMinY || triMinY[ti] > boxMaxY) continue;
          wallCands.push(ti);
        }

        for (let iter = 0; iter < 3 && wallCands.length > 0; iter += 1) {
          let maxPush = 0;
          for (let ci = 0; ci < wallCands.length; ci += 1) {
            const ti = wallCands[ci];
            if (triMaxX[ti] + radius < pos.x || triMinX[ti] - radius > pos.x) continue;
            if (triMaxZ[ti] + radius < pos.z || triMinZ[ti] - radius > pos.z) continue;

            for (let oi = 0; oi < 3; oi += 1) {
              const cy = pos.y + yOffsets[oi];
              if (triMaxY[ti] + radius < cy || triMinY[ti] - radius > cy) continue;

              this._closestPointOnTriCoords(
                pos.x, cy, pos.z,
                triAx[ti], triAy[ti], triAz[ti],
                triBx[ti], triBy[ti], triBz[ti],
                triCx[ti], triCy[ti], triCz[ti],
                closest
              );
              const ddx = pos.x - closest.x;
              const ddy = cy - closest.y;
              const ddz = pos.z - closest.z;
              const horizD2 = ddx * ddx + ddz * ddz;
              const vertRem = rSq - ddy * ddy;
              if (vertRem > 0 && horizD2 < vertRem && horizD2 > 1e-10) {
                const horizD = Math.sqrt(horizD2);
                const push = Math.min(radius, Math.sqrt(vertRem) - horizD);
                const hnx = ddx / horizD;
                const hnz = ddz / horizD;
                pos.x += hnx * push;
                pos.z += hnz * push;
                if (push > maxPush) maxPush = push;
              }
            }
          }
          if (maxPush < 1e-4) break;
        }
        const netDx = pos.x - preWallX;
        const netDz = pos.z - preWallZ;
        const netLenSq = netDx * netDx + netDz * netDz;
        if (netLenSq > 1e-8) {
          const invNet = 1 / Math.sqrt(netLenSq);
          const wnx = netDx * invNet;
          const wnz = netDz * invNet;
          const vn = vel.x * wnx + vel.z * wnz;
          if (vn < 0) {
            vel.x -= vn * wnx;
            vel.z -= vn * wnz;
          }
        }
      }

      if (pos.x < minBoundX) pos.x = minBoundX;
      else if (pos.x > maxBoundX) pos.x = maxBoundX;
      if (pos.z < minBoundZ) pos.z = minBoundZ;
      else if (pos.z > maxBoundZ) pos.z = maxBoundZ;

      // 2. Walkable floor, ramp step-up/down & ceiling pass
      let bestFloorY = 0.0;
      let ceilY = Infinity;
      const footRadiusSq = (radius * 0.82) * (radius * 0.82);
      const ceilRadiusSq = (radius * 0.78) * (radius * 0.78);
      const headMidY = pos.y + height * 0.5;
      const headTopY = pos.y + height + 0.05;

      if (triAx) {
        for (let ci = 0; ci < candidates.length; ci += 1) {
          const ti = candidates[ci];
          if (triMoveSolid && !triMoveSolid[ti]) continue;
          if (triMaxX[ti] < pos.x - radius || triMinX[ti] > pos.x + radius) continue;
          if (triMaxZ[ti] < pos.z - radius || triMinZ[ti] > pos.z + radius) continue;

          const ny = triNy[ti];
          if (ny > 0.60) {
            if (triMaxY[ti] <= bestFloorY || triMinY[ti] > pos.y + stepHeight + 0.08) continue;
            const floorY = this._sampleFloorTriY(pos.x, pos.z, ti);
            if (this._floorSampleHDistSq <= footRadiusSq && floorY <= pos.y + stepHeight + 0.04) {
              if (floorY > bestFloorY) bestFloorY = floorY;
            }
          } else if (ny < -0.60) {
            if (triMaxY[ti] < headMidY || triMinY[ti] > headTopY) continue;
            this._closestPointOnTriCoords(
              pos.x, pos.y + height - radius, pos.z,
              triAx[ti], triAy[ti], triAz[ti],
              triBx[ti], triBy[ti], triBz[ti],
              triCx[ti], triCy[ti], triCz[ti],
              closest
            );
            const dx = closest.x - pos.x;
            const dz = closest.z - pos.z;
            if (dx * dx + dz * dz <= ceilRadiusSq && closest.y >= headMidY && closest.y < headTopY) {
              if (closest.y < ceilY) ceilY = closest.y;
            }
          }
        }
      }

      const snapTolerance = subGrounded && vel.y <= 0.05 ? 0.30 : 0.06;
      if (pos.y <= bestFloorY + snapTolerance && vel.y <= 0.05) {
        pos.y = bestFloorY;
        if (vel.y < 0) vel.y = 0;
        subGrounded = true;
      } else {
        subGrounded = false;
      }
      grounded = subGrounded;

      if (ceilY < pos.y + height) {
        pos.y = Math.max(bestFloorY, Math.min(pos.y, ceilY - height));
        if (vel.y > 0) vel.y = 0;
      }
    }

    if (pos.y < 0 && prevY >= -0.05) {
      pos.y = 0;
      if (vel.y < 0) vel.y = 0;
      grounded = true;
    }

    this._moveRes.grounded = grounded;
    return this._moveRes;
  }

  /**
   * Resolves 3P camera boom clearance via an anti-thin-wall 9-ray frustum bundle plus
   * inward-only sphere clearance verification (zero allocations, zero sideways snap).
   */
  resolveCameraPosition(pivot, backDir, camRight, camUp, desiredDist, halfW = 0.20, halfH = 0.15, outResult = null) {
    const out = outResult || this._camDistRes;
    const probeDist = desiredDist + 0.28;
    const hit = this._camHit;
    const orig = this._camOrigin;
    const offDir = this._camOffDir;

    let hardDist = desiredDist;
    let smoothDist = desiredDist;
    const diagLen = Math.hypot(halfW, halfH);

    for (let i = 0; i < 9; i += 1) {
      let ox = 0;
      let oy = 0;
      let offLen = 0;
      if (i === 1) { ox = halfW; offLen = halfW; }
      else if (i === 2) { ox = -halfW; offLen = halfW; }
      else if (i === 3) { oy = halfH; offLen = halfH; }
      else if (i === 4) { oy = -halfH; offLen = halfH; }
      else if (i === 5) { ox = halfW; oy = halfH; offLen = diagLen; }
      else if (i === 6) { ox = -halfW; oy = halfH; offLen = diagLen; }
      else if (i === 7) { ox = halfW; oy = -halfH; offLen = diagLen; }
      else if (i === 8) { ox = -halfW; oy = -halfH; offLen = diagLen; }

      orig.copy(pivot);
      if (i !== 0 && offLen > 1e-5) {
        offDir.set(0, 0, 0).addScaledVector(camRight, ox).addScaledVector(camUp, oy).multiplyScalar(1 / offLen);
        const latHit = this.raycast(pivot, offDir, offLen + 0.06, hit);
        const safeLen = latHit ? Math.max(0, latHit.distance - 0.06) : offLen;
        orig.addScaledVector(offDir, safeLen);
      }

      const maxRayDist = i === 0 ? probeDist : Math.min(probeDist, Math.max(hardDist + 0.22, smoothDist + 0.26));
      const res = this.raycast(orig, backDir, maxRayDist, hit);
      if (res) {
        const hardPad = i === 0 ? 0.22 : 0.18;
        const hSafe = Math.max(0.08, res.distance - hardPad);
        const sSafe = Math.max(0.10, res.distance - 0.26);
        if (hSafe < hardDist) hardDist = hSafe;
        if (sSafe < smoothDist) smoothDist = sSafe;
      }
    }

    // Inward-only sphere clearance check at candidate boom end to block corner/underside pokes
    if (this._triAx) {
      const testPos = this._camTestPos;
      const closest = this._closest;
      const sphereR = 0.18;
      const rSq = sphereR * sphereR;
      const triAx = this._triAx;
      const triAy = this._triAy;
      const triAz = this._triAz;
      const triBx = this._triBx;
      const triBy = this._triBy;
      const triBz = this._triBz;
      const triCx = this._triCx;
      const triCy = this._triCy;
      const triCz = this._triCz;
      const triMinX = this._triMinX;
      const triMaxX = this._triMaxX;
      const triMinY = this._triMinY;
      const triMaxY = this._triMaxY;
      const triMinZ = this._triMinZ;
      const triMaxZ = this._triMaxZ;

      for (let pass = 0; pass < 2; pass += 1) {
        testPos.copy(pivot).addScaledVector(backDir, hardDist);
        const candidates = this._collectCandidates(
          testPos.x - sphereR,
          testPos.x + sphereR,
          testPos.z - sphereR,
          testPos.z + sphereR
        );
        let minDistSq = rSq;
        for (let ci = 0; ci < candidates.length; ci += 1) {
          const ti = candidates[ci];
          if (triMaxX[ti] + sphereR < testPos.x || triMinX[ti] - sphereR > testPos.x) continue;
          if (triMaxZ[ti] + sphereR < testPos.z || triMinZ[ti] - sphereR > testPos.z) continue;
          if (triMaxY[ti] + sphereR < testPos.y || triMinY[ti] - sphereR > testPos.y) continue;
          this._closestPointOnTriCoords(
            testPos.x, testPos.y, testPos.z,
            triAx[ti], triAy[ti], triAz[ti],
            triBx[ti], triBy[ti], triBz[ti],
            triCx[ti], triCy[ti], triCz[ti],
            closest
          );
          const dx = testPos.x - closest.x;
          const dy = testPos.y - closest.y;
          const dz = testPos.z - closest.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < minDistSq) minDistSq = d2;
        }
        if (minDistSq >= rSq - 1e-6) break;
        const pen = sphereR - Math.sqrt(minDistSq) + 0.02;
        const nextDist = Math.max(0.08, hardDist - pen);
        if (nextDist >= hardDist - 1e-4) break;
        hardDist = nextDist;
        if (hardDist < smoothDist) smoothDist = hardDist;
      }
    }

    out.hardDist = hardDist;
    out.smoothDist = smoothDist;
    out.centerDist = hardDist;
    out.whiskerDist = smoothDist;
    return out;
  }

  /**
   * Amanatides & Woo 2D DDA spatial-grid Möller-Trumbore raycast against flat typed-array geometry.
   * When outHit is provided, writes result into outHit with zero heap allocations.
   */
  raycast(origin, dir, maxDist = 100, outHit = null) {
    if (!this._triStamp || this.triCount === 0) return null;

    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;

    const gMin = this.gridMin;
    const cellSz = this.cellSize;
    const gDim = this.gridDim;
    const gMax = gMin + gDim * cellSz;

    let tStart = 0.002;
    let tEnd = maxDist;

    if (Math.abs(dx) < 1e-8) {
      if (ox < gMin || ox >= gMax) return null;
    } else {
      const invX = 1.0 / dx;
      const t0 = (gMin - ox) * invX;
      const t1 = (gMax - ox) * invX;
      tStart = Math.max(tStart, Math.min(t0, t1));
      tEnd = Math.min(tEnd, Math.max(t0, t1));
    }

    if (Math.abs(dz) < 1e-8) {
      if (oz < gMin || oz >= gMax) return null;
    } else {
      const invZ = 1.0 / dz;
      const t0 = (gMin - oz) * invZ;
      const t1 = (gMax - oz) * invZ;
      tStart = Math.max(tStart, Math.min(t0, t1));
      tEnd = Math.min(tEnd, Math.max(t0, t1));
    }

    if (tStart > tEnd || tEnd <= 0.002) return null;

    this._stampId += 1;
    if (this._stampId >= 0x7fffffff) {
      this._triStamp.fill(0);
      this._stampId = 1;
    }
    const stamp = this._stampId;
    const triStamp = this._triStamp;

    const tEnter = tStart + 1e-5;
    const sx = ox + dx * tEnter;
    const sz = oz + dz * tEnter;

    let gx = Math.max(0, Math.min(gDim - 1, Math.floor((sx - gMin) / cellSz)));
    let gz = Math.max(0, Math.min(gDim - 1, Math.floor((sz - gMin) / cellSz)));

    const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
    const stepZ = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0;

    let tMaxX = Infinity;
    let tDeltaX = Infinity;
    if (stepX !== 0) {
      const nextX = gMin + (gx + (stepX > 0 ? 1 : 0)) * cellSz;
      tMaxX = (nextX - ox) / dx;
      tDeltaX = cellSz / Math.abs(dx);
    }

    let tMaxZ = Infinity;
    let tDeltaZ = Infinity;
    if (stepZ !== 0) {
      const nextZ = gMin + (gz + (stepZ > 0 ? 1 : 0)) * cellSz;
      tMaxZ = (nextZ - oz) / dz;
      tDeltaZ = cellSz / Math.abs(dz);
    }

    const triAx = this._triAx;
    const triAy = this._triAy;
    const triAz = this._triAz;
    const triE1x = this._triE1x;
    const triE1y = this._triE1y;
    const triE1z = this._triE1z;
    const triE2x = this._triE2x;
    const triE2y = this._triE2y;
    const triE2z = this._triE2z;
    const triMinY = this._triMinY;
    const triMaxY = this._triMaxY;

    let bestT = tEnd;
    let bestTri = -1;
    let iter = 0;
    const maxIters = gDim * 2 + 4;
    let cellT0 = tStart;

    while (gx >= 0 && gx < gDim && gz >= 0 && gz < gDim && iter < maxIters) {
      iter += 1;
      const tNext = tMaxX < tMaxZ ? tMaxX : tMaxZ;
      const cellT1 = Math.min(tEnd, tNext);
      const ya = oy + dy * cellT0;
      const yb = oy + dy * cellT1;
      const segMinY = (ya < yb ? ya : yb) - 0.15;
      const segMaxY = (ya > yb ? ya : yb) + 0.15;

      const cell = this.grid[gz * gDim + gx];
      for (let i = 0; i < cell.length; i += 1) {
        const ti = cell[i];
        if (triStamp[ti] === stamp) continue;

        if (triMaxY[ti] < segMinY || triMinY[ti] > segMaxY) continue;
        triStamp[ti] = stamp;

        const e1x = triE1x[ti];
        const e1y = triE1y[ti];
        const e1z = triE1z[ti];
        const e2x = triE2x[ti];
        const e2y = triE2y[ti];
        const e2z = triE2z[ti];

        const hx = dy * e2z - dz * e2y;
        const hy = dz * e2x - dx * e2z;
        const hz = dx * e2y - dy * e2x;

        const a = e1x * hx + e1y * hy + e1z * hz;
        if (a > -1e-6 && a < 1e-6) continue;

        const f = 1.0 / a;
        const s0 = ox - triAx[ti];
        const s1 = oy - triAy[ti];
        const s2 = oz - triAz[ti];
        const u = f * (s0 * hx + s1 * hy + s2 * hz);
        if (u < 0 || u > 1) continue;

        const qx = s1 * e1z - s2 * e1y;
        const qy = s2 * e1x - s0 * e1z;
        const qz = s0 * e1y - s1 * e1x;
        const v = f * (dx * qx + dy * qy + dz * qz);
        if (v < 0 || u + v > 1) continue;

        const t = f * (e2x * qx + e2y * qy + e2z * qz);
        if (t > 0.002 && t < bestT) {
          bestT = t;
          bestTri = ti;
        }
      }

      if (tNext >= tEnd || (bestTri !== -1 && bestT <= tNext)) {
        break;
      }

      cellT0 = tNext;
      if (tMaxX <= tMaxZ) {
        gx += stepX;
        tMaxX += tDeltaX;
      } else {
        gz += stepZ;
        tMaxZ += tDeltaZ;
      }
    }

    if (bestTri === -1) return null;

    let nx = this._triNx[bestTri];
    let ny = this._triNy[bestTri];
    let nz = this._triNz[bestTri];
    if (nx * dx + ny * dy + nz * dz > 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    if (outHit) {
      outHit.distance = bestT;
      outHit.point.set(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT);
      outHit.normal.set(nx, ny, nz);
      return outHit;
    }

    return {
      distance: bestT,
      point: new THREE.Vector3(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT),
      normal: new THREE.Vector3(nx, ny, nz),
    };
  }

  /**
   * Resolves sphere vs world triangles + courtyard floor/bounds (for grenades, ragdolls & camera).
   */
  resolveSphere(pos, vel, radius = 0.12, bounce = 0.45, friction = 0.85) {
    let hitAny = false;
    const rSq = radius * radius;
    const floorH = 0.0;

    if (pos.y - radius < floorH) {
      pos.y = floorH + radius;
      if (vel && vel.y < 0) {
        vel.y = -vel.y * bounce;
        vel.x *= friction;
        vel.z *= friction;
      }
      hitAny = true;
    }

    const candidates = this._collectCandidates(
      pos.x - radius,
      pos.x + radius,
      pos.z - radius,
      pos.z + radius
    );
    const closest = this._closest;
    const triAx = this._triAx;
    const triAy = this._triAy;
    const triAz = this._triAz;
    const triBx = this._triBx;
    const triBy = this._triBy;
    const triBz = this._triBz;
    const triCx = this._triCx;
    const triCy = this._triCy;
    const triCz = this._triCz;
    const triMinX = this._triMinX;
    const triMaxX = this._triMaxX;
    const triMinY = this._triMinY;
    const triMaxY = this._triMaxY;
    const triMinZ = this._triMinZ;
    const triMaxZ = this._triMaxZ;

    if (triAx) {
      for (let i = 0; i < candidates.length; i += 1) {
        const ti = candidates[i];
        if (triMaxX[ti] + radius < pos.x || triMinX[ti] - radius > pos.x) continue;
        if (triMaxZ[ti] + radius < pos.z || triMinZ[ti] - radius > pos.z) continue;
        if (triMaxY[ti] + radius < pos.y || triMinY[ti] - radius > pos.y) continue;
        this._closestPointOnTriCoords(
          pos.x,
          pos.y,
          pos.z,
          triAx[ti],
          triAy[ti],
          triAz[ti],
          triBx[ti],
          triBy[ti],
          triBz[ti],
          triCx[ti],
          triCy[ti],
          triCz[ti],
          closest
        );
        const dx = pos.x - closest.x;
        const dy = pos.y - closest.y;
        const dz = pos.z - closest.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < rSq && distSq > 1e-9) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const nz = dz / dist;
          const push = radius - dist;
          pos.x += nx * push;
          pos.y += ny * push;
          pos.z += nz * push;

          if (vel) {
            const vn = vel.x * nx + vel.y * ny + vel.z * nz;
            if (vn < 0) {
              vel.x -= (1 + bounce) * vn * nx;
              vel.y -= (1 + bounce) * vn * ny;
              vel.z -= (1 + bounce) * vn * nz;
              if (ny > 0.65) {
                vel.x *= friction;
                vel.z *= friction;
              }
            }
          }
          hitAny = true;
        }
      }
    }

    if (pos.x < ARENA_BOUNDS.minX + radius) {
      pos.x = ARENA_BOUNDS.minX + radius;
      if (vel) vel.x = Math.abs(vel.x) * bounce;
      hitAny = true;
    } else if (pos.x > ARENA_BOUNDS.maxX - radius) {
      pos.x = ARENA_BOUNDS.maxX - radius;
      if (vel) vel.x = -Math.abs(vel.x) * bounce;
      hitAny = true;
    }
    if (pos.z < ARENA_BOUNDS.minZ + radius) {
      pos.z = ARENA_BOUNDS.minZ + radius;
      if (vel) vel.z = Math.abs(vel.z) * bounce;
      hitAny = true;
    } else if (pos.z > ARENA_BOUNDS.maxZ - radius) {
      pos.z = ARENA_BOUNDS.maxZ - radius;
      if (vel) vel.z = -Math.abs(vel.z) * bounce;
      hitAny = true;
    }

    return hitAny;
  }

  _closestPointOnTriCoords(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const d1 = abx * apx + aby * apy + abz * apz;
    const d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return out.set(ax, ay, az);

    const bpx = px - bx, bpy = py - by, bpz = pz - bz;
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return out.set(bx, by, bz);

    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      return out.set(ax + abx * v, ay + aby * v, az + abz * v);
    }

    const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return out.set(cx, cy, cz);

    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      return out.set(ax + acx * w, ay + acy * w, az + acz * w);
    }

    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return out.set(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w);
    }

    const denom = 1 / (va + vb + vc);
    const v = vb * denom;
    const w = vc * denom;
    return out.set(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
  }

  dispose() {
    this.disposed = true;
    if (this._envRT) {
      this._envRT.dispose();
      this._envRT = null;
    }
    if (this.scene) {
      this.scene.environment = null;
    }
    if (this.skyDome) {
      this.skyDome.geometry?.dispose?.();
      this.skyDome.material?.dispose?.();
      this.scene.remove(this.skyDome);
      this.skyDome = null;
    }
    if (this.root) {
      const disposeMatTex = (m) => {
        if (!m) return;
        m.map?.dispose?.();
        m.emissiveMap?.dispose?.();
        m.normalMap?.dispose?.();
        m.roughnessMap?.dispose?.();
        m.dispose?.();
      };
      this.root.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach(disposeMatTex);
          else disposeMatTex(obj.material);
        }
      });
      this.scene.remove(this.root);
      this.root = null;
    }
    this.scene.remove(this._pickupGroup);
    for (const g of this._pickupGeos) g.dispose?.();
    for (const m of this._pickupMats) m.dispose?.();
    this._pickupGeos = [];
    this._pickupMats = [];
    this._healthIconInst?.dispose?.();
    this._supplyIconInst?.dispose?.();
    this._healthIconInst = null;
    this._supplyIconInst = null;
    this.pickups = [];

    if (this.hemiLight) this.scene.remove(this.hemiLight);
    if (this.sunLight) {
      this.sunLight.shadow?.map?.dispose?.();
      this.scene.remove(this.sunLight);
      this.scene.remove(this.sunLight.target);
    }
    if (this.bounceLight) this.scene.remove(this.bounceLight);
    this.triCount = 0;
    this._triAx = null;
    this._triAy = null;
    this._triAz = null;
    this._triBx = null;
    this._triBy = null;
    this._triBz = null;
    this._triCx = null;
    this._triCy = null;
    this._triCz = null;
    this._triE1x = null;
    this._triE1y = null;
    this._triE1z = null;
    this._triE2x = null;
    this._triE2y = null;
    this._triE2z = null;
    this._triNx = null;
    this._triNy = null;
    this._triNz = null;
    this._triMinX = null;
    this._triMaxX = null;
    this._triMinY = null;
    this._triMaxY = null;
    this._triMinZ = null;
    this._triMaxZ = null;
    this._triMoveSolid = null;
    this._triStamp = null;
    this._candBuf = [];
    this._wallCandBuf = [];
    this.grid = [];
  }
}
