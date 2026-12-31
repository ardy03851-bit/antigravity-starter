# antigravity-starter

Stylized 3D WebGL indie-game terrain scene built with Three.js, Vite, and Blender.

**Live demo:** https://ardy03851-bit.github.io/antigravity-starter/

## Features

- **Sculpted procedural terrain**: Rolling meadow hills, ridges, and valleys with 2K stylized PBR grass maps (`grass_01_2k`).
- **Dual-LOD GPU waving grass**: 28,000 frustum-packed tufts (84,000 blades) on PC / 13,000 on iPad with zero texture fetches, rolling wind waves, and baked analytical hill & tree shadows.
- **3 Blender-authored tree variants** (`tree_oak`, `tree_tall`, `tree_wide`): Flared-root 2K bark trunks and soft painterly foliage clouds waving cleanly in sync with the wind.
- **Stylized ground props & spring plants**: Mossy boulder slabs, meadow stone clusters, weathered bark stumps, and waving pink spring wildflower bud sprigs.
- **PC & iPad optimizations**: Adaptive quality profiles, static baked shadow maps, Lambert PBR shading, frustum culling, visibility pause, and focus-aware frame pacing.

## Run Locally

```bash
npm install
npm run dev
```
