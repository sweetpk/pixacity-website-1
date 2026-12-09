import * as THREE from 'three';

/**
 * Sets up warm golden-hour sunset-to-twilight PBR lighting and sky dome
 * for the Hangout Space (standard PBR look, no cel-shading).
 */
export function setupHangoutLighting(scene, quality = 'high') {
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
  scene.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Soft sky-to-plum bounce ambient
  const hemiLight = new THREE.HemisphereLight(0xffe0bc, 0x3b2546, 0.82);
  hemiLight.position.set(0, 6, 0);
  scene.add(hemiLight);

  // Golden-hour directional sun streaming through south balcony & panoramic glass
  const shadowSize = quality === 'low' ? 512 : quality === 'medium' ? 1024 : 2048;
  const sunLight = new THREE.DirectionalLight(0xffb874, 2.75);
  sunLight.position.set(-13.5, 7.2, 16.5);
  sunLight.target.position.set(0.5, 0.0, -2.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 1.0;
  sunLight.shadow.camera.far = 44.0;
  const sc = 14.5;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.00055;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight, sunLight.target);

  // Practical interior & balcony lights.
  // Note: Shader compiles best with static light count, so keep medium consolidated cleanly while
  // still allowing quality toggles to disable extra fill lights at runtime.
  const practicalDefs = [
    { pos: [0.0, 4.4, -2.5], color: 0xffd4a6, intensity: 16.5, distance: 22, decay: 1.4, minQ: 'low' },
    { pos: [0.0, 3.9, -6.2], color: 0xffcca0, intensity: 10.5, distance: 15, decay: 1.45, minQ: 'low' },
    { pos: [0.0, 3.0, -6.4], color: 0xa8c6ff, intensity: 5.0, distance: 11, decay: 1.55, minQ: 'high' },
    // Consolidated west-wing light (cafe + pool) active on medium & low; split pair on high
    { pos: [-7.4, 2.55, -1.6], color: 0xffc888, intensity: 14.5, distance: 15, decay: 1.45, onlyQ: ['low', 'medium'] },
    { pos: [-7.79, 2.55, -3.75], color: 0xffc686, intensity: 9.5, distance: 12, decay: 1.55, minQ: 'high' },
    { pos: [-7.15, 2.5, 0.55], color: 0xffcc8c, intensity: 9.0, distance: 11, decay: 1.55, minQ: 'high' },
    { pos: [-9.05, 1.85, 1.35], color: 0xffbe7a, intensity: 5.8, distance: 9, decay: 1.65, minQ: 'high' },
    { pos: [6.8, 3.8, 0.25], color: 0xffcfa0, intensity: 11.0, distance: 13, decay: 1.5, minQ: 'low' },
    { pos: [9.0, 1.95, -4.8], color: 0x7da8ff, intensity: 8.5, distance: 10, decay: 1.6, minQ: 'low', kind: 'portal' },
    { pos: [-6.2, 3.15, 5.2], color: 0xffc482, intensity: 9.5, distance: 14, decay: 1.48, minQ: 'low' },
    { pos: [6.2, 3.15, 5.2], color: 0xffc482, intensity: 8.2, distance: 13, decay: 1.5, minQ: 'high' },
    { pos: [7.15, 0.8, 5.45], color: 0xff8c3b, intensity: 7.2, distance: 8, decay: 1.75, minQ: 'low', kind: 'fire' },
  ];

  const rank = { low: 0, medium: 1, high: 2 };
  const isLightEnabledFor = (def, q) => {
    if (def.onlyQ) return def.onlyQ.includes(q);
    return (rank[def.minQ] ?? 0) <= (rank[q] ?? 2);
  };

  const practicalLights = [];
  for (const def of practicalDefs) {
    const p = new THREE.PointLight(def.color, def.intensity, def.distance, def.decay);
    p.position.set(def.pos[0], def.pos[1], def.pos[2]);
    p.visible = isLightEnabledFor(def, quality);
    scene.add(p);
    practicalLights.push({ light: p, def });
    if (def.kind) {
      animatedLights.push({ light: p, baseIntensity: def.intensity, kind: def.kind });
    }
  }

  function update(elapsed) {
    for (let i = 0; i < animatedLights.length; i += 1) {
      const entry = animatedLights[i];
      if (!entry.light.visible) continue;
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
    const nextSize = nextQuality === 'low' ? 512 : nextQuality === 'medium' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== nextSize) {
      sunLight.shadow.mapSize.set(nextSize, nextSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    for (const item of practicalLights) {
      item.light.visible = isLightEnabledFor(item.def, nextQuality);
    }
  }

  function dispose() {
    for (const item of disposables) {
      item.dispose?.();
    }
    scene.remove(
      skyDome,
      hemiLight,
      sunLight,
      sunLight.target,
      ...practicalLights.map((item) => item.light)
    );
  }

  return { update, setQuality, dispose };
}
