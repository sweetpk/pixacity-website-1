import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  OBSTACLE_CHECKPOINTS,
  PENDULUMS,
  SLIDING_BUMPERS,
  STEPPING_STONES,
  STONE_DROP_SEC,
  STONE_SHAKE_SEC,
  SWEEPERS,
} from './obstacleConfig.js';

let _cachedRushGlbBuffer = null;

function makeCandyMat(colorHex, roughness = 0.42, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness,
    metalness,
    flatShading: true,
  });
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
    this.sweeperMeshes = [null, null];
    this.stoneGroups = new Array(STEPPING_STONES.length).fill(null);
    this.stoneTopMats = new Array(STEPPING_STONES.length).fill(null);
    this.stoneBaseColors = new Array(STEPPING_STONES.length).fill(null);
    this.checkpointMats = {};
    this.activatedCheckpoints = new Set();
    this.crownGroup = null;

    // Procedural hazard visual assemblies
    this.sliderMeshes = [];
    this.pendulumArms = [];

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

    this._disposableGeos = [];
    this._disposableMats = [];
    this._shadowSnapStep = 0;
  }

  async load() {
    const loader = new GLTFLoader();
    if (!_cachedRushGlbBuffer) {
      const res = await fetch('./models/obstacle_rush_space.glb');
      if (!res.ok) throw new Error(`Failed to fetch obstacle rush GLB (${res.status})`);
      _cachedRushGlbBuffer = await res.arrayBuffer();
    }
    const gltf = await loader.parseAsync(_cachedRushGlbBuffer.slice(0), './models/');
    if (this.disposed) return;

    this._setupSkyAndLighting();
    this._setupEnvironmentIBL();
    this._buildOptimizedCourse(gltf.scene);
    this._buildProceduralHazards();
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
      const shadowRes = this.isMobile || this.quality === 'medium' ? 1024 : 2048;
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.camera.near = 2.0;
      this.sunLight.shadow.camera.far = 90.0;
      const sc = 26.0;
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

  _buildOptimizedCourse(rawScene) {
    rawScene.updateMatrixWorld(true);
    const root = new THREE.Group();
    root.name = 'ObstacleRushOptimizedRoot';
    this.root = root;

    // 1. Pre-create stone groups & crown group at exact world pivots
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

    for (let i = 0; i < allMeshes.length; i += 1) {
      const obj = allMeshes[i];
      const n = obj.name || '';

      // Live countdown lights
      if (n === 'StartArch_Light_Red' || n === 'StartArch_Light_Yellow' || n === 'StartArch_Light_Green') {
        root.attach(obj);
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.material = obj.material.clone();
        this._disposableMats.push(obj.material);
        if (n.endsWith('Red')) this.startLights.red = obj.material;
        else if (n.endsWith('Yellow')) this.startLights.yellow = obj.material;
        else this.startLights.green = obj.material;
        dynamicAttached.push(obj);
        continue;
      }

      // Stepping stones (top, rim, hull)
      if (n.startsWith('StepStone_')) {
        const num = parseInt(n.slice(10, 12), 10);
        const idx = num - 1;
        if (idx >= 0 && idx < this.stoneGroups.length) {
          this.stoneGroups[idx].attach(obj);
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (n.length === 12) {
            // Top stone cap: clone material on crumble-capable stones for warning glow
            if (STEPPING_STONES[idx].crumbleCapable) {
              obj.material = obj.material.clone();
              this._disposableMats.push(obj.material);
              this.stoneTopMats[idx] = obj.material;
              this.stoneBaseColors[idx] = obj.material.color.clone();
            }
          }
          dynamicAttached.push(obj);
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
    const skyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
    });
    this._disposableMats.push(candyMat, metalMat, inlayMat, skyMat);

    let drawCalls = dynamicAttached.length;
    const addMerged = (items, mat, castS, recvS, name) => {
      const m = mergeBucket(items, mat, castS, recvS);
      if (m) {
        m.name = name;
        this._disposableGeos.push(m.geometry);
        root.add(m);
        drawCalls += 1;
      }
    };

    addMerged(shadowCandyItems, candyMat, true, true, 'StaticCandyCourse');
    addMerged(shadowMetalItems, metalMat, true, true, 'StaticMetalAccents');
    addMerged(flatInlayItems, inlayMat, false, true, 'StaticFloorInlays');
    addMerged(skyDecorItems, skyMat, false, false, 'StaticSkyDecor');
    for (const [k, b] of emissiveBuckets.entries()) {
      addMerged(b.items, b.mat, false, false, `StaticGlow_${k}`);
    }

    this.scene.add(root);
    this.drawCallsCount = drawCalls;
  }

  _buildProceduralHazards() {
    const hazardGroup = new THREE.Group();
    hazardGroup.name = 'ProceduralCandyHazards';

    const matCoral = makeCandyMat(0xff5c7a, 0.38);
    const matYellow = makeCandyMat(0xffd23f, 0.38);
    const matWhite = makeCandyMat(0xf7f9fc, 0.42);
    const matMint = makeCandyMat(0x2ed4bf, 0.40);
    const matNavy = makeCandyMat(0x273352, 0.48);
    this._disposableMats.push(matCoral, matYellow, matWhite, matMint, matNavy);

    // 1. Sliding Candy Pushers
    for (let i = 0; i < SLIDING_BUMPERS.length; i += 1) {
      const sb = SLIDING_BUMPERS[i];
      const [w, h, d] = sb.size;

      // Flush track rail on deck
      const trackGeo = new THREE.BoxGeometry(sb.xAmp * 2 + w * 0.4, 0.03, 0.16);
      const trackMesh = new THREE.Mesh(trackGeo, matNavy);
      trackMesh.position.set(sb.xCenter, sb.yBase + 0.015, sb.z);
      trackMesh.receiveShadow = true;
      trackMesh.matrixAutoUpdate = false;
      trackMesh.updateMatrix();
      hazardGroup.add(trackMesh);
      this._disposableGeos.push(trackGeo);

      const grp = new THREE.Group();
      grp.position.set(sb.xCenter, sb.yBase, sb.z);

      const baseGeo = new THREE.BoxGeometry(w + 0.14, 0.18, d + 0.14);
      const baseMesh = new THREE.Mesh(baseGeo, matWhite);
      baseMesh.position.y = 0.09;
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;

      const bodyGeo = new THREE.BoxGeometry(w, h - 0.18, d);
      const bodyMesh = new THREE.Mesh(bodyGeo, i % 2 === 0 ? matCoral : matYellow);
      bodyMesh.position.y = 0.18 + (h - 0.18) * 0.5;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;

      const stripeGeo = new THREE.BoxGeometry(w * 0.46, h - 0.24, d + 0.06);
      const stripeMesh = new THREE.Mesh(stripeGeo, matWhite);
      stripeMesh.position.y = bodyMesh.position.y;
      stripeMesh.castShadow = true;

      const capGeo = new THREE.BoxGeometry(w + 0.08, 0.12, d + 0.08);
      const capMesh = new THREE.Mesh(capGeo, i % 2 === 0 ? matYellow : matCoral);
      capMesh.position.y = h + 0.02;
      capMesh.castShadow = true;

      grp.add(baseMesh, bodyMesh, stripeMesh, capMesh);
      hazardGroup.add(grp);
      this.sliderMeshes.push(grp);
      this._disposableGeos.push(baseGeo, bodyGeo, stripeGeo, capGeo);
    }

    // 2. Overhead Swinging Candy Pendulums
    const postGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.0, 8);
    const barGeo = new THREE.BoxGeometry(1.0, 0.34, 0.36);
    const rodGeo = new THREE.CylinderGeometry(0.065, 0.065, 1.0, 8);
    this._disposableGeos.push(postGeo, barGeo, rodGeo);

    for (let i = 0; i < PENDULUMS.length; i += 1) {
      const p = PENDULUMS[i];
      const [px, py, pz] = p.pivot;
      const frameH = py - p.deckY + 0.2;
      const halfSpan = p.frameWidth * 0.5;

      // Support gantry posts & crossbar
      for (const sgn of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, matMint);
        post.scale.set(1, frameH, 1);
        post.position.set(px + sgn * halfSpan, p.deckY + frameH * 0.5 - 0.15, pz);
        post.castShadow = true;
        post.matrixAutoUpdate = false;
        post.updateMatrix();
        hazardGroup.add(post);
      }
      const cross = new THREE.Mesh(barGeo, matWhite);
      cross.scale.set(p.frameWidth + 0.5, 1, 1);
      cross.position.set(px, py + 0.15, pz);
      cross.castShadow = true;
      cross.matrixAutoUpdate = false;
      cross.updateMatrix();
      hazardGroup.add(cross);

      // Pivoted pendulum arm + padded candy mace bob
      const armPivot = new THREE.Group();
      armPivot.position.set(px, py, pz);

      const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.50, 10);
      hubGeo.rotateX(Math.PI * 0.5);
      const hub = new THREE.Mesh(hubGeo, matYellow);
      armPivot.add(hub);

      const rod = new THREE.Mesh(rodGeo, matWhite);
      rod.scale.set(1, p.length, 1);
      rod.position.set(0, -p.length * 0.5, 0);
      rod.castShadow = true;
      armPivot.add(rod);

      const bobGeo = new THREE.IcosahedronGeometry(p.bobRadius, 1);
      const bob = new THREE.Mesh(bobGeo, i % 2 === 0 ? matCoral : matYellow);
      bob.position.set(0, -p.length, 0);
      bob.castShadow = true;
      bob.receiveShadow = true;

      const beltGeo = new THREE.CylinderGeometry(p.bobRadius * 1.04, p.bobRadius * 1.04, p.bobRadius * 0.42, 10);
      const belt = new THREE.Mesh(beltGeo, matWhite);
      belt.position.set(0, -p.length, 0);
      belt.castShadow = true;

      armPivot.add(bob, belt);
      hazardGroup.add(armPivot);
      this.pendulumArms.push(armPivot);
      this._disposableGeos.push(hubGeo, bobGeo, beltGeo);
    }

    this.root.add(hazardGroup);
    this.drawCallsCount += SLIDING_BUMPERS.length * 5 + PENDULUMS.length * 6;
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

    if (countdownRemaining > 2.0) {
      setLight(this.startLights.red, true, 0xff3b4e);
      setLight(this.startLights.yellow, false, 0xffd43b);
      setLight(this.startLights.green, false, 0x2ee880);
    } else if (countdownRemaining > 0.25) {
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
    // 1. Start Lights & Gate Bar
    this._updateStartLights(phase === 'countdown' ? countdownRemaining : 0);
    if (this.gateBar) {
      // Smoothly raise the striped starting barrier up between the Start Arch pillars at GO
      const g = Math.max(0, Math.min(1, gateOpenProgress));
      const ease = g * g * (3 - 2 * g);
      this.gateBar.position.y = this.gateRestPos.y + ease * 3.15;
      this.gateBar.rotation.x = -ease * 0.22;
    }

    // 2. Rotating Sweepers (phase-locked + surging angular speed)
    for (let i = 0; i < this.liveSweepers.length; i += 1) {
      const sw = this.liveSweepers[i];
      const surge = sw.surgeAmp;
      const sf = sw.surgeFreq;
      // Integral of (baseSpeed + surge * sin(sf * t)) from 0..raceTime
      sw.angle = sw.dir * (sw.baseSpeed * raceTime + (surge / sf) * (1 - Math.cos(sf * raceTime)));
      sw.omega = sw.dir * (sw.baseSpeed + surge * Math.sin(sf * raceTime));
      const mesh = this.sweeperMeshes[i];
      if (mesh) {
        mesh.rotation.y = sw.angle;
      }
    }

    // 3. Sliding Candy Bumpers (phase-locked to raceTime)
    for (let i = 0; i < this.liveSliders.length; i += 1) {
      const sl = this.liveSliders[i];
      const theta = raceTime * sl.freq + sl.phase;
      sl.x = sl.xCenter + Math.sin(theta) * sl.xAmp;
      sl.vx = Math.cos(theta) * sl.xAmp * sl.freq;
      const mesh = this.sliderMeshes[i];
      if (mesh) {
        mesh.position.x = sl.x;
      }
    }

    // 4. Overhead Swinging Pendulums (phase-locked to raceTime)
    for (let i = 0; i < this.livePendulums.length; i += 1) {
      const p = this.livePendulums[i];
      const w = p.freq;
      const theta = Math.sin(raceTime * w + p.phase) * p.maxAngle;
      const dTheta = Math.cos(raceTime * w + p.phase) * p.maxAngle * w;
      p.angle = theta;
      // Arm rotates around Z axis: local (0, -L, 0) -> (L*sin(theta), -L*cos(theta), 0)
      p.bobX = p.px + Math.sin(theta) * p.length;
      p.bobY = p.py - Math.cos(theta) * p.length;
      p.bobZ = p.pz;
      p.bobVx = Math.cos(theta) * p.length * dTheta;
      p.bobVy = Math.sin(theta) * p.length * dTheta;
      const arm = this.pendulumArms[i];
      if (arm) {
        arm.rotation.z = theta;
      }
    }

    // 5. Stepping Stones (bob + crumble state visuals)
    for (let i = 0; i < this.liveStones.length; i += 1) {
      const st = this.liveStones[i];
      st.prevY = st.y;
      const bob = Math.sin(raceTime * 2.2 + st.bobPhase) * st.bobAmp;
      let offsetY = bob;
      let shakeX = 0;
      let shakeZ = 0;
      let scale = 1.0;

      if (st.state === 'shaking') {
        const p = Math.min(1, st.stateTime / STONE_SHAKE_SEC);
        const amp = 0.055 + p * 0.045;
        shakeX = Math.sin(raceTime * 48 + i) * amp;
        shakeZ = Math.cos(raceTime * 53 + i) * amp;
        offsetY -= p * 0.10;
        const mat = this.stoneTopMats[i];
        const baseCol = this.stoneBaseColors[i];
        if (mat && baseCol) {
          const pulse = 0.5 + 0.5 * Math.sin(raceTime * 24);
          mat.color.copy(baseCol).lerp( _WARN_COLOR, 0.35 + 0.45 * pulse );
          mat.emissive.setHex(0xff3b4e);
          mat.emissiveIntensity = 0.3 + 0.45 * pulse;
        }
      } else if (st.state === 'dropped') {
        const dp = Math.min(1, st.stateTime / 0.28);
        offsetY = -dp * 4.5;
        scale = Math.max(0.01, 1 - dp);
        const mat = this.stoneTopMats[i];
        if (mat) {
          mat.emissiveIntensity = 0;
        }
      } else {
        const mat = this.stoneTopMats[i];
        const baseCol = this.stoneBaseColors[i];
        if (mat && baseCol) {
          mat.color.copy(baseCol);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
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

    // 6. Crown spin
    if (this.crownGroup) {
      this.crownGroup.rotation.y += dt * 0.85;
    }

    // 7. Keep sky dome & texel-snapped sun shadow frustum centered near active focus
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
      this.sunLight.target.position.set(sx, fy, sz);
      this.sunLight.position.set(sx - 18.0, fy + 28.0, sz + 18.0);
      this.sunLight.target.updateMatrixWorld();
    }
  }

  stepStones(dt, isHost) {
    // Advance stone crumble timers cleanly; host triggers transitions, clients follow host events + local visual decay
    for (let i = 0; i < this.liveStones.length; i += 1) {
      const st = this.liveStones[i];
      if (!st.crumbleCapable || st.state === 'intact') continue;
      st.stateTime += dt;
      if (st.state === 'shaking' && st.stateTime >= STONE_SHAKE_SEC) {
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
    for (let i = 0; i < this._disposableGeos.length; i += 1) {
      this._disposableGeos[i]?.dispose?.();
    }
    for (let i = 0; i < this._disposableMats.length; i += 1) {
      this._disposableMats[i]?.dispose?.();
    }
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
  }
}

const _WARN_COLOR = new THREE.Color(0xff3b4e);
