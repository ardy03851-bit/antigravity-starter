import './styles/main.css';
import * as THREE from 'three';
import { createTerrain } from './terrain/createTerrain.js';
import { createCamera } from './scene/createCamera.js';
import { createLighting } from './scene/createLighting.js';

const canvas = document.getElementById('game-canvas');
const loadingOverlay = document.getElementById('loading-overlay');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const loadingManager = new THREE.LoadingManager();
loadingManager.onLoad = () => {
  requestAnimationFrame(() => {
    loadingOverlay?.classList.add('is-loaded');
  });
};
loadingManager.onError = (url) => {
  console.error('Failed to load asset:', url);
};

const scene = new THREE.Scene();
createLighting(scene, renderer);

const terrain = createTerrain({ renderer, loadingManager, seed: 4072 });
scene.add(terrain.mesh);

const centerGroundY = terrain.getHeightAt(0, 0);
const camera = createCamera(window.innerWidth / window.innerHeight, centerGroundY);

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
}

window.addEventListener('resize', handleResize);

function renderLoop() {
  requestAnimationFrame(renderLoop);
  renderer.render(scene, camera);
}

renderLoop();
