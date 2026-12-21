import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  EXTRA_BUMPERS,
  OBSTACLE_CHECKPOINTS,
  PENDULUMS,
  ROLLING_LOGS,
  SLIDING_BUMPERS,
  STEPPING_STONES,
  STONE_DROP_SEC,
  STONE_SHAKE_CHAOS_SEC,
  STONE_SHAKE_SEC,
  SWEEPERS,
  WALL_PUSHERS,
} from './obstacleConfig.js';

let _cachedRushGlbBuffer = null;

function bakePartsToSingleMesh(partSpecs, material, castShadow, receiveShadow) {
  if (!partSpecs || partSpecs.length === 0) return null;
  const prepared = [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();

  for (let i = 0; i < partSpecs.length; i += 1) {
    const spec = partSpecs[i];
    const g = spec.geo.index ? spec.geo.toNonIndexed() : spec.geo.clone();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();

    if (spec.matrixWorld) {
      mat4.copy(spec.matrixWorld);
    } else {
      const p = spec.pos || [0, 0, 0];
      const r = spec.rot || [0, 0, 0];
      const s = spec.scale || [1, 1, 1];
      pos.set(p[0], p[1], p[2]);
      euler.set(r[0], r[1], r[2]);
      quat.setFromEuler(euler);
      scl.set(s[0], s[1], s[2]);
      mat4.compose(pos, quat, scl);
    }
    g.applyMatrix4(mat4);
    if (spec.translate) {
      g.translate(spec.translate[0], spec.translate[1], spec.translate[2]);
    }

    if (spec.colorHex !== undefined) {
      col.setHex(spec.colorHex);
    } else if (spec.color) {
      col.copy(spec.color);
    } else {
      col.setHex(0xffffff);
    }

    const vCount = g.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    for (let vi = 0; vi < vCount; vi += 1) {
      cols[vi * 3] = col.r;
      cols[vi * 3 + 1] = col.g;
      cols[vi * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    prepared.push(g);
  }

  const merged = prepared.length === 1 ? prepared[0] : mergeGeometries(prepared, false);
  if (prepared.length > 1) {
    for (let i = 0; i < prepared.length; i += 1) prepared[i].dispose();
  }
  if (!merged) return null;
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  const outMesh = new THREE.Mesh(merged, material);
  outMesh.castShadow = castShadow;
  outMesh.receiveShadow = receiveShadow;
  return outMesh;
}

function mergeBucket(items, materialTemplate, castShadow, receiveShadow) {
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
    const { mesh, color } = items[i];
    const g = toNonIdx && mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const attr of Object.keys(g.attributes)) {
      if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(mesh.matrixWorld);

    const vCount = g.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    const r = color.r;
    const gr = color.g;
    const b = color.b;
    for (let vi = 0; vi < vCount; vi += 1) {
      cols[vi * 3] = r;
      cols[vi * 3 + 1] = gr;
      cols[vi * 3 + 2] = b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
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

  const outMesh = new THREE.Mesh(merged, materialTemplate);
  outMesh.castShadow = castShadow;
  outMesh.receiveShadow = receiveShadow;
  outMesh.matrixAutoUpdate = false;
  outMesh.updateMatrix();
  return outMesh;
}

/**
 * Loads obstacle_rush_space.glb with bright sunny daytime PBR lighting
 * (zero cel-shading), super-merges static course geometry for low draw calls,
 * extracts animated GLB nodes (Start_Gate_Bar, Sweepers, StepStones, Lights, Crown),
 * and builds procedural sliding bumpers + swinging pendulums.
 */
export class ObstacleWorld {
  constructor(scene, quality = 'high', isMobile = false, renderer = null, difficulty = 'standard') {
    this.scene = scene;
    this.quality = quality;
    this.isMobile = Boolean(isMobile);
    this.renderer = renderer;
    this.difficulty = difficulty === 'chaos' ? 'chaos' : 'standard';
    this.stoneShakeSec = this.difficulty === 'chaos' ? STONE_SHAKE_CHAOS_SEC : STONE_SHAKE_SEC;
    this.disposed = false;

    this.root = null;
    this.skyDome = null;
    this._envRT = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.bounceLight = null;
    this.drawCallsCount = 0;

    // Animated GLB handles
    this.gateBar = null;
    this.gateRestPos = new THREE.Vector3(0, 0.65, -4.4);
    this.startLights = { red: null, yellow: null, green: null };
    this._lastLightStage = -1;
    this.sweeperMeshes = [null, null];
    this.stoneGroups = new Array(STEPPING_STONES.length).fill(null);
    this.stoneTopMats = new Array(STEPPING_STONES.length).fill(null);
    this.stoneBaseColors = new Array(STEPPING_STONES.length).fill(null);
    this.stoneMatDirty = new Array(STEPPING_STONES.length).fill(false);
    this.checkpointMats = {};
    this.activatedCheckpoints = new Set();
    this.crownGroup = null;

    // Procedural hazard visual assemblies
    this.sliderMeshes = [];
    this.pendulumArms = [];
    this.pistonMeshes = [];
    this.pistonRodMeshes = [];
    this.logMeshes = [];
    this.extraBumperMeshes = [];

    // Live hazard simulation snapshots (zero per-frame allocs)
    this.liveStones = STEPPING_STONES.map((s) => ({
      id: s.id,
      x: s.x,
      z: s.z,
      baseY: s.baseY,
      y: s.baseY,
      prevY: s.baseY,
      r: s.r,
      crumbleCapable: s.crumbleCapable,
      bobAmp: s.bobAmp,
      bobPhase: s.bobPhase,
      state: 'intact', // 'intact' | 'shaking' | 'dropped'
      stateTime: 0,
      dropped: false,
    }));

    this.liveSweepers = SWEEPERS.map((sw) => ({
      id: sw.id,
      x: sw.x,
      y: sw.y,
      z: sw.z,
      arms: sw.arms,
      armLen: sw.armLen,
      barRadius: sw.barRadius,
      dir: sw.dir,
      baseSpeed: this.difficulty === 'chaos' ? sw.chaosSpeed : sw.baseSpeed,
      surgeAmp: sw.surgeAmp || 0,
      surgeFreq: sw.surgeFreq || 1,
      omega: sw.dir * (this.difficulty === 'chaos' ? sw.chaosSpeed : sw.baseSpeed),
      angle: 0,
    }));

    this.liveSliders = SLIDING_BUMPERS.map((sb) => ({
      id: sb.id,
      x: sb.xCenter,
      y: sb.yBase,
      z: sb.z,
      vx: 0,
      halfW: sb.size[0] * 0.5,
      height: sb.size[1],
      halfD: sb.size[2] * 0.5,
      xCenter: sb.xCenter,
      xAmp: sb.xAmp,
      freq: this.difficulty === 'chaos' ? sb.chaosFreq : sb.freq,
      phase: sb.phase,
    }));

    this.livePendulums = PENDULUMS.map((p) => ({
      id: p.id,
      px: p.pivot[0],
      py: p.pivot[1],
      pz: p.pivot[2],
      length: p.length,
      bobRadius: p.bobRadius,
      maxAngle: p.maxAngle,
      freq: this.difficulty === 'chaos' ? p.chaosFreq : p.freq,
      phase: p.phase,
      angle: 0,
      bobX: p.pivot[0],
      bobY: p.pivot[1] - p.length,
      bobZ: p.pivot[2],
      bobVx: 0,
      bobVy: 0,
    }));

    this.livePistons = WALL_PUSHERS.map((wp) => {
      const housingDepth = 0.34;
      const halfW = wp.headSize[0] * 0.5;
      const retractOffset = housingDepth + 0.08 + halfW + 0.03;
      return {
        id: wp.id,
        side: wp.side,
        wallX: wp.wallX,
        yBase: wp.yBase,
        z: wp.z,
        stroke: wp.stroke,
        halfW,
        height: wp.headSize[1],
        halfD: wp.headSize[2] * 0.5,
        housingDepth,
        retractOffset,
        freq: this.difficulty === 'chaos' ? wp.chaosFreq : wp.freq,
        phase: wp.phase,
        ext: 0,
        x: wp.wallX - wp.side * retractOffset,
        vx: 0,
      };
    });

    this.liveLogs = ROLLING_LOGS.map((rl) => ({
      id: rl.id,
      zStart: rl.zStart,
      yStart: rl.yStart,
      zEnd: rl.zEnd,
      yEnd: rl.yEnd,
      halfW: rl.halfW,
      radius: rl.radius,
      speed: this.difficulty === 'chaos' ? rl.chaosSpeed : rl.speed,
      phase: rl.phase,
      z: rl.zStart,
      y: rl.yStart,
      vz: 0,
      rollAngle: 0,
      active: false,
      scale: 0,
    }));

    this.liveExtraBumpers = EXTRA_BUMPERS.map((eb) => ({
      id: eb.id,
      x: eb.x,
      z: eb.z,
      yMin: eb.y,
      yMax: eb.y + eb.height,
      yBase: eb.y,
      r: eb.r,
      bounceSpeed: eb.bounceSpeed,
      popTimer: 0,
    }));

    this._disposableGeos = [];
    this._disposableMats = [];
    this._shadowSnapStep = 0;
    this._lastSunSnapX = NaN;
    this._lastSunSnapY = NaN;
    this._lastSunSnapZ = NaN;

    // 2D spatial triangle grid for Arena-grade camera collision (zero-alloc runtime)
    this._camGridMinX = -18.0;
    this._camGridMaxX = 18.0;
    this._camGridMinZ = -172.0;
    this._camGridMaxZ = 14.0;
    this._camCellSize = 2.0;
    this._camGridDimX = 18;
    this._camGridDimZ = 93;
    this._camGrid = [];
    this._camTriCount = 0;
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
    this._triStamp = null;
    this._stampId = 0;
    this._camCandBuf = [];

    this._camHit = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3() };
    this._camOrigin = new THREE.Vector3();
    this._camOffDir = new THREE.Vector3();
    this._camTestPos = new THREE.Vector3();
    this._closest = new THREE.Vector3();
    this._camDistRes = { hardDist: 0, smoothDist: 0 };
  }

  async load() {
    const loader = new GLTFLoader();
    if (!_cachedRushGlbBuffer) {
      const res = await fetch('./models/obstacle_rush_space.glb');
      if (!res.ok) throw new Error(`Failed to fetch obstacle rush GLB (${res.status})`);
      _cachedRushGlbBuffer = await res.arrayBuffer();
    }
    const gltf = await loader.parseAsync(_cachedRushGlbBuffer.slice(0), './models/');
    if (this.disposed) {
      const disposedGeos = new Set();
      const disposedMats = new Set();
      gltf.scene?.traverse((obj) => {
        if (obj.isMesh) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose?.();
          }
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose?.();
            }
          }
        }
      });
      return;
    }

    this._setupSkyAndLighting();
    this._setupEnvironmentIBL();
    const cameraSolidMeshes = [];
    this._buildOptimizedCourse(gltf.scene, cameraSolidMeshes);
    this._buildProceduralHazards(cameraSolidMeshes);
    this.buildCameraGridFromMeshes(cameraSolidMeshes);
    this.update(0, 0.016, new THREE.Vector3(0, 0, -2), null, 'countdown', 0);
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
        sunDir: { value: new THREE.Vector3(-0.42, 0.62, 0.52).normalize() },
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
          vec3 cBelow   = vec3(0.74, 0.90, 1.00);
          vec3 cHorizon = vec3(0.96, 0.96, 0.91);
          vec3 cMidSky  = vec3(0.44, 0.78, 1.00);
          vec3 cZenith  = vec3(0.17, 0.52, 0.95);
          vec3 col = mix(cBelow, cHorizon, smoothstep(-0.25, 0.02, h));
          col = mix(col, cMidSky, smoothstep(0.02, 0.25, h));
          col = mix(col, cZenith, smoothstep(0.25, 0.75, h));
          float sunAmt = max(dot(normalize(vDir), sunDir), 0.0);
          col += vec3(1.0, 0.96, 0.82) * pow(sunAmt, 14.0) * 0.45;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(envGeo, envMat));

    this._envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this._envRT.texture;
    if ('environmentIntensity' in this.scene) {
      this.scene.environmentIntensity = this.quality === 'high' ? 0.52 : 0.38;
    }

    envGeo.dispose();
    envMat.dispose();
    pmrem.dispose();
  }

  _setupSkyAndLighting() {
    // Bright sunny PBR Fall-Guys-style Sky Stadium (inspired by walk test, zero cel-shading)
    this.scene.background = new THREE.Color(0x70c6ff);
    this.scene.fog = new THREE.FogExp2(0xc4ebff, 0.00125);

    const skyGeo = new THREE.SphereGeometry(280, 22, 14);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(-0.42, 0.62, 0.52).normalize() },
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
          float h = clamp(vWorldDir.y, -0.8, 1.0);
          vec3 cDeepBelow = vec3(0.557, 0.839, 1.000);
          vec3 cLowBelow  = vec3(0.776, 0.941, 1.000);
          vec3 cHorizon   = vec3(0.957, 0.957, 0.910);
          vec3 cLowSky    = vec3(0.439, 0.776, 1.000);
          vec3 cZenith    = vec3(0.165, 0.518, 0.949);

          float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0001);

          vec3 col = mix(cDeepBelow, cLowBelow, smoothstep(-0.68, -0.16, h));
          col = mix(col, cHorizon, smoothstep(-0.16, 0.00, h));
          col = mix(col, cLowSky,  smoothstep(0.00, 0.14, h));
          col = mix(col, cZenith,  smoothstep(0.14, 0.48, h));
          col += vec3(1.0, 0.96, 0.82) * pow(sunAmt, 14.0) * 0.25;
          col += vec3(1.0, 0.98, 0.90) * smoothstep(0.996, 0.9994, sunAmt) * 0.65;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);
    this._disposableGeos.push(skyGeo);
    this._disposableMats.push(skyMat);

    this.hemiLight = new THREE.HemisphereLight(0xeef8ff, 0x7eb8f0, 1.02);
    this.hemiLight.position.set(0, 20, 0);
    this.hemiLight.matrixAutoUpdate = false;
    this.hemiLight.updateMatrix();
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5e0, 2.85);
    this.sunLight.position.set(-18.0, 28.0, 18.0);
    this.sunLight.target.position.set(0.0, 0.0, 0.0);
    const useShadows = this.quality !== 'low';
    this.sunLight.castShadow = useShadows;
    if (useShadows) {
      const lowShadow = this.isMobile || this.quality === 'medium';
      const shadowRes = lowShadow ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.camera.near = 2.0;
      this.sunLight.shadow.camera.far = lowShadow ? 68.0 : 90.0;
      const sc = lowShadow ? 19.0 : 26.0;
      this.sunLight.shadow.camera.left = -sc;
      this.sunLight.shadow.camera.right = sc;
      this.sunLight.shadow.camera.top = sc;
      this.sunLight.shadow.camera.bottom = -sc;
      this.sunLight.shadow.bias = -0.00045;
      this.sunLight.shadow.normalBias = 0.025;
      this._shadowSnapStep = (sc * 2) / shadowRes;
    }
    this.scene.add(this.sunLight, this.sunLight.target);

    this.bounceLight = new THREE.DirectionalLight(0xfff0d8, 0.42);
    this.bounceLight.position.set(16.0, 12.0, -20.0);
    this.bounceLight.matrixAutoUpdate = false;
    this.bounceLight.updateMatrix();
    this.scene.add(this.bounceLight);
  }

  _buildOptimizedCourse(rawScene, cameraSolidMeshes = []) {
    rawScene.updateMatrixWorld(true);
    const root = new THREE.Group();
    root.name = 'ObstacleRushOptimizedRoot';
    this.root = root;

    // 1. Pre-create stone groups & crown group at exact world pivots
    const stoneStaticBuckets = Array.from({ length: STEPPING_STONES.length }, () => []);
    for (let i = 0; i < STEPPING_STONES.length; i += 1) {
      const st = STEPPING_STONES[i];
      const grp = new THREE.Group();
      grp.name = `StoneGroup_${st.id}`;
      grp.position.set(st.x, st.baseY, st.z);
      root.add(grp);
      this.stoneGroups[i] = grp;
    }

    this.crownGroup = new THREE.Group();
    this.crownGroup.name = 'FinishCrownGroup';
    this.crownGroup.position.set(0, 12.35, -153.2);
    root.add(this.crownGroup);

    const dynamicAttached = [];
    const handledMeshes = new Set();
    const shadowCandyItems = [];
    const shadowMetalItems = [];
    const flatInlayItems = [];
    const skyDecorItems = [];
    const emissiveBuckets = new Map();

    // Multi-primitive glTF nodes (THREE.Group with child Mesh primitives)
    const extractMultiPrimGroup = (nodeName) => {
      const grp = rawScene.getObjectByName(nodeName);
      if (!grp) return null;
      root.attach(grp);
      grp.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          handledMeshes.add(child);
        }
      });
      dynamicAttached.push(grp);
      return grp;
    };

    const gateObj = extractMultiPrimGroup('Start_Gate_Bar');
    if (gateObj) {
      this.gateBar = gateObj;
      this.gateRestPos.copy(gateObj.position);
    }
    this.sweeperMeshes[0] = extractMultiPrimGroup('Sweeper_01');
    this.sweeperMeshes[1] = extractMultiPrimGroup('Sweeper_02');

    const allMeshes = [];
    rawScene.traverse((obj) => {
      if (obj.isMesh && !handledMeshes.has(obj)) allMeshes.push(obj);
    });

    const getPrimaryColor = (mat) => {
      const m = Array.isArray(mat) ? mat[0] : mat;
      return m?.color ? m.color.clone() : new THREE.Color(0xffffff);
    };
    const replacedSourceMats = new Set();

    for (let i = 0; i < allMeshes.length; i += 1) {
      const obj = allMeshes[i];
      const n = obj.name || '';

      // Live countdown lights
      if (n === 'StartArch_Light_Red' || n === 'StartArch_Light_Yellow' || n === 'StartArch_Light_Green') {
        root.attach(obj);
        obj.castShadow = false;
        obj.receiveShadow = false;
        if (obj.material && !Array.isArray(obj.material)) replacedSourceMats.add(obj.material);
        obj.material = obj.material.clone();
        this._disposableMats.push(obj.material);
        if (n.endsWith('Red')) this.startLights.red = obj.material;
        else if (n.endsWith('Yellow')) this.startLights.yellow = obj.material;
        else this.startLights.green = obj.material;
        dynamicAttached.push(obj);
        continue;
      }

      // Stepping stones (merge static hull + rim per stone; keep top separate only on crumble stones)
      if (n.startsWith('StepStone_')) {
        const num = parseInt(n.slice(10, 12), 10);
        const idx = num - 1;
        if (idx >= 0 && idx < this.stoneGroups.length) {
          const st = STEPPING_STONES[idx];
          if (st.crumbleCapable && n.length === 12) {
            this.stoneGroups[idx].attach(obj);
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.material && !Array.isArray(obj.material)) replacedSourceMats.add(obj.material);
            obj.material = obj.material.clone();
            this._disposableMats.push(obj.material);
            this.stoneTopMats[idx] = obj.material;
            this.stoneBaseColors[idx] = obj.material.color.clone();
            dynamicAttached.push(obj);
            cameraSolidMeshes.push(obj);
          } else {
            stoneStaticBuckets[idx].push({
              geo: obj.geometry,
              color: getPrimaryColor(obj.material),
              matrixWorld: obj.matrixWorld.clone(),
              translate: [-st.x, -st.baseY, -st.z],
              srcMesh: obj,
            });
          }
          continue;
        }
      }

      // Checkpoint strips & banner insets (clone material so passing CP lights them up!)
      const cpMatch = /^Checkpoint_0([1-4])(?:_(BannerInset|GlowBand_[LR]))?$/.exec(n);
      if (cpMatch) {
        const cpIdx = Number(cpMatch[1]);
        root.attach(obj);
        obj.castShadow = false;
        obj.receiveShadow = false;
        if (obj.material && !Array.isArray(obj.material)) replacedSourceMats.add(obj.material);
        if (!this.checkpointMats[cpIdx]) {
          const cloned = obj.material.clone();
          this._disposableMats.push(cloned);
          this.checkpointMats[cpIdx] = cloned;
        }
        obj.material = this.checkpointMats[cpIdx];
        obj.matrixAutoUpdate = false;
        obj.updateMatrix();
        dynamicAttached.push(obj);
        continue;
      }

      // Finish Crown rotating assembly
      if (n.startsWith('Finish_Crown_')) {
        this.crownGroup.attach(obj);
        obj.castShadow = !n.includes('Gem');
        obj.receiveShadow = !n.includes('Gem');
        dynamicAttached.push(obj);
        continue;
      }

      // Static classification for super-merging
      const isSkyDecor =
        n.startsWith('Cloud_') ||
        n.startsWith('SkyRing_') ||
        n.startsWith('Balloon_');

      const isEmissiveAccent =
        n.includes('Glow') ||
        n.includes('Light_') ||
        n.includes('BannerInset');

      const isFlatInlay =
        n.startsWith('Start_Stripe') ||
        n.startsWith('Start_0') ||
        n.startsWith('Start_1') ||
        n.startsWith('HurdleLane') ||
        n.includes('RingInlay') ||
        n.includes('InnerDisk') ||
        n.startsWith('Finish_Line') ||
        n.includes('BalloonRope');

      const firstMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      const isMetal = (firstMat?.metalness || 0) > 0.45;
      const color = getPrimaryColor(obj.material);

      if (isSkyDecor) {
        skyDecorItems.push({ mesh: obj, color });
      } else if (isEmissiveAccent) {
        const key = firstMat?.name || 'Glow';
        if (!emissiveBuckets.has(key)) {
          const cloned = firstMat ? firstMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff });
          cloned.vertexColors = true;
          this._disposableMats.push(cloned);
          emissiveBuckets.set(key, { mat: cloned, items: [] });
        }
        emissiveBuckets.get(key).items.push({ mesh: obj, color: new THREE.Color(0xffffff) });
      } else if (isFlatInlay) {
        flatInlayItems.push({ mesh: obj, color });
      } else if (isMetal) {
        shadowMetalItems.push({ mesh: obj, color });
      } else {
        shadowCandyItems.push({ mesh: obj, color });
      }
    }

    const candyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.04,
      flatShading: true,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.26,
      metalness: 0.84,
      flatShading: true,
    });
    const inlayMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.02,
      flatShading: true,
    });
    const skyMat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
    });
    this._disposableMats.push(candyMat, metalMat, inlayMat, skyMat);

    let drawCalls = dynamicAttached.length;
    root.updateMatrixWorld(true);

    // Bake merged static hull+rim for each stepping stone
    for (let i = 0; i < stoneStaticBuckets.length; i += 1) {
      const parts = stoneStaticBuckets[i];
      if (parts.length === 0) continue;
      const mergedBase = bakePartsToSingleMesh(parts, candyMat, true, true);
      for (let p = 0; p < parts.length; p += 1) {
        const src = parts[p].srcMesh;
        src.geometry?.dispose?.();
        if (!Array.isArray(src.material)) src.material?.dispose?.();
        src.removeFromParent();
      }
      if (mergedBase) {
        mergedBase.name = `StepStoneBase_${i}`;
        mergedBase.matrixAutoUpdate = false;
        mergedBase.updateMatrix();
        this.stoneGroups[i].add(mergedBase);
        this.stoneGroups[i].updateMatrixWorld(true);
        this._disposableGeos.push(mergedBase.geometry);
        cameraSolidMeshes.push(mergedBase);
        drawCalls += 1;
      }
    }

    const addMerged = (items, mat, castS, recvS, name, includeCamGrid = false) => {
      const m = mergeBucket(items, mat, castS, recvS);
      if (m) {
        m.name = name;
        this._disposableGeos.push(m.geometry);
        root.add(m);
        if (includeCamGrid) cameraSolidMeshes.push(m);
        drawCalls += 1;
      }
    };

    addMerged(shadowCandyItems, candyMat, true, true, 'StaticCandyCourse', true);
    addMerged(shadowMetalItems, metalMat, true, true, 'StaticMetalAccents', true);
    addMerged(flatInlayItems, inlayMat, false, true, 'StaticFloorInlays', false);
    addMerged(skyDecorItems, skyMat, false, false, 'StaticSkyDecor', false);
    for (const [k, b] of emissiveBuckets.entries()) {
      addMerged(b.items, b.mat, false, false, `StaticGlow_${k}`, false);
    }

    const liveMats = new Set();
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) {
          if (m) liveMats.add(m);
        }
      } else {
        liveMats.add(obj.material);
      }
    });
    for (const m of replacedSourceMats) {
      if (m && !liveMats.has(m) && !this._disposableMats.includes(m)) {
        m.dispose?.();
      }
    }

    this.scene.add(root);
    this.drawCallsCount = drawCalls;
  }

  _buildProceduralHazards(cameraSolidMeshes = []) {
    const hazardGroup = new THREE.Group();
    hazardGroup.name = 'ProceduralCandyHazards';

    // One shared vertex-colored PBR material across all procedural hazards
    const hazardMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.06,
      flatShading: true,
    });
    this._disposableMats.push(hazardMat);

    const staticFrameParts = [];

    // Shared source primitive geometries (disposed cleanly after baking)
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.0, 8);
    const rodGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.0, 8);
    const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.50, 10);
    hubGeo.rotateX(Math.PI * 0.5);
    const bumperCylGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 12);

    // 1. Sliding Candy Pushers (tracks merged into StaticHazardFrames; slider head baked to 1 mesh each)
    for (let i = 0; i < SLIDING_BUMPERS.length; i += 1) {
      const sb = SLIDING_BUMPERS[i];
      const [w, h, d] = sb.size;
      const bodyHex = i % 2 === 0 ? 0xff5c7a : 0xffd23f;
      const capHex = i % 2 === 0 ? 0xffd23f : 0xff5c7a;

      staticFrameParts.push({
        geo: unitBoxGeo,
        colorHex: 0x273352,
        pos: [sb.xCenter, sb.yBase + 0.015, sb.z],
        scale: [sb.xAmp * 2 + w * 0.4, 0.03, 0.16],
      });

      const sliderMesh = bakePartsToSingleMesh(
        [
          { geo: unitBoxGeo, colorHex: 0xf7f9fc, pos: [0, 0.09, 0], scale: [w + 0.14, 0.18, d + 0.14] },
          { geo: unitBoxGeo, colorHex: bodyHex, pos: [0, 0.18 + (h - 0.18) * 0.5, 0], scale: [w, h - 0.18, d] },
          { geo: unitBoxGeo, colorHex: 0xf7f9fc, pos: [0, 0.18 + (h - 0.18) * 0.5, 0], scale: [w * 0.46, h - 0.24, d + 0.06] },
          { geo: unitBoxGeo, colorHex: capHex, pos: [0, h + 0.02, 0], scale: [w + 0.08, 0.12, d + 0.08] },
        ],
        hazardMat,
        true,
        true
      );
      sliderMesh.position.set(sb.xCenter, sb.yBase, sb.z);
      hazardGroup.add(sliderMesh);
      this.sliderMeshes.push(sliderMesh);
      this._disposableGeos.push(sliderMesh.geometry);
    }

    // 2. Overhead Swinging Candy Pendulums (gantry posts & crossbars merged into StaticHazardFrames; arm baked to 1 mesh)
    for (let i = 0; i < PENDULUMS.length; i += 1) {
      const p = PENDULUMS[i];
      const [px, py, pz] = p.pivot;
      const postBaseY = p.postBaseY ?? p.deckY;
      const frameH = py - postBaseY + 0.2;
      const halfSpan = p.frameWidth * 0.5;
      const bobHex = i % 2 === 0 ? 0xff5c7a : 0xffd23f;

      for (const sgn of [-1, 1]) {
        staticFrameParts.push({
          geo: postGeo,
          colorHex: 0x2ed4bf,
          pos: [px + sgn * halfSpan, postBaseY + frameH * 0.5 - (p.postBaseY != null ? 0.02 : 0.15), pz],
          scale: [1, frameH, 1],
        });
      }
      staticFrameParts.push({
        geo: unitBoxGeo,
        colorHex: 0xf7f9fc,
        pos: [px, py + 0.15, pz],
        scale: [p.frameWidth + 0.5, 0.34, 0.36],
      });

      const bobGeo = new THREE.IcosahedronGeometry(p.bobRadius, 1);
      const beltGeo = new THREE.CylinderGeometry(p.bobRadius * 1.04, p.bobRadius * 1.04, p.bobRadius * 0.42, 10);
      const armMesh = bakePartsToSingleMesh(
        [
          { geo: hubGeo, colorHex: 0xffd23f, pos: [0, 0, 0] },
          { geo: rodGeo, colorHex: 0xf7f9fc, pos: [0, -p.length * 0.5, 0], scale: [1, p.length, 1] },
          { geo: bobGeo, colorHex: bobHex, pos: [0, -p.length, 0] },
          { geo: beltGeo, colorHex: 0xf7f9fc, pos: [0, -p.length, 0] },
        ],
        hazardMat,
        true,
        true
      );
      bobGeo.dispose();
      beltGeo.dispose();

      armMesh.position.set(px, py, pz);
      hazardGroup.add(armMesh);
      this.pendulumArms.push(armMesh);
      this._disposableGeos.push(armMesh.geometry);
    }

    // 3. Spring-Loaded Wall Pushers (housings flush inward from wallX; telescoping chrome rods)
    const unitPistonRodSrc = new THREE.CylinderGeometry(0.135, 0.135, 1.0, 8);
    unitPistonRodSrc.rotateZ(Math.PI * 0.5);
    const sharedRodTemplate = bakePartsToSingleMesh(
      [{ geo: unitPistonRodSrc, colorHex: 0xd9e4f5, pos: [0, 0, 0] }],
      hazardMat,
      true,
      true
    );
    unitPistonRodSrc.dispose();
    if (sharedRodTemplate?.geometry) {
      this._disposableGeos.push(sharedRodTemplate.geometry);
    }

    for (let i = 0; i < WALL_PUSHERS.length; i += 1) {
      const wp = WALL_PUSHERS[i];
      const lp = this.livePistons[i];
      const [hw, hh, hd] = wp.headSize;
      const headHex = i % 2 === 0 ? 0xff5c7a : 0x2ed4bf;
      const housingDepth = lp.housingDepth;

      // Static housing mounted strictly inward from side curb / deck edge (never clips through wall)
      staticFrameParts.push({
        geo: unitBoxGeo,
        colorHex: 0x273352,
        pos: [wp.wallX - wp.side * (housingDepth * 0.5), wp.yBase + hh * 0.5, wp.z],
        scale: [housingDepth, hh + 0.14, hd + 0.18],
      });
      staticFrameParts.push({
        geo: unitBoxGeo,
        colorHex: 0xffd23f,
        pos: [wp.wallX - wp.side * (housingDepth + 0.04), wp.yBase + hh * 0.5, wp.z],
        scale: [0.08, hh + 0.04, hd + 0.10],
      });

      const pistonMesh = bakePartsToSingleMesh(
        [
          { geo: unitBoxGeo, colorHex: headHex, pos: [0, hh * 0.5, 0], scale: [hw, hh, hd] },
          { geo: unitBoxGeo, colorHex: 0xf7f9fc, pos: [0, hh * 0.5, 0], scale: [hw * 0.42, hh - 0.12, hd + 0.06] },
          { geo: unitBoxGeo, colorHex: 0xffd23f, pos: [0, hh + 0.04, 0], scale: [hw + 0.06, 0.10, hd + 0.06] },
        ],
        hazardMat,
        true,
        true
      );
      pistonMesh.position.set(lp.x, wp.yBase, wp.z);
      hazardGroup.add(pistonMesh);
      this.pistonMeshes.push(pistonMesh);
      this._disposableGeos.push(pistonMesh.geometry);

      let rodMesh = null;
      if (sharedRodTemplate?.geometry) {
        rodMesh = new THREE.Mesh(sharedRodTemplate.geometry, hazardMat);
        rodMesh.castShadow = true;
        rodMesh.receiveShadow = true;
        rodMesh.position.set(wp.wallX - wp.side * (housingDepth + 0.06), wp.yBase + hh * 0.5, wp.z);
        rodMesh.scale.set(0.02, 1, 1);
        rodMesh.visible = false;
        hazardGroup.add(rodMesh);
      }
      this.pistonRodMeshes.push(rodMesh);
    }

    // 4. Oncoming Rolling Candy Logs on Victory Ramp
    for (let i = 0; i < ROLLING_LOGS.length; i += 1) {
      const rl = ROLLING_LOGS[i];
      const logSpan = rl.halfW * 2;
      const mainHex = i % 2 === 0 ? 0xff5c7a : 0x9b6dff;
      const ringRadius = rl.radius * 1.03;
      const logGeo = new THREE.CylinderGeometry(rl.radius, rl.radius, logSpan, 14);
      logGeo.rotateZ(Math.PI * 0.5);
      const stripeRingGeo = new THREE.CylinderGeometry(ringRadius, ringRadius, 0.42, 14);
      stripeRingGeo.rotateZ(Math.PI * 0.5);
      const endCapGeo = new THREE.CylinderGeometry(rl.radius * 1.06, rl.radius * 1.06, 0.24, 14);
      endCapGeo.rotateZ(Math.PI * 0.5);

      const parts = [{ geo: logGeo, colorHex: mainHex, pos: [0, 0, 0] }];
      for (const sx of [-3.2, -1.6, 0, 1.6, 3.2]) {
        parts.push({ geo: stripeRingGeo, colorHex: 0xf7f9fc, pos: [sx, 0, 0] });
      }
      parts.push({ geo: endCapGeo, colorHex: 0xffd23f, pos: [-rl.halfW, 0, 0] });
      parts.push({ geo: endCapGeo, colorHex: 0xffd23f, pos: [rl.halfW, 0, 0] });

      const logMesh = bakePartsToSingleMesh(parts, hazardMat, true, true);
      logGeo.dispose();
      stripeRingGeo.dispose();
      endCapGeo.dispose();

      logMesh.position.set(0, rl.yStart + rl.radius, rl.zStart);
      logMesh.visible = false;
      hazardGroup.add(logMesh);
      this.logMeshes.push(logMesh);
      this._disposableGeos.push(logMesh.geometry);
    }

    // 5. Glossy Pinball Extra Bumpers (base pads in StaticHazardFrames; bouncy drum baked to 1 mesh)
    for (let i = 0; i < EXTRA_BUMPERS.length; i += 1) {
      const eb = EXTRA_BUMPERS[i];
      const drumHex = i % 2 === 0 ? 0xff5c7a : 0xff8a3d;

      staticFrameParts.push({
        geo: bumperCylGeo,
        colorHex: 0x273352,
        pos: [eb.x, eb.y + 0.05, eb.z],
        scale: [eb.r * 1.08, 0.10, eb.r * 1.08],
      });

      const bumperMesh = bakePartsToSingleMesh(
        [
          { geo: bumperCylGeo, colorHex: drumHex, pos: [0, eb.height * 0.45 + 0.06, 0], scale: [eb.r * 0.88, eb.height * 0.78, eb.r * 0.88] },
          { geo: bumperCylGeo, colorHex: 0xf7f9fc, pos: [0, eb.height * 0.50, 0], scale: [eb.r * 1.02, 0.24, eb.r * 1.02] },
          { geo: bumperCylGeo, colorHex: 0xffd23f, pos: [0, eb.height * 0.86, 0], scale: [eb.r * 0.96, 0.16, eb.r * 0.96] },
        ],
        hazardMat,
        true,
        true
      );
      bumperMesh.position.set(eb.x, eb.y, eb.z);
      hazardGroup.add(bumperMesh);
      this.extraBumperMeshes.push(bumperMesh);
      this._disposableGeos.push(bumperMesh.geometry);
    }

    // Merge all static hazard frames (tracks, gantries, piston housings, bumper pads) into 1 draw call
    const framesMesh = bakePartsToSingleMesh(staticFrameParts, hazardMat, true, true);
    if (framesMesh) {
      framesMesh.name = 'StaticHazardFrames';
      framesMesh.matrixAutoUpdate = false;
      framesMesh.updateMatrix();
      hazardGroup.add(framesMesh);
      this._disposableGeos.push(framesMesh.geometry);
      cameraSolidMeshes.push(framesMesh);
    }

    unitBoxGeo.dispose();
    postGeo.dispose();
    rodGeo.dispose();
    hubGeo.dispose();
    bumperCylGeo.dispose();

    this.root.add(hazardGroup);
    this.drawCallsCount +=
      (framesMesh ? 1 : 0) +
      this.sliderMeshes.length +
      this.pendulumArms.length +
      this.pistonMeshes.length +
      this.pistonRodMeshes.length +
      this.logMeshes.length +
      this.extraBumperMeshes.length;
  }

  /**
   * Indexes solid static course & hazard frame triangles into a fast 2D XZ spatial grid
   * so camera collision raycasts run in constant time with zero allocations.
   */
  buildCameraGridFromMeshes(meshes) {
    const gMinX = this._camGridMinX;
    const gMaxX = this._camGridMaxX;
    const gMinZ = this._camGridMinZ;
    const gMaxZ = this._camGridMaxZ;
    const cellSize = this._camCellSize;
    const dimX = Math.ceil((gMaxX - gMinX) / cellSize);
    const dimZ = Math.ceil((gMaxZ - gMinZ) / cellSize);
    this._camGridDimX = dimX;
    this._camGridDimZ = dimZ;
    const grid = Array.from({ length: dimX * dimZ }, () => []);

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const nTmp = new THREE.Vector3();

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

    for (let m = 0; m < meshes.length; m += 1) {
      const obj = meshes[m];
      if (!obj || !obj.isMesh || !obj.geometry) continue;
      obj.updateMatrixWorld(true);
      const pos = obj.geometry.attributes.position;
      if (!pos) continue;
      const idx = obj.geometry.index;
      const mat = obj.matrixWorld;
      const triCount = idx ? idx.count / 3 : pos.count / 3;

      for (let i = 0; i < triCount; i += 1) {
        const i0 = idx ? idx.getX(i * 3) : i * 3;
        const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
        const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

        vA.fromBufferAttribute(pos, i0).applyMatrix4(mat);
        vB.fromBufferAttribute(pos, i1).applyMatrix4(mat);
        vC.fromBufferAttribute(pos, i2).applyMatrix4(mat);

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        nTmp.crossVectors(e1, e2);
        const lenSq = nTmp.lengthSq();
        if (lenSq < 1e-8) continue;
        nTmp.divideScalar(Math.sqrt(lenSq));

        const tMinX = Math.min(vA.x, vB.x, vC.x);
        const tMaxX = Math.max(vA.x, vB.x, vC.x);
        const tMinY = Math.min(vA.y, vB.y, vC.y);
        const tMaxY = Math.max(vA.y, vB.y, vC.y);
        const tMinZ = Math.min(vA.z, vB.z, vC.z);
        const tMaxZ = Math.max(vA.z, vB.z, vC.z);

        if (tMaxX < gMinX || tMinX > gMaxX || tMaxZ < gMinZ || tMinZ > gMaxZ) continue;

        const ti = ax.length;
        ax.push(vA.x); ay.push(vA.y); az.push(vA.z);
        bx.push(vB.x); by.push(vB.y); bz.push(vB.z);
        cx.push(vC.x); cy.push(vC.y); cz.push(vC.z);
        e1x.push(e1.x); e1y.push(e1.y); e1z.push(e1.z);
        e2x.push(e2.x); e2y.push(e2.y); e2z.push(e2.z);
        nx.push(nTmp.x); ny.push(nTmp.y); nz.push(nTmp.z);
        minXs.push(tMinX); maxXs.push(tMaxX);
        minYs.push(tMinY); maxYs.push(tMaxY);
        minZs.push(tMinZ); maxZs.push(tMaxZ);

        const gx0 = Math.max(0, Math.min(dimX - 1, Math.floor((tMinX - gMinX) / cellSize)));
        const gx1 = Math.max(0, Math.min(dimX - 1, Math.floor((tMaxX - gMinX) / cellSize)));
        const gz0 = Math.max(0, Math.min(dimZ - 1, Math.floor((tMinZ - gMinZ) / cellSize)));
        const gz1 = Math.max(0, Math.min(dimZ - 1, Math.floor((tMaxZ - gMinZ) / cellSize)));

        for (let gz = gz0; gz <= gz1; gz += 1) {
          const row = gz * dimX;
          for (let gx = gx0; gx <= gx1; gx += 1) {
            grid[row + gx].push(ti);
          }
        }
      }
    }

    this._camGrid = grid;
    this._camTriCount = ax.length;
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
    this._triStamp = new Int32Array(this._camTriCount);
    this._stampId = 0;
  }

  _collectCamCandidates(minX, maxX, minZ, maxZ) {
    this._camCandBuf.length = 0;
    if (!this._triStamp || this._camTriCount === 0) return this._camCandBuf;

    this._stampId += 1;
    if (this._stampId >= 0x7fffffff) {
      this._triStamp.fill(0);
      this._stampId = 1;
    }
    const stamp = this._stampId;
    const dimX = this._camGridDimX;
    const dimZ = this._camGridDimZ;
    const gMinX = this._camGridMinX;
    const gMinZ = this._camGridMinZ;
    const cellSz = this._camCellSize;

    const gx0 = Math.max(0, Math.min(dimX - 1, Math.floor((minX - gMinX) / cellSz)));
    const gx1 = Math.max(0, Math.min(dimX - 1, Math.floor((maxX - gMinX) / cellSz)));
    const gz0 = Math.max(0, Math.min(dimZ - 1, Math.floor((minZ - gMinZ) / cellSz)));
    const gz1 = Math.max(0, Math.min(dimZ - 1, Math.floor((maxZ - gMinZ) / cellSz)));

    for (let gz = gz0; gz <= gz1; gz += 1) {
      const row = gz * dimX;
      for (let gx = gx0; gx <= gx1; gx += 1) {
        const cell = this._camGrid[row + gx];
        for (let i = 0; i < cell.length; i += 1) {
          const ti = cell[i];
          if (this._triStamp[ti] === stamp) continue;
          this._triStamp[ti] = stamp;
          this._camCandBuf.push(ti);
        }
      }
    }
    return this._camCandBuf;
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

  /**
   * Amanatides & Woo 2D DDA Möller-Trumbore raycast + dynamic slider/piston slab checks.
   * Writes result into outHit with zero heap allocations when provided.
   */
  raycastCamera(origin, dir, maxDist = 20, outHit = null) {
    const ox = origin.x;
    const oy = origin.y;
    const oz = origin.z;
    const dx = dir.x;
    const dy = dir.y;
    const dz = dir.z;

    let bestT = maxDist;
    let bestTri = -1;

    if (this._triStamp && this._camTriCount > 0) {
      const gMinX = this._camGridMinX;
      const gMaxX = this._camGridMaxX;
      const gMinZ = this._camGridMinZ;
      const gMaxZ = this._camGridMaxZ;
      const cellSz = this._camCellSize;
      const dimX = this._camGridDimX;
      const dimZ = this._camGridDimZ;

      let tStart = 0.002;
      let tEnd = maxDist;

      let skipGrid = false;
      if (Math.abs(dx) < 1e-8) {
        if (ox < gMinX || ox >= gMaxX) skipGrid = true;
      } else {
        const invX = 1.0 / dx;
        const t0 = (gMinX - ox) * invX;
        const t1 = (gMaxX - ox) * invX;
        tStart = Math.max(tStart, Math.min(t0, t1));
        tEnd = Math.min(tEnd, Math.max(t0, t1));
      }

      if (Math.abs(dz) < 1e-8) {
        if (oz < gMinZ || oz >= gMaxZ) skipGrid = true;
      } else {
        const invZ = 1.0 / dz;
        const t0 = (gMinZ - oz) * invZ;
        const t1 = (gMaxZ - oz) * invZ;
        tStart = Math.max(tStart, Math.min(t0, t1));
        tEnd = Math.min(tEnd, Math.max(t0, t1));
      }

      if (!skipGrid && tStart <= tEnd && tEnd > 0.002) {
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

        let gx = Math.max(0, Math.min(dimX - 1, Math.floor((sx - gMinX) / cellSz)));
        let gz = Math.max(0, Math.min(dimZ - 1, Math.floor((sz - gMinZ) / cellSz)));

        const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
        const stepZ = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0;

        let tMaxX = Infinity;
        let tDeltaX = Infinity;
        if (stepX !== 0) {
          const nextX = gMinX + (gx + (stepX > 0 ? 1 : 0)) * cellSz;
          tMaxX = (nextX - ox) / dx;
          tDeltaX = cellSz / Math.abs(dx);
        }

        let tMaxZ = Infinity;
        let tDeltaZ = Infinity;
        if (stepZ !== 0) {
          const nextZ = gMinZ + (gz + (stepZ > 0 ? 1 : 0)) * cellSz;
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

        let iter = 0;
        const maxIters = dimX + dimZ + 8;
        let cellT0 = tStart;

        while (gx >= 0 && gx < dimX && gz >= 0 && gz < dimZ && iter < maxIters) {
          iter += 1;
          const tNext = tMaxX < tMaxZ ? tMaxX : tMaxZ;
          const cellT1 = Math.min(tEnd, tNext);
          const ya = oy + dy * cellT0;
          const yb = oy + dy * cellT1;
          const segMinY = (ya < yb ? ya : yb) - 0.15;
          const segMaxY = (ya > yb ? ya : yb) + 0.15;

          const cell = this._camGrid[gz * dimX + gx];
          for (let i = 0; i < cell.length; i += 1) {
            const ti = cell[i];
            if (triStamp[ti] === stamp) continue;

            if (triMaxY[ti] < segMinY || triMinY[ti] > segMaxY) continue;
            triStamp[ti] = stamp;

            const e1x = triE1x[ti], e1y = triE1y[ti], e1z = triE1z[ti];
            const e2x = triE2x[ti], e2y = triE2y[ti], e2z = triE2z[ti];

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
      }
    }

    // Also test active moving sliders & pistons as axis-aligned slabs so camera never clips inside pushers
    let hitDynNx = 0;
    let hitDynNy = 0;
    let hitDynNz = 0;
    let hitDyn = false;

    const testDynamicBox = (bx0, bx1, by0, by1, bz0, bz1) => {
      let tmin = 0.002;
      let tmax = bestT;
      let nX = 0, nY = 0, nZ = 0;

      if (Math.abs(dx) < 1e-8) {
        if (ox < bx0 || ox > bx1) return;
      } else {
        const inv = 1 / dx;
        let t1 = (bx0 - ox) * inv;
        let t2 = (bx1 - ox) * inv;
        let sgn = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sgn = 1; }
        if (t1 > tmin) { tmin = t1; nX = sgn; nY = 0; nZ = 0; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return;
      }

      if (Math.abs(dy) < 1e-8) {
        if (oy < by0 || oy > by1) return;
      } else {
        const inv = 1 / dy;
        let t1 = (by0 - oy) * inv;
        let t2 = (by1 - oy) * inv;
        let sgn = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sgn = 1; }
        if (t1 > tmin) { tmin = t1; nX = 0; nY = sgn; nZ = 0; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return;
      }

      if (Math.abs(dz) < 1e-8) {
        if (oz < bz0 || oz > bz1) return;
      } else {
        const inv = 1 / dz;
        let t1 = (bz0 - oz) * inv;
        let t2 = (bz1 - oz) * inv;
        let sgn = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sgn = 1; }
        if (t1 > tmin) { tmin = t1; nX = 0; nY = 0; nZ = sgn; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return;
      }

      if (tmin > 0.002 && tmin < bestT) {
        bestT = tmin;
        hitDyn = true;
        hitDynNx = nX;
        hitDynNy = nY;
        hitDynNz = nZ;
      }
    };

    for (let i = 0; i < this.liveSliders.length; i += 1) {
      const sl = this.liveSliders[i];
      testDynamicBox(sl.x - sl.halfW, sl.x + sl.halfW, sl.y, sl.y + sl.height, sl.z - sl.halfD, sl.z + sl.halfD);
    }
    for (let i = 0; i < this.livePistons.length; i += 1) {
      const wp = this.livePistons[i];
      testDynamicBox(wp.x - wp.halfW, wp.x + wp.halfW, wp.yBase, wp.yBase + wp.height, wp.z - wp.halfD, wp.z + wp.halfD);
    }

    if (bestTri === -1 && !hitDyn) return null;

    let nx = hitDyn ? hitDynNx : this._triNx[bestTri];
    let ny = hitDyn ? hitDynNy : this._triNy[bestTri];
    let nz = hitDyn ? hitDynNz : this._triNz[bestTri];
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
   * Resolves 3P camera boom clearance via Arena's anti-thin-wall 9-ray frustum bundle
   * plus inward-only sphere clearance verification (zero allocations).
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
        const latHit = this.raycastCamera(pivot, offDir, offLen + 0.06, hit);
        const safeLen = latHit ? Math.max(0, latHit.distance - 0.06) : offLen;
        orig.addScaledVector(offDir, safeLen);
      }

      const maxRayDist = i === 0 ? probeDist : Math.min(probeDist, Math.max(hardDist + 0.22, smoothDist + 0.26));
      const res = this.raycastCamera(orig, backDir, maxRayDist, hit);
      if (res) {
        const hardPad = i === 0 ? 0.22 : 0.18;
        const hSafe = Math.max(0.18, res.distance - hardPad);
        const sSafe = Math.max(0.20, res.distance - 0.26);
        if (hSafe < hardDist) hardDist = hSafe;
        if (sSafe < smoothDist) smoothDist = sSafe;
      }
    }

    // Inward-only sphere clearance check at candidate boom end to block corner/underside pokes
    if (this._triAx && this._camTriCount > 0) {
      const testPos = this._camTestPos;
      const closest = this._closest;
      const sphereR = 0.18;
      const rSq = sphereR * sphereR;
      const triAx = this._triAx, triAy = this._triAy, triAz = this._triAz;
      const triBx = this._triBx, triBy = this._triBy, triBz = this._triBz;
      const triCx = this._triCx, triCy = this._triCy, triCz = this._triCz;
      const triMinX = this._triMinX, triMaxX = this._triMaxX;
      const triMinY = this._triMinY, triMaxY = this._triMaxY;
      const triMinZ = this._triMinZ, triMaxZ = this._triMaxZ;

      for (let pass = 0; pass < 2; pass += 1) {
        testPos.copy(pivot).addScaledVector(backDir, hardDist);
        const candidates = this._collectCamCandidates(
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
        const nextDist = Math.max(0.18, hardDist - pen);
        if (nextDist >= hardDist - 1e-4) break;
        hardDist = nextDist;
        if (hardDist < smoothDist) smoothDist = hardDist;
      }
    }

    out.hardDist = hardDist;
    out.smoothDist = smoothDist;
    return out;
  }

  triggerBumperPop(bumperId) {
    const eb = this.liveExtraBumpers[bumperId];
    if (eb) eb.popTimer = 0.28;
  }

  /**
   * Pure deterministic hazard math update called before physics substeps (zero Three.js work).
   */
  syncHazardsForTime(raceTime) {
    // 1. Rotating Sweepers
    for (let i = 0; i < this.liveSweepers.length; i += 1) {
      const sw = this.liveSweepers[i];
      const surge = sw.surgeAmp;
      const sf = sw.surgeFreq;
      sw.angle = sw.dir * (sw.baseSpeed * raceTime + (surge / sf) * (1 - Math.cos(sf * raceTime)));
      sw.omega = sw.dir * (sw.baseSpeed + surge * Math.sin(sf * raceTime));
    }

    // 2. Sliding Candy Bumpers
    for (let i = 0; i < this.liveSliders.length; i += 1) {
      const sl = this.liveSliders[i];
      const theta = raceTime * sl.freq + sl.phase;
      sl.x = sl.xCenter + Math.sin(theta) * sl.xAmp;
      sl.vx = Math.cos(theta) * sl.xAmp * sl.freq;
    }

    // 3. Overhead Swinging Pendulums
    for (let i = 0; i < this.livePendulums.length; i += 1) {
      const p = this.livePendulums[i];
      const w = p.freq;
      const theta = Math.sin(raceTime * w + p.phase) * p.maxAngle;
      const dTheta = Math.cos(raceTime * w + p.phase) * p.maxAngle * w;
      p.angle = theta;
      p.bobX = p.px + Math.sin(theta) * p.length;
      p.bobY = p.py - Math.cos(theta) * p.length;
      p.bobZ = p.pz;
      p.bobVx = Math.cos(theta) * p.length * dTheta;
      p.bobVy = Math.sin(theta) * p.length * dTheta;
    }

    // 4. Spring-Loaded Wall Pushers (asymmetric fast-punch / smooth-retract curve)
    for (let i = 0; i < this.livePistons.length; i += 1) {
      const wp = this.livePistons[i];
      const rate = wp.freq / (Math.PI * 2);
      let u = (raceTime * rate + wp.phase / (Math.PI * 2)) % 1;
      if (u < 0) u += 1;

      let ext = 0;
      let dExtDt = 0;
      if (u >= 0.42 && u < 0.56) {
        const s = (u - 0.42) / 0.14;
        ext = 1 - (1 - s) * (1 - s);
        dExtDt = ((2 * (1 - s)) / 0.14) * rate;
      } else if (u >= 0.56 && u < 0.68) {
        ext = 1.0;
        dExtDt = 0;
      } else if (u >= 0.68) {
        const s = (u - 0.68) / 0.32;
        ext = 0.5 * (1 + Math.cos(Math.PI * s));
        dExtDt = -0.5 * Math.PI * Math.sin(Math.PI * s) * (rate / 0.32);
      }
      wp.ext = ext;
      wp.x = wp.wallX - wp.side * (wp.retractOffset + ext * wp.stroke);
      wp.vx = -wp.side * dExtDt * wp.stroke;
    }

    // 5. Rolling Candy Logs on Victory Ramp
    for (let i = 0; i < this.liveLogs.length; i += 1) {
      const rl = this.liveLogs[i];
      const cycleDist = 3.8;
      const cycleRate = rl.speed / cycleDist;
      const activeRatio = 0.76;
      let u = (raceTime * cycleRate + rl.phase) % 1;
      if (u < 0) u += 1;

      if (raceTime > 0.1 && u < activeRatio) {
        const s = u / activeRatio;
        rl.active = true;
        rl.z = rl.zStart + (rl.zEnd - rl.zStart) * s;
        rl.y = rl.yStart + (rl.yEnd - rl.yStart) * s + rl.radius;
        rl.vz = ((rl.zEnd - rl.zStart) / activeRatio) * cycleRate;
        rl.rollAngle = (rl.z - rl.zStart) / rl.radius;
        rl.scale = s < 0.08 ? s / 0.08 : s > 0.90 ? (1 - s) / 0.10 : 1.0;
      } else {
        rl.active = false;
        rl.z = rl.zStart;
        rl.y = rl.yStart + rl.radius;
        rl.vz = 0;
        rl.scale = 0;
      }
    }
  }

  markCheckpointActivated(cpIdx) {
    if (this.activatedCheckpoints.has(cpIdx)) return;
    this.activatedCheckpoints.add(cpIdx);
    const mat = this.checkpointMats[cpIdx];
    if (mat) {
      mat.color.setHex(0x2ee880);
      if (mat.emissive) {
        mat.emissive.setHex(0x2ee880);
        mat.emissiveIntensity = 1.9;
      }
    }
  }

  resetCheckpoints() {
    this.activatedCheckpoints.clear();
    for (const cp of OBSTACLE_CHECKPOINTS) {
      if (!cp.archName) continue;
      const mat = this.checkpointMats[cp.index];
      if (mat) {
        mat.color.setHex(0x48e5ff);
        if (mat.emissive) {
          mat.emissive.setHex(0x48e5ff);
          mat.emissiveIntensity = 1.25;
        }
      }
    }
  }

  _updateStartLights(countdownRemaining) {
    const stage = countdownRemaining > 2.0 ? 0 : countdownRemaining > 0.25 ? 1 : 2;
    if (stage === this._lastLightStage) return;
    this._lastLightStage = stage;

    const setLight = (mat, lit, hex) => {
      if (!mat) return;
      if (lit) {
        mat.color.setHex(hex);
        if (mat.emissive) {
          mat.emissive.setHex(hex);
          mat.emissiveIntensity = 2.6;
        }
      } else {
        mat.color.setHex(0x3a4052);
        if (mat.emissive) {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0.0;
        }
      }
    };

    if (stage === 0) {
      setLight(this.startLights.red, true, 0xff3b4e);
      setLight(this.startLights.yellow, false, 0xffd43b);
      setLight(this.startLights.green, false, 0x2ee880);
    } else if (stage === 1) {
      setLight(this.startLights.red, true, 0xff3b4e);
      setLight(this.startLights.yellow, true, 0xffd43b);
      setLight(this.startLights.green, false, 0x2ee880);
    } else {
      setLight(this.startLights.red, false, 0xff3b4e);
      setLight(this.startLights.yellow, false, 0xffd43b);
      setLight(this.startLights.green, true, 0x2ee880);
    }
  }

  update(raceTime, dt, focusPos, cameraPos, phase, countdownRemaining = 0, gateOpenProgress = 1) {
    this.syncHazardsForTime(raceTime);

    // 1. Start Lights & Gate Bar
    this._updateStartLights(phase === 'countdown' ? countdownRemaining : 0);
    if (this.gateBar) {
      const g = Math.max(0, Math.min(1, gateOpenProgress));
      const ease = g * g * (3 - 2 * g);
      this.gateBar.position.y = this.gateRestPos.y + ease * 3.15;
      this.gateBar.rotation.x = -ease * 0.22;
    }

    // 2. Apply Sweepers visuals
    for (let i = 0; i < this.liveSweepers.length; i += 1) {
      const mesh = this.sweeperMeshes[i];
      if (mesh) mesh.rotation.y = this.liveSweepers[i].angle;
    }

    // 3. Apply Sliding Candy Bumpers visuals
    for (let i = 0; i < this.liveSliders.length; i += 1) {
      const mesh = this.sliderMeshes[i];
      if (mesh) mesh.position.x = this.liveSliders[i].x;
    }

    // 4. Apply Pendulums visuals
    for (let i = 0; i < this.livePendulums.length; i += 1) {
      const arm = this.pendulumArms[i];
      if (arm) arm.rotation.z = this.livePendulums[i].angle;
    }

    // 5. Apply Wall Pushers visuals (head + telescoping rod tucked cleanly into housing)
    for (let i = 0; i < this.livePistons.length; i += 1) {
      const wp = this.livePistons[i];
      const mesh = this.pistonMeshes[i];
      if (mesh) mesh.position.x = wp.x;
      const rodMesh = this.pistonRodMeshes[i];
      if (rodMesh) {
        const rodLen = Math.max(0.02, wp.ext * wp.stroke + 0.04);
        const anchorX = wp.wallX - wp.side * (wp.housingDepth + 0.06);
        rodMesh.position.x = anchorX - wp.side * (rodLen * 0.5);
        rodMesh.scale.x = rodLen;
        rodMesh.visible = wp.ext > 0.005;
      }
    }

    // 6. Apply Rolling Candy Logs visuals
    for (let i = 0; i < this.liveLogs.length; i += 1) {
      const rl = this.liveLogs[i];
      const mesh = this.logMeshes[i];
      if (!mesh) continue;
      mesh.visible = rl.active && rl.scale > 0.02;
      if (mesh.visible) {
        mesh.position.set(0, rl.y, rl.z);
        mesh.rotation.x = rl.rollAngle;
        mesh.scale.set(1, rl.scale, rl.scale);
      }
    }

    // 7. Extra Bumpers squash-pop feedback
    for (let i = 0; i < this.liveExtraBumpers.length; i += 1) {
      const eb = this.liveExtraBumpers[i];
      const mesh = this.extraBumperMeshes[i];
      if (!mesh) continue;
      if (eb.popTimer > 0) {
        eb.popTimer = Math.max(0, eb.popTimer - dt);
        const s = eb.popTimer / 0.28;
        const pulse = 1 + Math.sin(s * Math.PI) * 0.22;
        mesh.scale.set(pulse, 1 - (pulse - 1) * 0.45, pulse);
      } else if (mesh.scale.x !== 1) {
        mesh.scale.set(1, 1, 1);
      }
    }

    // 8. Stepping Stones (bob + crumble state visuals; skip redundant intact mat writes)
    for (let i = 0; i < this.liveStones.length; i += 1) {
      const st = this.liveStones[i];
      st.prevY = st.y;
      const bob = Math.sin(raceTime * 2.2 + st.bobPhase) * st.bobAmp;
      let offsetY = bob;
      let shakeX = 0;
      let shakeZ = 0;
      let scale = 1.0;

      if (st.state === 'shaking') {
        const p = Math.min(1, st.stateTime / this.stoneShakeSec);
        const amp = 0.055 + p * 0.045;
        shakeX = Math.sin(raceTime * 48 + i) * amp;
        shakeZ = Math.cos(raceTime * 53 + i) * amp;
        offsetY -= p * 0.10;
        const mat = this.stoneTopMats[i];
        const baseCol = this.stoneBaseColors[i];
        if (mat && baseCol) {
          const pulse = 0.5 + 0.5 * Math.sin(raceTime * 24);
          mat.color.copy(baseCol).lerp(_WARN_COLOR, 0.35 + 0.45 * pulse);
          mat.emissive.setHex(0xff3b4e);
          mat.emissiveIntensity = 0.3 + 0.45 * pulse;
          this.stoneMatDirty[i] = true;
        }
      } else if (st.state === 'dropped') {
        const dp = Math.min(1, st.stateTime / 0.28);
        offsetY = -dp * 4.5;
        scale = Math.max(0.01, 1 - dp);
        const mat = this.stoneTopMats[i];
        if (mat && this.stoneMatDirty[i]) {
          mat.emissiveIntensity = 0;
        }
      } else if (this.stoneMatDirty[i]) {
        const mat = this.stoneTopMats[i];
        const baseCol = this.stoneBaseColors[i];
        if (mat && baseCol) {
          mat.color.copy(baseCol);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
        this.stoneMatDirty[i] = false;
      }

      st.y = st.baseY + offsetY;
      st.dropped = st.state === 'dropped';

      const grp = this.stoneGroups[i];
      if (grp) {
        grp.visible = scale > 0.03;
        grp.position.set(st.x + shakeX, st.y, st.z + shakeZ);
        grp.scale.setScalar(scale);
      }
    }

    // 9. Crown spin
    if (this.crownGroup) {
      this.crownGroup.rotation.y += dt * 0.85;
    }

    // 10. Keep sky dome & texel-snapped sun shadow frustum centered near active focus
    if (this.skyDome && cameraPos) {
      this.skyDome.position.copy(cameraPos);
    }
    if (this.sunLight && focusPos) {
      const fx = focusPos.x * 0.35;
      const fy = Math.max(0, focusPos.y);
      const fz = focusPos.z;
      const step = this._shadowSnapStep;
      const sx = step > 0 ? Math.round(fx / step) * step : fx;
      const sz = step > 0 ? Math.round(fz / step) * step : fz;
      if (sx !== this._lastSunSnapX || fy !== this._lastSunSnapY || sz !== this._lastSunSnapZ) {
        this._lastSunSnapX = sx;
        this._lastSunSnapY = fy;
        this._lastSunSnapZ = sz;
        this.sunLight.target.position.set(sx, fy, sz);
        this.sunLight.position.set(sx - 18.0, fy + 28.0, sz + 18.0);
        this.sunLight.target.updateMatrixWorld();
      }
    }
  }

  stepStones(dt, isHost) {
    // Advance stone crumble timers cleanly; host triggers transitions, clients follow host events + local visual decay
    for (let i = 0; i < this.liveStones.length; i += 1) {
      const st = this.liveStones[i];
      if (!st.crumbleCapable || st.state === 'intact') continue;
      st.stateTime += dt;
      if (st.state === 'shaking' && st.stateTime >= this.stoneShakeSec) {
        st.state = 'dropped';
        st.stateTime = 0;
        st.dropped = true;
      } else if (isHost && st.state === 'dropped' && st.stateTime >= STONE_DROP_SEC) {
        st.state = 'intact';
        st.stateTime = 0;
        st.dropped = false;
      } else if (!isHost && st.state === 'dropped' && st.stateTime >= STONE_DROP_SEC + 0.15) {
        // Fallback auto-restore on client if packet delayed
        st.state = 'intact';
        st.stateTime = 0;
        st.dropped = false;
      }
    }
  }

  triggerStoneCrumble(stoneId) {
    const st = this.liveStones[stoneId];
    if (!st || !st.crumbleCapable || st.state !== 'intact') return false;
    st.state = 'shaking';
    st.stateTime = 0;
    return true;
  }

  restoreStone(stoneId) {
    const st = this.liveStones[stoneId];
    if (!st) return;
    st.state = 'intact';
    st.stateTime = 0;
    st.dropped = false;
  }

  resetAllStones() {
    for (let i = 0; i < this.liveStones.length; i += 1) {
      const st = this.liveStones[i];
      st.state = 'intact';
      st.stateTime = 0;
      st.dropped = false;
      st.y = st.baseY;
      st.prevY = st.baseY;
    }
  }

  dispose() {
    this.disposed = true;
    const geos = new Set();
    const mats = new Set();
    if (this.root) {
      this.root.traverse((obj) => {
        if (obj.isMesh || obj.isLine) {
          if (obj.geometry) geos.add(obj.geometry);
          if (Array.isArray(obj.material)) {
            for (const m of obj.material) {
              if (m) mats.add(m);
            }
          } else if (obj.material) {
            mats.add(obj.material);
          }
        }
      });
    }
    for (let i = 0; i < this._disposableGeos.length; i += 1) {
      if (this._disposableGeos[i]) geos.add(this._disposableGeos[i]);
    }
    for (let i = 0; i < this._disposableMats.length; i += 1) {
      if (this._disposableMats[i]) mats.add(this._disposableMats[i]);
    }
    for (const g of geos) g.dispose?.();
    for (const m of mats) m.dispose?.();
    this._disposableGeos = [];
    this._disposableMats = [];

    if (this._envRT) {
      this._envRT.dispose();
      this._envRT = null;
      this.scene.environment = null;
    }
    if (this.sunLight?.shadow?.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    if (this.root) this.scene.remove(this.root);
    if (this.skyDome) this.scene.remove(this.skyDome);
    if (this.hemiLight) this.scene.remove(this.hemiLight);
    if (this.sunLight) this.scene.remove(this.sunLight, this.sunLight.target);
    if (this.bounceLight) this.scene.remove(this.bounceLight);

    this._camTriCount = 0;
    this._camGrid = [];
    this._camCandBuf = [];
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
    this._triStamp = null;
  }
}

const _WARN_COLOR = new THREE.Color(0xff3b4e);
