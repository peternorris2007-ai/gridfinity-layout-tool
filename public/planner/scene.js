// Everything drawn in 3D: the bins in the photo, the turntable view and the sample drawer.
// World axes match the drawer: x right, y away from you, z up, millimetres.
const Scene3D = (() => {
  const T = window.THREE;
  if (!T) return null;
  const canvas = document.createElement('canvas');
  let renderer;
  try { renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;

  const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const std = (color, roughness = 0.6, metalness = 0, extra) => new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });

  const env = (() => {
    const s = new T.Scene(), add = (w, h, x, y, z, v) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(v, v, v * 0.97), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.background = new T.Color(0.42, 0.41, 0.4);
    add(8, 5, -3, 2, 9, 7); add(3, 9, 9, 2, 5, 3); add(10, 2, 0, -9, 3, 1.6); add(16, 16, 0, 0, -8, 0.25);
    const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, 0.03).texture;
    g.dispose();
    return t;
  })();

  const BRASS = std(0xc9a45e, 0.26, 1);
  const LACQUER = new T.MeshPhysicalMaterial({ color: 0x15474f, roughness: 0.6, envMapIntensity: 0.45, clearcoat: 0.35, clearcoatRoughness: 0.3 });
  const STEEL = std(0xd9dadb, 0.18, 1), DARK = std(0x26262a, 0.5), WOOD = std(0xb98754, 0.7), RED = std(0xc8372d, 0.5);
  const keep = new Set([LACQUER, BRASS, STEEL, DARK, WOOD, RED]);

  function rr(w, d, r, x = 0, y = 0, S = T.Shape) {
    r = Math.min(r, w / 2 - 0.1, d / 2 - 0.1);
    const s = new S();
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + d - r); s.absarc(x + w - r, y + d - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + d); s.absarc(x + r, y + d - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
  }
  function slab(shape, z, h, mat, bevel = 0) {
    const g = new T.ExtrudeGeometry(shape, { depth: h - bevel * 2, curveSegments: 6, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 });
    const m = new T.Mesh(g, mat);
    m.position.z = z + bevel; m.castShadow = m.receiveShadow = true;
    return m;
  }
  function ring(w, d, r, wall, z, h, mat, bevel) {
    const s = rr(w, d, r);
    s.holes.push(rr(w - wall * 2, d - wall * 2, Math.max(0.5, r - wall), wall, wall, T.Path));
    return slab(s, z, h, mat, bevel);
  }

  // One half of a wall ring whose left and right sides stop at `y`, for finger dips.
  function half(w, d, r, wall, y, z, h, mat) {
    const s = new T.Shape(), q = Math.max(0.5, r - wall);
    s.moveTo(0, y); s.lineTo(0, r); s.absarc(r, r, r, Math.PI, Math.PI * 1.5); s.lineTo(w - r, 0); s.absarc(w - r, r, r, -Math.PI / 2, 0); s.lineTo(w, y);
    s.lineTo(w - wall, y); s.lineTo(w - wall, wall + q); s.absarc(w - wall - q, wall + q, q, 0, -Math.PI / 2, true); s.lineTo(wall + q, wall); s.absarc(wall + q, wall + q, q, -Math.PI / 2, -Math.PI, true); s.lineTo(wall, y);
    return slab(s, z, h, mat);
  }
  function hexTexture() {
    const c = document.createElement('canvas'), R = 40, W = Math.round(R * Math.sqrt(3)), H = R * 3; c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000';
    for (const [cx, cy] of [[W / 2, R], [0, R * 2.5], [W, R * 2.5], [0, -R / 2], [W, -R / 2]]) { x.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; x.lineTo(cx + Math.cos(a) * R * 0.84, cy + Math.sin(a) * R * 0.84); } x.fill(); }
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; return t;
  }
  const hexTex = hexTexture();
  function tabText(text, w, dark) {
    const c = document.createElement('canvas'); c.height = 64; c.width = Math.min(2048, Math.round(64 * w / 11));
    const x = c.getContext('2d'); x.fillStyle = dark ? '#f4f4f2' : '#1b1d1f'; x.font = '600 44px Manrope, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, c.width / 2, 34, c.width * 0.94);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    const m = new T.Mesh(new T.PlaneGeometry(w, 11), new T.MeshBasicMaterial({ map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.userData.own = true;
    return m;
  }

  // o: the bin's features, as in Core.design; rim false leaves the stacking rim off.
  function bin(w, d, h, color, o = {}, rim = true, label = '', longY = true) {
    const c = new T.Color(color), dark = !Core.isLight(color);
    // The room light lifts mid tones, so they are toned down to match the swatch.
    c.multiplyScalar(c.r + c.g + c.b > 1.8 ? 0.94 : 0.6);
    const g = new T.Group(), m = std(c, 0.82), W = 1.4, top = h - 0.4;
    const place = (o3, x, y, z) => { o3.position.set(x, y, o3.position.z + (z || 0)); g.add(o3); return o3; };
    g.add(slab(rr(w, d, 3.75), 0, 5.5, m));
    const lowTo = o.dip ? 5.5 + (h - 5.5) * 0.55 : h;
    if (o.hex && lowTo > 20) {
      const a = 9, b = lowTo - (o.dip ? 0 : 5), hex = m.clone(), P = 7; hex.alphaMap = hexTex; hex.alphaTest = 0.5; hex.side = T.DoubleSide;
      g.add(ring(w, d, 3.75, W, 5.5, a - 5.5, m)); if (!o.dip) g.add(ring(w, d, 3.75, W, b, lowTo - b, m));
      for (const [len, x, y, r] of [[w, w / 2, 0.7, 0], [w, w / 2, d - 0.7, 0], [d, 0.7, d / 2, Math.PI / 2], [d, w - 0.7, d / 2, Math.PI / 2]]) {
        const pg = new T.PlaneGeometry(len - 7, b - a), uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (len - 7) / P, uv.getY(i) * (b - a) / (P * Math.sqrt(3)));
        pg.rotateX(Math.PI / 2); pg.rotateZ(r); const p = new T.Mesh(pg, hex); p.position.set(x, y, (a + b) / 2); p.castShadow = p.receiveShadow = true; g.add(p);
      }
      for (const [x, y] of [[0, 0], [w - 4, 0], [0, d - 4], [w - 4, d - 4]]) place(slab(rr(4, 4, 1.9), a, b - a, m), x, y);
    } else g.add(ring(w, d, 3.75, W, 5.5, lowTo - 5.5, m));
    if (o.dip) {
      // Two C-shaped halves leave a gap in the middle of the two closest walls.
      const A = longY ? w : d, B = longY ? d : w, gap = B * 0.25;
      const pair = (wall, z, hh) => { for (const flip of [0, 1]) { const p = half(A, B, 3.75, wall, B / 2 - gap, z, hh, m), t = new T.Group(); t.add(p); if (flip) { t.rotation.z = Math.PI; t.position.set(A, B, 0); } const u = new T.Group(); u.add(t); if (!longY) { u.rotation.z = -Math.PI / 2; u.position.set(0, d, 0); } g.add(u); } };
      pair(W, lowTo, h - lowTo); if (rim) pair(2.6, h - 1, 4.4);
    } else if (rim) g.add(ring(w, d, 3.75, 2.6, h - 1, 4.4, m, 0.5));
    const nc = o.c || 1, nr = o.r || 1, iw = w - W * 2, id = d - W * 2;
    if (o.cells) {
      // Merged compartments: a wall only where two different ones meet. Cells run row by row from the front.
      const at = (x, y) => o.cells[y * nc + x];
      for (let i = 1; i < nc; i++) for (let j = 0; j < nr; j++) if (at(i - 1, j) !== at(i, j)) place(slab(rr(1.2, id / nr, 0.3), 5.5, top - 5.5, m), W + iw * i / nc - 0.6, W + id * j / nr);
      for (let i = 1; i < nr; i++) for (let j = 0; j < nc; j++) if (at(j, i - 1) !== at(j, i)) place(slab(rr(iw / nc, 1.2, 0.3), 5.5, top - 5.5, m), W + iw * j / nc, W + id * i / nr - 0.6);
    } else {
      for (let i = 1; i < nc; i++) place(slab(rr(1.2, id, 0.3), 5.5, top - 5.5, m), W + iw * i / nc - 0.6, W);
      for (let i = 1; i < nr; i++) place(slab(rr(iw, 1.2, 0.3), 5.5, top - 5.5, m), W, W + id * i / nr - 0.6);
    }
    if (o.scoop) for (let j = 0; j < nr; j++) {
      const R = Math.min(h - 8, 22, id / nr * 0.6), s = new T.Shape(); s.moveTo(0, 0); s.lineTo(R, 0); s.absarc(R, R, R, -Math.PI / 2, -Math.PI, true); s.lineTo(0, 0);
      const e = new T.ExtrudeGeometry(s, { depth: iw, bevelEnabled: false, curveSegments: 14 }); e.applyMatrix4(new T.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
      const p = new T.Mesh(e, m); p.position.set(W, W + id * j / nr + (j ? 0.6 : 0), 5.5); p.receiveShadow = true; g.add(p);
    }
    if (o.tab) for (let j = 1; j <= nr; j++) {
      const y = W + id * j / nr - 12, z = h - 2.4; place(slab(rr(iw, 12, 0.5), z - 1.6, 1.6, m), W, y);
      if (nc * nr === 1 && label) { const t = tabText(label, iw - 6, dark); t.position.set(w / 2, y + 5.2, z + 0.15); g.add(t); }
    }
    if (o.lid) { g.add(slab(rr(w, d, 3.75), h + 3.6, 2.6, m, 0.6)); place(slab(rr(Math.min(40, w * 0.4), 10, 4), h + 6, 2.5, m, 0.6), w / 2 - Math.min(20, w * 0.2), d / 2 - 5); }
    return g;
  }

  // ---- things that go in bins; each lies along +y, centred on x, about `len` long
  const outline = (pts, z, h, mat) => {
    const s = new T.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) p.length === 2 ? s.lineTo(...p) : s.bezierCurveTo(...p);
    return slab(s, z, h, mat, 0.45);
  };
  const handle = (len, end) => outline([[-2.6, end], [-3, len * 0.35], [-5.5, len * 0.2, -9, 6, 0, 0], [9, 6, 5.5, len * 0.2, 3, len * 0.35], [2.6, end]], 0, 2.2, STEEL);
  const PROPS = {
    fork(len) {
      const g = new T.Group(), n = len - 62;
      g.add(handle(len, n + 1), outline([[-2.6, n], [-4, n + 10, -11.5, n + 8, -11.5, n + 22], [-11.5, n + 60], [-8.6, n + 60], [-8.2, n + 28], [-5.2, n + 28], [-4.7, n + 62], [-1.9, n + 62], [-1.5, n + 28], [1.5, n + 28], [1.9, n + 62], [4.7, n + 62], [5.2, n + 28], [8.2, n + 28], [8.6, n + 60], [11.5, n + 60], [11.5, n + 22], [11.5, n + 8, 4, n + 10, 2.6, n]], 0, 2.2, STEEL));
      return g;
    },
    knife(len, big) {
      const g = new T.Group(), n = len * (big ? 0.36 : 0.45), b = big ? 34 : 17;
      g.add(outline([[-7, 2], [-8.5, n], [8.5, n], [7, 2], [6, -2, -6, -2, -7, 2]], 0, big ? 14 : 8, DARK),
        outline([[-b / 2, n], [-b / 2, len - b], [-b / 2, len - 6, 0, len, b / 2 - 2, len], [b / 2, n]], 2, 2, STEEL));
      return g;
    },
    spoon(len, big) {
      const g = new T.Group(), r = big ? 30 : Math.min(21, len * 0.09), n = len - r * 2.6;
      const bowl = new T.Mesh(new T.SphereGeometry(1, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), STEEL2);
      bowl.rotation.x = Math.PI / 2; bowl.scale.set(r, big ? 16 : 7, r * 1.36); bowl.position.set(0, n + r * 1.3, big ? 15 : 7.5); bowl.castShadow = true;
      const h = handle(len, n + 4); h.position.z = big ? 13 : 5.6;
      g.add(h, bowl);
      return g;
    },
    turner(len) {
      const g = new T.Group(), n = len - 95;
      const s = rr(62, 92, 10, -31, n + 2);
      for (const x of [-17, 0, 17]) s.holes.push(rr(6, 56, 3, x - 3, n + 20, T.Path));
      g.add(slab(rr(17, n + 12, 8, -8.5, 0), 0, 9, WOOD, 1.5), slab(s, 5, 3, DARK, 0.6));
      return g;
    },
    pen(len, _, i) {
      const c = new T.Mesh(new T.CylinderGeometry(4, 4, len - 14, 14), [DARK, RED, STEEL][i % 3]), t = new T.Mesh(new T.ConeGeometry(4, 12, 14), STEEL);
      c.position.set(0, (len - 14) / 2, 4); t.position.set(0, len - 8, 4); c.castShadow = true;
      const g = new T.Group(); g.add(c, t); return g;
    },
    scissors(len) {
      const g = new T.Group(), n = len * 0.42;
      for (const s of [-1, 1]) {
        const eye = new T.Mesh(new T.TorusGeometry(len * 0.085, 4.5, 10, 28), DARK); eye.scale.y = 1.5; eye.position.set(s * len * 0.1, len * 0.14, 5); eye.castShadow = true;
        const arm = slab(rr(11, len * 0.24, 4, -5.5, 0), 2, 6, DARK, 1); arm.position.set(s * len * 0.075, len * 0.24, 2); arm.rotation.z = s * 0.28;
        g.add(eye, arm, outline([[s * 1.5 - 6, n], [s * 2, len], [s * 1.5 + 6, n]], s > 0 ? 2 : 4.2, 2, STEEL));
      }
      return g;
    },
    battery(len, _, i) {
      const g = new T.Group(), c = new T.Mesh(new T.CylinderGeometry(7, 7, len * 0.7, 20), DARK), t = new T.Mesh(new T.CylinderGeometry(7.05, 7.05, len * 0.27, 20), BRASS), p = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 3, 12), STEEL);
      c.position.set(0, len * 0.35, 7); t.position.set(0, len * 0.83, 7); p.position.set(0, len * 0.98, 7); c.castShadow = t.castShadow = true; g.add(c, t, p); return g;
    },
  };
  PROPS.tube = (len, _, i) => {
    const g = new T.Group(), body = new T.Mesh(new T.CylinderGeometry(1, 0.9, len - 24, 24), std([0xf3f0ea, 0xbcd3d0, 0xe9d9c4][i % 3], 0.4)), cap = new T.Mesh(new T.CylinderGeometry(10, 10, 18, 20), i % 2 ? BRASS : LACQUER);
    body.scale.set(16, 1, 9); body.position.set(0, 18 + (len - 24) / 2, 10); cap.position.set(0, 9, 10); body.castShadow = cap.castShadow = true; g.add(body, cap); return g;
  };
  PROPS.glasses = (len) => {
    const g = new T.Group(), R = len * 0.15;
    for (const y of [len * 0.26, len * 0.74]) { const rim = new T.Mesh(new T.TorusGeometry(R, 2, 10, 32), DARK), arm = slab(rr(4, len * 0.42, 1.5, 0, 0), 0, 3, DARK); rim.scale.y = 1.25; rim.position.set(0, y, 6); rim.castShadow = true; arm.position.set(R + 3, y > len / 2 ? len * 0.54 : len * 0.04, 3); g.add(rim, arm); }
    const bridge = slab(rr(4, len * 0.12, 1.5, -2, len * 0.44), 4, 4, DARK); g.add(bridge); return g;
  };
  PROPS.thermometer = (len) => {
    const g = new T.Group(), tip = slab(rr(5, len * 0.3, 2.4, -2.5, len * 0.7), 2, 4, STEEL, 0.6), face = slab(rr(8, len * 0.2, 1.5, -4, len * 0.3), 0.4, 8.2, std(0x8fa79a, 0.35), 0.4);
    g.add(slab(rr(15, len * 0.72, 7, -7.5, 0), 0, 8, std(0xf5f4f1, 0.4), 1.5), tip, face); return g;
  };
  // Things that stand or lie in the middle of a bin of w by d.
  const LYING = {
    tape(w, d) { const R = Math.min(48, w / 2 - 4, d / 2 - 4), g = new T.Group(), y = [R + 2, d - R - 2]; for (const at of d >= R * 4 + 6 ? y : [d / 2]) { const m = ring(R * 2, R * 2, R, R * 0.42, 0, 24, at === y[0] ? std(0xd9b98a, 0.45) : std(0x8f9aa0, 0.35, 0.3), 0.8); m.position.x = w / 2 - R; m.position.y = at - R; g.add(m); } return g; },
    notepad(w, d) { const a = Math.min(105, w - 12), b = Math.min(148, d - 12), g = new T.Group(), c = slab(rr(a, b, 3), 0, 12, std(0xf1ece0, 0.85), 0.5), t = slab(rr(a, 14, 2), 0.2, 12.6, LACQUER, 0.4); c.position.x = t.position.x = (w - a) / 2; c.position.y = (d - b) / 2; t.position.y = (d + b) / 2 - 14; g.add(c, t); return g; },
    charger(w, d) { const g = new T.Group(), a = Math.min(52, w - 14), b = slab(rr(a, a, 8), 0, 27, std(0xf0efec, 0.4), 2), R = Math.min(42, w / 2 - 10, d / 4), mat = std(0xe6e4df, 0.5); b.position.x = (w - a) / 2; b.position.y = d * 0.12; g.add(b); for (let i = 0; i < 4; i++) { const c = new T.Mesh(new T.TorusGeometry(R - i * 1.5, 2.2, 8, 40), mat); c.position.set(w / 2 + (i % 2) * 3, d * 0.7 + (i % 3) * 2, 3 + i * 3); c.castShadow = true; g.add(c); } return g; },
    boxes(w, d) { const g = new T.Group(), n = Math.max(1, Math.floor(w / 34)), l = Math.min(105, d - 10), tone = [0xf4f2ee, 0x9fc3bf, 0xe6d3b5, 0xf4f2ee, 0x7d9aa6]; for (let i = 0; i < n; i++) { const x = w * (i + 0.5) / n - 12, y = (d - l) / 2, b = slab(rr(24, l, 1, 0, 0), 0, 48, std(tone[i % 5], 0.7), 0.5), s = slab(rr(24, 12, 0.6, 0, 0), 0.1, 48.4, std(i % 2 ? 0xf4f2ee : 0x15474f, 0.7), 0.2); b.position.x = s.position.x = x; b.position.y = y; s.position.y = y + l * 0.66; g.add(b, s); } return g; },
    book(w, d) { const a = Math.min(130, w - 12), b = Math.min(198, d - 12), g = new T.Group(), k = new T.Group(); k.add(slab(rr(a, b, 2), 0, 3, LACQUER, 0.4), slab(rr(a - 5, b - 6, 1, 3, 3), 3, 16, std(0xf1ece0, 0.9)), slab(rr(a, b, 2), 19, 3, LACQUER, 0.4), slab(rr(a * 0.55, 3, 1, a * 0.22, b * 0.72), 21.6, 1, BRASS), slab(rr(a * 0.35, 2, 0.8, a * 0.32, b * 0.66), 21.6, 1, BRASS)); k.position.set((w - a) / 2, (d - b) / 2, 0); g.add(k); return g; },
    aid(w, d) { const a = Math.min(120, w - 10), b = Math.min(130, d - 10), g = new T.Group(), k = new T.Group(), q = Math.min(a, b), white = std(0xffffff, 0.6); k.add(slab(rr(a, b, 10), 0, 36, std(0x2f7d5b, 0.6), 2), slab(rr(q * 0.16, q * 0.5, 1, a / 2 - q * 0.08, b / 2 - q * 0.25), 35.6, 1, white), slab(rr(q * 0.5, q * 0.16, 1, a / 2 - q * 0.25, b / 2 - q * 0.08), 35.7, 1, white)); k.position.set((w - a) / 2, (d - b) / 2, 0); g.add(k); return g; },
    cotton(w, d) { const g = new T.Group(), r = rng(31), mat = std(0xffffff, 1), n = Math.max(2, Math.floor(w / 30)), m = Math.max(2, Math.floor(d / 30)); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const b = new T.Mesh(new T.SphereGeometry(13, 16, 12), mat); b.position.set(w * (i + 0.5) / n + r() * 4 - 2, d * (j + 0.5) / m + r() * 4 - 2, 12 + r() * 5); b.castShadow = true; g.add(b); } return g; },
    tissues(w, d) { const g = new T.Group(), a = Math.min(115, w - 8), b = Math.min(115, d - 8), c = slab(rr(a, b, 5), 0, 34, std(0xa9c4c0, 0.8), 1), t = new T.Mesh(new T.SphereGeometry(1, 20, 12), std(0xffffff, 0.95)); c.position.x = (w - a) / 2; c.position.y = (d - b) / 2; t.scale.set(a * 0.3, b * 0.11, 14); t.position.set(w / 2, d / 2, 34); t.castShadow = true; g.add(c, t); return g; },
    watch(w, d) { const g = new T.Group(), strap = slab(rr(17, Math.min(110, d - 8), 6), 0, 4, std(0x5b3a26, 0.75), 1), dial = new T.Mesh(new T.CylinderGeometry(18, 18, 8, 32), BRASS), face = new T.Mesh(new T.CylinderGeometry(15, 15, 8.6, 32), std(0xf7f3ea, 0.4)); strap.position.x = w / 2 - 8.5; strap.position.y = (d - Math.min(110, d - 8)) / 2; for (const m of [dial, face]) { m.rotation.x = Math.PI / 2; m.position.set(w / 2, d / 2, 6); m.castShadow = true; g.add(m); } g.add(strap); return g; },
    keys(w, d) { const g = new T.Group(), R = Math.min(13, w / 5), hoop = new T.Mesh(new T.TorusGeometry(R, 1.3, 8, 32), STEEL); hoop.position.set(w / 2, d * 0.62, 3); g.add(hoop); [-0.7, 0, 0.6].forEach((a, i) => { const k = new T.Group(), m = i === 1 ? BRASS : STEEL; k.add(ring(20, 20, 10, 6, 0, 2.4, m), slab(rr(6, 30, 1.5, 7, -28), 0, 2.4, m)); k.children[0].position.x = 0; k.position.set(w / 2, d * 0.62 - R, 2 + i * 2.6); k.rotation.z = a; for (const c of k.children) { c.position.x -= 10; c.position.y -= 18; } g.add(k); }); return g; },
  };
  const STEEL2 = STEEL.clone(); STEEL2.side = T.DoubleSide; keep.add(STEEL2);
  function kindOf(label) {
    const l = label.toLowerCase();
    if (/salt|pepper|spice|jar|grinder/.test(l)) return ['jar'];
    if (/tape|bandage/.test(l)) return ['tape'];
    if (/tablet|plaster|pill|medic/.test(l)) return ['boxes'];
    if (/first aid/.test(l)) return ['aid'];
    if (/cotton/.test(l)) return ['cotton'];
    if (/thermometer/.test(l)) return ['thermometer', 130, 60];
    if (/tissue/.test(l)) return ['tissues'];
    if (/book|novel/.test(l) && !/note/.test(l)) return ['book'];
    if (/watch/.test(l)) return ['watch'];
    if (/vitamin|syrup|bottle/.test(l)) return ['jar', 0, 0, 1];
    if (/drops/.test(l)) return ['tube', 70, 38];
    if (/cream|tube|toothpaste/.test(l)) return ['tube', 130, 40];
    if (/glasses/.test(l)) return ['glasses', 140, 75];
    if (/note|pad\b|paper/.test(l)) return ['notepad'];
    if (/charg|cable|phone/.test(l)) return ['charger'];
    if (/\bkeys?\b/.test(l)) return ['keys'];
    if (/scissor/.test(l)) return ['scissors', 190, 80];
    if (/batter/.test(l)) return ['battery', 50, 17];
    if (/fork/.test(l)) return ['fork', 200, 25];
    if (/bread|chef|large kni|carving|cook.*kni/.test(l)) return ['knife', 320, 42, 1];
    if (/kni(fe|ves)|paring|peeler|sharpen/.test(l)) return ['knife', 225, 20];
    if (/ladle|serving/.test(l)) return ['spoon', 290, 60, 1];
    if (/tea ?spoon/.test(l)) return ['spoon', 140, 26];
    if (/spoon/.test(l)) return ['spoon', 200, 38];
    if (/spatula|turner|whisk|tong|utensil|lifter/.test(l)) return ['turner', 310, 68];
    if (/pen|pencil/.test(l)) return ['pen', 150, 13];
    return null;
  }
  function fill(g, b, w, d, deep, covered) {
    const k = kindOf(b.label || '');
    if (!k || (covered && k[0] === 'jar' && deep < 50)) return;
    const r = rng(Math.round(b.x * 97 + b.y * 31 + w * 7) + 11), iw = w - 8, id = d - 8;
    if (k[0] === 'jar') {
      const n = Math.floor(iw / 50), m = Math.floor(id / 50), h = Math.min(92, Math.max(35, deep - 14));
      const spices = k[3] ? [0xb9691f, 0xf3f1ec, 0x9a4f18, 0xf3f1ec, 0xb9691f, 0x5f8f8a] : [0xa8431f, 0xc98a1b, 0x6f7a2f, 0x7a4a2a, 0xd8b04a, 0x8e2f22];
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const x = 4 + iw * (i + 0.5) / n, y = 4 + id * (j + 0.5) / m;
        const c = new T.Mesh(new T.CylinderGeometry(21, 21, h - 14, 24), std(spices[Math.floor(r() * 6)], 0.35)), t = new T.Mesh(new T.CylinderGeometry(21.6, 21.6, 14, 24), DARK);
        for (const [o, z] of [[c, 7 + (h - 14) / 2], [t, h]]) { o.rotation.x = Math.PI / 2; o.position.set(x, y, z); o.castShadow = true; g.add(o); }
      }
      return;
    }
    if (LYING[k[0]]) { if (Math.min(iw, id) < 50) return; const o = LYING[k[0]](iw, id); o.position.set(4, 4, 6.5); return void g.add(o); }
    const turn = iw > id, L = turn ? id : iw, A = turn ? iw : id;
    const len = Math.min(k[1], A - 6);
    if (len < Math.min(70, k[1])) return;
    const n = Math.max(1, Math.min(6, Math.floor((L + 6) / k[2])));
    for (let i = 0; i < n; i++) {
      const o = PROPS[k[0]](len, k[3], i), across = 4 + L * (i + 0.5) / n, start = 4 + (A - len) * (0.3 + r() * 0.4);
      o.position.set(turn ? start : across, turn ? 4 + L - across + 4 : start, 6.5);
      o.rotation.z = (turn ? -Math.PI / 2 : 0) + (r() - 0.5) * 0.035;
      g.add(o);
    }
  }

  function plateTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 128, 128);
    [[5, '#bbb'], [9, '#8f8f8f'], [14, '#6b6b6b']].forEach(([p, f]) => { x.fillStyle = f; x.beginPath(); x.roundRect(p, p, 128 - p * 2, 128 - p * 2, 12); x.fill(); });
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  const plateTex = plateTexture(), keepTex = new Set([plateTex]);

  // s: {W, D, H, nx, ny, slackX, slackY, bins}; floor sits at z = 0 of the group.
  function furniture(s, opts, mode) {
    const g = new T.Group(), ox = s.slackX / 2, oy = s.slackY / 2, G = Core.GRID;
    const plate = slab(rr(s.W - 1, s.D - 1, 3, 0.5, 0.5), 0.2, 2.6, std(0x50555c, 0.8)); g.add(plate);
    const tex = plateTex.clone(); tex.repeat.set(s.nx, s.ny); tex.needsUpdate = true;
    const top = new T.Mesh(new T.PlaneGeometry(s.nx * G, s.ny * G), std(0x4a4e55, 0.9, 0, { map: tex }));
    top.position.set(ox + s.nx * G / 2, oy + s.ny * G / 2, 3); top.receiveShadow = true; g.add(top);
    const hex = Object.fromEntries(Core.PALETTE.map((p) => [p.id, p.color]));
    const z = Core.rest(s.bins), all = s.opts || {}, raise = opts.lift && mode === 'orbit' ? s.H + 70 : 0;
    for (const b of s.bins) {
      const lv = Core.level(b); if (lv && opts.lift && !raise) continue;
      const covered = Core.over(b, s.bins).length > 0, o = { ...b.o }; if (covered) o.lid = false;
      // The outer bins can reach the drawer walls, as the layout tool builds them.
      const e = (at, end) => all.edges && Math.abs(at - end) < 1e-6, l = e(b.x, 0) ? ox - 0.5 : 0, f = e(b.y, 0) ? oy - 0.5 : 0, r = e(b.x + b.w, s.nx) ? ox - 0.5 : 0, k = e(b.y + b.d, s.ny) ? oy - 0.5 : 0;
      const w = b.w * G - 0.5 + l + r, d = b.d * G - 0.5 + f + k, h = b.h * Core.HU, m = bin(w, d, h, hex[Core.colorId(b.color)], o, !all.smooth || covered || o.lid, b.label, Core.longSides(b));
      if (opts.contents && !o.lid) {
        const c = o.c || 1, n = o.r || 1, cw = w / c, cd = (d - (o.tab ? 12 : 0)) / n;
        for (let i = 0; i < c; i++) for (let j = 0; j < n; j++) { const cell = new T.Group(); cell.position.set(i * cw, j * d / n, 0); fill(cell, { ...b, x: b.x + i * 3, y: b.y + j * 5 }, cw, cd, h, covered && !opts.lift); m.add(cell); }
      }
      m.position.set(ox + b.x * G + 0.25 - l, oy + b.y * G + 0.25 - f, 1 + (all.magnets ? 2.5 : 0) + z.get(b.id) * Core.HU + lv * raise);
      g.add(m);
    }
    return g;
  }
  function dispose(o) {
    o.traverse((m) => { m.geometry?.dispose(); if (m.material && !keep.has(m.material)) { if (m.material.map && !keepTex.has(m.material.map)) m.material.map.dispose(); m.material.dispose(); } });
  }
  function lights(scene, W, D, bright = 1) {
    scene.environment = env;
    const sun = new T.DirectionalLight(0xffeedd, 2.5 * bright), t = new T.Object3D(), R = Math.max(W, D);
    t.position.set(W / 2, D / 2, 0); sun.target = t;
    sun.position.set(W / 2 - R * 0.7, D / 2 + R * 0.55, R * 1.9);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6; sun.shadow.radius = 5;
    const c = sun.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = R * 0.3; c.far = R * 4;
    const rim = new T.DirectionalLight(0xdfe8ff, 0.5 * bright); rim.position.set(W / 2 + R, D / 2 - R * 0.8, R * 0.9); rim.target = t;
    scene.add(sun, t, rim);
  }
  function interior(W, D, H, mat) {
    const geo = new T.BoxGeometry(W, D, H), uv = geo.attributes.uv, n = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getZ(i)) < 0.5; uv.setXY(i, uv.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? D : W), uv.getY(i) * (side ? H : D)); }
    const m = new T.Mesh(geo, mat);
    m.position.set(W / 2, D / 2, H / 2); m.receiveShadow = true;
    return m;
  }

  function photoCamera(p, img) {
    const { P, R, t } = p, n = 20, f = 20000, cam = new T.Camera();
    const M = new T.Matrix4().set(
      ...[0, 1, 2, 3].map((i) => 2 * P[0][i] / img.w - P[2][i]),
      ...[0, 1, 2, 3].map((i) => P[2][i] - 2 * P[1][i] / img.h),
      ...[0, 1, 2, 3].map((i) => P[2][i] * (f + n) / (f - n) - (i === 3 ? 2 * f * n / (f - n) : 0)),
      ...P[2]);
    const V = new T.Matrix4().set(R[0][0], R[1][0], R[2][0], t[0], -R[0][1], -R[1][1], -R[2][1], -t[1], -R[0][2], -R[1][2], -R[2][2], -t[2], 0, 0, 0, 1);
    const Vi = V.clone().invert();
    cam.matrixAutoUpdate = false; cam.matrix.copy(Vi); cam.matrixWorld.copy(Vi); cam.matrixWorldInverse.copy(V);
    cam.projectionMatrix.copy(M).multiply(Vi); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    return cam;
  }

  const LINERS = { White: 0xe9e7e2, Birch: 0xd3ad7c, Oak: 0xb58d62, Walnut: 0x70492f, Grey: 0x8b8f93 };
  // Timber liners carry real grain; the texture is made once and shared.
  const TIMBER = { Birch: ['#d9b98c', '#8a5a2a'], Oak: ['#bb9468', '#5e3d1c'], Walnut: ['#7a5236', '#2a1509'] }, timber = {};
  function linerOf(name, wood) {
    if (wood != null) return std(wood, 0.7);
    const t = TIMBER[name]; if (!t) return std(LINERS[name] || LINERS.White, 0.6);
    if (!timber[name]) { timber[name] = grain(...t, 700, 500); timber[name].repeat.set(1 / 500, 1 / 500); keepTex.add(timber[name]); }
    return std(0xffffff, 0.5, 0, { map: timber[name] });
  }
  let cur = null;
  function build(s, mode, opts) {
    if (cur) { dispose(cur.scene); cur = null; }
    const scene = new T.Scene(), liner = linerOf(opts.liner, opts.wood);
    lights(scene, s.W, s.D, mode === 'photo' ? Math.min(1.25, Math.max(0.6, opts.light || 1)) : 1);
    const g = furniture(s, opts, mode);
    if (mode === 'photo') {
      const z = s.level === 'rim' ? -s.H : 0;
      g.position.z = z; scene.add(g);
      if (s.level === 'rim') {
        liner.side = T.BackSide;
        const box = interior(s.W, s.D, s.H, liner); box.position.z += z; scene.add(box);
        const far = 20000, sh = rr(far * 2, far * 2, 1, -far, -far);
        const hole = new T.Path(); hole.moveTo(0, 0); hole.lineTo(0, s.D); hole.lineTo(s.W, s.D); hole.lineTo(s.W, 0); hole.closePath(); sh.holes.push(hole);
        const mask = new T.Mesh(new T.ShapeGeometry(sh), new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide }));
        mask.renderOrder = -1; scene.add(mask);
      }
    } else {
      const t = 14, sh = rr(s.W + t * 2, s.D + t * 2, 4, -t, -t);
      const hole = new T.Path(); hole.moveTo(0, 0); hole.lineTo(0, s.D); hole.lineTo(s.W, s.D); hole.lineTo(s.W, 0); hole.closePath(); sh.holes.push(hole);
      scene.add(g, slab(rr(s.W + t * 2, s.D + t * 2, 4, -t, -t), -t, t, liner), slab(sh, 0, s.H, liner, 0.8));
      const front = slab(rr(s.W + 70, 20, 3, -35, -t - 20), -34, s.H + 66, LACQUER, 1.6); scene.add(front);
      const bar = new T.Mesh(new T.CapsuleGeometry(6, s.W * 0.4, 6, 16), BRASS); bar.rotation.z = Math.PI / 2; bar.position.set(s.W / 2, -t - 44, s.H * 0.55); bar.castShadow = true;
      const ground = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.ShadowMaterial({ opacity: 0.28 })); ground.position.set(s.W / 2, s.D / 2, -36); ground.receiveShadow = true;
      scene.add(bar, ground);
    }
    cur = { scene, s, mode };
  }
  function render(cam, w, h, ratio) {
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, true);
    renderer.toneMappingExposure = 0.8;
    renderer.render(cur.scene, cam);
    return canvas;
  }
  function orbitCamera(o, s, w, h) {
    const cam = new T.PerspectiveCamera(32, w / h, 20, 20000), R = Math.hypot(s.W, s.D) * (s.raised ? 2.6 : 2.2) * o.zoom * Math.max(1, 1.15 * h / w);
    cam.up.set(0, 0, 1);
    cam.position.set(s.W / 2 + R * Math.sin(o.yaw) * Math.cos(o.pitch), s.D / 2 - R * Math.cos(o.yaw) * Math.cos(o.pitch), R * Math.sin(o.pitch));
    cam.lookAt(s.W / 2, s.D / 2, s.H * (s.raised ? 1 : 0.3)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    return cam;
  }

  // ---- the sample: a drawn drawer with known size, so the page opens on something real to use
  function grain(base, dark, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), r = rng(77);
    x.fillStyle = base; x.fillRect(0, 0, w, h); x.strokeStyle = dark;
    for (let i = 0; i < 260; i++) { x.globalAlpha = 0.03 + r() * 0.09; x.lineWidth = 0.5 + r() * 2.5; const y = r() * h; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + r() * 18 - 9, w * 0.6, y + r() * 18 - 9, w, y + r() * 8 - 4); x.stroke(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8;
    return t;
  }
  function sample() {
    const W = 520, D = 470, H = 90, w = 1500, h = 1500, scene = new T.Scene();
    scene.background = new T.Color(0x8d8a84);
    lights(scene, W, D, 1);
    const birch = grain('#7a5236', '#2a1509', 700, 500), oak = grain('#8d7a68', '#4a3a2c', 900, 700);
    birch.repeat.set(1 / 500, 1 / 500); oak.repeat.set(1 / 900, 1 / 900);
    const wood = std(0xffffff, 0.6, 0, { map: birch }), floor = std(0xffffff, 0.75, 0, { map: oak }), cab = LACQUER;
    const fl = new T.Mesh(new T.ShapeGeometry(rr(5000, 5000, 1, -2200, -2600)), floor); fl.position.z = -520; fl.receiveShadow = true; scene.add(fl);
    const t = 14, sh = rr(W + t * 2, D + t * 2, 2, -t, -t), hole = new T.Path();
    hole.moveTo(0, 0); hole.lineTo(0, D); hole.lineTo(W, D); hole.lineTo(W, 0); hole.closePath(); sh.holes.push(hole);
    scene.add(slab(sh, -H, H, wood, 0.8), slab(rr(W + 28, D + 28, 2, -t, -t), -H - 10, 10, std(0xe4dfd6, 0.6)));
    scene.add(slab(rr(W + 76, 20, 2, -38, -t - 21), -H - 26, H + 52, cab, 1.5));
    scene.add(slab(rr(W + 700, 500, 2, -350, D + 40), -500, 540, cab, 1), slab(rr(W + 760, 540, 4, -380, D + 6), 62, 34, std(0xe8e5df, 0.35), 2));
    const bar = new T.Mesh(new T.CapsuleGeometry(6, 200, 6, 16), BRASS); bar.rotation.z = Math.PI / 2; bar.position.set(W / 2, -t - 50, -36); bar.castShadow = true; scene.add(bar);
    const r = rng(4242), put = (o, x, y, a, z) => { o.position.set(x, y, -H + z); o.rotation.z = a; scene.add(o); };
    for (let i = 0; i < 6; i++) put(PROPS.fork(195), 60 + i * 23, 205 + r() * 40, (r() - 0.5) * 0.9, 1 + i * 2.4);
    for (let i = 0; i < 6; i++) put(PROPS.spoon(195), 215 + i * 20, 190 + r() * 55, (r() - 0.5) * 1.1, 1 + i * 2.6);
    for (let i = 0; i < 5; i++) put(PROPS.knife(225), 345 + i * 17, 195 + r() * 40, (r() - 0.5) * 0.7, 1 + i * 2);
    put(PROPS.turner(330), 455, 95, 0.12, 4); put(PROPS.spoon(300, 1), 400, 60, 1.25, 4); put(PROPS.knife(310, 1), 60, 80, -1.15, 2);
    for (let i = 0; i < 4; i++) put(PROPS.spoon(135), 90 + i * 34, 75 + r() * 30, (r() - 0.5) * 2, 9 + i);
    const cam = new T.PerspectiveCamera(41, w / h, 20, 20000); cam.up.set(0, 0, 1);
    cam.position.set(W / 2 - 50, D / 2 - 500, 900); cam.lookAt(W / 2 + 32, D / 2 - 30, -20); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.toneMappingExposure = 0.74; renderer.render(scene, cam);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const x = out.getContext('2d'); x.drawImage(canvas, 0, 0);
    const v = x.createRadialGradient(w / 2, h / 2, w * 0.45, w / 2, h / 2, w * 0.8); v.addColorStop(0, '#0000'); v.addColorStop(1, '#0007'); x.fillStyle = v; x.fillRect(0, 0, w, h);
    const px = (a, b) => { const p = new T.Vector3(a, b, 0).project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
    const f = h / 2 / Math.tan(20.5 * Math.PI / 180);
    dispose(scene);
    return { canvas: out, img: { w, h, f35: f * 43.27 / Math.hypot(w, h) }, corners: Core.rect(W, D).map((p) => px(...p)), W, D, H };
  }

  return { canvas, build, render, photoCamera, orbitCamera, sample, LINERS: Object.keys(LINERS) };
})();
