import * as THREE from 'three';
import { createNoise2D, fbm2D } from './noise.js';
import { assetUrl } from '../utils/assetUrl.js';

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleHillShadow(getHeightAt, x, y, z, sunDir) {
  const dists = [6, 16, 30, 50];
  let maxOcc = 0;
  for (let i = 0; i < dists.length; i++) {
    const d = dists[i];
    const sy = y + sunDir.y * d;
    const h = getHeightAt(x + sunDir.x * d, z + sunDir.z * d);
    const diff = h - sy;
    if (diff > 0) {
      const occ = Math.min(diff / (1.8 + d * 0.08), 1.0);
      if (occ > maxOcc) maxOcc = occ;
    }
  }
  return 1.0 - maxOcc * 0.82;
}

function buildCrossedCardGeometry(cardCount, width, height) {
  const segs = 2;
  const vertsPerCard = (segs + 1) * 2;
  const trisPerCard = segs * 2;

  const positions = new Float32Array(cardCount * vertsPerCard * 3);
  const uvs = new Float32Array(cardCount * vertsPerCard * 2);
  const indices = new Uint16Array(cardCount * trisPerCard * 3);

  let vc = 0;
  let ic = 0;

  for (let c = 0; c < cardCount; c++) {
    const yaw = (Math.PI * c) / cardCount + c * 0.14;
    const rx = Math.cos(yaw);
    const rz = Math.sin(yaw);
    const fx = -rz;
    const fz = rx;
    const startV = vc;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = t * height;
      const arch = t * t * 0.14 * height;

      positions[vc * 3] = -rx * width * 0.5 + fx * arch;
      positions[vc * 3 + 1] = y;
      positions[vc * 3 + 2] = -rz * width * 0.5 + fz * arch;
      uvs[vc * 2] = 0.0;
      uvs[vc * 2 + 1] = t;
      vc++;

      positions[vc * 3] = rx * width * 0.5 + fx * arch;
      positions[vc * 3 + 1] = y;
      positions[vc * 3 + 2] = rz * width * 0.5 + fz * arch;
      uvs[vc * 2] = 1.0;
      uvs[vc * 2 + 1] = t;
      vc++;
    }

    for (let s = 0; s < segs; s++) {
      const i0 = startV + s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices[ic++] = i0;
      indices[ic++] = i1;
      indices[ic++] = i2;
      indices[ic++] = i2;
      indices[ic++] = i1;
      indices[ic++] = i3;
    }
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function buildWidePlantFrustum(camera) {
  const wideCam = camera.clone();
  wideCam.aspect = Math.max(camera.aspect, 1.8);
  wideCam.far = 200;
  wideCam.updateProjectionMatrix();
  wideCam.updateMatrixWorld(true);

  const frustum = new THREE.Frustum();
  frustum.setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(wideCam.projectionMatrix, wideCam.matrixWorldInverse)
  );
  return frustum;
}

/**
 * Adds delicate waving pink spring wildflower bud sprigs (single ultra-fast
 * alpha-tested ShaderMaterial draw call synced to the grass wind waves and
 * baked analytical hill/tree shadows).
 */
export function createPlants({
  camera,
  getHeightAt,
  sunDir,
  loadingManager,
  quality,
  seed = 4072
}) {
  const texLoader = new THREE.TextureLoader(loadingManager);
  const budsTex = texLoader.load(assetUrl('textures/plants_01/buds_spring_color.png'));
  budsTex.wrapS = THREE.ClampToEdgeWrapping;
  budsTex.wrapT = THREE.ClampToEdgeWrapping;
  budsTex.colorSpace = THREE.SRGBColorSpace;
  budsTex.anisotropy = quality.anisotropy ?? 4;
  budsTex.generateMipmaps = true;
  budsTex.minFilter = THREE.LinearMipmapLinearFilter;
  budsTex.magFilter = THREE.LinearFilter;

  const sharedTime = { value: 0 };
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: sharedTime,
      uWindDir: { value: new THREE.Vector2(0.86, 0.51).normalize() },
      uCamPos: { value: camera.position.clone() },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color('#ffefd2').multiplyScalar(3.4) },
      uHemiSky: { value: new THREE.Color('#9cc8f5').multiplyScalar(0.72) },
      uHemiGround: { value: new THREE.Color('#2b3d22').multiplyScalar(0.72) },
      uMap: { value: budsTex },
      uAlphaCutoff: { value: 0.45 },
      uBendScale: { value: 0.55 }
    }
  ]);

  const budsMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    fog: true,
    toneMapped: true,
    lights: false,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>

      attribute vec3 aOffset;
      attribute vec3 aParams;
      attribute float aShadow;

      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uBendScale;
      uniform vec3 uCamPos;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;

      varying vec2 vUv;
      varying vec3 vLighting;
      varying float vTint;

      void main() {
        float yaw = aParams.x;
        float sc = aParams.y;
        float cSeed = aParams.z;
        float gc = cos(yaw);
        float gs = sin(yaw);

        float camDist = length(aOffset - uCamPos);
        float distFade = 1.0 - smoothstep(125.0, 185.0, camDist);

        vec3 lp = position * sc * distFade;
        vec3 rp = vec3(lp.x * gc - lp.z * gs, lp.y, lp.x * gs + lp.z * gc);

        vec2 crossDir = vec2(-uWindDir.y, uWindDir.x);
        float primaryWave = sin(
          dot(aOffset.xz, uWindDir) * 0.056 - uTime * 1.12
          + sin(aOffset.x * 0.030 - aOffset.z * 0.025) * 2.1
        );
        float gust = smoothstep(-0.22, 0.88, primaryWave);
        float flutter = sin(uTime * 2.6 + cSeed * 21.3) * 0.06;
        float h = uv.y;
        float bendH = h * h;
        float bendMag = (0.10 + gust * 0.56 + flutter) * uBendScale;

        vec3 transformed = aOffset + rp;
        transformed.xz += (uWindDir * bendMag + crossDir * sin(uTime * 1.7 + cSeed * 13.0) * 0.05) * bendH * sc;
        transformed.y -= min(bendMag * bendMag * 0.14, 0.16) * bendH * sc;

        vec3 N = normalize(vec3(0.0, 1.0, 0.0) + uSunDir * 0.15);
        float sunLit = max(dot(N, uSunDir), 0.25) * aShadow;
        vec3 hemi = mix(uHemiGround, uHemiSky, 0.72);
        vLighting = (uSunColor * sunLit + hemi) * 0.31830988618 * (0.85 + 0.28 * h);

        vUv = uv;
        vTint = cSeed;

        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>

      uniform sampler2D uMap;
      uniform float uAlphaCutoff;

      varying vec2 vUv;
      varying vec3 vLighting;
      varying float vTint;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < uAlphaCutoff) discard;
        vec3 col = tex.rgb * mix(vec3(0.92, 0.96, 0.89), vec3(1.04, 1.00, 0.94), vTint);
        gl_FragColor = vec4(col * vLighting, 1.0);

        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });

  const count = quality.budsCount ?? 260;
  const geo = buildCrossedCardGeometry(2, 1.15, 1.22);
  const offsets = new Float32Array(count * 3);
  const params = new Float32Array(count * 3);
  const shadows = new Float32Array(count);
  const baseHillShadows = new Float32Array(count);

  const frustum = buildWidePlantFrustum(camera);
  const patchNoise = createNoise2D(seed + 3141);
  const rand = mulberry32(seed + 822);
  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
  const baseAngle = Math.atan2(camForward.x, camForward.z);
  const halfCone = THREE.MathUtils.degToRad(56);
  const testPt = new THREE.Vector3();

  let placed = 0;
  for (let attempt = 0; attempt < count * 12 && placed < count; attempt++) {
    const dist = 13 + Math.pow(rand(), 0.78) * (155 - 13);
    const ang = baseAngle + (rand() * 2 - 1) * halfCone;
    const x = camera.position.x + Math.sin(ang) * dist;
    const z = camera.position.z + Math.cos(ang) * dist;

    const y = getHeightAt(x, z);
    testPt.set(x, y + 0.8, z);
    if (!frustum.containsPoint(testPt)) continue;

    const patch = fbm2D(patchNoise, x * 0.045, z * 0.045, { octaves: 2 }) * 0.5 + 0.5;
    if (patch < 0.42 && rand() > 0.25) continue;

    offsets[placed * 3] = x;
    offsets[placed * 3 + 1] = y - 0.14;
    offsets[placed * 3 + 2] = z;

    params[placed * 3] = rand() * Math.PI * 2;
    params[placed * 3 + 1] = 0.72 + rand() * 0.5;
    params[placed * 3 + 2] = rand();

    const hSh = sampleHillShadow(getHeightAt, x, y, z, sunDir);
    baseHillShadows[placed] = hSh;
    shadows[placed] = hSh;
    placed++;
  }

  geo.instanceCount = placed;
  geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 3));
  const shadowAttr = new THREE.InstancedBufferAttribute(shadows, 1);
  geo.setAttribute('aShadow', shadowAttr);

  const budsMesh = new THREE.Mesh(geo, budsMat);
  budsMesh.name = 'plants_spring_buds';
  budsMesh.castShadow = false;
  budsMesh.receiveShadow = false;
  budsMesh.frustumCulled = false;
  budsMesh.matrixAutoUpdate = false;
  budsMesh.updateMatrix();

  const group = new THREE.Group();
  group.name = 'waving_plants';
  group.matrixAutoUpdate = false;
  group.add(budsMesh);

  function applyTreeShadows(treeColliders) {
    if (!treeColliders || treeColliders.length === 0) return;
    const sx = sunDir.x;
    const sy = sunDir.y;
    const sz = sunDir.z;
    for (let i = 0; i < placed; i++) {
      const px = offsets[i * 3];
      const py = offsets[i * 3 + 1] + 0.4;
      const pz = offsets[i * 3 + 2];
      let minSh = baseHillShadows[i];
      for (let t = 0; t < treeColliders.length; t++) {
        const tc = treeColliders[t];
        const ox = tc.x - px;
        const oy = tc.crownY - py;
        const oz = tc.z - pz;
        if (oy < 0.0) continue;
        const proj = ox * sx + oy * sy + oz * sz;
        if (proj < 0.0 || proj > 40.0) continue;
        const dx = ox - sx * proj;
        const dy = oy - sy * proj;
        const dz = oz - sz * proj;
        const d2 = dx * dx + dy * dy + dz * dz;
        const r = tc.crownR * 0.95;
        if (d2 < r * r) {
          const edge = Math.sqrt(d2) / r;
          const sh = 0.24 + 0.76 * edge * edge;
          if (sh < minSh) minSh = sh;
        }
      }
      shadows[i] = minSh;
    }
    shadowAttr.needsUpdate = true;
  }

  return {
    group,
    applyTreeShadows,
    update: (time) => {
      sharedTime.value = time;
    }
  };
}
