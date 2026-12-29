// Measuring, packing and export. No DOM here, so it can be tested in Node.
// Drawer plane: x runs right, y runs away from the person (front edge is y = 0), millimetres.
// Corners are image pixels in the order front-left, front-right, back-right, back-left.
const Core = (() => {
  const GRID = 42, HU = 7;
  // The filament colours in stock. To add one, add a line; the ids stay fixed because saved drawers refer to them.
  const PALETTE = [
    { id: 'charcoal', name: 'Matte black', color: '#28292b' },
    { id: 'grey', name: 'Matte grey', color: '#94979a' },
    { id: 'green', name: 'Matte green', color: '#4b5f4c' },
    { id: 'cloud', name: 'Cream', color: '#ebe1ca' },
  ];
  // Drawers saved with a colour that is no longer offered move to the nearest one.
  const colorId = (id) => PALETTE.some((p) => p.id === id) ? id : id === 'sky' ? 'cloud' : PALETTE[0].id;
  const isLight = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.3 + (n >> 8 & 255) * 0.59 + (n & 255) * 0.11 > 135; };

  function linsolve(A, b) {
    const n = b.length, m = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
      if (Math.abs(m[p][c]) < 1e-12) return null;
      [m[c], m[p]] = [m[p], m[c]];
      for (let r = 0; r < n; r++) if (r !== c) {
        const k = m[r][c] / m[c][c];
        for (let j = c; j <= n; j++) m[r][j] -= k * m[c][j];
      }
    }
    return m.map((r, i) => r[n] / r[i]);
  }
  function homography(src, dst) {
    const A = [], b = [];
    src.forEach(([x, y], i) => {
      const [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); b.push(v);
    });
    const h = linsolve(A, b);
    return h && [...h, 1];
  }
  const apply = (h, [x, y]) => {
    const w = h[6] * x + h[7] * y + h[8];
    return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
  };
  const UNIT = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const rect = (W, D) => [[0, 0], [W, 0], [W, D], [0, D]];

  function convex(c) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const [a, b, d] = [c[i], c[(i + 1) % 4], c[(i + 2) % 4]];
      const z = (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]);
      if (Math.abs(z) < 1 || (s && Math.sign(z) !== s)) return false;
      s = Math.sign(z);
    }
    return true;
  }

  // Width / depth of the marked rectangle, from one view and the lens' focal length.
  function aspect(corners, f, img) {
    const h = homography(UNIT, corners.map(([x, y]) => [x - img.w / 2, y - img.h / 2]));
    if (!h) return null;
    const a = Math.hypot(h[0] / f, h[3] / f, h[6]), b = Math.hypot(h[1] / f, h[4] / f, h[7]);
    return a / b;
  }
  // Lists the corners, or anything kept in their order, from another front edge. 1 is the right-hand edge, 2 the back, 3 the left.
  const turnTo = (list, edge) => [...list.slice(edge), ...list.slice(0, edge)];
  // How far the photo's proportions are from W x D, as a factor from 1 up, and what they would be with the front on a side.
  function match(corners, W, D, img) {
    const r = aspect(corners, focalPx(img), img), from = (a) => Math.max(a, 1 / a);
    if (!r) return { off: 1, turned: false };
    const off = from(r * D / W), side = from(r * W / D);
    return { off, turned: off > (img.f35 ? 1.2 : 1.45) && side < off * 0.8 };
  }
  // Of the two sides, the one nearer to the camera: people mostly stand at the front.
  function likelySide([fl, fr, br, bl]) {
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    return d(fr, br) > d(fl, bl) ? 1 : 3;
  }
  // Clockwise quarter turns of the photo that bring the front to the bottom.
  function quarterTurns([fl, fr, br, bl]) {
    const x = fl[0] + fr[0] - br[0] - bl[0], y = fl[1] + fr[1] - br[1] - bl[1];
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y < 0 ? 2 : 0;
  }
  // Corners that were tapped in a mixed-up order, put back in order: front-left first, at the bottom left.
  function uncross(c) {
    if (convex(c)) return c;
    const mx = c.reduce((s, p) => s + p[0], 0) / 4, my = c.reduce((s, p) => s + p[1], 0) / 4, turn = (p) => Math.atan2(p[1] - my, p[0] - mx);
    const o = [...c].sort((a, b) => turn(b) - turn(a)), low = o.map((p) => p[1] - p[0]);
    const i = low.indexOf(Math.max(...low)); return [...o.slice(i), ...o.slice(0, i)];
  }
  const focalPx = (img) => (img.f35 || 26) / 43.27 * Math.hypot(img.w, img.h);

  // refs: [{a:[x,y], b:[x,y], mm}] lines of known length on the same level as the corners.
  function solveOnce(corners, refs, typed, f, img) {
    const back = homography(corners, UNIT);
    if (!back) return null;
    let [W, D] = [typed.w || 0, typed.d || 0];
    if (W && D) return { W, D, usedLens: false };
    const eq = refs.filter((r) => r.mm > 0).map((r) => {
      const p = apply(back, r.a), q = apply(back, r.b);
      return { a: (p[0] - q[0]) ** 2, b: (p[1] - q[1]) ** 2, l: r.mm ** 2 };
    }).filter((e) => e.a + e.b > 1e-5);
    const r = aspect(corners, f, img);
    if (!r) return null;
    if (W || D) {
      // One side typed: a line that mostly runs the other way gives the other side directly.
      const known = W || D, along = W ? 'a' : 'b', other = W ? 'b' : 'a';
      let o2 = 0, n = 0;
      for (const e of eq) {
        const rest = e.l - e[along] * known ** 2;
        if (rest > 0.5 * e.l) { o2 += rest / e[other]; n++; }
      }
      const o = n ? Math.sqrt(o2 / n) : W ? W / r : D * r;
      return { W: W || o, D: D || o, usedLens: !n };
    }
    if (!eq.length) return null;
    if (eq.length > 1) {
      let aa = 0, ab = 0, bb = 0, al = 0, bl = 0;
      for (const e of eq) { const k = 1 / e.l; aa += e.a * e.a * k * k; ab += e.a * e.b * k * k; bb += e.b * e.b * k * k; al += e.a * k; bl += e.b * k; }
      const det = aa * bb - ab * ab;
      if (det > 0.15 * aa * bb && aa && bb) {
        const w2 = (al * bb - bl * ab) / det, d2 = (bl * aa - al * ab) / det;
        if (w2 > 0 && d2 > 0) return { W: Math.sqrt(w2), D: Math.sqrt(d2), usedLens: false };
      }
    }
    let s = 0;
    for (const e of eq) s += Math.sqrt(e.l / (e.a * r * r + e.b));
    D = s / eq.length;
    return { W: D * r, D, usedLens: true };
  }

  function measure({ corners, refs, typed = {}, img }) {
    if (!convex(corners)) return { error: 'The four corners cross over. Drag them so they outline the drawer.' };
    const f = focalPx(img), base = solveOnce(corners, refs, typed, f, img);
    if (!base) return { error: refs.length ? 'Type the distance between the two red marks.' : 'Type the inside width and depth of the drawer.' };
    // How far the answer moves for a small slip of each mark, plus doubt about the lens.
    const slip = Math.hypot(img.w, img.h) * 0.0012;
    let ew = 0, ed = 0;
    const probe = (c, r, g) => {
      const s = solveOnce(c, r, typed, g, img);
      if (s) { ew += (s.W - base.W) ** 2; ed += (s.D - base.D) ** 2; }
    };
    const move = (p, ax) => p.map((v, i) => i === ax ? v + slip : v);
    for (let ax = 0; ax < 2; ax++) {
      corners.forEach((_, i) => probe(corners.map((p, j) => j === i ? move(p, ax) : p), refs, f));
      refs.forEach((_, i) => ['a', 'b'].forEach((k) => probe(corners, refs.map((r, j) => j === i ? { ...r, [k]: move(r[k], ax) } : r), f)));
    }
    // Without lens data the photo may be zoomed or cropped, which acts like a longer lens.
    if (base.usedLens) probe(corners, refs, f * (img.f35 ? 1.03 : 1.4));
    return { W: base.W, D: base.D, ew: typed.w ? 0 : Math.sqrt(ew), ed: typed.d ? 0 : Math.sqrt(ed), usedLens: base.usedLens };
  }

  // Camera for drawing in the photo. The marked plane lands exactly on the corners;
  // only the vertical direction is inferred from the lens.
  function pose(corners, W, D, img) {
    const f = focalPx(img), cx = img.w / 2, cy = img.h / 2;
    let h = homography(rect(W, D), corners);
    if (!h) return null;
    const K1 = (a, b, c) => [(a - cx * c) / f, (b - cy * c) / f, c];
    const m1 = K1(h[0], h[3], h[6]), m2 = K1(h[1], h[4], h[7]), m3 = K1(h[2], h[5], h[8]);
    const len = (v) => Math.hypot(...v), sc = 2 / (len(m1) + len(m2));
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const mul = (v, k) => v.map((x) => x * k);
    const add = (a, b) => a.map((x, i) => x + b[i]);
    const e1 = mul(m1, 1 / len(m1)), e2 = mul(m2, 1 / len(m2));
    // Closest right-angled pair to the two measured directions.
    const p = add(e1, e2), q = add(e1, mul(e2, -1)), pn = mul(p, 1 / len(p)), qn = mul(q, 1 / len(q));
    const r1 = mul(add(pn, qn), Math.SQRT1_2), r2 = mul(add(pn, mul(qn, -1)), Math.SQRT1_2), r3 = cross(r1, r2);
    const t = mul(m3, sc);
    const P = [
      [h[0] * sc, h[1] * sc, f * r3[0] + cx * r3[2], h[2] * sc],
      [h[3] * sc, h[4] * sc, f * r3[1] + cy * r3[2], h[5] * sc],
      [h[6] * sc, h[7] * sc, r3[2], h[8] * sc],
    ];
    return { P, R: [r1, r2, r3], t, tilt: Math.acos(Math.min(1, Math.max(-1, -r3[2]))) * 180 / Math.PI, dist: len(t), dot };
  }

  // Whole or half units that fit inside, with the slack shared between both sides.
  function fit(mm, half) {
    const step = half ? 0.5 : 1;
    const n = Math.max(step, Math.min(50, Math.floor((mm - 1) / GRID / step + 1e-9) * step));
    return { n, slack: mm - n * GRID };
  }

  const PRESETS = {
    Cutlery: [['Forks', 210, 75], ['Knives', 240, 75], ['Spoons', 210, 75], ['Steak knives', 240, 75], ['Teaspoons', 145, 70], ['Serving spoons', 260, 80], ['Bits and bobs', 120, 120]],
    Utensils: [['Spatulas', 330, 110], ['Ladles', 330, 110], ['Whisks', 300, 100], ['Tongs', 300, 80], ['Peelers', 190, 75], ['Measuring spoons', 150, 80], ['Clips', 80, 80]],
    Spices: [['Spice jars', 110, 160], ['Spice jars', 110, 160], ['Spice jars', 110, 160], ['Spice jars', 110, 160], ['Grinders', 200, 80], ['Sachets', 110, 120]],
    Knives: [['Bread knife', 380, 75], ['Chef knives', 340, 110], ['Paring knives', 220, 75], ['Scissors', 230, 100], ['Sharpener', 230, 75], ['Peelers', 190, 75]],
    'Junk drawer': [['Batteries', 100, 110], ['Tape', 110, 110], ['Pens', 170, 75], ['Scissors', 220, 90], ['Chargers', 140, 140], ['Keys', 80, 80], ['Notepads', 160, 120], ['Screwdrivers', 210, 75], ['Glue', 130, 70], ['Elastic bands', 90, 90]],
    'Bedside drawer': [['Book', 215, 145], ['Glasses', 165, 75], ['Earphones', 110, 100], ['Watch', 100, 100], ['Hand cream', 150, 70], ['Tissues', 120, 120], ['Phone charger', 110, 110], ['Jewellery', 90, 90], ['Pens', 160, 60]],
    'Medicine drawer': [['Tablets', 150, 110], ['Plasters', 120, 80], ['Bandages', 110, 110], ['Vitamins', 110, 110], ['Syrups', 120, 120], ['Creams', 160, 75], ['Thermometer', 150, 60], ['First aid', 150, 120], ['Eye drops', 90, 80], ['Scissors', 150, 75], ['Cotton wool', 110, 110]],
  };
  const presetItems = (name) => PRESETS[name].map(([label, length, width]) => ({ label, length, width }));

  // Pack items in rows from the back, stack short ones, then stretch so no space is wasted.
  function arrange(items, nx, ny, h) {
    const MAX = 7, up = (mm) => Math.max(1, Math.ceil((mm + 3) / GRID));
    const X = Math.floor(nx), Y = Math.floor(ny);
    if (X < 1 || Y < 1) return { bins: [], left: items.map((i) => i.label) };
    const todo = items.map((it, i) => {
      let L = up(it.length), w = up(it.width);
      if (L > Y && L <= X) return { it, i, w: L, d: Math.min(w, Y), wide: true };
      return { it, i, w: Math.min(w, X), d: Math.min(L, Y) };
    }).sort((a, b) => b.d - a.d || b.w - a.w || a.i - b.i);
    const rows = [], left = [];
    let used = 0;
    for (const t of todo) {
      let done = false;
      for (const r of rows) {
        const col = r.cols.find((c) => c.w >= t.w && c.free >= t.d && c.w - t.w < 2);
        const room = X - r.cols.reduce((s, c) => s + c.w, 0);
        if (room >= t.w && r.d >= t.d) r.cols.push({ w: t.w, cells: [t], free: r.d - t.d });
        else if (col) { col.cells.push(t); col.free -= t.d; }
        else continue;
        done = true; break;
      }
      if (!done && used + t.d <= Y) { rows.push({ d: t.d, cols: [{ w: t.w, cells: [t], free: 0 }] }); used += t.d; done = true; }
      if (!done) left.push(t.it.label);
    }
    if (!rows.length) return { bins: [], left };
    // A deep strip left at the front becomes its own row; a thin one is shared out.
    let spare = Y - used;
    if (spare >= 2) { rows.push({ d: Math.min(spare, 4), cols: [], filler: true }); spare -= Math.min(spare, 4); }
    for (let i = rows.length - 1, n = 0; spare > 0 && n < 60; n++, i = (i || rows.length) - 1) if (rows[i].d < MAX || n > 30) { rows[i].d++; rows[i].cols.forEach((c) => c.free++); spare--; }
    const bins = [];
    let top = Y;
    rows.forEach((r) => {
      let room = X - r.cols.reduce((s, c) => s + c.w, 0);
      const n = r.cols.length;
      if (r.filler || room >= 3) {
        const k = Math.max(1, Math.round(room / 3));
        for (let i = 0; i < k; i++) { const w = Math.floor(room / k) + (i < room % k ? 1 : 0); r.cols.push({ w, free: 0, cells: [{ it: { label: 'Spare' }, d: r.d }] }); }
        room = 0;
      }
      for (let i = 0; room > 0; i = (i + 1) % n, room--) r.cols[i].w++;
      let x = 0;
      r.cols.forEach((c, ci) => {
        let y = top;
        c.cells.forEach((t, k) => {
          const d = t.d + (k === c.cells.length - 1 ? c.free : 0);
          y -= d;
          const lastX = ci === r.cols.length - 1;
          bins.push({ x, y, w: c.w + (lastX ? nx - X : 0), d, h, label: t.it.label.slice(0, 24), color: 'charcoal' });
        });
        x += c.w;
      });
      top -= r.d;
    });
    // A half row at the back joins the bins that touch it.
    if (ny > Y) bins.forEach((b) => { if (b.y + b.d === Y) b.d += ny - Y; });
    return { bins, left };
  }

  const overlap = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.d - 1e-6 && b.y < a.y + a.d - 1e-6;
  const inside = (b, nx, ny) => b.x >= 0 && b.y >= 0 && b.x + b.w <= nx + 1e-6 && b.y + b.d <= ny + 1e-6;
  const free = (b, bins, nx, ny) => inside(b, nx, ny) && !bins.some((o) => o !== b && o.id !== b.id && (o.lv || 0) === (b.lv || 0) && overlap(o, b));

  // Drop a bin at x, y and let the others make way. `suits(bin)` says whether a bin's contents still fit it.
  // Returns the new list, or null when nothing sensible works.
  function move(bins, id, x, y, nx, ny, step, suits = () => true) {
    const a = bins.find((b) => b.id === id), at = { ...a, x, y }, eq = (p, q) => Math.abs(p - q) < 1e-6;
    if (!inside(at, nx, ny)) return null;
    const peers = bins.filter((b) => b.id !== id && (b.lv || 0) === (a.lv || 0)), hit = peers.filter((b) => overlap(at, b));
    // Bins stacked on the exact outline of a moved bin travel with it.
    const finish = (moved) => {
      const to = new Map(moved.map((m) => [m.id, m]));
      const all = bins.map((b) => {
        if (to.has(b.id)) return to.get(b.id);
        const base = moved.map((m) => [bins.find((o) => o.id === m.id), m]).find(([o]) => (b.lv || 0) > (o.lv || 0) && eq(o.x, b.x) && eq(o.y, b.y) && eq(o.w, b.w) && eq(o.d, b.d));
        return base ? { ...b, x: base[1].x, y: base[1].y, w: base[1].w, d: base[1].d } : b;
      });
      return all.every((b) => free(b, all, nx, ny)) ? all : null;
    };
    let done;
    if (!hit.length) return finish([at]);
    const still = peers.filter((b) => !hit.includes(b));
    // 1. The bins in the way slot into the space that came free.
    const placed = [at];
    const slot = (b) => {
      let best = null;
      for (const [w, d] of b.w === b.d ? [[b.w, b.d]] : [[b.w, b.d], [b.d, b.w]]) for (let i = 0; i + w <= nx + 1e-6; i += step) for (let j = 0; j + d <= ny + 1e-6; j += step) {
        const n = { ...b, x: i, y: j, w, d }, far = Math.hypot(i - b.x, j - b.y) + (w === b.w ? 0 : 3);
        if ((!best || far < best.far) && ![...placed, ...still].some((o) => overlap(n, o))) best = { n, far };
      }
      if (best) placed.push(best.n);
      return best;
    };
    if ([...hit].sort((p, q) => q.w * q.d - p.w * p.d).every(slot) && (done = finish(placed))) return done;
    const mid = { x: x + a.w / 2, y: y + a.d / 2 }, over_ = hit.find((b) => mid.x > b.x && mid.x < b.x + b.w && mid.y > b.y && mid.y < b.y + b.d) || hit.sort((p, q) => Math.hypot(p.x + p.w / 2 - mid.x, p.y + p.d / 2 - mid.y) - Math.hypot(q.x + q.w / 2 - mid.x, q.y + q.d / 2 - mid.y))[0];
    // 2. In the same row or column, the others shuffle along.
    for (const [p, q, r, t] of [['x', 'w', 'y', 'd'], ['y', 'd', 'x', 'w']]) {
      if (!eq(a[r], over_[r]) || !eq(a[t], over_[t])) continue;
      const lo = Math.min(a[p], over_[p]), hi = Math.max(a[p] + a[q], over_[p] + over_[q]), row = peers.filter((b) => eq(b[r], a[r]) && eq(b[t], a[t]) && b[p] >= lo - 1e-6 && b[p] + b[q] <= hi + 1e-6).sort((m, n) => m[p] - n[p]);
      if (!eq(row.reduce((s, b) => s + b[q], a[q]), hi - lo)) continue;
      const i = row.indexOf(over_), order = [...row]; order.splice(over_[p] > a[p] ? i + 1 : i, 0, a);
      let c = lo; done = finish(order.map((b) => { const n = { ...b, [p]: c }; c += b[q]; return n; })); if (done) return done;
    }
    // 3. Otherwise the two bins trade places and sizes, if what they hold still fits.
    const swap = [[a, over_], [over_, a]].map(([b, o]) => ({ ...b, x: o.x, y: o.y, w: o.w, d: o.d }));
    if (swap.every(suits) && (done = finish(swap))) return done;
    // 4. Or the whole row trades places with the row next to it.
    for (const [p, q] of [['y', 'd'], ['x', 'w']]) {
      const all = [...peers, a], lo = Math.min(a[p], over_[p]), hi = Math.max(a[p] + a[q], over_[p] + over_[q]), cut = a[p] < over_[p] ? over_[p] : a[p];
      if (eq(a[p], over_[p]) || all.some((b) => [lo, cut, hi].some((v) => b[p] < v - 1e-6 && b[p] + b[q] > v + 1e-6))) continue;
      done = finish(all.filter((b) => b[p] >= lo - 1e-6 && b[p] < hi - 1e-6).map((b) => ({ ...b, [p]: b[p] < cut - 1e-6 ? b[p] + hi - cut : b[p] - (cut - lo) }))); if (done) return done;
    }
    return null;
  }

  // ---- levels. A bin on a higher level rests on the tallest bin under it, as in the layout tool.
  const LIP = 4.4, MAG_FLOOR = 2.5;
  const level = (b) => b.lv || 0;
  const drawerUnits = (H) => Math.max(2, Math.min(50, Math.floor(H / HU * 100 + 1e-6) / 100));
  // Whole height units that clear the drawer, counting the rim on top and any magnet floor below.
  const maxBinHeight = (H, opts = {}) => Math.max(2, Math.min(50, Math.floor((H - (opts.smooth ? 0 : LIP) - (opts.magnets ? MAG_FLOOR : 0)) / HU + 1e-6)));
  const under = (b, bins) => bins.filter((o) => level(o) < level(b) && overlap(o, b));
  const over = (b, bins) => bins.filter((o) => level(o) > level(b) && overlap(o, b));
  // Bottom of every bin in height units above the base, by id.
  function rest(bins) {
    const z = new Map();
    for (const b of [...bins].sort((a, c) => level(a) - level(c))) z.set(b.id, Math.max(0, ...under(b, bins).map((o) => z.get(o.id) + o.h)));
    return z;
  }
  const LID = 1;
  // Tallest this bin can be while bins above it keep the smallest height.
  function room(b, bins, top) {
    const all = bins.some((o) => o.id === b.id) ? bins : [...bins, b];
    const need = (o) => Math.max(0, ...over(o, all).map((u) => 2 + need(u)));
    const above = need(b);
    return top - rest(all).get(b.id) - (above || (b.o?.lid ? LID : 0));
  }
  // Shrink bins until every stack fits; those with no height left come back in `out`.
  function settle(bins, top) {
    const out = [], done = [];
    for (const b of [...bins].sort((a, c) => level(a) - level(c))) {
      const h = Math.min(b.h, room(b, [...done, ...bins.filter((o) => level(o) > level(b) && !out.includes(o))], top));
      if (h < 2) out.push(b); else done.push({ ...b, h });
    }
    return { bins: bins.map((b) => done.find((d) => d.id === b.id)).filter(Boolean), out };
  }
  // A stacked bin hangs on the rims below it, so two opposite sides must lie on them, level with each other.
  function seated(b, bins) {
    const z = rest(bins), base = z.get(b.id);
    if (!base) return true;
    const held = under(b, bins).filter((o) => z.get(o.id) + o.h === base), eq = (p, q) => Math.abs(p - q) < 1e-6;
    const covered = (at, pos, len) => {
      const [p, q, l] = at === 'x' ? ['x', 'w', b.y] : ['y', 'd', b.x], [r, t] = at === 'x' ? ['y', 'd'] : ['x', 'w'];
      const segs = held.filter((o) => eq(o[p], pos) || eq(o[p] + o[q], pos)).map((o) => [o[r], o[r] + o[t]]).sort((m, n) => m[0] - n[0]);
      let c = l; for (const [m, n] of segs) if (m <= c + 1e-6) c = Math.max(c, n);
      return c >= l + len - 1e-6;
    };
    // The feet sit cell by cell, so rims crossing underneath must fall between cells.
    const between = held.every((o) => [[o.x, b.x, b.w], [o.x + o.w, b.x, b.w], [o.y, b.y, b.d], [o.y + o.d, b.y, b.d]].every(([e, p, l]) => e <= p + 1e-6 || e >= p + l - 1e-6 || Number.isInteger(Math.round((e - p) * 100) / 100)));
    return between && ((covered('x', b.x, b.d) && covered('x', b.x + b.w, b.d)) || (covered('y', b.y, b.w) && covered('y', b.y + b.d, b.w)));
  }
  // Fill the bottom first; what does not fit goes on top, on the outline of a bin that is big enough.
  function arrangeLevels(items, nx, ny, top, levels) {
    const h = Math.min(8, Math.floor(top / levels)), a = arrange(items, nx, ny, h), bins = a.bins, waiting = [];
    let names = [...a.left];
    for (const it of items) { const i = names.indexOf(it.label); if (i >= 0) { names.splice(i, 1); waiting.push(it); } }
    const base = [...bins], up = (mm) => Math.max(1, Math.ceil((mm + 3) / GRID));
    for (let lv = 1; lv < levels; lv++) {
      const spots = [...base];
      for (const it of [...waiting].sort((p, q) => q.length * q.width - p.length * p.width)) {
        const L = up(it.length), w = up(it.width), fits = spots.filter((s) => (s.w >= w && s.d >= L) || (s.w >= L && s.d >= w)).sort((p, q) => p.w * p.d - q.w * q.d)[0];
        if (!fits) continue;
        spots.splice(spots.indexOf(fits), 1); waiting.splice(waiting.indexOf(it), 1);
        bins.push({ ...fits, lv, label: it.label.slice(0, 24) });
      }
    }
    return { bins, left: waiting.map((i) => i.label) };
  }

  // A ready-made drawer lists the most useful things first; what a small drawer has no room for is left out.
  function presetFor(name, nx, ny, top, levels) {
    const items = presetItems(name);
    while (items.length > 3 && arrangeLevels(items, nx, ny, top, levels).left.length) items.pop();
    return items;
  }

  // ---- what each bin has inside. `o` on a bin: {c, r, scoop, tab, dip, hex, lid}; drawer-wide: {magnets, smooth, edges, light}
  const longSides = (b) => b.d >= b.w; // finger dips go in the two closest walls
  function design(b, bins, opts) {
    const o = b.o || {}, c = o.c || 1, r = o.r || 1, top = !over(b, bins).length, lid = !!o.lid && top, lip = !opts.smooth || !top || lid;
    if (c * r === 1 && !o.scoop && !o.tab && !o.dip && !o.hex && !lid && lip && !opts.magnets && !opts.light) return null;
    const off = { enabled: false, width: 0, depth: 0, alignment: 'center', offset: 0, widthMm: null }, on = { ...off, enabled: true, width: 50, depth: 45 };
    const side = longSides(b);
    return {
      width: b.w, depth: b.d, height: b.h, gridUnitMm: GRID, heightUnitMm: HU, wallThickness: 1.2, style: 'standard',
      base: { style: opts.magnets ? 'magnet' : 'standard', magnetDiameter: 6.5, magnetDepth: 2, screwDiameter: 3, stackingLip: lip, solid: false, halfSockets: false, lightweight: !!opts.light, spacer: false },
      compartments: { cols: c, rows: r, thickness: 1.2, cells: Array.from({ length: c * r }, (_, i) => i), ...(o.tab && c * r === 1 && b.label && { compartmentTexts: [b.label] }) },
      ...(o.scoop && { scoop: { enabled: true, radius: 'auto', style: 'curved' } }),
      ...(o.tab && { label: { enabled: true, mode: 'text', support: 'bracket', depth: 12, width: 100, alignment: 'center', edges: 'back', inset: 0 } }),
      ...(o.dip && { walls: { enabled: true, shape: 'u-shape', width: 0, depth: 0, front: side ? off : on, back: side || o.tab ? off : on, left: side ? on : off, right: side ? on : off, interior: off } }),
      ...(o.hex && { wallPattern: { enabled: true, pattern: 'honeycomb', scale: 0.5, dividers: false } }),
      ...(lid && { lid: { enabled: true, attachment: 'clickRails', stackableTop: false, magnetHoles: false, clickRails: { front: true, back: true, left: true, right: true } } }),
    };
  }

  // The layout tool's own JSON format (docs/schemas/layout.md in the tool's code).
  function toLayout(s) {
    const r1 = (v) => Math.round(v * 10) / 10, px = Math.max(0, r1(Math.floor(s.slackX * 5) / 10)), py = Math.max(0, r1(Math.floor(s.slackY * 5) / 10));
    const dh = drawerUnits(s.H), opts = s.opts || {}, n = Math.max(1, s.levels || 1, ...s.bins.map((b) => level(b) + 1)), designs = new Map();
    const top = Math.max(2, Math.min(8, Math.floor(dh / n)));
    const bins = s.bins.map((b, i) => {
      const h = Math.min(b.h, dh), p = design({ ...b, h }, s.bins, opts), key = p && JSON.stringify(p);
      if (p && !designs.has(key)) designs.set(key, { id: 'design-' + (designs.size + 1), name: `${b.label || 'Bin'} ${Math.round(b.w * GRID)} x ${Math.round(b.d * GRID)} mm`, params: p });
      return {
        id: 'bin-' + (i + 1), layerId: 'layer-' + (level(b) + 1), x: b.x, y: b.y, width: b.w, depth: b.d, height: h, category: colorId(b.color), label: b.label || '', notes: '',
        ...(p && { linkedDesignId: designs.get(key).id }), ...(opts.edges && { extendToMargin: true }),
      };
    });
    return {
      version: '1.0', name: (s.name || 'Drawer').trim().slice(0, 64) || 'Drawer',
      drawer: { width: s.nx, depth: s.ny, height: dh, fractionalEdgeX: 'end', fractionalEdgeY: 'end', measuredMm: { width: r1(s.W), depth: r1(s.D), height: r1(s.H) } },
      printBedSize: 340, printBedDepth: 320, gridUnitMm: GRID, heightUnitMm: HU,
      categories: PALETTE, layers: Array.from({ length: n }, (_, i) => ({ id: 'layer-' + (i + 1), name: n === 1 ? 'Layer 1' : LEVELS[i], height: top })),
      bins, ...(designs.size && { linkedDesigns: [...designs.values()] }),
      baseplateParams: { magnetHoles: !!opts.magnets, magnetDiameter: 6.5, magnetDepth: 2, paddingLeft: px, paddingRight: px, paddingFront: py, paddingBack: py, paddingAnchor: 'c', connectorNubs: true, lightweight: true, syncWithLayout: true },
    };
  }
  const LEVELS = ['Bottom level', 'Second level', 'Third level'];
  function shareHash(layout) {
    let s = '';
    for (const b of new TextEncoder().encode(JSON.stringify(layout))) s += String.fromCharCode(b);
    return '#share=' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  // 35 mm-equivalent focal length from a JPEG's EXIF block, or null.
  function exifF35(buf) {
    try {
      const v = new DataView(buf);
      if (v.getUint16(0) !== 0xffd8) return null;
      let o = 2;
      while (o < v.byteLength - 4) {
        const m = v.getUint16(o), n = v.getUint16(o + 2);
        if (m === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949;
          const find = (ifd, tag) => { for (let i = 0, k = v.getUint16(ifd, le); i < k; i++) { const e = ifd + 2 + i * 12; if (v.getUint16(e, le) === tag) return e; } };
          const e = find(t + v.getUint32(t + 4, le), 0x8769);
          const g = e && find(t + v.getUint32(e + 8, le), 0xa405);
          const f = g && v.getUint16(g + 8, le);
          return f >= 10 && f <= 300 ? f : null;
        }
        if ((m & 0xff00) !== 0xff00 || m === 0xffda) return null;
        o += 2 + n;
      }
    } catch { /* unreadable header */ }
    return null;
  }

  return { GRID, HU, PALETTE, colorId, isLight, PRESETS, presetItems, presetFor, homography, apply, rect, convex, aspect, turnTo, match, likelySide, quarterTurns, uncross, measure, pose, fit, arrange, move, arrangeLevels, level, rest, room, settle, seated, over, under, longSides, LEVELS, overlap, inside, free, drawerUnits, maxBinHeight, toLayout, shareHash, exifF35, focalPx };
})();
if (typeof module !== 'undefined') module.exports = Core;
