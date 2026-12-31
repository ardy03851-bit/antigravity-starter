import * as THREE from 'three';
import { createNoise2D, fbm2D } from './noise.js';

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleTerrainNormalAndSlope(getHeightAt, x, z) {
  const eps = 0.85;
  const hx0 = getHeightAt(x - eps, z);
  const hx1 = getHeightAt(x + eps, z);
  const hz0 = getHeightAt(x, z - eps);
  const hz1 = getHeightAt(x, z + eps);
  const dx = (hx1 - hx0) / (2 * eps);
  const dz = (hz1 - hz0) / (2 * eps);

  const nx = -dx;
  const ny = 1.0;
  const nz = -dz;
  const invLen = 1.0 / Math.hypot(nx, ny, nz);

  return {
    nx: nx * invLen,
    ny: ny * invLen,
    nz: nz * invLen,
    slope: Math.hypot(dx, dz)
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

/**
 * Builds an opaque tapered tuft geometry with configurable vertical segments
 * (2 segments = silky curved near tufts; 1 segment = ultra-light far tufts).
 */
function buildTuftGeometry(bladesPerTuft, segments, seed) {
  const rand = mulberry32(seed);
  const vertsPerBlade = segments * 2 + 1;
  const trisPerBlade = (segments - 1) * 2 + 1;

  const positions = new Float32Array(bladesPerTuft * vertsPerBlade * 3);
  const normals = new Float32Array(bladesPerTuft * vertsPerBlade * 3);
  const uvs = new Float32Array(bladesPerTuft * vertsPerBlade * 2);
  const indices = new Uint16Array(bladesPerTuft * trisPerBlade * 3);

  let vCursor = 0;
  let iCursor = 0;

  for (let b = 0; b < bladesPerTuft; b++) {
    const baseAngle = (Math.PI * 2 * b) / bladesPerTuft + (rand() - 0.5) * 0.65;
    const radius = 0.08 + rand() * 0.24;
    const ox = Math.cos(baseAngle) * radius;
    const oz = Math.sin(baseAngle) * radius;

    const faceYaw = baseAngle + (rand() - 0.5) * 1.1;
    const rx = Math.cos(faceYaw);
    const rz = Math.sin(faceYaw);
    const fx = -rz;
    const fz = rx;

    const bladeH = 0.80 + rand() * 0.44;
    const baseW = 0.22 + rand() * 0.08;
    const arch = 0.14 + rand() * 0.10;

    const bladeStartV = vCursor;

    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const y = t * bladeH;
      const halfW = baseW * 0.5 * (1.0 - t * 0.68);
      const lean = t * t * arch * bladeH;
      const cx = ox + fx * lean;
      const cz = oz + fz * lean;

      positions[vCursor * 3] = cx - rx * halfW;
      positions[vCursor * 3 + 1] = y;
      positions[vCursor * 3 + 2] = cz - rz * halfW;
      normals[vCursor * 3] = fx * 0.20;
      normals[vCursor * 3 + 1] = 0.96;
      normals[vCursor * 3 + 2] = fz * 0.20;
      uvs[vCursor * 2] = 0.0;
      uvs[vCursor * 2 + 1] = t;
      vCursor++;

      positions[vCursor * 3] = cx + rx * halfW;
      positions[vCursor * 3 + 1] = y;
      positions[vCursor * 3 + 2] = cz + rz * halfW;
      normals[vCursor * 3] = fx * 0.20;
      normals[vCursor * 3 + 1] = 0.96;
      normals[vCursor * 3 + 2] = fz * 0.20;
      uvs[vCursor * 2] = 1.0;
      uvs[vCursor * 2 + 1] = t;
      vCursor++;
    }

    const tipLean = arch * bladeH;
    positions[vCursor * 3] = ox + fx * tipLean;
    positions[vCursor * 3 + 1] = bladeH;
    positions[vCursor * 3 + 2] = oz + fz * tipLean;
    normals[vCursor * 3] = fx * 0.16;
    normals[vCursor * 3 + 1] = 0.98;
    normals[vCursor * 3 + 2] = fz * 0.16;
    uvs[vCursor * 2] = 0.5;
    uvs[vCursor * 2 + 1] = 1.0;
    const tipIndex = vCursor;
    vCursor++;

    for (let s = 0; s < segments - 1; s++) {
      const i0 = bladeStartV + s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices[iCursor++] = i0;
      indices[iCursor++] = i1;
      indices[iCursor++] = i2;
      indices[iCursor++] = i2;
      indices[iCursor++] = i1;
      indices[iCursor++] = i3;
    }

    const lastL = bladeStartV + (segments - 1) * 2;
    const lastR = lastL + 1;
    indices[iCursor++] = lastL;
    indices[iCursor++] = lastR;
    indices[iCursor++] = tipIndex;
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

function buildWideGrassFrustum(camera) {
  const wideCam = camera.clone();
  wideCam.aspect = Math.max(camera.aspect, 1.8);
  wideCam.far = 215;
  wideCam.updateProjectionMatrix();
  wideCam.updateMatrixWorld(true);

  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4().multiplyMatrices(
    wideCam.projectionMatrix,
    wideCam.matrixWorldInverse
  );
  frustum.setFromProjectionMatrix(projScreen);
  return frustum;
}

function buildLodLayer({
  count,
  minDist,
  maxDist,
  distPower,
  segments,
  bladesPerTuft,
  seed,
  camera,
  frustum,
  getHeightAt,
  terrainSize,
  heightRange,
  tintNoise,
  meadowNoise,
  sunDir,
  material,
  name
}) {
  const geometry = buildTuftGeometry(bladesPerTuft, segments, seed);
  const offsets = new Float32Array(count * 3);
  const params = new Float32Array(count * 4);
  const groundNormals = new Float32Array(count * 3);
  const groundTints = new Float32Array(count * 3);
  const shadows = new Float32Array(count);
  const baseHillShadows = new Float32Array(count);

  const rand = mulberry32(seed + 5511);
  const testPoint = new THREE.Vector3();
  const hollowColor = new THREE.Color(0.74, 0.82, 0.74);
  const crestColor = new THREE.Color(1.0, 1.0, 0.93);
  const patchTint = new THREE.Color();
  const hSpan = Math.max(heightRange.maxY - heightRange.minY, 0.001);

  const camForward = new THREE.Vector3();
  camera.getWorldDirection(camForward);
  const baseAngle = Math.atan2(camForward.x, camForward.z);
  const halfCone = THREE.MathUtils.degToRad(56);

  let placed = 0;
  let attempts = 0;
  const maxAttempts = count * 10;

  while (placed < count && attempts < maxAttempts) {
    attempts++;

    const distT = Math.pow(rand(), distPower);
    const dist = minDist + distT * (maxDist - minDist);
    const angle = baseAngle + (rand() * 2 - 1) * halfCone;

    const x = camera.position.x + Math.sin(angle) * dist;
    const z = camera.position.z + Math.cos(angle) * dist;

    if (Math.abs(x) > terrainSize * 0.48 || Math.abs(z) > terrainSize * 0.48) continue;

    const y = getHeightAt(x, z);
    testPoint.set(x, y + 0.8, z);
    if (!frustum.containsPoint(testPoint)) continue;

    const ns = sampleTerrainNormalAndSlope(getHeightAt, x, z);
    if (ns.slope > 0.85) continue;

    const patch = meadowNoise(x * 0.032, z * 0.032) * 0.5 + 0.5;
    if (patch < 0.12 && rand() > 0.4) continue;

    offsets[placed * 3] = x;
    offsets[placed * 3 + 1] = y - 0.08;
    offsets[placed * 3 + 2] = z;

    params[placed * 4] = rand() * Math.PI * 2;
    params[placed * 4 + 1] = 0.65 + patch * 0.78 + rand() * 0.28;
    params[placed * 4 + 2] = 0.94 + rand() * 0.36;
    params[placed * 4 + 3] = rand();

    groundNormals[placed * 3] = ns.nx;
    groundNormals[placed * 3 + 1] = ns.ny;
    groundNormals[placed * 3 + 2] = ns.nz;

    const tHeight = (y - heightRange.minY) / hSpan;
    const macroPatch = fbm2D(tintNoise, x * 0.032, z * 0.032, { octaves: 3 }) * 0.5 + 0.5;
    const blend = THREE.MathUtils.clamp(tHeight * 0.72 + macroPatch * 0.28, 0, 1);
    patchTint.copy(hollowColor).lerp(crestColor, blend);
    groundTints[placed * 3] = Math.min(patchTint.r, 1.0);
    groundTints[placed * 3 + 1] = Math.min(patchTint.g, 1.0);
    groundTints[placed * 3 + 2] = Math.min(patchTint.b, 1.0);

    const hSh = sampleHillShadow(getHeightAt, x, y, z, sunDir);
    baseHillShadows[placed] = hSh;
    shadows[placed] = hSh;

    placed++;
  }

  geometry.instanceCount = placed;
  geometry.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geometry.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
  geometry.setAttribute('aGroundNormal', new THREE.InstancedBufferAttribute(groundNormals, 3));
  geometry.setAttribute('aGroundTint', new THREE.InstancedBufferAttribute(groundTints, 3));
  const shadowAttr = new THREE.InstancedBufferAttribute(shadows, 1);
  geometry.setAttribute('aShadow', shadowAttr);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  return { mesh, count: placed, offsets, shadows, baseHillShadows, shadowAttr };
}

/**
 * Ultra-fast dual-LOD GPU grass field using a single custom ShaderMaterial:
 * - Zero texture fetches
 * - Zero shadow-map lookups (analytical hill + tree sphere shadows baked once!)
 * - Vertex-rate Lambert lighting + ~12 ALU fragment shader
 * - Calm, silky rolling wind waves
 */
export function createGrassField({
  camera,
  getHeightAt,
  terrainSize,
  heightRange,
  tintNoise,
  sunDir,
  quality,
  seed = 4072
}) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0.86, 0.51).normalize() },
      uWindStrength: { value: 1.0 },
      uCamPos: { value: camera.position.clone() },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color('#ffefd2').multiplyScalar(3.4) },
      uHemiSky: { value: new THREE.Color('#9cc8f5').multiplyScalar(0.72) },
      uHemiGround: { value: new THREE.Color('#2b3d22').multiplyScalar(0.72) }
    }
  ]);

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    fog: true,
    toneMapped: true,
    lights: false,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>

      attribute vec3 aOffset;
      attribute vec4 aParams;
      attribute vec3 aGroundNormal;
      attribute vec3 aGroundTint;
      attribute float aShadow;

      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform vec3 uCamPos;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uHemiSky;
      uniform vec3 uHemiGround;

      varying float vBladeH;
      varying float vBladeU;
      varying float vWindWave;
      varying float vColorSeed;
      varying float vDistFade;
      varying float vSunMask;
      varying vec3 vGroundTint;
      varying vec3 vLighting;

      void main() {
        float gYaw = aParams.x;
        float bladeH = aParams.y;
        float bladeW = aParams.z;
        float cSeed = aParams.w;

        float gc = cos(gYaw);
        float gs = sin(gYaw);

        float camDist = length(aOffset - uCamPos);
        float distFade = 1.0 - smoothstep(110.0, 206.0, camDist);
        float farWiden = 1.0 + smoothstep(26.0, 145.0, camDist) * 1.15;

        vec3 localP = vec3(
          position.x * bladeW * farWiden,
          position.y * bladeH * distFade,
          position.z * bladeW * farWiden
        );
        vec3 rotatedP = vec3(
          localP.x * gc - localP.z * gs,
          localP.y,
          localP.x * gs + localP.z * gc
        );

        // Sweeping visible rolling wind waves (pure trig ALU, graceful sweet-spot bend)
        vec2 crossDir = vec2(-uWindDir.y, uWindDir.x);
        float primaryWave = sin(
          dot(aOffset.xz, uWindDir) * 0.056 - uTime * 1.12
          + sin(aOffset.x * 0.030 - aOffset.z * 0.025) * 2.1
        );
        float crossWave = sin(dot(aOffset.xz, crossDir) * 0.042 - uTime * 0.68 + 1.3);
        float gustWave = smoothstep(-0.22, 0.88, primaryWave * 0.78 + crossWave * 0.22);

        float flutter = sin(uTime * 2.5 + cSeed * 19.7 + dot(aOffset.xz, uWindDir) * 0.22) * 0.045;
        float bendMag = (0.08 + gustWave * 0.52 + flutter) * uWindStrength;
        float h = uv.y;
        float bendH = h * h;

        float sideSway = sin(uTime * 1.65 + cSeed * 14.2 + aOffset.x * 0.14) * 0.048;
        vec2 windDispXZ = (uWindDir * bendMag + crossDir * sideSway) * bendH * bladeH;
        float windDipY = -min(bendMag * bendMag * 0.17, 0.16) * bendH * bladeH;

        vec3 transformed = aOffset + rotatedP;
        transformed.xz += windDispXZ;
        transformed.y += windDipY;

        // Smooth meadow normal blended with exact terrain slope
        vec3 rotBladeN = vec3(
          normal.x * gc - normal.z * gs,
          normal.y,
          normal.x * gs + normal.z * gc
        );
        vec3 N = normalize(mix(rotBladeN, aGroundNormal, 0.86) + vec3(0.0, 0.20, 0.0));

        // Vertex-rate Lambert lighting with baked analytical hill + tree shadow
        float dotNL = max(dot(N, uSunDir), 0.0);
        float sunLit = dotNL * aShadow;
        vec3 hemi = mix(uHemiGround, uHemiSky, 0.5 * N.y + 0.5);
        vLighting = (uSunColor * sunLit + hemi) * 0.31830988618;
        vSunMask = aShadow;

        vBladeH = h;
        vBladeU = uv.x;
        vWindWave = gustWave;
        vColorSeed = cSeed;
        vDistFade = distFade;
        vGroundTint = aGroundTint;

        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>

      varying float vBladeH;
      varying float vBladeU;
      varying float vWindWave;
      varying float vColorSeed;
      varying float vDistFade;
      varying float vSunMask;
      varying vec3 vGroundTint;
      varying vec3 vLighting;

      void main() {
        // Palette matched mathematically to grass_01_color_2k linear mean (0.078, 0.160, 0.013)
        vec3 groundBase = vec3(0.082, 0.168, 0.022) * vGroundTint;
        vec3 rootCol = groundBase * 0.90;
        vec3 midCol = vec3(0.138, 0.282, 0.045) * vGroundTint;
        vec3 tipCol = mix(vec3(0.26, 0.45, 0.082), vec3(0.45, 0.58, 0.122), vColorSeed);

        vec3 bladeCol = vBladeH < 0.44
          ? mix(rootCol, midCol, vBladeH / 0.44)
          : mix(midCol, tipCol, (vBladeH - 0.44) / 0.56);

        bladeCol *= 0.94 + 0.10 * sin(vBladeU * 3.14159);

        // Clear sunlit wind-wave highlight rippling smoothly over rolling crests
        float crest = pow(vWindWave, 1.15) * vBladeH * vBladeH * 0.68 * vSunMask;
        bladeCol = mix(bladeCol, bladeCol * vec3(1.22, 1.28, 0.88) + vec3(0.05, 0.07, 0.008), crest);

        bladeCol = mix(groundBase, bladeCol, smoothstep(0.0, 0.42, vDistFade));
        gl_FragColor = vec4(bladeCol * vLighting, 1.0);

        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });

  const frustum = buildWideGrassFrustum(camera);
  const meadowNoise = createNoise2D(seed + 8821);
  const bladesPerTuft = quality.grassBladesPerTuft ?? 3;

  const nearLayer = buildLodLayer({
    count: quality.grassNearCount,
    minDist: 11,
    maxDist: 98,
    distPower: 0.85,
    segments: 2,
    bladesPerTuft,
    seed: seed + 303,
    camera,
    frustum,
    getHeightAt,
    terrainSize,
    heightRange,
    tintNoise,
    meadowNoise,
    sunDir,
    material,
    name: 'waving_grass_near'
  });

  const farLayer = buildLodLayer({
    count: quality.grassFarCount,
    minDist: 86,
    maxDist: 205,
    distPower: 0.92,
    segments: 1,
    bladesPerTuft,
    seed: seed + 909,
    camera,
    frustum,
    getHeightAt,
    terrainSize,
    heightRange,
    tintNoise,
    meadowNoise,
    sunDir,
    material,
    name: 'waving_grass_far'
  });

  const group = new THREE.Group();
  group.name = 'waving_grass_field';
  group.matrixAutoUpdate = false;
  group.add(nearLayer.mesh, farLayer.mesh);

  const layers = [nearLayer, farLayer];

  function applyTreeShadows(treeColliders) {
    if (!treeColliders || treeColliders.length === 0) return;

    const sx = sunDir.x;
    const sy = sunDir.y;
    const sz = sunDir.z;

    for (const layer of layers) {
      const { count, offsets, shadows, baseHillShadows, shadowAttr } = layer;
      for (let i = 0; i < count; i++) {
        const px = offsets[i * 3];
        const py = offsets[i * 3 + 1] + 0.35;
        const pz = offsets[i * 3 + 2];
        let minSh = baseHillShadows[i];

        for (let t = 0; t < treeColliders.length; t++) {
          const tc = treeColliders[t];
          // Quick bounding distance skip (sun ray reaches ~28m horizontally at crown height)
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
  }

  return {
    mesh: group,
    count: nearLayer.count + farLayer.count,
    applyTreeShadows,
    update: (time) => {
      uniforms.uTime.value = time;
    }
  };
}
