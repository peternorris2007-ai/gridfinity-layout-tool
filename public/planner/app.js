{
  const $ = (id) => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
  const frame = $('frame'), photo = $('photo'), flat = $('flat'), marks = $('marks'), plan = $('plan');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = Scene3D?.canvas;
  if (gl) { gl.id = 'gl'; photo.after(gl); }
  // Set on the frame by the quote tool, see src/features/quoting/components/PhotoPlanner. Null when this page is open on its own.
  const host = window.frameElement?.plannerHost ?? null;

  // ---- state. Everything in S is plain JSON; the picture itself lives in `photo`.
  const fresh = () => ({ name: 'My drawer', sample: false, img: { w: 0, h: 0 }, corners: [], moved: [], front: false, refs: [], level: 'rim', H: 90, typed: {}, half: true, items: Core.presetItems('Cutlery'), touched: false, bins: [], levels: 1, opts: {}, lift: false, contents: true, liner: 'White', light: 1 });
  const PHOTO = 'As in the photo';
  let autoView = false; // 3D is shown only because the frame is not placed yet
  let S = fresh(), M = null, step = 'photo', view = 'photo', sel = null, lv = 0, nextId = 1, dirty3d = true, undo = [], redo = [];
  const orbit = { yaw: -0.55, pitch: 0.85, zoom: 1 };

  let toastT;
  const toast = (t) => { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(() => $('toast').textContent = '', 5000); };
  const mm = (v) => Math.round(v);

  // ---- measuring and fitting
  function recompute() {
    const r = Core.measure(S);
    M = null;
    if (r.error) { S.error = r.error; }
    else if (r.W < 60 || r.D < 60 || r.W > 2100 || r.D > 2100) S.error = `That works out at ${mm(r.W)} × ${mm(r.D)} mm, which can't be right. Check the marks and the distance.`;
    else {
      S.error = '';
      const fx = Core.fit(r.W, S.half), fy = Core.fit(r.D, S.half);
      M = { ...r, nx: fx.n, ny: fy.n, slackX: fx.slack, slackY: fy.slack, fx, fy };
      refit();
    }
    dirty3d = true;
  }
  const mocked = () => step === 'mockup' || step === 'client';
  const topOf = () => Core.maxBinHeight(S.H, S.opts), most = () => Math.max(1, Math.min(3, Math.floor(topOf() / 3)));
  function refit() {
    const top = topOf();
    S.levels = Math.min(S.levels, Math.max(most(), 1 + Math.max(0, ...S.bins.map(Core.level)))); lv = Math.min(lv, S.levels - 1);
    if (!S.touched) {
      if (S.preset) S.items = Core.presetFor(S.preset, M.nx, M.ny, top, Math.min(S.levels, most()));
      const a = Core.arrangeLevels(S.items, M.nx, M.ny, top, S.levels = Math.min(S.levels, most()));
      // Arranging again keeps the features and colour a group already had.
      const had = new Map(S.bins.map((b) => [b.label, b]));
      S.bins = a.bins.map((b) => { const p = had.get(b.label); return { ...b, ...(p && { color: p.color, o: { ...p.o } }), id: nextId++ }; }); S.left = a.left; sel = null;
    } else {
      const before = S.bins.length, fits = Core.settle(S.bins.filter((b) => Core.inside(b, M.nx, M.ny)), top);
      S.bins = fits.bins;
      S.left = before > S.bins.length ? [`${before - S.bins.length} bins that do not fit the new size`] : [];
    }
  }
  let live = null; // the layout while a bin is being dragged
  const model = () => ({ ...M, H: S.H, level: S.level, raised: S.lift && S.levels > 1, bins: live || S.bins, name: S.name, levels: S.levels, opts: S.opts });

  // ---- layout history
  const snap = () => JSON.stringify({ bins: S.bins, items: S.items, touched: S.touched, left: S.left, levels: S.levels, opts: S.opts, preset: S.preset });
  function edit(fn) { undo.push(snap()); if (undo.length > 100) undo.shift(); redo = []; fn();
    const fits = M && Core.settle(S.bins, topOf());
    if (fits?.out.length) { Object.assign(S, JSON.parse(undo.pop())); if (!S.bins.some((b) => b.id === sel)) sel = null; toast('There is no height left for that. Make the bins below it lower first.'); }
    else if (fits) S.bins = fits.bins;
    lv = Math.min(lv, S.levels - 1); changed(); }
  function step_(from, to) { if (!from.length) return; to.push(snap()); Object.assign(S, JSON.parse(from.pop())); if (M) S.bins = S.bins.filter((b) => Core.inside(b, M.nx, M.ny)); if (!S.bins.some((b) => b.id === sel)) sel = null; lv = Math.min(sel ? Core.level(cur()) : lv, S.levels - 1); changed(); }
  function changed() { dirty3d = true; draw(); keepDraft(); }

  // ---- frame size
  function place() {
    if (step === 'client') return placeTwo();
    $('stage').style.paddingTop = '';
    const st = $('stage').getBoundingClientRect(), free = mocked() && view === 'orbit';
    const pad = step === 'layout' ? 30 : step === 'measure' ? 14 : 0, W = st.width - pad * 2, Hh = st.height - pad * 2;
    let a = free ? W / Hh : step === 'layout' && M ? M.W / M.D : S.img.w / S.img.h;
    if (!(a > 0)) a = 1;
    const w = Math.min(W, Hh * a);
    frame.style.width = w + 'px'; frame.style.height = w / a + 'px';
    return [w, w / a];
  }

  // Client view: the plan and the mockup side by side, or one above the other when upright.
  function placeTwo() {
    const all = $('stage').getBoundingClientRect(), wide = all.width > all.height, st = { width: all.width, height: all.height - (wide ? 92 : 112) }, gap = 28, W = wide ? (st.width - gap * 3) / 2 : st.width - gap * 2, H = wide ? st.height - gap * 2 : (st.height - gap * 3) / 2;
    $('stage').classList.toggle('upright', !wide); $('stage').style.paddingTop = wide ? '' : '112px';
    const size = (e, a) => { const w = Math.min(W, H * a); e.style.width = w + 'px'; e.style.height = w / a + 'px'; return [w, w / a]; };
    size(frame, M.W / M.D); return size($('frame2'), view === 'orbit' ? W / H : S.img.w / S.img.h);
  }
  function draw() {
    document.body.dataset.step = step;
    document.body.classList.toggle('unplaced', !placed());
    document.body.classList.toggle('orbit', mocked() && view === 'orbit');
    drawPicker();
    const [w, h] = place();
    document.querySelectorAll('[data-panel]').forEach((p) => p.hidden = p.dataset.panel !== step);
    document.querySelectorAll('nav button').forEach((b) => b.dataset.go === step ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
    $('tag').textContent = step === 'photo' && S.sample ? 'Sample drawer. Drag to compare.' : step === 'photo' && S.borrowed ? `This is still the photo of drawer 1` : step === 'photo' && !placed() ? 'Next: Size, and tap the drawer\'s corners' : mocked() && view === 'orbit' ? 'Drag to turn, pinch or scroll to zoom' : '';
    $('toSample').hidden = S.sample;
    if (step === 'measure') { drawMarks(w); drawMeasure(); }
    if (step === 'layout' || step === 'client') drawPlan();
    if (step === 'client') drawClient();
    if (step === 'mockup') drawMockup();
    if (step === 'photo' ? placed() : mocked()) draw3d(w, h);
  }

  let built = '';
  function draw3d(w, h, ratio = Math.min(2, devicePixelRatio || 1)) {
    if (!Scene3D) { $('tag').textContent = 'This browser cannot draw in 3D, so the mockup is not available.'; return false; }
    if (!M) { gl.style.visibility = 'hidden'; $('tag').textContent = S.error || ''; return false; }
    const free = mocked() && view === 'orbit', mode = free ? 'orbit' : 'photo', s = model();
    const p = !free && Core.pose(S.corners, M.W, M.D, S.img);
    if (dirty3d || built !== mode) { Scene3D.build(s, mode, { ...S, wood: S.liner === PHOTO ? woodInPhoto() : null }); dirty3d = false; built = mode; }
    gl.style.visibility = '';
    Scene3D.render(free ? Scene3D.orbitCamera(orbit, s, w, h) : Scene3D.photoCamera(p, S.img), w, h, ratio);
    return true;
  }
  let raf = 0;
  const soon = () => { raf ||= requestAnimationFrame(() => { raf = 0; draw(); }); };

  // ---- SVG helper; attribute values and text only, never markup
  function el(parent, tag, at = {}, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in at) e.setAttribute(k, at[k]);
    if (text !== undefined) e.textContent = text;
    parent.append(e);
    return e;
  }

  // ---- step 2: marks on the photo
  function drawMarks(w) {
    const k = S.img.w / w;
    marks.setAttribute('viewBox', `0 0 ${S.img.w} ${S.img.h}`);
    const focus = document.activeElement?.dataset?.pt;
    marks.replaceChildren();
    const c = S.corners;
    el(marks, 'path', { d: `M0 0H${S.img.w}V${S.img.h}H0ZM${c.map((p) => p.join(' ')).join('L')}Z`, fill: '#000', 'fill-opacity': 0.38, 'fill-rule': 'evenodd' });
    el(marks, 'path', { d: `M${c.map((p) => p.join(' ')).join('L')}Z`, fill: 'none', stroke: '#ecd49a', 'stroke-width': 2.5 * k });
    el(marks, 'path', { d: `M${c[0].join(' ')}L${c[1].join(' ')}`, stroke: '#ecd49a', 'stroke-width': 6 * k });
    const mid = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    el(marks, 'text', { x: mid[0], y: mid[1] + 20 * k, 'text-anchor': 'middle', 'font-size': 15 * k, fill: '#fff', stroke: '#000', 'stroke-width': 3 * k, 'paint-order': 'stroke' }, 'front');
    [1, 2, 3].forEach((i) => {
      const a = c[i], b = c[(i + 1) % 4], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, g = el(marks, 'g', { tabindex: 0, role: 'button', 'aria-label': `Make the ${['', 'right', 'back', 'left'][i]} edge the front`, 'data-edge': i, style: 'cursor:pointer' });
      el(g, 'rect', { x: x - 32 * k, y: y - 22 * k, width: 64 * k, height: 44 * k, fill: '#0000' });
      el(g, 'rect', { x: x - 27 * k, y: y - 13 * k, width: 54 * k, height: 26 * k, rx: 13 * k, fill: '#081e22', 'fill-opacity': 0.82, stroke: '#ecd49a', 'stroke-width': 1.2 * k });
      el(g, 'text', { x, y: y + 4.5 * k, 'text-anchor': 'middle', 'font-size': 13 * k, fill: '#f7f3ea' }, 'front?');
    });
    if (!typedBoth()) S.refs.forEach((r, i) => {
      el(marks, 'path', { d: `M${r.a.join(' ')}L${r.b.join(' ')}`, stroke: '#d92f1c', 'stroke-width': 2.5 * k });
      if (r.mm > 0) el(marks, 'text', { x: (r.a[0] + r.b[0]) / 2, y: (r.a[1] + r.b[1]) / 2 - 12 * k, 'text-anchor': 'middle', 'font-size': 17 * k, fill: '#fff', stroke: '#a81f0f', 'stroke-width': 4 * k, 'paint-order': 'stroke' }, `${r.mm} mm`);
      ['a', 'b'].forEach((e) => grip(r[e], `r${i}${e}`, '#d92f1c', `Tape mark ${i * 2 + (e === 'a' ? 1 : 2)}`));
    });
    ['Front left', 'Front right', 'Back right', 'Back left'].forEach((n, i) => grip(c[i], 'c' + i, '#ecd49a', n + ' corner', !S.moved[i]));
    function grip([x, y], id, color, label, loose) {
      const g = el(marks, 'g', { tabindex: 0, role: 'button', 'aria-label': `${label}, use arrow keys to nudge`, 'data-pt': id, style: 'cursor:grab' });
      el(g, 'circle', { cx: x, cy: y, r: 23 * k, fill: '#0000' });
      el(g, 'circle', { cx: x, cy: y, r: 10 * k, fill: color, 'fill-opacity': 0.25, stroke: '#000', 'stroke-opacity': 0.5, 'stroke-width': 5 * k });
      el(g, 'circle', { cx: x, cy: y, r: 10 * k, fill: 'none', stroke: color, 'stroke-width': 3 * k, ...(loose && { 'stroke-dasharray': `${5 * k} ${4 * k}` }) });
      el(g, 'circle', { cx: x, cy: y, r: 1.6 * k, fill: color });
      if (id === focus) g.focus();
    }
  }
  const point = (id) => id[0] === 'c' ? S.corners[+id[1]] : S.refs[+id[1]][id[2]];
  function nudge(id, dx, dy) {
    const p = point(id);
    p[0] = Math.min(S.img.w, Math.max(0, p[0] + dx)); p[1] = Math.min(S.img.h, Math.max(0, p[1] + dy));
    if (id[0] === 'c') S.moved[+id[1]] = true;
    recompute();
  }
  // Makes this edge the front and turns the photo until the front is at the bottom. The measured sizes stay as typed.
  function setFront(edge) {
    const untouched = !S.moved.some(Boolean);
    S.corners = Core.turnTo(S.corners, edge); S.moved = Core.turnTo(Array.from({ length: 4 }, (_, i) => !!S.moved[i]), edge);
    turnPhoto(Core.quarterTurns(S.corners));
    if (untouched) S.corners = startCorners(S.img.w, S.img.h);
    recompute();
  }
  const placed = () => [0, 1, 2, 3].every((i) => S.moved[i]);
  // Once every corner is placed the photo itself shows whether the front is on a side. A front that was picked by hand stays.
  function guessFront() {
    if (S.front || S.guessed || !M || !typedBoth() || !placed() || !Core.match(S.corners, M.W, M.D, S.img).turned) return;
    setFront(Core.likelySide(S.corners)); S.guessed = true;
  }
  function turnPhoto(quarters) {
    for (let n = 0; n < quarters; n++) {
      const { w, h } = S.img, c = document.createElement('canvas'), z = ([x, y]) => [h - y, x]; c.width = w; c.height = h; c.getContext('2d').drawImage(photo, 0, 0);
      photo.width = h; photo.height = w;
      const x = photo.getContext('2d', { willReadFrequently: true }); x.translate(h, 0); x.rotate(Math.PI / 2); x.drawImage(c, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
      S.img = { ...S.img, w: h, h: w }; S.corners = S.corners.map(z); S.refs = S.refs.map((r) => ({ ...r, a: z(r.a), b: z(r.b) }));
    }
    if (quarters) { S.stamp = Date.now(); built = ''; drawRefs(); }
  }
  let drag = null;
  marks.addEventListener('pointerdown', (e) => {
    let id = e.target.closest('[data-pt]')?.dataset.pt;
    if (drag) return;
    // Until the frame is placed, a tap anywhere brings the nearest loose corner there.
    if (!id && !e.target.closest('[data-edge]') && !placed()) {
      const r = marks.getBoundingClientRect(), k = S.img.w / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
      const far = (i) => Math.hypot(S.corners[i][0] - x, S.corners[i][1] - y), i = [0, 1, 2, 3].filter((n) => !S.moved[n]).sort((a, b) => far(a) - far(b))[0];
      id = 'c' + i; nudge(id, x - S.corners[i][0], y - S.corners[i][1]); drawMarks(frame.clientWidth); drawMeasure();
    }
    if (!id) return;
    marks.setPointerCapture(e.pointerId); drag = { id, pid: e.pointerId, x: e.clientX, y: e.clientY }; loupe(id);
  });
  marks.addEventListener('click', (e) => { const g = e.target.closest('[data-edge]'); if (g) pickFront(+g.dataset.edge); });
  function pickFront(edge) { S.front = true; setFront(edge); changed(); toast('That edge is now the front, at the bottom of the photo.'); }
  marks.addEventListener('pointermove', (e) => {
    if (drag?.pid !== e.pointerId) return;
    // Slow movements count for less, so a fingertip can land on an exact spot.
    const k = S.img.w / frame.clientWidth, dx = e.clientX - drag.x, dy = e.clientY - drag.y, g = Math.hypot(dx, dy) < 2.5 ? 0.45 : 1;
    drag.x = e.clientX; drag.y = e.clientY;
    nudge(drag.id, dx * k * g, dy * k * g); drawMarks(frame.clientWidth); drawMeasure(); loupe(drag.id);
  });
  const drop = (e) => {
    if (drag?.pid !== e.pointerId) return;
    // A corner that already sat right only needs a tap.
    if (e.type === 'pointerup' && drag.id[0] === 'c') S.moved[+drag.id[1]] = true;
    drag = null; $('loupe').hidden = true;
    if (placed()) { S.corners = Core.uncross(S.corners); recompute(); }
    guessFront(); changed();
  };
  marks.addEventListener('pointerup', drop); marks.addEventListener('pointercancel', drop);
  marks.addEventListener('keydown', (e) => {
    const edge = e.target.dataset?.edge; if (edge && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return pickFront(+edge); }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], id = e.target.dataset?.pt;
    if (!d || !id) return;
    e.preventDefault(); const n = e.shiftKey ? 10 : 1; nudge(id, d[0] * n, d[1] * n); changed();
  });
  function loupe(id) {
    const L = $('loupe'), x = L.getContext('2d'), p = point(id), fw = frame.clientWidth, k = S.img.w / fw, r = 132 * k / 3.2 / 2;
    L.hidden = false;
    const left = p[0] / k < fw / 2;
    L.style.left = left ? '' : '8px'; L.style.right = left ? '8px' : ''; L.style.top = p[1] / k < frame.clientHeight / 2 ? '' : '8px'; L.style.bottom = p[1] / k < frame.clientHeight / 2 ? '8px' : '';
    x.fillStyle = '#222'; x.fillRect(0, 0, 264, 264);
    x.drawImage(photo, p[0] - r, p[1] - r, r * 2, r * 2, 0, 0, 264, 264);
    x.lineWidth = 2;
    for (const [c, o] of [['#000', 1], [id[0] === 'c' ? '#ecd49a' : '#ff5a45', 0]]) { x.strokeStyle = c; x.beginPath(); x.moveTo(132 + o, 30); x.lineTo(132 + o, 234); x.moveTo(30, 132 + o); x.lineTo(234, 132 + o); x.stroke(); }
  }
  const typedBoth = () => S.typed.w > 0 && S.typed.d > 0;
  function drawMeasure() {
    const z = $('size'), n = $('sizeNote');
    z.replaceChildren(); n.className = 'note'; $('swap').hidden = true;
    if (S.refs.length && !typedBoth()) $('tapeBox').open = true;
    if (!M) { n.textContent = S.error; n.classList.toggle('warn', S.refs.length > 0 || S.typed.w > 0 || S.typed.d > 0); }
    else if (typedBoth()) {
      // The photo's own proportions are a cheap check on swapped or mistyped sizes.
      const fit = Core.match(S.corners, M.W, M.D, S.img), room = `Room for ${M.nx} × ${M.ny} grid squares of 42 mm.`;
      $('swap').hidden = !(placed() && fit.turned);
      if (!placed()) n.textContent = `${room} Now tap the four inside corners of the drawer in the photo. ${['', 'One', 'Two', 'Three', 'Four'][S.corners.filter((_, i) => !S.moved[i]).length]} to go.`;
      else if (placed() && fit.off > (S.img.f35 ? 1.2 : 1.45)) { n.classList.add('warn'); n.textContent = fit.turned ? 'These sizes fit the photo only if the front is on another side. Tap the edge with the handle, or swap width and depth if you mixed them up.' : 'The frame in the photo does not match these sizes. Check the corners, then the numbers.'; }
      else n.textContent = S.guessed && !S.front ? `${room} The photo was turned, because your sizes fit with the front on this edge. If the handle is on another edge, tap that one.` : room;
    } else {
      z.append(`${mm(M.W)} × ${mm(M.D)} mm `);
      const sm = document.createElement('small'); sm.textContent = `width ±${Math.max(1, Math.ceil(M.ew))}, depth ±${Math.max(1, Math.ceil(M.ed))}`; z.append(sm);
      n.textContent = `Estimated from the photo as ${mm(M.W)} × ${mm(M.D)} mm. Type the measured width and depth before you print.`;
    }
    $('count').value = host?.asksCount && S.count || 1; $('countNote').hidden = !many();
    $('countNote').textContent = 'Switch between them above. Each has its own photo, bins and mockup, and they are saved to the job together.';
    $('lvRim').checked = S.level === 'rim'; $('lvFloor').checked = S.level === 'floor';
    for (const [id, v] of [['inH', S.H], ['inW', S.typed.w], ['inD', S.typed.d]]) if (document.activeElement !== $(id)) $(id).value = v || '';
    $('addRef').hidden = S.refs.length > 1 || !S.refs.length;
  }
  function drawRefs() {
    const box = $('refs'); box.replaceChildren();
    S.refs.forEach((r, i) => {
      const d = document.createElement('div'); d.className = 'ref';
      const l = document.createElement('label'); l.htmlFor = 'ref' + i; l.textContent = i ? 'Second pair of red marks' : 'Distance between the red marks';
      const u = document.createElement('span'); u.className = 'unit';
      const inp = Object.assign(document.createElement('input'), { id: 'ref' + i, type: 'number', inputMode: 'decimal', min: 10, max: 3000, value: r.mm || '' });
      inp.oninput = () => { r.mm = +inp.value || 0; recompute(); drawMarks(frame.clientWidth); drawMeasure(); keepDraft(); };
      u.append(inp, 'mm'); l.append(u); d.append(l);
      const row = document.createElement('div'); row.className = 'row';
      for (const [t, v] of i ? [] : [['A4 sheet, long side', 297], ['Bank card', 85.6]]) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = t; b.onclick = () => { r.mm = v; inp.value = v; recompute(); changed(); }; row.append(b); }
      if (i) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = 'Remove'; b.onclick = () => { S.refs.pop(); drawRefs(); recompute(); changed(); }; row.append(b); }
      d.append(row); box.append(d);
    });
  }
  $('tapeBox').ontoggle = () => { if (!$('tapeBox').open || S.refs.length || typedBoth()) return; const { w, h } = S.img; S.refs = [{ a: [w * 0.25, h * 0.65], b: [w * 0.75, h * 0.65], mm: 0 }]; drawRefs(); recompute(); changed(); };
  $('addRef').onclick = () => { const h = Core.homography(Core.rect(1, 1), S.corners); if (!h) return; S.refs.push({ a: Core.apply(h, [0.5, 0.15]), b: Core.apply(h, [0.5, 0.85]), mm: 0 }); drawRefs(); recompute(); changed(); toast('Put the new marks on a tape that runs front to back, then type the distance.'); };
  $('swap').onclick = () => { S.typed = { w: S.typed.d, d: S.typed.w }; recompute(); changed(); };
  document.querySelectorAll('[name=level]').forEach((r) => r.onchange = () => { S.level = r.value; changed(); });
  for (const [id, k] of [['inW', 'w'], ['inD', 'd']]) $(id).oninput = () => { const v = +$(id).value; S.typed[k] = v >= 60 ? v : 0; recompute(); drawMarks(frame.clientWidth); drawMeasure(); keepDraft(); };
  for (const id of ['inW', 'inD']) $(id).onchange = () => { guessFront(); changed(); };
  $('inH').oninput = () => { const v = +$('inH').value; if (v >= 20) { S.H = v; recompute(); keepDraft(); } };
  $('inH').onblur = () => $('inH').value = S.H;

  // ---- step 3: the plan
  let flatKey = '';
  function drawFlat() {
    const key = JSON.stringify([S.corners, mm(M.W), mm(M.D), S.img, S.stamp]);
    if (key === flatKey) return;
    flatKey = key;
    const k = Math.min(1.4, 760 / Math.max(M.W, M.D)), w = Math.round(M.W * k), h = Math.round(M.D * k);
    flat.width = w; flat.height = h;
    const src = photo.getContext('2d').getImageData(0, 0, S.img.w, S.img.h), out = new ImageData(w, h), H = Core.homography(Core.rect(w, h), S.corners);
    const s32 = new Uint32Array(src.data.buffer), o32 = new Uint32Array(out.data.buffer);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const yy = h - y - 0.5, xx = x + 0.5, q = H[6] * xx + H[7] * yy + 1;
      const u = ((H[0] * xx + H[1] * yy + H[2]) / q) | 0, v = ((H[3] * xx + H[4] * yy + H[5]) / q) | 0;
      if (u >= 0 && v >= 0 && u < S.img.w && v < S.img.h) o32[y * w + x] = s32[v * S.img.w + u];
    }
    flat.getContext('2d').putImageData(out, 0, 0);
  }
  const G = Core.GRID, isLight = (id) => Core.isLight(colorOf(id)), colorOf = (id) => (Core.PALETTE.find((p) => p.id === id) || Core.PALETTE[0]).color;
  function drawPlan(ghost, bad, made) {
    plan.replaceChildren();
    if (!M) { $('gridSize').textContent = 'No size yet'; $('gridNote').textContent = S.error; return; }
    drawFlat();
    const W = M.W, D = M.D, ox = M.slackX / 2, oy = M.slackY / 2, k = W / frame.clientWidth;
    plan.setAttribute('viewBox', `0 0 ${W} ${D}`);
    el(plan, 'rect', { width: W, height: D, fill: '#f7f3ea', 'fill-opacity': 0.5 });
    let d = '';
    for (let i = 0; i <= M.nx + 0.01; i++) d += `M${ox + i * G} ${D - oy}V${oy}`;
    for (let i = 0; i <= M.ny + 0.01; i++) d += `M${ox} ${D - oy - i * G}H${W - ox}`;
    el(plan, 'path', { d, stroke: '#0c2a2f', 'stroke-opacity': 0.45, 'stroke-width': 1 * k, 'stroke-dasharray': `${3 * k} ${3 * k}` });
    el(plan, 'rect', { x: ox, y: oy, width: W - ox * 2, height: D - oy * 2, fill: 'none', stroke: '#0c2a2f', 'stroke-width': 1.5 * k });
    const box = (b) => ({ x: ox + b.x * G + 1.2 * k, y: D - oy - (b.y + b.d) * G + 1.2 * k, width: b.w * G - 2.4 * k, height: b.d * G - 2.4 * k });
    // Bins on the other levels show as outlines, so the one being planned stays clear.
    const shown = made || S.bins;
    for (const b of shown) if (Core.level(b) < lv) el(plan, 'rect', { ...box(b), rx: 4 * k, fill: colorOf(b.color), 'fill-opacity': 0.28, stroke: '#0c2a2f', 'stroke-width': 1.5 * k });
    for (const b of shown.filter((b) => Core.level(b) === lv).sort((p, q) => (p.id === sel) - (q.id === sel))) {
      const r = ghost && ghost.id === b.id ? ghost : b, on = b.id === sel, a = box(r);
      const g = el(plan, 'g', { 'data-bin': b.id, tabindex: 0, role: 'button', 'aria-label': `${b.label || 'Bin'}, ${mm(b.w * G)} by ${mm(b.d * G)} millimetres`, style: 'cursor:move' });
      el(g, 'rect', { ...a, rx: 4 * k, fill: colorOf(b.color), 'fill-opacity': 0.9, stroke: bad && r === ghost ? '#d92f1c' : on ? isLight(b.color) ? '#8a6420' : '#ecd49a' : '#fff', 'stroke-width': (on ? 4 : 1.5) * k });
      const o = b.o || {}, light = isLight(b.color), ink = light ? '#0c2a2f' : '#fff';
      let cells = ''; for (let i = 1; i < (o.c || 1); i++) cells += `M${a.x + a.width * i / o.c} ${a.y}v${a.height}`; for (let i = 1; i < (o.r || 1); i++) cells += `M${a.x} ${a.y + a.height * i / o.r}h${a.width}`;
      if (o.tab) cells += `M${a.x} ${a.y + Math.min(12, a.height / 3)}h${a.width}`;
      if (cells) el(g, 'path', { d: cells, stroke: ink, 'stroke-opacity': 0.5, 'stroke-width': 1.5 * k });
      const fill = ink, tall = a.height > a.width * 1.5, L = tall ? a.height : a.width, T = tall ? a.width : a.height;
      const cx = a.x + a.width / 2, cy = a.y + a.height / 2, t = tall ? `rotate(-90 ${cx} ${cy})` : '', fs = Math.min(17 * k, T * 0.42, L / Math.max(4, (b.label || '').length) * 1.85), two = T > 34 * k;
      if (b.label) el(g, 'text', { x: cx, y: cy + (two ? -1 * k : fs * 0.35), 'font-size': fs, fill, 'text-anchor': 'middle', transform: t }, b.label);
      const dim = `${mm(r.w * G)} × ${mm(r.d * G)}`;
      if (two && L > 62 * k) el(g, 'text', { x: cx, y: cy + (b.label ? 14 * k : 5 * k), 'font-size': Math.min(13 * k, L / dim.length * 1.9), fill, 'fill-opacity': 0.8, 'text-anchor': 'middle', transform: t }, dim);
    }
    if (ghost && !ghost.id) el(plan, 'rect', { ...box(ghost), rx: 4 * k, fill: bad ? '#d92f1c' : '#ecd49a', 'fill-opacity': 0.6, stroke: '#0c2a2f', 'stroke-width': 2 * k });
    const s = S.bins.find((b) => b.id === sel);
    if (s && step !== 'client') { const a = box(ghost?.id === sel ? ghost : s); for (const [e, hx, hy] of [['sw', 0, 1], ['se', 1, 1], ['ne', 1, 0], ['nw', 0, 0]]) { const p = { cx: a.x + hx * a.width, cy: a.y + hy * a.height }; const g = el(plan, 'g', { 'data-grip': e, style: `cursor:${e === 'sw' || e === 'ne' ? 'nesw' : 'nwse'}-resize` }); el(g, 'circle', { ...p, r: 20 * k, fill: '#0000' }); el(g, 'circle', { ...p, r: 7 * k, fill: '#ecd49a', stroke: '#0c2a2f', 'stroke-width': 2 * k }); } }
    if (ghost || step === 'client') return;
    const gz = $('gridSize'); gz.replaceChildren(`${S.bins.length} ${S.bins.length === 1 ? 'bin' : 'bins'} `); const sm = document.createElement('small'); sm.textContent = `in ${mm(M.W)} × ${mm(M.D)} × ${mm(S.H)} mm`; gz.append(sm);
    const long = S.bins.filter((b) => Math.max(b.w, b.d) * G > 340 || Math.min(b.w, b.d) * G > 320), note = $('gridNote'), loose = S.bins.filter((b) => !Core.seated(b, S.bins)), names = (l) => l.map((b) => b.label || 'One bin').join(', ');
    note.classList.toggle('warn', !!(S.left?.length || loose.length));
    note.textContent = S.left?.length ? `No room for: ${S.left.join(', ')}.${S.levels < most() ? ' A second level may help.' : ''}` : loose.length ? `${names(loose)}: would not sit firmly on the bins below. Line up two opposite edges with the edges of the bins under it, at the same height.` : long.length ? `${long.map((b) => b.label || 'One bin').join(', ')}: too long for the 340 × 320 mm print bed in one piece.` : `${mm(M.slackX / 2)} mm to spare on each side and ${mm(M.slackY / 2)} mm front and back, filled by the base.`;
    drawItems(); drawLevels();
    $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; $('half').checked = S.half;
    $('binEdit').hidden = !s; $('planHelp').hidden = !!s;
    if (s) {
      if (document.activeElement !== $('bLabel')) $('bLabel').value = s.label;
      const o = s.o || {}, covered = Core.over(s, S.bins).length > 0, most_ = (mmLen) => Math.max(1, Math.min(8, Math.floor(mmLen * G / 20)));
      const pick = (id, n, v, f) => $(id).replaceChildren(...Array.from({ length: Math.max(n, 1) }, (_, i) => new Option(f(i), f === hOpt ? i + 2 : i + 1, false, (f === hOpt ? i + 2 : i + 1) === v)));
      const hOpt = (i) => `${(i + 2) * 7} mm`; pick('bH', Math.floor(Core.room(s, S.bins, topOf()) + 1e-6) - 1, s.h, hOpt);
      pick('bC', most_(s.w), o.c || 1, (i) => i ? String(i + 1) : 'One'); pick('bR', most_(s.d), o.r || 1, (i) => i ? String(i + 1) : 'One');
      document.querySelectorAll('[data-opt]').forEach((e) => { e.checked = !!o[e.dataset.opt] && !(e.dataset.opt === 'lid' && covered); });
      const lid = document.querySelector('[data-opt=lid]'), noLid = !o.lid && Core.room(s, S.bins, topOf()) < 3; lid.disabled = covered || noLid;
      $('lidNote').textContent = covered ? 'A bin with another on top cannot have a lid.' : noLid ? 'There is no height left for a lid.' : '';
      if (o.hex) $('binMore').open = true;
      $('bColors').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === s.color));
    }
  }
  function drawLevels() {
    const n = most(); document.querySelectorAll('[name=levels]').forEach((r) => { r.checked = +r.value === S.levels; r.disabled = +r.value > n && +r.value > S.levels; });
    document.querySelectorAll('[data-all]').forEach((e) => { e.checked = !!S.opts[e.dataset.all]; });
    const can = S.bins.filter(lidFits), noStack = S.bins.filter((b) => Core.over(b, S.bins).length).length, low = S.bins.length - can.length - noStack;
    $('allLids').disabled = !can.length; $('allLids').checked = can.length > 0 && can.every((b) => b.o?.lid);
    $('allLidsNote').textContent = [noStack ? `${noStack} with a bin on top cannot have a lid.` : '', low ? `${low} ${low === 1 ? 'has' : 'have'} no height left for one.` : ''].join(' ').trim();
    $('levelBox').hidden = S.levels < 2; if (S.levels < 2) return;
    $('levelPick').replaceChildren(...Array.from({ length: S.levels }, (_, i) => { const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'lv', id: 'lv' + i, checked: i === lv }), t = document.createElement('span'); t.textContent = Core.LEVELS[i].replace(' level', ''); r.onchange = () => { lv = i; sel = null; drawPlan(); $('lv' + i).focus(); }; l.append(r, t); return l; }));
    const here = S.bins.filter((b) => Core.level(b) === lv).length;
    $('levelNote').textContent = lv ? here ? 'These bins lift out to reach the ones below, which show through faintly.' : 'Nothing on this level yet. Draw a bin over the ones below, or repeat them.' : 'You are planning the bins on the drawer floor.';
    $('copyBelow').hidden = !lv || here > 0;
  }
  const newHeight = (b) => Math.min(8, Math.floor(topOf() / S.levels), Math.floor(Core.room(b, S.bins, topOf()) + 1e-6));
  // Sharing the height out again keeps every level usable when one is added.
  function setLevels(n) {
    if (S.touched && n > S.levels) { const h = Math.floor(topOf() / n); S.bins = S.bins.map((b) => ({ ...b, h: Math.min(b.h, h) })); }
    S.levels = n; S.bins = S.bins.filter((b) => Core.level(b) < n); lv = n > 1 ? n - 1 : 0; sel = null;
    if (!S.touched) refit();
  }
  document.querySelectorAll('[name=levels]').forEach((r) => r.onchange = () => { const n = +r.value, gone = S.bins.filter((b) => Core.level(b) >= n).length; if (M) edit(() => setLevels(n)); if (gone) toast(`${gone} stacked ${gone === 1 ? 'bin' : 'bins'} removed. Undo brings ${gone === 1 ? 'it' : 'them'} back.`); });
  const stackOn = (b) => { const n = { ...b, o: { ...b.o }, id: nextId++, lv: Core.level(b) + 1 }; delete n.o.lid; if (b.o?.lid) b.o = { ...b.o, lid: false }; return n; };
  $('copyBelow').onclick = () => edit(() => { S.touched = true; const top = topOf(), h = Math.floor(top / S.levels); for (const b of S.bins.filter((b) => Core.level(b) === lv - 1)) { b.h = Math.min(b.h, h); S.bins.push({ ...stackOn(b), h }); } });
  $('bStack').onclick = () => {
    const b = cur(), up = Core.level(b) + 1; if (!b) return;
    if (up >= Math.max(most(), S.levels)) return toast(up > 2 ? 'Three levels is the most this page plans.' : `The drawer is too shallow to stack ${up + 1} levels.`);
    const n = { ...b, lv: up, id: -1 }; if (!Core.free(n, S.bins, M.nx, M.ny)) return toast('There is already a bin on top of this one.');
    edit(() => { S.touched = true; const base = Core.rest(S.bins).get(b.id), left = topOf() - base; if (left - b.h < 3) b.h = Math.ceil(left / 2); const t = stackOn(b); t.h = Math.min(8, left - b.h); S.bins.push(t); S.levels = Math.max(S.levels, up + 1); lv = up; sel = t.id; });
    toast('Added on top at the same size. Give it its own name and height.');
  };
  const at = (e) => { const r = plan.getBoundingClientRect(); return [((e.clientX - r.left) / r.width * M.W - M.slackX / 2) / G, ((r.bottom - e.clientY) / r.height * M.D - M.slackY / 2) / G]; };
  const stepOf = () => S.half ? 0.5 : 1, sn = (v) => Math.round(v / stepOf()) * stepOf(), fl = (v) => Math.floor(v / stepOf() + 1e-6) * stepOf();
  let pd = null, raf3 = 0;
  const soon3d = () => { raf3 ||= requestAnimationFrame(() => { raf3 = 0; if (step === 'client') draw3d($('frame2').clientWidth, $('frame2').clientHeight); }); };
  // A bin made for a known group must stay long and wide enough for it.
  const suits = (b) => { const it = S.items.find((i) => i.label.slice(0, 24) === b.label); if (!it) return true; const [L, W] = [Math.max(it.length, it.width), Math.min(it.length, it.width)], [p, q] = [Math.max(b.w, b.d) * G, Math.min(b.w, b.d) * G]; return p >= L && q >= W; };
  plan.addEventListener('pointerdown', (e) => {
    if (!M || pd) return;
    const grip = e.target.closest('[data-grip]')?.dataset.grip, id = +e.target.closest('[data-bin]')?.dataset.bin || null;
    plan.setPointerCapture(e.pointerId);
    const p = at(e);
    if (grip) pd = { kind: 'size', grip, b: { ...S.bins.find((b) => b.id === sel) } };
    else if (id) { sel = id; pd = { kind: 'move', b: { ...S.bins.find((b) => b.id === id) } }; $('bLabel').blur(); }
    else { sel = null; if (step === 'client') return draw(); pd = { kind: 'draw' }; }
    Object.assign(pd, { p, pid: e.pointerId, ghost: null }); draw();
  });
  plan.addEventListener('pointermove', (e) => {
    if (pd?.pid !== e.pointerId) return;
    const [x, y] = at(e), dx = x - pd.p[0], dy = y - pd.p[1];
    if (!pd.ghost && Math.hypot(dx, dy) * G * frame.clientWidth / M.W < 6) return;
    let g;
    if (pd.kind === 'move') { g = { ...pd.b, x: sn(pd.b.x + dx), y: sn(pd.b.y + dy) }; g.x = Math.max(0, Math.min(M.nx - g.w, g.x)); g.y = Math.max(0, Math.min(M.ny - g.d, g.y)); }
    else {
      let x0, x1, y0, y1; const cx = (v) => Math.max(0, Math.min(M.nx, v)), cy = (v) => Math.max(0, Math.min(M.ny, v)), min = stepOf();
      if (pd.kind === 'draw') { x0 = cx(fl(Math.min(x, pd.p[0]))); x1 = cx(fl(Math.max(x, pd.p[0])) + min); y0 = cy(fl(Math.min(y, pd.p[1]))); y1 = cy(fl(Math.max(y, pd.p[1])) + min); }
      else {
        ({ x: x0, y: y0 } = pd.b); x1 = x0 + pd.b.w; y1 = y0 + pd.b.d;
        if (pd.grip.includes('w')) x0 = Math.min(x1 - min, cx(sn(x0 + dx))); else x1 = Math.max(x0 + min, cx(sn(x1 + dx)));
        if (pd.grip.includes('s')) y0 = Math.min(y1 - min, cy(sn(y0 + dy))); else y1 = Math.max(y0 + min, cy(sn(y1 + dy)));
      }
      g = { ...(pd.b || { lv }), x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
    }
    if (pd.kind === 'move') {
      const key = g.x + ',' + g.y; if (key === pd.key) return; pd.key = key; pd.ghost = g;
      const list = Core.move(S.bins, g.id, g.x, g.y, M.nx, M.ny, stepOf(), suits), fits = list && Core.settle(list, topOf());
      pd.made = fits && !fits.out.length ? fits.bins : null; pd.ok = !!pd.made;
      // The bin stays under the finger while the others show where they would go.
      drawPlan(g, !pd.ok, pd.made); if (step === 'client') { live = pd.made; dirty3d = true; soon3d(); }
      return;
    }
    pd.ok = g.w > 0 && g.d > 0 && Core.free(g, S.bins, M.nx, M.ny); pd.ghost = g; drawPlan(g, !pd.ok);
  });
  const lift = (e) => {
    if (pd?.pid !== e.pointerId) return;
    const { ghost: g, ok, kind, made } = pd; pd = null; live = null; dirty3d = true;
    if (!g || e.type === 'pointercancel') return draw();
    if (!ok) { draw(); return toast(kind === 'move' ? 'It does not fit there, or the things in the two bins would not fit if they swapped.' : 'That overlaps another bin.'); }
    if (kind === 'move') return edit(() => { S.touched = true; S.left = []; S.bins = made; });
    if (kind === 'draw') g.h = newHeight(g);
    if (kind === 'draw' ? g.h < 2 : Core.room(g, S.bins.map((b) => b.id === g.id ? g : b), topOf()) < 2) { drawPlan(); return toast('There is no height left there. Make the bins below it lower first.'); }
    edit(() => { S.touched = true; S.left = []; if (kind === 'draw') { const b = { ...g, id: nextId++, h: g.h, label: '', color: 'charcoal' }; S.bins.push(b); sel = b.id; } else Object.assign(S.bins.find((b) => b.id === g.id), g); });
  };
  plan.addEventListener('pointerup', lift); plan.addEventListener('pointercancel', lift);
  plan.addEventListener('keydown', (e) => {
    const id = +e.target.closest?.('[data-bin]')?.dataset.bin; if (!id) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = id; draw(); return refocus(); }
    if (e.key === 'Delete' || e.key === 'Backspace') { sel = id; return $('bDel').click(); }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return;
    e.preventDefault(); const b = S.bins.find((o) => o.id === id), n = { ...b, x: b.x + d[0] * stepOf(), y: b.y + d[1] * stepOf() };
    sel = id; if (Core.free(n, S.bins, M.nx, M.ny)) edit(() => { S.touched = true; Object.assign(b, n); }); else draw();
    refocus();
    function refocus() { plan.querySelector(`[data-bin="${id}"]`)?.focus(); }
  });
  addEventListener('keydown', (e) => { if (step === 'layout' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); (e.shiftKey ? $('redo') : $('undo')).click(); } });
  const cur = () => S.bins.find((b) => b.id === sel);
  let labelStart = null;
  $('bLabel').onfocus = () => { labelStart = snap(); };
  $('bLabel').oninput = () => { const b = cur(); if (!b) return; if (labelStart) { undo.push(labelStart); redo = []; labelStart = null; } b.label = $('bLabel').value; S.touched = true; changed(); };
  const setOpt = (k, v) => edit(() => { const b = cur(); b.o = { ...b.o, [k]: v }; S.touched = true; });
  document.querySelectorAll('[data-opt]').forEach((e) => e.onchange = () => { if (cur()) setOpt(e.dataset.opt, e.checked); });
  $('bC').onchange = () => setOpt('c', +$('bC').value); $('bR').onchange = () => setOpt('r', +$('bR').value);
  // Compartments depend on a bin's size, so only the other features are shared out.
  $('bAll').onclick = () => { const { scoop, tab, dip, hex, lid } = cur().o || {}; edit(() => { S.touched = true; S.bins = S.bins.map((b) => ({ ...b, o: { ...b.o, scoop, tab, dip, hex, lid } })); }); toast('Every bin now has the same features. Compartments stay as they were.'); };
  const lidFits = (b) => !Core.over(b, S.bins).length && (b.o?.lid || Core.room(b, S.bins, topOf()) >= 3);
  $('allLids').onchange = () => { const lid = $('allLids').checked, fit = new Set(S.bins.filter(lidFits).map((b) => b.id)); edit(() => { S.touched = true; S.bins = S.bins.map((b) => fit.has(b.id) ? { ...b, o: { ...b.o, lid } } : b); }); };
  document.querySelectorAll('[data-all]').forEach((e) => e.onchange = () => { if (M) edit(() => { S.opts = { ...S.opts, [e.dataset.all]: e.checked }; if (!S.touched) refit(); }); });
  $('bH').onchange = () => edit(() => { cur().h = +$('bH').value; S.touched = true; });
  $('bDel').onclick = () => { if (cur()) edit(() => { S.bins = S.bins.filter((b) => b.id !== sel); sel = null; S.touched = true; }); };
  $('bTurn').onclick = () => { const b = cur(), n = { ...b, w: b.d, d: b.w }; for (const [x, y] of [[b.x, b.y], [b.x + b.w - n.w, b.y], [b.x, b.y + b.d - n.d], [b.x + b.w - n.w, b.y + b.d - n.d]]) { Object.assign(n, { x, y }); if (Core.free(n, S.bins, M.nx, M.ny)) return edit(() => { Object.assign(b, n); S.touched = true; }); } toast('There is no room to turn it here.'); };
  $('bCopy').onclick = () => { const b = cur(); for (let y = M.ny - b.d; y >= 0; y -= stepOf()) for (let x = 0; x + b.w <= M.nx; x += stepOf()) { const n = { ...b, id: nextId, x, y }; if (Core.free(n, S.bins, M.nx, M.ny)) return edit(() => { nextId++; S.bins.push(n); sel = n.id; S.touched = true; }); } toast('There is no empty space of that size.'); };
  for (const p of Core.PALETTE) { const b = document.createElement('button'); b.dataset.c = p.id; b.style.background = p.color; b.ariaLabel = p.name; b.onclick = () => edit(() => { cur().color = p.id; S.touched = true; }); $('bColors').append(b); }
  $('undo').onclick = () => step_(undo, redo); $('redo').onclick = () => step_(redo, undo);
  $('clear').onclick = () => edit(() => { S.bins = []; S.left = []; S.touched = true; sel = null; });
  $('half').onchange = () => { S.half = $('half').checked; if (!S.half) S.bins = S.bins.filter((b) => [b.x, b.y, b.w, b.d].every(Number.isInteger)); recompute(); changed(); };
  const useItems = (items, preset = null) => edit(() => { S.items = items; S.preset = preset; S.touched = false; refit(); });
  for (const n in Core.PRESETS) { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = n; b.onclick = () => { if (M) useItems(Core.presetItems(n), n); }; $('presets').append(b); }

  function drawItems() {
    const box = $('items'); if (box.contains(document.activeElement)) return;
    box.replaceChildren(...S.items.map((it, i) => {
      const row = document.createElement('div'); row.className = 'irow';
      const field = (k, label, at) => { const e = Object.assign(document.createElement('input'), { id: `it${i}${k}`, value: it[k], ariaLabel: label, ...at }); e.onchange = () => { const v = k === 'label' ? e.value.trim().slice(0, 24) : Math.min(700, Math.max(30, +e.value || 0)); if (!v) { e.value = it[k]; return; } const items = S.items.map((o, j) => j === i ? { ...o, [k]: v } : o); e.blur(); useItems(items); }; return e; };
      const x = Object.assign(document.createElement('button'), { className: 'btn small', textContent: '×', ariaLabel: `Remove ${it.label}` }); x.onclick = () => { x.blur(); useItems(S.items.filter((_, j) => j !== i)); };
      row.append(field('label', 'Name', { maxLength: 24, autocomplete: 'off' }), field('length', `Length for ${it.label}, mm`, { type: 'number', inputMode: 'numeric' }), field('width', `Width for ${it.label}, mm`, { type: 'number', inputMode: 'numeric' }), x);
      return row;
    }));
  }
  $('addItem').onclick = () => { if (!M) return; useItems([...S.items, { label: 'New group', length: 150, width: 80 }]); const e = $(`it${S.items.length - 1}label`); e?.focus(); e?.select(); };
  $('again').onclick = () => { if (M) useItems(S.items); };

  // ---- step 4 and the before / after line
  const setCut = (v) => { $('stage').style.setProperty('--cut', v + '%'); $('cutRange').value = v; };
  const cutTo = (e) => { const r = $('cut').getBoundingClientRect(); setCut(Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100))); };
  $('cut').addEventListener('pointerdown', (e) => { cancelAnimationFrame(wipeId); $('cut').setPointerCapture(e.pointerId); cutTo(e); });
  $('cut').addEventListener('pointermove', (e) => { if (e.buttons) cutTo(e); });
  $('cutRange').oninput = () => setCut(+$('cutRange').value);
  let wipeId = 0;
  function wipe() { cancelAnimationFrame(wipeId); if (calm) return setCut(6); const t0 = performance.now(); setCut(100); (function f(t) { const p = Math.min(1, Math.max(0, (t - t0 - 350) / 1300)); setCut(100 - 94 * (1 - (1 - p) ** 3)); if (p < 1) wipeId = requestAnimationFrame(f); })(t0); }
  function drawClient() {
    $('clientName').textContent = S.name; $('clientSize').textContent = `${mm(M.W)} × ${mm(M.D)} × ${mm(S.H)} mm`;
    $('tag').textContent = 'Drag a bin to move it. The others make room.';
    document.querySelectorAll('[name=cview]').forEach((r) => { r.checked = r.value === view; });
    const box = $('clientLevels'); box.hidden = S.levels < 2;
    box.replaceChildren(...(S.levels < 2 ? [] : Array.from({ length: S.levels }, (_, i) => { const l = document.createElement('label'), t = document.createElement('span'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'clv', checked: i === lv }); t.textContent = Core.LEVELS[i]; r.onchange = () => { lv = i; sel = null; S.lift = i < S.levels - 1; dirty3d = true; draw(); }; l.append(r, t); return l; })));
    const b = cur(); $('clientColors').hidden = $('cAll').hidden = !b; $('cUndo').disabled = !undo.length;
    $('clientColors').querySelectorAll('button').forEach((e) => e.setAttribute('aria-pressed', e.dataset.c === b?.color));
  }
  document.querySelectorAll('[name=cview]').forEach((r) => r.onchange = () => look(r.value));
  $('cUndo').onclick = () => step_(undo, redo); $('cDone').onclick = () => go(cameFrom);
  $('cAll').onclick = () => { const c = cur()?.color; if (c) edit(() => { S.touched = true; S.bins = S.bins.map((b) => ({ ...b, color: c })); }); };
  for (const p of Core.PALETTE) { const b = document.createElement('button'); b.dataset.c = p.id; b.style.background = p.color; b.ariaLabel = p.name; b.onclick = () => { if (cur()) edit(() => { cur().color = p.id; S.touched = true; }); }; $('clientColors').append(b); }
  function drawMockup() {
    if (document.activeElement !== $('name')) $('name').value = S.name;
    document.querySelectorAll('[name=view]').forEach((r) => { r.checked = r.value === view; });
    $('contents').checked = S.contents; $('liftBox').hidden = S.levels < 2; $('lift').checked = S.lift; $('liner').value = S.liner;
    for (const id of ['savePic', 'saveBoth', 'saveFile']) $(id).disabled = !M;
    if (M && !host) $('openTool').href = '/' + Core.shareHash(Core.toLayout(model()));
  }
  $('name').oninput = () => { S.name = $('name').value; S.autoName = false; drawMockup(); keepDraft(); };
  $('contents').onchange = () => { S.contents = $('contents').checked; changed(); };
  $('lift').onchange = () => { S.lift = $('lift').checked; changed(); };
  $('liner').append(new Option(PHOTO));
  if (Scene3D) for (const l of Scene3D.LINERS) $('liner').append(new Option(l));
  $('liner').onchange = () => { S.liner = $('liner').value; changed(); };
  const look = (v) => { if (v === 'photo' && !placed()) { draw(); return toPlace(); } autoView = false; view = v; draw(); };
  document.querySelectorAll('[name=view]').forEach((r) => r.onchange = () => look(r.value));
  const fingers = new Map();
  gl?.addEventListener('pointerdown', (e) => { if (view !== 'orbit') return; gl.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  gl?.addEventListener('pointermove', (e) => {
    const o = fingers.get(e.pointerId); if (!o) return;
    const gap = () => { const [a, b] = [...fingers.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0; }, g0 = gap();
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size > 1) orbit.zoom = Math.max(0.35, Math.min(1.8, orbit.zoom * g0 / (gap() || 1)));
    else { orbit.yaw -= (e.clientX - o[0]) * 0.008; orbit.pitch = Math.max(0.15, Math.min(1.5, orbit.pitch + (e.clientY - o[1]) * 0.006)); }
    soon();
  });
  for (const t of ['pointerup', 'pointercancel']) gl?.addEventListener(t, (e) => fingers.delete(e.pointerId));
  gl?.addEventListener('wheel', (e) => { if (view !== 'orbit') return; e.preventDefault(); orbit.zoom = Math.max(0.35, Math.min(1.8, orbit.zoom * Math.exp(e.deltaY * 0.001))); soon(); }, { passive: false });

  // ---- saving pictures and files
  const slug = () => (S.name || 'drawer').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'drawer';
  function save(filename, blob) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  function picture(both) {
    const free = view === 'orbit' && !both, [w, h] = free ? [1600, 1200] : [S.img.w, S.img.h], side = both && h >= w, bar = Math.round(Math.max(w, h) * 0.055);
    const c = document.createElement('canvas'); c.width = both && side ? w * 2 + 12 : w; c.height = (both && !side ? h * 2 + 12 : h) + bar;
    const x = c.getContext('2d'); x.fillStyle = '#0c2a2f'; x.fillRect(0, 0, c.width, c.height);
    const v = view; if (both) view = 'photo';
    if (free) { x.fillStyle = '#123940'; x.fillRect(0, 0, w, h); } else x.drawImage(photo, 0, 0);
    const [ax, ay] = both ? side ? [w + 12, 0] : [0, h + 12] : [0, 0];
    if (both) x.drawImage(photo, ax, ay);
    const ok = draw3d(w, h, 1); if (ok) x.drawImage(gl, ax, ay, w, h);
    view = v; built = '';
    x.fillStyle = '#f7f3ea'; x.textBaseline = 'middle'; const fs = bar * 0.46, y = c.height - bar / 2;
    x.font = `600 ${fs * 1.4}px "Cormorant Garamond", Georgia, serif`; x.fillText(S.name, bar * 0.4, y, c.width * 0.55);
    x.textAlign = 'right'; x.fillStyle = '#ecd49a'; x.font = `500 ${fs * 0.85}px Manrope, sans-serif`; x.fillText(`${mm(M.W)} × ${mm(M.D)} × ${mm(S.H)} mm`, c.width - bar * 0.4, y, c.width * 0.4);
    draw();
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  }
  $('savePic').onclick = async () => save(slug() + '-mockup.jpg', await picture(false));
  $('saveBoth').onclick = async () => !placed() ? toPlace() : save(slug() + '-before-after.jpg', await picture(true));
  $('saveFile').onclick = () => save(slug() + '-layout.json', new Blob([JSON.stringify(Core.toLayout(model()), null, 2)], { type: 'application/json' }));

  // ---- bringing a photo in
  async function decode(blob) {
    const url = URL.createObjectURL(blob);
    try { const i = new Image(); i.src = url; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  function show(src, w, h) {
    const k = Math.min(1, 2000 / Math.max(w, h));
    photo.width = Math.round(w * k); photo.height = Math.round(h * k);
    photo.getContext('2d', { willReadFrequently: true }).drawImage(src, 0, 0, photo.width, photo.height);
  }
  function brightness() {
    const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.drawImage(photo, 0, 0, 16, 16);
    let s = 0; const d = x.getImageData(0, 0, 16, 16).data; for (let i = 0; i < d.length; i += 4) s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    return s / 256 / 125;
  }
  // The colour of the drawer's own walls, from just outside the frame.
  function woodInPhoto() {
    const x = photo.getContext('2d', { willReadFrequently: true }), c = S.corners, mx = c.reduce((s, p) => s + p[0], 0) / 4, my = c.reduce((s, p) => s + p[1], 0) / 4, seen = [];
    for (let i = 0; i < 4; i++) for (let t = 0.1; t < 0.95; t += 0.05) {
      const p = [0, 1].map((a) => { const v = c[i][a] + (c[(i + 1) % 4][a] - c[i][a]) * t, m = a ? my : mx; return Math.round(m + (v - m) * 1.03); });
      if (p[0] >= 0 && p[1] >= 0 && p[0] < S.img.w && p[1] < S.img.h) seen.push([...x.getImageData(p[0], p[1], 1, 1).data]);
    }
    if (!seen.length) return null;
    return [0, 1, 2].reduce((h, a) => h * 256 + seen.map((v) => v[a]).sort((p, q) => p - q)[seen.length >> 1], 0);
  }
  function begin(n) { S = n; lv = 0; S.opts ||= {}; S.levels ||= 1; S.bins = S.bins.map((b) => ({ ...b, color: Core.colorId(b.color) })); S.stamp = Date.now(); undo = []; redo = []; sel = null; nextId = Math.max(0, ...S.bins.map((b) => b.id)) + 1; built = ''; drawRefs(); recompute(); }
  const startCorners = (w, h) => [[0.14, 0.82], [0.86, 0.82], [0.8, 0.2], [0.2, 0.2]].map(([x, y]) => [x * w, y * h]);
  async function newPhoto(file) {
    if (!file) return;
    let i; try { i = await decode(file); } catch { return toast('That picture could not be opened. Try a JPEG or PNG photo.'); }
    const f35 = Core.exifF35(await file.slice(0, 262144).arrayBuffer());
    show(i, i.naturalWidth, i.naturalHeight);
    const w = photo.width, h = photo.height, n = fresh(), prev = S;
    Object.assign(n, { img: { w, h, f35 }, light: brightness(), items: prev.items, preset: prev.sample ? 'Junk drawer' : prev.preset, half: prev.half, liner: PHOTO });
    if (host?.asksCount && !many()) for (let i = 1; i < 12; i++) for (const k of ['', 'photo']) kv('readwrite', (o) => o.delete(slot(i) + k));
    // Another photo of a known drawer, or of one from a set, keeps its sizes and bins.
    if (!prev.sample && (many() || host?.asksCount === false)) for (const k of ['name', 'autoName', 'typed', 'H', 'level', 'count', 'touched', 'bins', 'levels', 'opts', 'liner', 'contents']) n[k] = prev[k];
    const st = prev.sample && host?.start; if (st) Object.assign(n, { name: st.name, typed: { w: st.width, d: st.depth }, H: st.height });
    n.corners = startCorners(w, h);
    $('tapeBox').open = false;
    begin(n); go('measure'); keepDraft(); if (!typedBoth()) $('inW').focus({ preventScroll: true });
  }
  for (const id of ['camera', 'pick']) $(id).onchange = () => { const f = $(id).files[0]; $(id).value = ''; newPhoto(f); };
  $('stage').addEventListener('dragover', (e) => e.preventDefault());
  $('stage').addEventListener('drop', (e) => { e.preventDefault(); newPhoto([...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))); });
  function loadSample() {
    const n = fresh(); n.sample = true; n.front = true; n.moved = [true, true, true, true]; n.name = 'Kitchen drawer';
    if (Scene3D) { const s = Scene3D.sample(); show(s.canvas, s.img.w, s.img.h); Object.assign(n, { img: s.img, corners: s.corners, typed: { w: s.W, d: s.D }, H: s.H, liner: 'Walnut' });
 }
    else { photo.width = 800; photo.height = 800; n.img = { w: 800, h: 800 }; n.corners = [[100, 700], [700, 700], [650, 120], [150, 120]]; n.typed = { w: 520, d: 470 }; }
    begin(n); for (const b of S.bins) b.color = 'cloud'; setCut(50);
  }
  $('toSample').onclick = () => { loadSample(); go('photo'); };

  // ---- reading the contents from the photo, with the Worker in cloudflare/photoReading.ts
  let stop = null;
  const WHY = { key: 'Photo reading is not set up right: the key was refused. Carry on by hand for now.', credit: 'The Claude credit is used up. Top it up, or carry on by hand.', busy: 'Claude is busy. Try again in a minute, or carry on by hand.' };
  async function ask(body) {
    stop = new AbortController(); $('busyText').textContent = 'Looking at what is in the drawer…'; $('busy').hidden = false; $('busyStop').focus();
    try {
      const r = await fetch('/api/photo-contents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal }), answer = await r.json().catch(() => ({}));
      if (r.ok) return answer;
      toast(WHY[answer.error] || 'The photo could not be read. Try again, or carry on by hand.');
    } catch { if (!stop.signal.aborted) toast('No connection. Try again later, or carry on by hand.'); } finally { $('busy').hidden = true; }
    return null;
  }
  $('busyStop').onclick = () => stop?.abort();
  const cleanItems = (list) => (Array.isArray(list) ? list : []).slice(0, 24).map((i) => ({ label: String(i?.label ?? '').slice(0, 24), length: Math.min(700, Math.max(40, +i?.length_mm || 0)), width: Math.min(500, Math.max(40, +i?.width_mm || 0)) })).filter((i) => i.label);
  async function find() {
    if (!M) { toast(S.error); return $('inW').focus(); }
    const c = document.createElement('canvas'), k = Math.min(1, 1500 / Math.max(S.img.w, S.img.h)); c.width = S.img.w * k; c.height = S.img.h * k; c.getContext('2d').drawImage(photo, 0, 0, c.width, c.height);
    const mine = S, r = await ask({ jpeg: c.toDataURL('image/jpeg', 0.88).split(',')[1], width: mm(M.W), depth: mm(M.D), height: mm(S.H), measured: typedBoth() });
    if (!r || S !== mine) return;
    const pt = (p) => Array.isArray(p) && p.length === 2 && p.every((v) => Number.isFinite(+v)) ? [Math.min(1000, Math.max(0, +p[0])) / 1000 * S.img.w, Math.min(1000, Math.max(0, +p[1])) / 1000 * S.img.h] : null;
    const cs = Array.isArray(r.corners) && r.corners.length === 4 ? r.corners.map(pt) : [], seen = cs.length === 4 && cs.every(Boolean) && Core.convex(cs);
    // With a tape estimate the marks set the size, so they stay where the person put them.
    if (seen && typedBoth()) { S.corners = cs; S.level = 'rim'; S.front = true; S.moved = [true, true, true, true]; turnPhoto(Core.quarterTurns(cs)); }
    const items = cleanItems(r.items);
    undo.push(snap()); redo = [];
    if (items.length) { S.items = items; S.preset = null; S.touched = false; }
    recompute(); changed();
    toast((items.length ? `Found: ${items.map((i) => i.label).join(', ')}. ` : 'No contents found, so add them in the next step. ') + (seen ? 'Check that the gold frame sits on the corners.' : 'Drag the gold frame onto the corners yourself.'));
  }
  $('find').onclick = find;
  fetch('/api/photo-contents').then((r) => r.json()).then((a) => { $('find').hidden = a.ready !== true; }, () => {});

  // ---- the working drawer is kept in this browser, one for each job or drawer it was opened from
  const idb = new Promise((res) => { try { const r = indexedDB.open('drawer-mockup', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
  const kv = async (mode, fn) => { const d = await idb; if (!d) return null; return new Promise((res) => { try { const q = fn(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } }); };
  const DRAFT = `state:${host?.key ?? ''}`;
  let draftT, draftPhoto = null, dirty = false;
  // Drawers of one size are planned together: each has its own photo and bins, and all share the sizes.
  let nth = 0;
  const many = () => !!host?.asksCount && !S.sample && S.count > 1, slot = (i = nth) => DRAFT + (i ? '#' + (i + 1) : '');
  const shared = () => ({ typed: { ...S.typed }, H: S.H, count: S.count });
  async function writeDraft() {
    clearTimeout(draftT); const s = S, key = slot(); if (s.sample) return;
    if (draftPhoto !== s.stamp) { const b = await jpeg(); if (S !== s) return; await kv('readwrite', (o) => o.put(b, key + 'photo')); draftPhoto = s.stamp; }
    await kv('readwrite', (o) => o.put(JSON.stringify(s), key)); await kv('readwrite', (o) => o.put(JSON.stringify(shared()), DRAFT + 'shared'));
  }
  const jpeg = () => new Promise((r) => photo.toBlob(r, 'image/jpeg', 0.9));
  function keepDraft() { if (S.sample) return; dirty = true; clearTimeout(draftT); draftT = setTimeout(writeDraft, 500); }
  async function restore(json, blob) {
    const i = await decode(blob), saved = typeof json === 'string' ? JSON.parse(json) : json, n = { ...fresh(), front: true, ...saved };
    // A frame that is still where it started was never placed, whichever edge the old page made the front.
    const start = startCorners(n.img.w, n.img.h), still = n.corners.map((p) => start.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= n.img.w * 0.002));
    if (still.every(Boolean)) Object.assign(n, { corners: start, moved: [], front: false });
    else if (!n.moved.length) { n.moved = still.map((v) => !v); if (still.some(Boolean)) n.front = false; }
    if (!('front' in saved) && n.liner === 'White') n.liner = PHOTO;
    show(i, i.naturalWidth, i.naturalHeight);
    // The stored picture has the size it was marked at; scale the marks if that ever differs.
    const k = photo.width / n.img.w; if (Math.abs(k - 1) > 1e-3) { const z = (p) => [p[0] * k, p[1] * k]; n.corners = n.corners.map(z); n.refs = n.refs.map((r) => ({ ...r, a: z(r.a), b: z(r.b) })); n.img = { ...n.img, w: photo.width, h: photo.height }; }
    begin(n);
    // The front is always at the bottom, also for a drawer from before the photo could turn.
    turnPhoto(Core.quarterTurns(S.corners)); recompute();
  }
  // Shows one drawer of the set. A new one borrows the photo and frame of the first until it has its own.
  async function load(i) {
    const same = shared(), get = (k) => kv('readonly', (o) => o.get(k)), [st, ph] = [await get(slot(i)), await get(slot(i) + 'photo')];
    if (st && ph) { nth = i; await restore(st, ph); Object.assign(S, same); recompute(); draftPhoto = S.stamp; return; }
    const first = JSON.parse(await get(slot(0))), photo1 = await get(slot(0) + 'photo');
    nth = i; await second(first, photo1, `${first.name} ${i + 1}`); Object.assign(S, same, { autoName: true }); recompute(); draftPhoto = null; await writeDraft();
  }
  async function second(first, blob, name) {
    const preset = first.preset === 'Junk drawer' ? 'Bedside drawer' : 'Junk drawer';
    await restore({ ...first, name, preset, items: Core.presetItems(preset), touched: false, bins: [], levels: 1, borrowed: true }, blob);
  }
  let pickDrawer = () => {};
  function drawPicker() {
    const sib = host?.siblings || [], names = sib.length > 1 ? sib.map((d) => d.name) : many() ? Array.from({ length: S.count }, (_, i) => `Drawer ${i + 1}`) : [], on = sib.length > 1 ? sib.findIndex((d) => d.here) : nth;
    for (const id of ['pickDrawer', 'clientDrawer']) {
      $(id).hidden = !names.length;
      $(id).replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = n; b.setAttribute('aria-pressed', i === on); b.onclick = () => { if (i !== on) pickDrawer(i); }; return b; }));
    }
    const from = host?.start?.like?.name || (many() && nth ? 'drawer 1' : ''); $('likeOther').hidden = !from; $('likeOther').textContent = `Same layout as ${from}`;
  }
  // ---- into the job
  async function photoForJob() { let b; for (const q of [0.85, 0.7, 0.5]) { b = await new Promise((r) => photo.toBlob(r, 'image/jpeg', q)); if (b.size < 1e6) break; } return b; }
  if (host) {
    $('back').hidden = $('toJob').hidden = false; $('alone').hidden = true;
    $('addJob').textContent = host.addLabel; $('back').onclick = () => host.close();
    if (host.clients) { $('clientBox').hidden = false; $('back').textContent = 'Jobs'; $('clients').append(...host.clients.map((c) => new Option(c))); }
    const count = $('count');
    if (host.asksCount) {
      $('countBox').hidden = false; count.append(...Array.from({ length: 12 }, (_, i) => new Option(i + 1)));
      count.onchange = async () => { const n = +count.value; S.count = n; if (nth >= n) { await writeDraft(); await load(0); S.count = n; } changed(); };
    }
    pickDrawer = async (i) => {
      const sib = host.siblings;
      if (sib.length > 1) { if (dirty && !S.sample) return save(() => host.openSibling(sib[i].id, step)); return host.openSibling(sib[i].id, step); }
      if (i === nth) return;
      await writeDraft(); await load(i); go(step, true);
      if (S.borrowed && step !== 'client') toast(`Drawer ${i + 1} starts with the photo of drawer 1. Give it its own on the Photo step.`);
    };
    $('likeOther').onclick = async () => {
      const like = host.start?.like, json = like ? like.state : await kv('readonly', (o) => o.get(slot(0))); if (!json || !M) return;
      const o = JSON.parse(json); edit(() => { for (const k of ['half', 'items', 'levels', 'bins']) S[k] = o[k]; S.preset = null; S.opts = { ...o.opts }; S.left = []; S.touched = true; sel = null; nextId = Math.max(0, ...S.bins.map((b) => b.id)) + 1; recompute(); });
    };
    const planned = async () => ({ name: S.autoName && nth ? `${firstName} ${nth + 1}` : S.name, layout: Core.toLayout(model()), photo: await photoForJob(), state: JSON.stringify(S) });
    let firstName = '';
    const save = async (then) => {
      if (S.sample) { go('photo'); return toast('This is the sample drawer. Take a photo of the real one first.'); }
      const client = $('client').value.trim();
      if (host.clients && !client) { $('client').focus(); return toast('Type the name of the client first.'); }
      const busy = (on) => { $('addJob').disabled = $('addOpen').disabled = on; }, count = many() ? S.count : 1, here = nth; busy(true);
      const drawers = []; let shown = 0;
      try {
        if (count > 1) {
          $('busyText').textContent = 'Saving the drawers…'; $('busyStop').hidden = true; $('busy').hidden = false;
          await writeDraft();
          for (let i = 0; i < count; i++) {
            // One that was never opened goes to the job as an empty drawer of this size.
            if (i && !await kv('readonly', (o) => o.get(slot(i)))) continue;
            await load(i); if (!i) firstName = S.name; if (i === here) shown = drawers.length;
            drawers.push(await planned());
          }
        } else drawers.push(await planned());
        if (!await host.add({ client, drawers, shown, count })) { if (count > 1) { await load(here); go(step, true); } return toast('The drawer could not be added. Try again.'); }
        clearTimeout(draftT); for (let i = 0; i < 12; i++) for (const k of ['', 'photo']) await kv('readwrite', (o) => o.delete(slot(i) + k));
        await kv('readwrite', (o) => o.delete(DRAFT + 'shared')); dirty = false; await then();
      } catch { toast('The drawer could not be added. Try again.'); } finally { busy(false); $('busy').hidden = true; $('busyStop').hidden = false; }
    };
    $('addJob').onclick = () => save(() => host.close()); $('addOpen').onclick = () => save(() => host.openInTool());
  }

  // ---- moving between steps
  const STEPS = ['photo', 'measure', 'layout', 'mockup', 'client'];
  let cameFrom = 'mockup';
  const toPlace = () => { go('measure'); toast('Tap the four inside corners of the drawer first, so the bins fit it.'); };
  function go(s, quiet) {
    if (s !== 'photo' && s !== 'measure' && !M) { toast(S.error || 'Measure the drawer first.'); s = 'measure'; }
    if (s === 'mockup' || s === 'client') { if (!placed()) { autoView ||= view !== 'orbit'; view = 'orbit'; } else if (autoView) { autoView = false; view = 'photo'; } }
    const was = step; step = s; if (was !== s && s === 'client') $('toast').textContent = '';
    if ((s === 'client') !== (was === 'client')) {
      // The picture moves to its own frame beside the plan, and back again afterwards.
      const two = s === 'client', to = two ? $('frame2') : frame; if (two) { cameFrom = was === 'layout' ? 'layout' : 'mockup'; const n = Array.from({ length: S.levels }, (_, i) => S.bins.filter((b) => Core.level(b) === i).length); lv = n.lastIndexOf(Math.max(...n)); S.lift = false; sel = null; }
      to.prepend(...[photo, gl].filter(Boolean)); to.append($('cut')); if (!two) frame.append($('loupe')); $('clientBar').hidden = !two; dirty3d = true;
    } $('panel').scrollTop = 0; document.body.dataset.step = s; draw();
    if (mocked() && was !== s && view === 'photo') wipe(); else if (s === 'photo') { cancelAnimationFrame(wipeId); setCut(50); }
    if (!quiet && location.hash !== '#' + s) history.replaceState(null, '', '#' + s);
  }
  document.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (STEPS.includes(h) && h !== step) go(h, true); });
  const ro = new ResizeObserver(soon); ro.observe($('stage'));

  (async () => {
    loadSample(); draw();
    const [st, ph] = [await kv('readonly', (o) => o.get(DRAFT)), await kv('readonly', (o) => o.get(DRAFT + 'photo'))];
    if (st && ph && S.sample) try {
      await restore(st, ph); draftPhoto = S.stamp; dirty = true;
      const same = await kv('readonly', (o) => o.get(DRAFT + 'shared')); if (same) { Object.assign(S, JSON.parse(same)); recompute(); }
    } catch { loadSample(); }
    const kept = S.sample && await host?.open();
    if (kept) try { await restore(kept.state, kept.photo); } catch { loadSample(); toast('The photo of this drawer could not be opened.'); }
    const like = S.sample && await host?.openLike();
    if (like) try { await second(JSON.parse(like.state), like.photo, host.start.name); Object.assign(S, { count: 1, typed: { w: host.start.width, d: host.start.depth }, H: host.start.height }); recompute(); } catch { loadSample(); }
    const h = location.hash.slice(1); go(STEPS.includes(h) ? h : kept ? 'mockup' : 'photo', true);
    document.fonts?.ready.then(soon);
  })();
}
