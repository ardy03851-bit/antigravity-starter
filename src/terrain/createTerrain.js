import * as THREE from 'three';
import { createNoise2D, fbm2D, sampleTerrainHeight } from './noise.js';
import { assetUrl } from '../utils/assetUrl.js';

function configureTexture(texture, { repeat, anisotropy, isColor = false, aoChannel = false }) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = anisotropy;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if (isColor) {
    texture.colorSpace = THREE.SRGBColorSpace;
  }
  if (aoChannel) {
    texture.channel = 0;
  }
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds an expansive sculpted rolling grass terrain mesh using ultra-fast
 * MeshLambertMaterial with 2K color, OpenGL normal, and AO maps.
 */
export function createTerrain({ renderer, loadingManager, quality, seed = 4072 }) {
  const size = 560;
  const segments = quality.terrainSegments;
  const textureRepeat = 56;

  const noise = createNoise2D(seed);
  const tintNoise = createNoise2D(seed + 1337);
  const warpNoise = createNoise2D(seed + 4242);

  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
  const uvs = geometry.attributes.uv;
  const vertexCount = positions.count;
  const colors = new Float32Array(vertexCount * 3);

  let minY = Infinity;
  let maxY = -Infinity;
  const heights = new Float32Array(vertexCount);

  for (let i = 0; i < vertexCount; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const y = sampleTerrainHeight(noise, x, z);
    positions.setY(i, y);
    heights[i] = y;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    const warpU = warpNoise(x * 0.018, z * 0.018) * 0.0052;
    const warpV = warpNoise(x * 0.018 + 91.3, z * 0.018 - 44.7) * 0.0052;
    uvs.setXY(i, uvs.getX(i) + warpU, uvs.getY(i) + warpV);
  }
  uvs.needsUpdate = true;

  const heightRange = Math.max(maxY - minY, 0.001);
  const hollowColor = new THREE.Color(0.74, 0.82, 0.74);
  const crestColor = new THREE.Color(1.0, 1.0, 0.93);
  const patchTint = new THREE.Color();

  for (let i = 0; i < vertexCount; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const tHeight = (heights[i] - minY) / heightRange;
    const macroPatch = fbm2D(tintNoise, x * 0.032, z * 0.032, { octaves: 3 }) * 0.5 + 0.5;
    const blend = THREE.MathUtils.clamp(tHeight * 0.72 + macroPatch * 0.28, 0, 1);

    patchTint.copy(hollowColor).lerp(crestColor, blend);
    colors[i * 3] = Math.min(patchTint.r, 1.0);
    colors[i * 3 + 1] = Math.min(patchTint.g, 1.0);
    colors[i * 3 + 2] = Math.min(patchTint.b, 1.0);
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeTangents();
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());

  const anisotropy = quality.anisotropy ?? Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const loader = new THREE.TextureLoader(loadingManager);
  const basePath = 'textures/grass_01_2k';

  const colorMap = configureTexture(loader.load(assetUrl(`${basePath}/grass_01_color_2k.png`)), {
    repeat: textureRepeat,
    anisotropy,
    isColor: true
  });
  const normalMap = configureTexture(loader.load(assetUrl(`${basePath}/grass_01_normal_gl_2k.png`)), {
    repeat: textureRepeat,
    anisotropy
  });
  const aoMap = configureTexture(loader.load(assetUrl(`${basePath}/grass_01_ambient_occlusion_2k.png`)), {
    repeat: textureRepeat,
    anisotropy,
    aoChannel: true
  });

  const material = new THREE.MeshLambertMaterial({
    map: colorMap,
    normalMap,
    normalMapType: THREE.TangentSpaceNormalMap,
    normalScale: new THREE.Vector2(1.55, 1.55),
    aoMap,
    aoMapIntensity: 0.95,
    vertexColors: true
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'grass_terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  return {
    mesh,
    seed,
    size,
    textureRepeat,
    heightRange: { minY, maxY },
    tintNoise,
    getHeightAt: (x, z) => sampleTerrainHeight(noise, x, z)
  };
}
