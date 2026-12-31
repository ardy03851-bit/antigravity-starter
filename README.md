# antigravity-starter

Minimal 3D WebGL + CSS indie-game terrain base built with Three.js and Vite.

## Current Base

- **Procedural grass terrain**: Seeded multi-octave 2D noise generating smooth rolling meadow hills with subtle macro vertex-color variation.
- **2K PBR grass material**: Uses OpenGL normal, color, roughness, and ambient occlusion textures (`public/textures/grass_01_2k/`).
- **Locked elevated camera**: Fixed 3/4 view pitched at 45° and offset slightly to the side (no movement controls yet).
- **Atmospheric lighting**: Directional afternoon sunlight with soft shadows, hemisphere sky/ground fill, distance fog, and procedural outdoor IBL.
- **CSS viewport framing**: Subtle radial vignette, smooth loading fade-out overlay, and a minimal status badge.

## Run Locally

```bash
npm install
npm run dev
```
