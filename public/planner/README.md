# Planner

The photo planner and its 3D drawer. Plain JavaScript, no build step, served as it is at `/planner/`.

- `core.js`: measuring, packing, export. No DOM.
- `scene.js`: everything drawn with three.js (`vendor/`, pinned copy).
- `index.html`, `app.js`, `style.css`: the photo planner. The quote tool opens it in a frame and hands it a `plannerHost`, see `src/features/quoting/components/PhotoPlanner`. On its own it only links to the layout tool.
- `view.html`, `view.js`: the turning 3D drawer alone, embedded by the quote tool's client mode.

Fonts and three.js are served from here, so nothing is fetched from another site.
