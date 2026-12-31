import './styles/main.css';
import * as THREE from 'three';
import { detectQualityProfile } from './utils/qualityProfile.js';
import { createTerrain } from './terrain/createTerrain.js';
import { createTrees } from './terrain/createTrees.js';
import { createProps } from './terrain/createProps.js';
import { createPlants } from './terrain/createPlants.js';
import { createGrassField } from './terrain/createGrassField.js';
import { createCamera } from './scene/createCamera.js';
import { createLighting } from './scene/createLighting.js';

const canvas = document.getElementById('game-canvas');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance'
});

const quality = detectQualityProfile(renderer);

renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = quality.shadowType;
renderer.shadowMap.autoUpdate = false;

const loadingManager = new THREE.LoadingManager();
loadingManager.onLoad = () => {
  renderer.shadowMap.needsUpdate = true;
};
loadingManager.onError = (url) => {
  console.error('Failed to load asset:', url);
};

const scene = new THREE.Scene();
const lighting = createLighting(scene, renderer, quality);

const terrain = createTerrain({ renderer, loadingManager, quality, seed: 4072 });
scene.add(terrain.mesh);

const centerGroundY = terrain.getHeightAt(0, 0);
const camera = createCamera(window.innerWidth / window.innerHeight, centerGroundY);

const grassField = createGrassField({
  camera,
  getHeightAt: terrain.getHeightAt,
  terrainSize: terrain.size,
  heightRange: terrain.heightRange,
  tintNoise: terrain.tintNoise,
  sunDir: lighting.sunDir,
  quality,
  seed: terrain.seed
});
scene.add(grassField.mesh);

const plants = createPlants({
  camera,
  getHeightAt: terrain.getHeightAt,
  sunDir: lighting.sunDir,
  loadingManager,
  quality,
  seed: terrain.seed
});
scene.add(plants.group);

renderer.shadowMap.needsUpdate = true;

let updateTreeWind = null;

createTrees({
  renderer,
  camera,
  getHeightAt: terrain.getHeightAt,
  loadingManager,
  quality,
  seed: terrain.seed
})
  .then(({ group, updateWind, treeColliders }) => {
    scene.add(group);
    updateTreeWind = updateWind;
    grassField.applyTreeShadows(treeColliders);
    plants.applyTreeShadows(treeColliders);
    renderer.shadowMap.needsUpdate = true;
  })
  .catch((err) => {
    console.error('Failed to generate trees:', err);
  });

createProps({
  renderer,
  camera,
  getHeightAt: terrain.getHeightAt,
  loadingManager,
  quality,
  seed: terrain.seed
})
  .then(({ group }) => {
    scene.add(group);
    renderer.shadowMap.needsUpdate = true;
  })
  .catch((err) => {
    console.error('Failed to generate props:', err);
  });

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
  renderer.setSize(width, height);
}

window.addEventListener('resize', handleResize);

// Focus-aware compositor pacing: stay ultra-responsive when unfocused/typing while waving smoothly
let isFocused = document.hasFocus();
let isHovered = false;
window.addEventListener('focus', () => { isFocused = true; });
window.addEventListener('blur', () => { isFocused = false; });
canvas.addEventListener('pointerenter', () => { isHovered = true; });
canvas.addEventListener('pointerleave', () => { isHovered = false; });

let rafId = null;
let lastTime = performance.now();
let lastRenderTime = lastTime;
let elapsed = 0;
let avgFrameMs = 16.67;
let adaptiveMinInterval = 0;

window.__sceneStats = () => ({
  tier: quality.tier,
  dpr: Number(renderer.getPixelRatio().toFixed(2)),
  calls: renderer.info.render.calls,
  triangles: renderer.info.render.triangles,
  grassCount: grassField.count,
  avgFrameMs: Number(avgFrameMs.toFixed(2)),
  fps: Math.round(1000 / Math.max(avgFrameMs, 0.1))
});

function renderFrame(now) {
  rafId = requestAnimationFrame(renderFrame);

  const unfocusedInterval = isFocused || isHovered ? 0 : 55; // ~18fps when user types elsewhere
  const minInterval = Math.max(adaptiveMinInterval, unfocusedInterval);
  if (minInterval > 0 && now - lastRenderTime < minInterval) {
    return;
  }

  const rawDt = now - lastTime;
  const dt = Math.min(rawDt * 0.001, 0.05);
  lastTime = now;
  lastRenderTime = now;

  if ((isFocused || isHovered) && rawDt > 0 && rawDt < 250) {
    avgFrameMs = avgFrameMs * 0.9 + rawDt * 0.1;
    if (avgFrameMs > 24) adaptiveMinInterval = 31;
    else if (avgFrameMs < 15) adaptiveMinInterval = 0;
  }

  elapsed += dt;

  grassField.update(elapsed);
  plants.update(elapsed);
  if (updateTreeWind) {
    updateTreeWind(elapsed);
  }

  renderer.render(scene, camera);
}

function handleVisibilityChange() {
  if (document.hidden) {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  } else if (rafId === null) {
    lastTime = performance.now();
    lastRenderTime = lastTime;
    rafId = requestAnimationFrame(renderFrame);
  }
}

document.addEventListener('visibilitychange', handleVisibilityChange);
rafId = requestAnimationFrame(renderFrame);
