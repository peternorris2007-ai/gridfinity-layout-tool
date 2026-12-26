# Planner

The 3D drawer, shared with the photo planner. Plain JavaScript, no build step, served as it is at `/planner/`.

- `core.js`: measuring, packing, export. No DOM.
- `scene.js`: everything drawn with three.js (`vendor/`, pinned copy).
- `view.html`, `view.js`: the turning 3D drawer alone, embedded by the quote tool's client mode.

Fonts and three.js are served from here, so nothing is fetched from another site.
