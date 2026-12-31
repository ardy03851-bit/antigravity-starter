const GRAD2 = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + t * (b - a);
}

/**
 * Creates a deterministic seeded 2D gradient noise function returning values in [-1, 1].
 */
export function createNoise2D(seed = 4072) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    p[i] = i;
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }

  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
  }

  return function noise2D(x, z) {
    const xi = Math.floor(x) & 255;
    const zi = Math.floor(z) & 255;
    const xf = x - Math.floor(x);
    const zf = z - Math.floor(z);

    const u = fade(xf);
    const v = fade(zf);

    const aa = perm[perm[xi] + zi] & 7;
    const ab = perm[perm[xi] + zi + 1] & 7;
    const ba = perm[perm[xi + 1] + zi] & 7;
    const bb = perm[perm[xi + 1] + zi + 1] & 7;

    const gaa = GRAD2[aa];
    const gab = GRAD2[ab];
    const gba = GRAD2[ba];
    const gbb = GRAD2[bb];

    const dotAA = gaa[0] * xf + gaa[1] * zf;
    const dotBA = gba[0] * (xf - 1) + gba[1] * zf;
    const dotAB = gab[0] * xf + gab[1] * (zf - 1);
    const dotBB = gbb[0] * (xf - 1) + gbb[1] * (zf - 1);

    const x1 = lerp(dotAA, dotBA, u);
    const x2 = lerp(dotAB, dotBB, u);
    return lerp(x1, x2, v);
  };
}

/**
 * Multi-octave fractal Brownian motion (fBm) in 2D.
 */
export function fbm2D(noise, x, z, { octaves = 4, lacunarity = 2.0, gain = 0.5 } = {}) {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    sum += amplitude * noise(x * frequency, z * frequency);
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return sum / norm;
}

/**
 * Samples sculpted 3D rolling meadow hills, ridges, and valleys at world coordinates (x, z).
 */
export function sampleTerrainHeight(noise, x, z) {
  const macroWave =
    Math.sin(x * 0.02 + 0.5) * Math.cos(z * 0.018 - 0.3) * 3.2;
  const primaryHills = noise(x * 0.015, z * 0.015) * 10.5;
  const ridgeRaw = 1.0 - Math.abs(noise(x * 0.026 + 11.4, z * 0.026 - 7.8));
  const ridges = (ridgeRaw * ridgeRaw - 0.45) * 5.8;
  const secondaryHills = noise(x * 0.055 + 17.3, z * 0.055 - 9.1) * 2.2;
  const swells = noise(x * 0.12 - 31.7, z * 0.12 + 23.4) * 0.55;
  const micro = noise(x * 0.26 + 47.2, z * 0.26 - 53.8) * 0.16;

  return macroWave + primaryHills + ridges + secondaryHills + swells + micro;
}
