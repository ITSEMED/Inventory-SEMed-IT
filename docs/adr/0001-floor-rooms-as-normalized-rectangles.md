# Floor rooms stored as normalized rectangles

Rooms drawn on a Floor are persisted as axis-aligned rectangles in **normalized 0..1** coordinates (`FloorRoom.x/y/w/h`), not as free-form polygons and not in meters. This was chosen so the existing SVG + three.js renderers (which already consume rectangular `Room[]` and normalize by a fixed building size) work unchanged, and so a drawn plan is resolution- and building-size-independent. On read, rooms are scaled to the legacy renderer's coordinate space using the fixed `BUILDING` constant (26×15 m); a Site's own `buildingW/buildingH` only drive the editor's aspect ratio and the 3D footprint.

## Considered options

- **Free-form polygons** (true "trace-any-shape") — rejected for now: would require rewriting every renderer (2D SVG, 2.5D isometric SVG, three.js line loops) and a harder editor. Revisit if L-shaped rooms are needed.
- **Meters, per-building** — rejected: rooms would need re-scaling whenever a building's dimensions change, and every renderer already normalizes anyway.

## Consequences

- Rooms are always rectangular; non-rectangular rooms must be approximated with multiple rectangles.
- The building `Outline` (wall boundary) *is* a polygon, so non-rectangular building footprints are still possible even though rooms are not.
- Legacy building 115's hardcoded plan (`floor-config.ts`, in meters) remains the fallback when a Floor has no `FloorRoom` rows, so it must stay consistent with the fixed 26×15 `BUILDING` constant.
