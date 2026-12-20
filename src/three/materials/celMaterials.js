/**
 * ============================================================================
 * FILE: src/three/materials/celMaterials.js
 * ROLE: Custom GLSL Cel-Shading & Outline Shader Materials
 * ============================================================================
 * Contains all reusable Three.js ShaderMaterial factories for the cel-shaded
 * aesthetic:
 *   - createScreenOutlineMaterial: Constant screen-space pixel width outline
 *   - createOutlineMaterial: World-space inverted hull outline
 *   - createHeroCelMaterial: 3-band toon shading with specular & Fresnel rim
 *   - createCloudMaterial: 2-tone Ghibli-inspired cloud cel shader
 * ============================================================================
 */

import * as THREE from 'three';

/**
 * Screen-space outline material that maintains a consistent pixel thickness
 * regardless of distance from the camera.
 */
export function createScreenOutlineMaterial(colorHex, pixelWidth, resolutionUniform) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uPixelWidth: { value: pixelWidth },
      uResolution: resolutionUniform
    },
    vertexShader: `
      attribute vec3 aSmoothNormal;
      uniform float uPixelWidth;
      uniform vec2 uResolution;
      void main() {
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 viewNormal = normalize(normalMatrix * aSmoothNormal);
        vec2 clipNormal = (mat3(projectionMatrix) * viewNormal).xy;
        float len = length(clipNormal);
        if (len > 0.0001) {
          clipNormal /= len;
        }
        clipPos.xy += clipNormal * (uPixelWidth * 2.0 / max(uResolution, vec2(1.0))) * clipPos.w;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2
  });
}

/**
 * World-space inverted-hull outline material pushed along `aSmoothNormal`.
 */
export function createOutlineMaterial(colorHex, thickness, opacity = 1.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uThickness: { value: thickness },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      attribute vec3 aSmoothNormal;
      uniform float uThickness;
      void main() {
        vec3 pos = position + aSmoothNormal * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    transparent: opacity < 1.0,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1
  });
}

/**
 * Hero 3-band cel-shader with smooth anti-aliased stepped diffuse,
 * rounded bevel specular highlight, and sun-side Fresnel rim lighting.
 */
export function createHeroCelMaterial(highlightHex, midHex, shadowHex, rimHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.42, 0.58, 0.7).normalize() },
      uHighlight: { value: new THREE.Color(highlightHex) },
      uMid: { value: new THREE.Color(midHex) },
      uShadow: { value: new THREE.Color(shadowHex) },
      uRimColor: { value: new THREE.Color(rimHex) }
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uLightDir;
      uniform vec3 uHighlight;
      uniform vec3 uMid;
      uniform vec3 uShadow;
      uniform vec3 uRimColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        vec3 l = normalize(uLightDir);

        float ndotl = dot(n, l);

        // Smooth anti-aliased 3-band cel shading
        float midFactor = smoothstep(-0.04, 0.04, ndotl);
        float highFactor = smoothstep(0.66, 0.73, ndotl);

        vec3 baseColor = mix(uShadow, uMid, midFactor);
        baseColor = mix(baseColor, uHighlight, highFactor);

        // Subtle smooth cel specular on rounded bevels
        vec3 h = normalize(l + v);
        float spec = pow(max(dot(n, h), 0.0), 48.0);
        float celSpec = smoothstep(0.55, 0.65, spec) * 0.22;

        // Clean golden sun-side Fresnel rim light
        float fresnel = 1.0 - max(dot(n, v), 0.0);
        float rim = smoothstep(0.64, 0.74, fresnel) * smoothstep(-0.05, 0.35, ndotl);

        vec3 finalColor = mix(baseColor, uRimColor, rim * 0.52) + vec3(celSpec);
        gl_FragColor = vec4(finalColor, 1.0);
        #include <colorspace_fragment>
      }
    `
  });
}

/**
 * 2-band stepped cel-shader material for Ghibli-style cumulus clouds.
 */
export function createCloudMaterial(highlightHex, shadowHex, opacity = 1.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
      uHighlight: { value: new THREE.Color(highlightHex) },
      uShadow: { value: new THREE.Color(shadowHex) },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uLightDir;
      uniform vec3 uHighlight;
      uniform vec3 uShadow;
      uniform float uOpacity;
      varying vec3 vNormal;
      void main() {
        float ndotl = dot(normalize(vNormal), uLightDir);
        vec3 col = ndotl > 0.08 ? uHighlight : uShadow;
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: opacity < 1.0
  });
}
