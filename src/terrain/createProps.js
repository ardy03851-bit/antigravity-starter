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

function sampleNormalAndSlope(getHeightAt, x, z) {
  const eps = 1.0;
  const dx = (getHeightAt(x + eps, z) - getHeightAt(x - eps, z)) / (2 * eps);
  const dz = (getHeightAt(x, z + eps) - getHeightAt(x, z - eps)) / (2 * eps);
  const n = new THREE.Vector3(-dx, 1, -dz).normalize();
  return { normal: n, slope: Math.hypot(dx, dz) };
}

function configureTex(tex, { anisotropy, isColor = false }) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWidePropFrustum(camera) {
  const wideCam = camera.clone();
  wideCam.fov = Math.min(camera.fov * 1.18, 66);
  wideCam.aspect = Math.max(camera.aspect, 1.75);
  wideCam.far = 260;
  wideCam.updateProjectionMatrix();
  wideCam.updateMatrixWorld(true);

  const frustum = new THREE.Frustum();
  frustum.setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(wideCam.projectionMatrix, wideCam.matrixWorldInverse)
  );
  return frustum;
}

function extractFirstGeo(gltfScene, name) {
  let mesh = null;
  gltfScene.traverse((c) => {
    if (c.isMesh && !mesh) mesh = c;
  });
  if (!mesh) throw new Error(`${name}.glb contains no mesh`);
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry.clone();
  geo.applyMatrix4(mesh.matrixWorld);
  return geo;
}

/**
 * Loads the 3 Blender-authored stylized ground props (mossy boulder slab,
 * stone cluster, weathered tree stump) and scatters them inside the camera
 * frustum using fast MeshLambertMaterial + instanced rendering (3 draw calls).
 */
export async function createProps({ renderer, camera, getHeightAt, loadingManager, quality, seed = 4072 }) {
  const anisotropy = quality.anisotropy ?? Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const texLoader = new THREE.TextureLoader(loadingManager);

  const stoneMat = new THREE.MeshLambertMaterial({
    map: configureTex(texLoader.load(assetUrl('textures/stone_01/stone_color.png')), {
      anisotropy,
      isColor: true
    }),
    normalMap: configureTex(texLoader.load(assetUrl('textures/stone_01/stone_normal_gl.png')), {
      anisotropy
    }),
    normalScale: new THREE.Vector2(1.25, 1.25),
    vertexColors: true
  });

  const stumpMat = new THREE.MeshLambertMaterial({
    map: configureTex(texLoader.load(assetUrl('textures/bark_01_2k/bark_01_color_2k.png')), {
      anisotropy,
      isColor: true
    }),
    normalMap: configureTex(texLoader.load(assetUrl('textures/bark_01_2k/bark_01_normal_gl_2k.png')), {
      anisotropy
    }),
    normalScale: new THREE.Vector2(1.2, 1.2),
    vertexColors: true
  });

  const gltfLoader = new GLTFLoader(loadingManager);
  const [rlGltf, rcGltf, stGltf] = await Promise.all([
    gltfLoader.loadAsync(assetUrl('models/prop_rock_large.glb')),
    gltfLoader.loadAsync(assetUrl('models/prop_rock_cluster.glb')),
    gltfLoader.loadAsync(assetUrl('models/prop_stump.glb'))
  ]);

  const frustum = buildWidePropFrustum(camera);
  const groveNoise = createNoise2D(seed + 7777);
  const rand = mulberry32(seed + 6103);
  const camX = camera.position.x;
  const camZ = camera.position.z;
  const halfExtent = 185;
  const up = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();
  const alignQuat = new THREE.Quaternion();
  const yawQuat = new THREE.Quaternion();
  const placedPoints = [];

  function isClear(x, z, minDist) {
    for (let i = 0; i < placedPoints.length; i++) {
      const p = placedPoints[i];
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < (minDist + p.r) * (minDist + p.r)) return false;
    }
    return true;
  }

  function scatter(geo, mat, { name, count, scaleMin, scaleMax, minSpacing, sink, alignSlope, nearGroves }) {
    const matrices = [];
    const testPt = new THREE.Vector3();

    for (let attempt = 0; attempt < count * 35 && matrices.length < count; attempt++) {
      const x = (rand() * 2 - 1) * halfExtent;
      const z = (rand() * 2 - 1) * halfExtent;
      if (Math.hypot(x - camX, z - camZ) < 16) continue;

      const y = getHeightAt(x, z);
      testPt.set(x, y + 0.8, z);
      if (!frustum.containsPoint(testPt)) continue;

      const { normal, slope } = sampleNormalAndSlope(getHeightAt, x, z);
      if (slope > 0.72) continue;

      if (nearGroves) {
        const d = groveNoise(x * 0.021, z * 0.021) * 0.5 + 0.5;
        if (d < 0.42) continue;
      }

      if (!isClear(x, z, minSpacing)) continue;

      const scale = scaleMin + rand() * (scaleMax - scaleMin);
      dummy.position.set(x, y - sink, z);
      alignQuat.setFromUnitVectors(up, up.clone().lerp(normal, alignSlope).normalize());
      yawQuat.setFromAxisAngle(up, rand() * Math.PI * 2);
      dummy.quaternion.copy(alignQuat).multiply(yawQuat);
      dummy.scale.set(scale, scale * (0.9 + rand() * 0.2), scale);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      placedPoints.push({ x, z, r: minSpacing * 0.6 });
    }

    if (matrices.length === 0) return null;
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    im.name = name;
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    im.updateMatrix();
    return im;
  }

  const group = new THREE.Group();
  group.name = 'ground_props';
  group.matrixAutoUpdate = false;

  const rlMesh = scatter(extractFirstGeo(rlGltf.scene, 'prop_rock_large'), stoneMat, {
    name: 'props_rock_large',
    count: quality.rockLargeCount ?? 24,
    scaleMin: 0.85,
    scaleMax: 1.55,
    minSpacing: 5.5,
    sink: 0.2,
    alignSlope: 0.45,
    nearGroves: false
  });
  const rcMesh = scatter(extractFirstGeo(rcGltf.scene, 'prop_rock_cluster'), stoneMat, {
    name: 'props_rock_cluster',
    count: quality.rockClusterCount ?? 36,
    scaleMin: 0.85,
    scaleMax: 1.45,
    minSpacing: 3.8,
    sink: 0.14,
    alignSlope: 0.55,
    nearGroves: false
  });
  const stMesh = scatter(extractFirstGeo(stGltf.scene, 'prop_stump'), stumpMat, {
    name: 'props_stump',
    count: quality.stumpCount ?? 18,
    scaleMin: 0.9,
    scaleMax: 1.35,
    minSpacing: 4.5,
    sink: 0.16,
    alignSlope: 0.18,
    nearGroves: true
  });

  if (rlMesh) group.add(rlMesh);
  if (rcMesh) group.add(rcMesh);
  if (stMesh) group.add(stMesh);

  return { group };
}
