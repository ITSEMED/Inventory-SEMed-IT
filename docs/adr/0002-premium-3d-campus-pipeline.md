# Premium 3D campus rendering pipeline

The campus topology (`campus-scene.ts`) renders through an `EffectComposer` pipeline — `RenderPass` → `UnrealBloomPass` → `OutputPass` — with ACES filmic tone mapping + sRGB output, a PMREM `RoomEnvironment` for glass reflections, soft `PCFSoftShadowMap` directional shadows (with a `ShadowMaterial` catcher plane), and a `Reflector` wet-floor ground. We chose this "max fidelity" path deliberately over the previous plain single-pass renderer because the fake glow (additive sprites + edge lines) blooms for free and the digital-twin look is a primary UX goal.

## Considered options
- **Plain `renderer.render()` (previous)** — cheapest, but flat: no reflections, no real glow, no shadows.
- **Balanced (bloom + tone mapping only)** — most of the visual win at lower cost; rejected because the user explicitly asked for maximum depth.

## Consequences
- Higher GPU cost per frame (bloom pass + reflector re-renders the scene + shadow map). Acceptable on target hardware; every premium feature is wrapped in try/catch and falls back (composer→direct render, reflector→flat plane, env→none) so weak WebGL still runs.
- Tone mapping is applied by `OutputPass` reading `renderer.toneMapping` — do **not** also tone-map in a custom shader or it double-applies.
- On resize, both `composer.setSize` and `bloom.setSize` must be updated alongside the renderer; on unmount, `composer`/`reflector`/`envRT` need explicit disposal (scene.traverse does not cover them).
