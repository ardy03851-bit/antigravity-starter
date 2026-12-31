import * as THREE from 'three';

function createSkyDome(sunDir) {
  const geo = new THREE.SphereGeometry(520, 24, 16);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const horizon = new THREE.Color('#d4e8f2');
  const midSky = new THREE.Color('#7eb8eb');
  const zenith = new THREE.Color('#4c8ed4');
  const sunGlow = new THREE.Color('#fff2cf');
  const dir = new THREE.Vector3();
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    const h = THREE.MathUtils.clamp(dir.y, 0, 1);

    if (h < 0.28) {
      tmp.copy(horizon).lerp(midSky, Math.pow(h / 0.28, 0.85));
    } else {
      tmp.copy(midSky).lerp(zenith, Math.pow((h - 0.28) / 0.72, 0.75));
    }

    const sunDot = Math.max(dir.dot(sunDir), 0);
    const glow = Math.pow(sunDot, 7) * 0.42 + Math.pow(sunDot, 28) * 0.35;
    tmp.lerp(sunGlow, THREE.MathUtils.clamp(glow, 0, 0.65));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false
  });

  const sky = new THREE.Mesh(geo, mat);
  sky.name = 'sky_dome';
  sky.matrixAutoUpdate = false;
  sky.updateMatrix();
  return sky;
}

/**
 * Configures lightweight sky dome, horizon fog, static directional sunlight
 * shadows, and hemisphere fill (no heavy PMREM cubemap needed for Lambert PBR).
 */
export function createLighting(scene, renderer, quality) {
  const skyColor = new THREE.Color('#cbe2ef');
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(skyColor, 0.0052);

  const sunPos = new THREE.Vector3(-95, 42, 35);
  const sunDir = sunPos.clone().normalize();

  const skyDome = createSkyDome(sunDir);
  scene.add(skyDome);

  const sun = new THREE.DirectionalLight('#ffefd2', 3.4);
  sun.position.copy(sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -175;
  sun.shadow.camera.right = 175;
  sun.shadow.camera.top = 175;
  sun.shadow.camera.bottom = -175;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight('#9cc8f5', '#2b3d22', 0.72);
  scene.add(hemi);

  return { sun, hemi, skyDome, sunDir };
}
