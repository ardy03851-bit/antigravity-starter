import * as THREE from 'three';
import { createNoise2D, fbm2D, sampleTerrainHeight } from './noise.js';

function configureTexture(texture, { repeat, anisotropy, isColor = false, aoChannel = false }) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = anisotropy;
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
 * Builds an auto-generated rolling grass terrain mesh with 2K PBR textures
 * and subtle macro vertex-color tinting to break up large-scale repetition.
 */
export function createTerrain({ renderer, loadingManager, seed = 4072 }) {
  const size = 200;
  const segments = 240;
  const textureRepeat = 24;

  const noise = createNoise2D(seed);
  const tintNoise = createNoise2D(seed + 1337);

  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const positions = geometry.attributes.position;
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
  }

  const heightRange = Math.max(maxY - minY, 0.001);
  const hollowColor = new THREE.Color(0.83, 0.89, 0.82);
  const crestColor = new THREE.Color(1.0, 1.0, 0.95);
  const patchTint = new THREE.Color();

  for (let i = 0; i < vertexCount; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const tHeight = (heights[i] - minY) / heightRange;
    const macroPatch = fbm2D(tintNoise, x * 0.035, z * 0.035, { octaves: 3 }) * 0.5 + 0.5;
    const blend = THREE.MathUtils.clamp(tHeight * 0.65 + macroPatch * 0.35, 0, 1);

    patchTint.copy(hollowColor).lerp(crestColor, blend);
    colors[i * 3] = patchTint.r;
    colors[i * 3 + 1] = patchTint.g;
    colors[i * 3 + 2] = patchTint.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());

  const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
  const loader = new THREE.TextureLoader(loadingManager);
  const basePath = '/textures/grass_01_2k';

  const colorMap = configureTexture(loader.load(`${basePath}/grass_01_color_2k.png`), {
    repeat: textureRepeat,
    anisotropy: maxAnisotropy,
    isColor: true
  });
  const normalMap = configureTexture(loader.load(`${basePath}/grass_01_normal_gl_2k.png`), {
    repeat: textureRepeat,
    anisotropy: maxAnisotropy
  });
  const roughnessMap = configureTexture(loader.load(`${basePath}/grass_01_roughness_2k.png`), {
    repeat: textureRepeat,
    anisotropy: maxAnisotropy
  });
  const aoMap = configureTexture(loader.load(`${basePath}/grass_01_ambient_occlusion_2k.png`), {
    repeat: textureRepeat,
    anisotropy: maxAnisotropy,
    aoChannel: true
  });

  const material = new THREE.MeshStandardMaterial({
    map: colorMap,
    normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    aoMap,
    aoMapIntensity: 0.85,
    vertexColors: true
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'grass_terrain';
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  return {
    mesh,
    seed,
    getHeightAt: (x, z) => sampleTerrainHeight(noise, x, z)
  };
}
