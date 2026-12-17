import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ARENA_PICKUP_PADS,
  ARENA_PLAYER_RADIUS,
  ARENA_SPAWN_POINTS,
  ARENA_WAYPOINTS,
  getArenaSurfaceHeight,
  resolveArenaCollisions,
} from './arenaConfig.js';

const SKIP_RAYCAST_PREFIXES = ['Sky', 'Cloud', 'Foliage', 'Canopy', 'Leaf', 'Leaves'];

function shouldSkipRaycastMesh(name) {
  if (!name) return false;
  if (
    name.includes('WindscreenGlass') ||
    name.includes('RearWindowGlass') ||
    name.startsWith('ChaiTapri_Jar_') ||
    name.includes('Bulb') ||
    name.includes('HeadlightGlow') ||
    name.includes('LanternGlow') ||
    name.includes('TailRed') ||
    name.includes('Banner') ||
    name.includes('Bunting')
  ) {
    return true;
  }
  for (let i = 0; i < SKIP_RAYCAST_PREFIXES.length; i += 1) {
    if (name.includes(SKIP_RAYCAST_PREFIXES[i])) return true;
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
  constructor(scene, quality = 'high', isMobile = false) {
    this.scene = scene;
    this.quality = quality;
    this.isMobile = Boolean(isMobile);
    this.disposed = false;

    this.root = null;
    this.skyDome = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.bounceLight = null;
    this.pointLights = [];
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
    this._healthIconInst = null;
    this._supplyIconInst = null;
    this._pickupDummy = new THREE.Object3D();
    this.scene.add(this._pickupGroup);

    // 2D spatial hash grid for fast DDA raycast & sphere collision ([-20, 20] in 2m cells)
    this.cellSize = 2.0;
    this.gridMin = -20.0;
    this.gridDim = 20;
    this.grid = Array.from({ length: this.gridDim * this.gridDim }, () => []);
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
    this._triMinY = null;
    this._triMaxY = null;
    this._triStamp = null;
    this._stampId = 0;
    this._candBuf = [];

    // Zero-allocation scratch buffers
    this._closest = new THREE.Vector3();
    this._sphereCenter = new THREE.Vector3();
    this._h = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._q = new THREE.Vector3();
    this._moveRes = { grounded: false };
    this._elapsed = 0;
  }

  async load() {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('./models/arena_shooter_space.glb');
    if (this.disposed) return;

    this._setupSkyAndLighting();
    this._buildMergedEnvironment(gltf.scene);
    this._buildPickups();
  }

  _setupSkyAndLighting() {
    // Warm sunlit Indian afternoon PBR atmosphere (no cel-shading)
    this.scene.background = new THREE.Color(0xffe7a3);
    this.scene.fog = new THREE.FogExp2(0xffe7a3, 0.0020);

    const skyGeo = new THREE.SphereGeometry(115, 16, 12);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(-0.48, 0.60, 0.48).normalize() },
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
          vec3 cBelow   = vec3(0.950, 0.800, 0.480);
          vec3 cHorizon = vec3(1.000, 0.920, 0.640);
          vec3 cLowSky  = vec3(1.000, 0.890, 0.660);
          vec3 cMidSky  = vec3(0.760, 0.880, 0.940);
          vec3 cZenith  = vec3(0.420, 0.720, 0.940);

          float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0001);

          vec3 col = mix(cBelow, cHorizon, smoothstep(-0.15, 0.02, h));
          col = mix(col, cLowSky, smoothstep(0.02, 0.14, h));
          col = mix(col, cMidSky, smoothstep(0.14, 0.34, h));
          col = mix(col, cZenith, smoothstep(0.34, 0.68, h));
          col += vec3(1.0, 0.90, 0.50) * pow(sunAmt, 5.0) * 0.24;
          col += vec3(1.0, 0.93, 0.60) * pow(sunAmt, 24.0) * 0.42;
          col += vec3(1.0, 0.97, 0.82) * smoothstep(0.995, 0.9992, sunAmt) * 0.75;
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

    this.hemiLight = new THREE.HemisphereLight(0xfff0c8, 0x8a5b58, 0.78);
    this.hemiLight.position.set(0, 14, 0);
    this.hemiLight.matrixAutoUpdate = false;
    this.hemiLight.updateMatrix();
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe07d, 2.55);
    this.sunLight.position.set(-16.0, 23.0, 15.0);
    this.sunLight.target.position.set(1.5, 0.0, -1.5);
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

    this.bounceLight = new THREE.DirectionalLight(0xffdf8c, 0.32);
    this.bounceLight.position.set(14.0, 10.0, -14.0);
    this.bounceLight.matrixAutoUpdate = false;
    this.bounceLight.updateMatrix();
    this.scene.add(this.bounceLight);

    // Practical warm courtyard lights only on desktop high quality (keeps mobile GPU fast)
    if (!this.isMobile && this.quality === 'high') {
      const defs = [
        [0.0, 4.1, 0.0, 0xffe19c, 8.5, 16, 1.45],
        [-15.65, 2.08, 6.55, 0xffd482, 5.2, 11, 1.55],
        [-14.0, 2.35, -14.0, 0xffe8b8, 7.2, 14, 1.45],
        [14.0, 2.35, 14.0, 0xffe8b8, 7.2, 14, 1.45],
        [15.2, 3.5, -8.1, 0xffe5ae, 6.0, 12, 1.5],
      ];
      for (const [x, y, z, color, intensity, distance, decay] of defs) {
        const p = new THREE.PointLight(color, intensity, distance, decay);
        p.position.set(x, y, z);
        p.matrixAutoUpdate = false;
        p.updateMatrix();
        this.scene.add(p);
        this.pointLights.push(p);
      }
    }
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

    // 1. Collect flat typed-array triangles for Amanatides-Woo DDA raycast & collision before merging
    this._collectTrianglesFromScene(rawScene);

    // 2. Super-merge static opaque, emissive & glass meshes into minimal PBR draw calls
    const buckets = new Map();
    const emissiveItems = [];
    const glassItems = [];
    const unmergeable = [];

    rawScene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const n = obj.name || '';
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) return;

      const isGlass =
        n.includes('WindscreenGlass') ||
        n.includes('RearWindowGlass') ||
        n.startsWith('ChaiTapri_Jar_');

      const emissiveSum = mat.emissive ? mat.emissive.r + mat.emissive.g + mat.emissive.b : 0;
      const isEmissive =
        n.includes('Bulb') ||
        n.includes('HeadlightGlow') ||
        n.includes('LanternGlow') ||
        n.includes('TailRed') ||
        ((mat.emissiveIntensity ?? 1) > 0.45 && emissiveSum > 0.35);

      if (isGlass) {
        if (!mat.map && !Array.isArray(obj.material)) {
          glassItems.push({ mesh: obj });
        } else {
          const glassMat = mat.clone();
          glassMat.transparent = true;
          glassMat.opacity = 0.24;
          glassMat.depthWrite = false;
          glassMat.roughness = 0.08;
          obj.material = glassMat;
          obj.castShadow = false;
          obj.receiveShadow = false;
          unmergeable.push(obj);
        }
        return;
      }

      if (isEmissive && !mat.map && !mat.emissiveMap && !Array.isArray(obj.material) && !mat.transparent) {
        const ei = Math.min(1.35, mat.emissiveIntensity ?? 1);
        const er = emissiveSum > 0.05 ? mat.emissive.r * ei + (mat.color?.r ?? 0) * 0.25 : mat.color?.r ?? 1;
        const eg = emissiveSum > 0.05 ? mat.emissive.g * ei + (mat.color?.g ?? 0) * 0.25 : mat.color?.g ?? 0.9;
        const eb = emissiveSum > 0.05 ? mat.emissive.b * ei + (mat.color?.b ?? 0) * 0.25 : mat.color?.b ?? 0.6;
        emissiveItems.push({
          mesh: obj,
          bakeColor: new THREE.Color(Math.min(1, er), Math.min(1, eg), Math.min(1, eb)),
        });
        return;
      }

      if (isEmissive || mat.map || mat.emissiveMap || Array.isArray(obj.material) || mat.transparent) {
        obj.castShadow = !isEmissive;
        obj.receiveShadow = !isEmissive;
        unmergeable.push(obj);
        return;
      }

      const roughBucket = Math.round((mat.roughness ?? 0.85) * 4) / 4;
      const metalBucket = Math.round((mat.metalness ?? 0.0) * 4) / 4;
      const castShadow = !n.startsWith('Ground_') && !n.includes('Floor');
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
      const bakeColor = mat.color ? mat.color.clone() : new THREE.Color(0xffffff);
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

    if (emissiveItems.length > 0) {
      const mergedEmissive = this._mergeStaticParts(emissiveItems, true);
      if (mergedEmissive) {
        const emMat = new THREE.MeshBasicMaterial({ vertexColors: true });
        const emMesh = new THREE.Mesh(mergedEmissive, emMat);
        emMesh.name = 'MergedEmissives';
        emMesh.castShadow = false;
        emMesh.receiveShadow = false;
        emMesh.matrixAutoUpdate = false;
        emMesh.updateMatrix();
        optimizedRoot.add(emMesh);
      } else {
        for (const { mesh } of emissiveItems) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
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
    this.scene.add(this.root);
  }

  _collectTrianglesFromScene(rawScene) {
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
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
    const minYs = [];
    const maxYs = [];

    rawScene.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      if (shouldSkipRaycastMesh(obj.name)) return;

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
        minYs.push(minY);
        maxYs.push(maxY);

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
    this._triMinY = new Float32Array(minYs);
    this._triMaxY = new Float32Array(maxYs);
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
    const hpBoxGeo = this._bakeColoredGeo(new THREE.BoxGeometry(0.38, 0.24, 0.28), 0xf8fafc);
    const crossHGeo = this._bakeColoredGeo(new THREE.BoxGeometry(0.22, 0.07, 0.30), 0x22c55e);
    const crossVGeo = this._bakeColoredGeo(new THREE.BoxGeometry(0.07, 0.22, 0.30), 0x22c55e);
    const healthIconGeo = mergeGeometries([hpBoxGeo, crossHGeo, crossVGeo], false);
    hpBoxGeo.dispose();
    crossHGeo.dispose();
    crossVGeo.dispose();

    const supBoxGeo = this._bakeColoredGeo(new THREE.BoxGeometry(0.36, 0.26, 0.32), 0x334155);
    const supBandGeo = this._bakeColoredGeo(new THREE.BoxGeometry(0.38, 0.07, 0.14), 0xfbbf24);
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
    this._supplyIconInst = new THREE.InstancedMesh(supplyIconGeo, supplyIconMat, Math.max(1, supplyCount));
    this._supplyIconInst.frustumCulled = false;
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
        pk.dirty = false;
        if (pk.kind === 'health') healthDirty = true;
        else supplyDirty = true;
      } else if (pk.dirty) {
        dummy.position.set(pk.position.x, -100, pk.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        pk.instMesh.setMatrixAt(pk.instIndex, dummy.matrix);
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

  /**
   * Moves character capsule smoothly across Chowk ramps, Chhat rooftops, underpasses & props.
   */
  moveCharacter(pos, vel, radius = ARENA_PLAYER_RADIUS, height = 1.76, dt = 0.016, wasGrounded = false) {
    const startY = pos.y;
    const prevFloorY = getArenaSurfaceHeight(pos.x, pos.z, startY);

    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    resolveArenaCollisions(pos, startY, radius, height);

    const nextFloorY = getArenaSurfaceHeight(pos.x, pos.z, startY);
    pos.y += vel.y * dt;

    let grounded = false;
    if (pos.y <= nextFloorY + 0.025 && vel.y <= 0.1) {
      pos.y = nextFloorY;
      vel.y = 0;
      grounded = true;
    } else if (wasGrounded && vel.y <= 0 && prevFloorY >= nextFloorY && pos.y - nextFloorY < 0.32) {
      // Smoothly glue to downward ramps without hopping
      pos.y = nextFloorY;
      vel.y = 0;
      grounded = true;
    }

    // Ceiling bump check for underpasses & Chhatri dome
    if (vel.y > 0) {
      const headY = pos.y + height;
      const ceilHit = this.raycast(
        this._sphereCenter.set(pos.x, pos.y + 0.6, pos.z),
        this._h.set(0, 1, 0),
        height - 0.5
      );
      if (ceilHit && ceilHit.point.y < headY) {
        pos.y = Math.max(nextFloorY, ceilHit.point.y - height);
        vel.y = 0;
      }
    }

    this._moveRes.grounded = grounded;
    return this._moveRes;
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
        triStamp[ti] = stamp;

        if (triMaxY[ti] < segMinY || triMinY[ti] > segMaxY) continue;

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
   * Resolves sphere vs world triangles + courtyard floor/bounds (for grenades & ragdolls).
   */
  resolveSphere(pos, vel, radius = 0.12, bounce = 0.45, friction = 0.85) {
    let hitAny = false;
    const rSq = radius * radius;
    const floorH = getArenaSurfaceHeight(pos.x, pos.z, pos.y + 0.35);

    if (pos.y - radius < floorH) {
      pos.y = floorH + radius;
      if (vel.y < 0) {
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
    const triMinY = this._triMinY;
    const triMaxY = this._triMaxY;

    for (let i = 0; i < candidates.length; i += 1) {
      const ti = candidates[i];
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
        hitAny = true;
      }
    }

    if (pos.x < -17.6 + radius) {
      pos.x = -17.6 + radius;
      vel.x = Math.abs(vel.x) * bounce;
      hitAny = true;
    } else if (pos.x > 17.6 - radius) {
      pos.x = 17.6 - radius;
      vel.x = -Math.abs(vel.x) * bounce;
      hitAny = true;
    }
    if (pos.z < -17.6 + radius) {
      pos.z = -17.6 + radius;
      vel.z = Math.abs(vel.z) * bounce;
      hitAny = true;
    } else if (pos.z > 17.6 - radius) {
      pos.z = 17.6 - radius;
      vel.z = -Math.abs(vel.z) * bounce;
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
    if (this.skyDome) {
      this.skyDome.geometry?.dispose?.();
      this.skyDome.material?.dispose?.();
      this.scene.remove(this.skyDome);
      this.skyDome = null;
    }
    if (this.root) {
      this.root.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
          else obj.material?.dispose?.();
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
    for (const p of this.pointLights) this.scene.remove(p);
    this.pointLights = [];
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
    this._triMinY = null;
    this._triMaxY = null;
    this._triStamp = null;
    this.grid = [];
  }
}
