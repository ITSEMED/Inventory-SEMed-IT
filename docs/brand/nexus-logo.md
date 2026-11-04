
# Nexus logo — Chamfer

| File | Use |
|---|---|
| nexus-wordmark-platinum.svg | Dark backgrounds (Satin + edge highlight) |
| nexus-wordmark-titanium.svg | Light backgrounds |
| nexus-wordmark-black.svg / -white.svg | One colour: PDF, print, QR labels, stamps |
| nexus-wordmark-currentcolor.svg | Inline SVG in the app header; takes the CSS `color` |
| nexus-symbol-currentcolor.svg | X hub symbol alone, inline, takes `color` |
| nexus-icon-dark.svg / -light.svg | App icon on chamfered tile |
| favicon.svg | Browser tab icon (heavier strokes for 16–32px) |

Rules
- Wordmark aspect ratio 853:100. Minimum width 96px; below ~120px use the one-colour file.
- Clear space: at least half the letter height on every side.
- Gradient files use internal ids (`nx-g`, `nx-clip`, `nx-s`, `nx-glow`, `nx-edge`). When inlining more than one copy on the same page, use `<img>` or rename the ids to avoid clashes.
- `currentColor` files only follow CSS colour when inlined (or used as a React component), not via `<img>`.
