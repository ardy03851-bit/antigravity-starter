import * as THREE from 'three';

function createOutdoorEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(20, 32, 24);
  const pos = domeGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const zenith = new THREE.Color('#6aa3e6');
  const horizon = new THREE.Color('#e5efe8');
  const ground = new THREE.Color('#3c5228');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = THREE.MathUtils.clamp(pos.getY(i) / 20, -1, 1);
    if (ny >= 0) {
      tmp.copy(horizon).lerp(zenith, Math.pow(ny, 0.65));
    } else {
      tmp.copy(horizon).lerp(ground, Math.pow(-ny, 0.55));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  const sunGlowGeo = new THREE.SphereGeometry(2.2, 16, 16);
  const sunGlowMat = new THREE.MeshBasicMaterial({ color: '#fff4d8' });
  const sunGlow = new THREE.Mesh(sunGlowGeo, sunGlowMat);
  sunGlow.position.set(-12, 13, 6);
  envScene.add(sunGlow);

  const envRT = pmrem.fromScene(envScene, 0.04);

  domeGeo.dispose();
  domeMat.dispose();
  sunGlowGeo.dispose();
  sunGlowMat.dispose();
  pmrem.dispose();

  return envRT;
}

/**
 * Configures atmospheric sky background, distance fog, afternoon sunlight,
 * hemisphere bounce lighting, and procedural outdoor IBL.
 */
export function createLighting(scene, renderer) {
  const skyColor = new THREE.Color('#c9dfec');
  scene.background = skyColor;
  scene.fog = new THREE.FogExp2(skyColor, 0.0055);

  const sun = new THREE.DirectionalLight('#fff3d6', 2.65);
  sun.position.set(-45, 52, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 160;
  sun.shadow.camera.left = -70;
  sun.shadow.camera.right = 70;
  sun.shadow.camera.top = 70;
  sun.shadow.camera.bottom = -70;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  const hemi = new THREE.HemisphereLight('#b8dcff', '#4b5e34', 0.9);
  scene.add(hemi);

  const envRT = createOutdoorEnvironment(renderer);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;

  return { sun, hemi, envRT };
}
