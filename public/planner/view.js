// The turning 3D drawer on its own, for client mode. The quote tool embeds this
// page and sends it the drawer: see src/features/quoting/utils/clientScene.ts.
{
  const canvas = Scene3D?.canvas, orbit = { yaw: -0.5, pitch: 0.9, zoom: 1 };
  let model = null;
  const say = (text) => { const p = document.createElement('p'); p.textContent = text; document.body.append(p); };
  if (canvas) { canvas.tabIndex = 0; canvas.setAttribute('role', 'img'); document.body.append(canvas); } else say('This device cannot draw the 3D view.');

  let raf = 0;
  const draw = () => { raf ||= requestAnimationFrame(() => {
    raf = 0; if (!model || !canvas || !innerWidth || !innerHeight) return;
    Scene3D.render(Scene3D.orbitCamera(orbit, model, innerWidth, innerHeight), innerWidth, innerHeight, Math.min(2, devicePixelRatio || 1));
  }); };

  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.data?.type !== 'drawer-scene' || !canvas) return;
    const { palette, liner, label, ...s } = e.data.scene;
    Core.PALETTE.splice(0, Core.PALETTE.length, ...palette);
    Core.GRID = s.grid;
    model = s; canvas.setAttribute('aria-label', label);
    document.fonts.ready.then(() => { Scene3D.build(s, 'orbit', { liner, contents: true, lift: false, light: 1 }); draw(); });
  });

  const fingers = new Map(), gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const zoom = (k) => { orbit.zoom = Math.min(1.8, Math.max(0.35, orbit.zoom * k)); draw(); };
  const turn = (dx, dy) => { orbit.yaw -= dx; orbit.pitch = Math.min(1.5, Math.max(0.15, orbit.pitch + dy)); draw(); };
  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
    canvas.addEventListener('pointermove', (e) => {
      const p = fingers.get(e.pointerId); if (!p) return;
      const before = fingers.size === 2 ? gap() : 0, dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (before) zoom(before / Math.max(1, gap())); else if (fingers.size === 1) turn(dx * 0.007, dy * 0.006);
    });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => fingers.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
      if (d) { e.preventDefault(); turn(...d); } else if (e.key === '+' || e.key === '=') zoom(0.9); else if (e.key === '-') zoom(1.1);
      else if (e.key === 'Escape') parent.postMessage({ type: 'drawer-scene-escape' }, location.origin);
    });
  }
  addEventListener('resize', draw);
  parent.postMessage({ type: 'drawer-scene-ready' }, location.origin);
}
