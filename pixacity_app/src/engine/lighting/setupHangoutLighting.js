import * as THREE from 'three';

/**
 * Sets up warm golden-hour sunset-to-twilight PBR lighting and sky dome
 * for the Hangout Space (standard PBR look, no cel-shading).
 */
export function setupHangoutLighting(scene, quality = 'high', isMobile = false) {
  const disposables = [];
  const animatedLights = [];

  scene.fog = new THREE.FogExp2(0xd87c68, 0.0046);

  // Smooth golden-hour sunset -> deep evening indigo sky dome
  const skyGeo = new THREE.SphereGeometry(95, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: new THREE.Vector3(-0.55, 0.14, 0.82).normalize() },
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
        float h = clamp(vWorldDir.y, -0.1, 1.0);
        vec3 cHorizon  = vec3(0.961, 0.525, 0.267);
        vec3 cPeach    = vec3(0.910, 0.439, 0.345);
        vec3 cRose     = vec3(0.604, 0.282, 0.463);
        vec3 cTwilight = vec3(0.267, 0.204, 0.424);
        vec3 cZenith   = vec3(0.110, 0.141, 0.306);

        float sunAmt = max(dot(normalize(vWorldDir), sunDir), 0.0);

        vec3 col = cHorizon;
        col = mix(col, cPeach,    smoothstep(0.00, 0.07, h));
        col = mix(col, cRose,     smoothstep(0.07, 0.18, h));
        col = mix(col, cTwilight, smoothstep(0.18, 0.34, h));
        col = mix(col, cZenith,   smoothstep(0.34, 0.58, h));
        col += vec3(1.0, 0.72, 0.42) * pow(sunAmt, 24.0) * 0.42;
        col += vec3(1.0, 0.88, 0.65) * smoothstep(0.997, 0.9995, sunAmt) * 0.65;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'SkyDome';
  skyDome.matrixAutoUpdate = false;
  skyDome.updateMatrix();
  scene.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Soft sky-to-plum bounce ambient
  const hemiLight = new THREE.HemisphereLight(0xffe0bc, 0x3b2546, 0.84);
  hemiLight.position.set(0, 6, 0);
  hemiLight.matrixAutoUpdate = false;
  hemiLight.updateMatrix();
  scene.add(hemiLight);

  const getShadowSize = (q) => {
    if (isMobile) {
      return q === 'low' ? 512 : 1024;
    }
    return q === 'low' ? 512 : q === 'medium' ? 1024 : 2048;
  };

  // Golden-hour directional sun with exact room-fitted orthographic shadow frustum (2.9x higher texel density)
  const sunLight = new THREE.DirectionalLight(0xffb874, 2.75);
  sunLight.position.set(-13.5, 7.2, 16.5);
  sunLight.target.position.set(0.0, 0.5, -0.2);
  sunLight.matrixAutoUpdate = false;
  sunLight.updateMatrix();
  sunLight.target.matrixAutoUpdate = false;
  sunLight.target.updateMatrix();
  sunLight.castShadow = true;
  const initShadowSize = getShadowSize(quality);
  sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
  sunLight.shadow.camera.near = 4.0;
  sunLight.shadow.camera.far = 36.0;
  sunLight.shadow.camera.left = -12.6;
  sunLight.shadow.camera.right = 12.6;
  sunLight.shadow.camera.top = 7.0;
  sunLight.shadow.camera.bottom = -4.6;
  sunLight.shadow.bias = -0.00055;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight, sunLight.target);

  // Practical interior & balcony lights added/removed dynamically from `scene` so
  // Three.js compiles the fragment shader with the exact minimal NUM_POINT_LIGHTS.
  const practicalDefs = [
    { pos: [0.0, 4.4, -2.5], color: 0xffd4a6, intensity: 17.0, distance: 22, decay: 1.4, tiers: ['desktop_high', 'desktop_medium', 'desktop_low', 'mobile_high', 'mobile_medium', 'mobile_low'] },
    { pos: [0.0, 3.9, -6.2], color: 0xffcca0, intensity: 11.0, distance: 15, decay: 1.45, tiers: ['desktop_high', 'desktop_medium', 'desktop_low', 'mobile_high', 'mobile_medium', 'mobile_low'] },
    { pos: [0.0, 3.0, -6.4], color: 0xa8c6ff, intensity: 5.0, distance: 11, decay: 1.55, tiers: ['desktop_high'] },

    // West wing: split pair on Desktop High; consolidated balanced light on Mobile & Medium/Low
    { pos: [-7.4, 2.55, -1.6], color: 0xffc888, intensity: 15.0, distance: 15, decay: 1.45, tiers: ['desktop_medium', 'desktop_low', 'mobile_high', 'mobile_medium', 'mobile_low'] },
    { pos: [-7.79, 2.55, -3.75], color: 0xffc686, intensity: 9.5, distance: 12, decay: 1.55, tiers: ['desktop_high'] },
    { pos: [-7.15, 2.5, 0.55], color: 0xffcc8c, intensity: 9.0, distance: 11, decay: 1.55, tiers: ['desktop_high'] },
    { pos: [-9.05, 1.85, 1.35], color: 0xffbe7a, intensity: 5.8, distance: 9, decay: 1.65, tiers: ['desktop_high'] },

    { pos: [6.8, 3.8, 0.25], color: 0xffcfa0, intensity: 11.5, distance: 13, decay: 1.5, tiers: ['desktop_high', 'desktop_medium', 'mobile_high', 'mobile_medium'] },
    { pos: [9.0, 1.95, -4.8], color: 0x7da8ff, intensity: 8.5, distance: 10, decay: 1.6, tiers: ['desktop_high', 'desktop_medium', 'desktop_low', 'mobile_high', 'mobile_medium', 'mobile_low'], kind: 'portal' },

    // Balcony: split west+east pair on Desktop High; consolidated golden bounce on Mobile & Medium
    { pos: [-6.2, 3.15, 5.2], color: 0xffc482, intensity: 9.2, distance: 13, decay: 1.5, tiers: ['desktop_high'] },
    { pos: [6.2, 3.15, 5.2], color: 0xffc482, intensity: 8.2, distance: 13, decay: 1.5, tiers: ['desktop_high'] },
    { pos: [-0.8, 3.15, 5.2], color: 0xffc482, intensity: 11.5, distance: 17, decay: 1.45, tiers: ['desktop_medium', 'mobile_high', 'mobile_medium'] },

    { pos: [7.15, 0.8, 5.45], color: 0xff8c3b, intensity: 7.5, distance: 8, decay: 1.75, tiers: ['desktop_high', 'desktop_medium', 'desktop_low', 'mobile_high', 'mobile_medium', 'mobile_low'], kind: 'fire' },
  ];

  const resolveTier = (q) => `${isMobile ? 'mobile' : 'desktop'}_${q || 'high'}`;

  const practicalLights = practicalDefs.map((def) => {
    const p = new THREE.PointLight(def.color, def.intensity, def.distance, def.decay);
    p.position.set(def.pos[0], def.pos[1], def.pos[2]);
    p.matrixAutoUpdate = false;
    p.updateMatrix();
    if (def.kind) {
      animatedLights.push({ light: p, baseIntensity: def.intensity, kind: def.kind });
    }
    return { light: p, def, active: false };
  });

  function syncActiveLights(q) {
    const tier = resolveTier(q);
    for (const item of practicalLights) {
      const shouldBeActive = item.def.tiers.includes(tier);
      if (shouldBeActive && !item.active) {
        scene.add(item.light);
        item.active = true;
      } else if (!shouldBeActive && item.active) {
        scene.remove(item.light);
        item.active = false;
      }
    }
  }

  syncActiveLights(quality);

  function update(elapsed) {
    for (let i = 0; i < animatedLights.length; i += 1) {
      const entry = animatedLights[i];
      if (!entry.light.parent) continue;
      if (entry.kind === 'fire') {
        const flicker =
          Math.sin(elapsed * 9.5) * 0.14 +
          Math.sin(elapsed * 16.3 + 1.4) * 0.08 +
          Math.cos(elapsed * 5.2) * 0.06;
        entry.light.intensity = Math.max(2.0, entry.baseIntensity * (1.0 + flicker));
      } else if (entry.kind === 'portal') {
        entry.light.intensity = entry.baseIntensity * (0.9 + Math.sin(elapsed * 2.4) * 0.14);
      }
    }
  }

  function setQuality(nextQuality) {
    const nextSize = getShadowSize(nextQuality);
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.mapSize.set(nextSize, nextSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    syncActiveLights(nextQuality);
  }

  function dispose() {
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose();
      sunLight.shadow.map = null;
    }
    for (const item of disposables) {
      item.dispose?.();
    }
    scene.remove(
      skyDome,
      hemiLight,
      sunLight,
      sunLight.target,
      ...practicalLights.filter((item) => item.active).map((item) => item.light)
    );
  }

  return { update, setQuality, dispose, sunLight };
}
