import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createNoise2D } from './noise.js';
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

function sampleSlope(getHeightAt, x, z) {
  const eps = 1.0;
  const dx = (getHeightAt(x + eps, z) - getHeightAt(x - eps, z)) / (2 * eps);
  const dz = (getHeightAt(x, z + eps) - getHeightAt(x, z - eps)) / (2 * eps);
  return Math.hypot(dx, dz);
}

function configureTex(tex, { anisotropy, wrap = THREE.RepeatWrapping, isColor = false, aoChannel = false }) {
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  if (aoChannel) {
    tex.channel = 0;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Applies a single continuous 3D wind wave field across the entire sculpted
 * canopy so the outer foliage billows smoothly with zero clipping or popping.
 */
function attachCanopyBreeze(material, windUniforms) {
  material.customProgramCacheKey = () => 'tree-canopy-unified-wave-v3';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uTime;
    shader.uniforms.uWindDir = windUniforms.uWindDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uWindTime;
        uniform vec2 uWindDir;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float heightMask = smoothstep(2.6, 7.6, position.y);
        float outerMask = smoothstep(0.6, 3.2, length(position.xz));
        float leafWeight = heightMask * (0.35 + 0.65 * outerMask);
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = instanceMatrix[3].xyz;
        #endif
        vec2 crossDir = vec2(-uWindDir.y, uWindDir.x);
        float waveCoord = dot(instOrigin.xz, uWindDir) * 0.056 - uWindTime * 1.12;
        float gust = smoothstep(-0.22, 0.88, sin(waveCoord + sin(instOrigin.x * 0.03 - instOrigin.z * 0.025) * 2.1));
        float ripple = sin(uWindTime * 2.8 + position.x * 0.95 + position.z * 0.85 + instOrigin.x * 0.5) * (0.045 + 0.085 * gust);
        float sway = (0.05 + gust * 0.20 + ripple) * leafWeight;
        transformed.xz += uWindDir * sway + crossDir * (cos(uWindTime * 2.1 + position.y * 0.9 + instOrigin.z) * 0.05 * leafWeight);
        transformed.y += sin(uWindTime * 2.4 + position.x * 0.8 + position.z * 0.8) * 0.035 * leafWeight;
        `
      );
  };
}

function extractVariantGeometries(gltfScene, variantName) {
  let trunk = null;
  let core = null;

  gltfScene.traverse((child) => {
    if (!child.isMesh) return;
    if (child.name.includes('Trunk')) trunk = child;
    else if (child.name.includes('Canopy')) core = child;
  });

  if (!trunk || !core) {
    throw new Error(`${variantName}.glb missing expected Trunk / CanopyCore meshes`);
  }

  const prep = (mesh) => {
    mesh.updateWorldMatrix(true, false);
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    if (geo.attributes.uv && !geo.attributes.uv1) {
      geo.setAttribute('uv1', geo.attributes.uv.clone());
    }
    return geo;
  };

  return {
    trunkGeo: prep(trunk),
    coreGeo: prep(core)
  };
}

function buildWideTreeFrustum(camera) {
  const wideCam = camera.clone();
  wideCam.fov = Math.min(camera.fov * 1.18, 66);
  wideCam.aspect = Math.max(camera.aspect, 1.75);
  wideCam.far = 340;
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

const VARIANT_CROWN_COLLIDERS = [
  { crownH: 6.5, crownR: 3.6 }, // tree_oak
  { crownH: 8.6, crownR: 3.2 }, // tree_tall
  { crownH: 5.6, crownR: 4.3 }  // tree_wide
];

/**
 * Loads the 3 Blender-authored tree variants (bark trunk + smooth sculpted
 * painterly foliage cloud, zero alpha-test overdraw) with unified leaf-wave
 * animation and analytical shadow collider export.
 */
export async function createTrees({ renderer, camera, getHeightAt, loadingManager, quality, seed = 4072 }) {
  const anisotropy = quality.anisotropy ?? Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const texLoader = new THREE.TextureLoader(loadingManager);

  const windUniforms = {
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.86, 0.51).normalize() }
  };

  const barkMat = new THREE.MeshLambertMaterial({
    map: configureTex(texLoader.load(assetUrl('textures/bark_01_2k/bark_01_color_2k.png')), {
      anisotropy,
      isColor: true
    }),
    normalMap: configureTex(texLoader.load(assetUrl('textures/bark_01_2k/bark_01_normal_gl_2k.png')), {
      anisotropy
    }),
    normalScale: new THREE.Vector2(1.3, 1.3),
    aoMap: configureTex(texLoader.load(assetUrl('textures/bark_01_2k/bark_01_ambient_occlusion_2k.png')), {
      anisotropy,
      aoChannel: true
    }),
    aoMapIntensity: 0.85,
    vertexColors: true
  });

  const coreMat = new THREE.MeshLambertMaterial({
    map: configureTex(texLoader.load(assetUrl('textures/foliage_01/foliage_tile_color.png')), {
      anisotropy,
      isColor: true
    }),
    normalMap: configureTex(texLoader.load(assetUrl('textures/foliage_01/foliage_tile_normal_gl.png')), {
      anisotropy
    }),
    normalScale: new THREE.Vector2(1.0, 1.0),
    aoMap: configureTex(texLoader.load(assetUrl('textures/foliage_01/foliage_tile_ao.png')), {
      anisotropy,
      aoChannel: true
    }),
    aoMapIntensity: 0.75,
    vertexColors: true
  });
  attachCanopyBreeze(coreMat, windUniforms);

  const gltfLoader = new GLTFLoader(loadingManager);
  const variantNames = ['tree_oak', 'tree_tall', 'tree_wide'];
  const gltfs = await Promise.all(
    variantNames.map((name) => gltfLoader.loadAsync(assetUrl(`models/${name}.glb`)))
  );

  const variants = variantNames.map((name, i) => ({
    name,
    ...extractVariantGeometries(gltfs[i].scene, name),
    placements: []
  }));

  const wideFrustum = buildWideTreeFrustum(camera);
  const testSphere = new THREE.Sphere(new THREE.Vector3(), 7.0);
  const shadowSphere = new THREE.Sphere(new THREE.Vector3(), 7.0);

  const rand = mulberry32(seed + 9001);
  const groveNoise = createNoise2D(seed + 7777);

  const halfExtent = 215;
  const minSpacing = 11.0;
  const cellSize = minSpacing;
  const grid = new Map();
  const maxTrees = quality.treeCount ?? 46;
  const maxAttempts = 6000;
  let totalPlaced = 0;
  const treeColliders = [];

  const camX = camera.position.x;
  const camZ = camera.position.z;
  const gridKey = (gx, gz) => `${gx},${gz}`;

  function isTooClose(x, z) {
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        const bucket = grid.get(gridKey(gx + ix, gz + iz));
        if (!bucket) continue;
        for (const p of bucket) {
          const dx = x - p.x;
          const dz = z - p.z;
          if (dx * dx + dz * dz < minSpacing * minSpacing) return true;
        }
      }
    }
    return false;
  }

  for (let attempt = 0; attempt < maxAttempts && totalPlaced < maxTrees; attempt++) {
    const x = (rand() * 2 - 1) * halfExtent;
    const z = (rand() * 2 - 1) * halfExtent;

    if (Math.hypot(x - camX, z - camZ) < 20) continue;

    const y = getHeightAt(x, z);
    testSphere.center.set(x, y + 5.0, z);
    shadowSphere.center.set(x + 28, y + 5.0, z - 10);
    if (!wideFrustum.intersectsSphere(testSphere) && !wideFrustum.intersectsSphere(shadowSphere)) {
      continue;
    }

    const density = groveNoise(x * 0.021, z * 0.021) * 0.5 + 0.5;
    if (density < 0.34 || rand() > density * 0.95) continue;

    if (sampleSlope(getHeightAt, x, z) > 0.65) continue;
    if (isTooClose(x, z)) continue;

    const pick = rand();
    const vIdx = pick < 0.42 ? 0 : pick < 0.75 ? 1 : 2;
    const baseScale = 1.05 + rand() * 0.53;
    const stretchY = 0.92 + rand() * 0.18;

    const entry = {
      x,
      z,
      y: y - 0.24,
      yaw: rand() * Math.PI * 2,
      tiltX: (rand() - 0.5) * 0.09,
      tiltZ: (rand() - 0.5) * 0.09,
      baseScale,
      stretchY,
      tintIndex: rand()
    };

    variants[vIdx].placements.push(entry);
    totalPlaced++;

    const vc = VARIANT_CROWN_COLLIDERS[vIdx];
    treeColliders.push({
      x,
      y: entry.y,
      z,
      crownY: entry.y + vc.crownH * baseScale * stretchY,
      crownR: vc.crownR * baseScale
    });

    const key = gridKey(Math.floor(x / cellSize), Math.floor(z / cellSize));
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(entry);
  }

  const group = new THREE.Group();
  group.name = 'procedural_trees';

  const dummy = new THREE.Object3D();
  const tints = [
    new THREE.Color('#f7ffe8'),
    new THREE.Color('#e8f5de'),
    new THREE.Color('#d2e6c6'),
    new THREE.Color('#fff5d8')
  ];

  for (const variant of variants) {
    const count = variant.placements.length;
    if (count === 0) continue;

    const trunkMesh = new THREE.InstancedMesh(variant.trunkGeo, barkMat, count);
    const coreMesh = new THREE.InstancedMesh(variant.coreGeo, coreMat, count);

    trunkMesh.name = `${variant.name}_trunk`;
    coreMesh.name = `${variant.name}_canopy`;

    for (const m of [trunkMesh, coreMesh]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
    }

    for (let i = 0; i < count; i++) {
      const p = variant.placements[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.tiltX, p.yaw, p.tiltZ);
      dummy.scale.set(p.baseScale, p.baseScale * p.stretchY, p.baseScale);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      coreMesh.setMatrixAt(i, dummy.matrix);

      const tint = tints[Math.floor(p.tintIndex * tints.length) % tints.length];
      coreMesh.setColorAt(i, tint);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    coreMesh.instanceMatrix.needsUpdate = true;
    if (coreMesh.instanceColor) coreMesh.instanceColor.needsUpdate = true;

    trunkMesh.updateMatrix();
    coreMesh.updateMatrix();

    group.add(trunkMesh, coreMesh);
  }

  return {
    group,
    count: totalPlaced,
    treeColliders,
    updateWind: (time) => {
      windUniforms.uTime.value = time;
    }
  };
}
