import * as THREE from 'three';

/**
 * Creates a locked scenic elevated 3/4 perspective camera (25 degree pitch,
 * 32 degree side azimuth) overlooking rolling hills, waving grass, and trees.
 */
export function createCamera(aspect, targetY = 0) {
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.5, 700);

  const distance = 76;
  const pitch = THREE.MathUtils.degToRad(25);
  const azimuth = THREE.MathUtils.degToRad(32);
  const lookTargetY = targetY + 3.2;

  const horizontalDist = distance * Math.cos(pitch);
  const x = horizontalDist * Math.sin(azimuth);
  const y = lookTargetY + distance * Math.sin(pitch);
  const z = horizontalDist * Math.cos(azimuth);

  camera.position.set(x, y, z);
  camera.lookAt(0, lookTargetY, 0);

  return camera;
}
