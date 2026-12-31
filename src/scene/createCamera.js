import * as THREE from 'three';

/**
 * Creates a locked elevated 3/4 perspective camera tilted down at 45 degrees
 * and offset slightly to the side (32 degree azimuth).
 */
export function createCamera(aspect, targetY = 0) {
  const camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 360);

  const distance = 38;
  const pitch = THREE.MathUtils.degToRad(45);
  const azimuth = THREE.MathUtils.degToRad(32);

  const horizontalDist = distance * Math.cos(pitch);
  const x = horizontalDist * Math.sin(azimuth);
  const y = targetY + distance * Math.sin(pitch);
  const z = horizontalDist * Math.cos(azimuth);

  camera.position.set(x, y, z);
  camera.lookAt(0, targetY, 0);

  return camera;
}
