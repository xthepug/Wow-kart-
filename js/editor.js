// Circuitos de los jugadores: guardado, saneado, comprobación y editor visual.
// Se guarda solo lo que dibuja el jugador; el aspecto sale de la zona elegida. Lo que llega por la red pasa siempre por clean().
const LIMITS = { pts: [5, 40], items: 10, boosts: 14, ramps: 8, obst: 18, saved: 60 };
const fix = (x, a, b, d = 0) => { const n = Number(x); return Number.isFinite(n) ? +clamp(n, a, b).toFixed(d) : a; };
const cleanTitle = t => String(t ?? '').replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, 24) || 'Circuito sin nombre';
const Customs = {
  // room: circuito que manda el anfitrión de la sala; test: el que se prueba desde el editor.
  room: null, test: null,
  list: () => store.get('circuitos', []).map(Customs.clean).filter(Boolean),
  raw(id) { return [Customs.test, Customs.room].find(t => t?.id === id) || Customs.list().find(t => t.id === id) || null; },
  // Definición completa que entiende Track.
  get(id) { const r = Customs.raw(id); return r && Customs.build(r); },
  build(r) { const z = TRACKS.find(t => t.id === r.zone) || TRACKS[0]; return { ...z, waves: null, length: 0, zone: z.id, id: r.id, name: r.name, sub: `Circuito de ${r.author}`, level: 'De jugador', custom: true, exact: true, seed: r.seed, hazards: [], pts: r.pts, items: r.items, boosts: r.boosts, ramps: r.ramps, obst: r.obst }; },
  clean(o) {
    if (!o || typeof o !== 'object' || !/^u_[a-z0-9]{4,14}$/.test(o.id) || !Array.isArray(o.pts) || o.pts.length < LIMITS.pts[0] || o.pts.length > LIMITS.pts[1] || !o.pts.every(p => Array.isArray(p) && p.length >= 3)) return null;
    const L = (a, n) => (Array.isArray(a) ? a : []).slice(0, n), spot = v => [fix([v].flat()[0], 0, .9999, 4), fix([v].flat()[1] ?? 0, -HALF, HALF, 1)];
    return { id: o.id, name: cleanTitle(o.name), author: cleanName(o.author), zone: TRACKS.some(t => t.id === o.zone) ? o.zone : TRACKS[0].id, seed: fix(o.seed, 1, 99999), got: !!o.got, pts: o.pts.map(p => [fix(p[0], -900, 900), fix(p[1], -900, 900), fix(p[2], 0, 80)]), items: L(o.items, LIMITS.items).map(v => fix([v].flat()[0], 0, .9999, 4)), boosts: L(o.boosts, LIMITS.boosts).map(spot), ramps: L(o.ramps, LIMITS.ramps).map(spot), obst: L(o.obst, LIMITS.obst).filter(v => Array.isArray(v) && Object.hasOwn(OBSTACLES, v[0])).map(v => [v[0], fix(v[1], 0, .9999, 4), fix(v[2] ?? 0, -HALF, HALF, 1)]) };
  },
  save(o) { const r = Customs.clean(o); if (!r) return false; const l = Customs.list(), i = l.findIndex(t => t.id === r.id); if (i >= 0) l[i] = r; else { if (l.length >= LIMITS.saved) { const old = l.findIndex(t => t.got); if (old < 0) return false; l.splice(old, 1); } l.push(r); } store.set('circuitos', l); return true; },
  remove(id) { store.set('circuitos', Customs.list().filter(t => t.id !== id)); },
  // Circuito recibido en una sala: se queda guardado, sin pisar nunca uno propio.
  receive(o) { const r = Customs.clean(o); if (!r) return null; Customs.room = r; const own = Customs.list().find(t => t.id === r.id); if (!own || own.got) Customs.save({ ...r, got: true }); return r; },
  // Los que se pueden correr.
  ready: () => Customs.list().filter(t => !Customs.check(t).errors.length),
  code: r => 'AK1.' + btoa(unescape(encodeURIComponent(JSON.stringify({ ...r, got: undefined })))),
  decode(t) { try { return Customs.clean(JSON.parse(decodeURIComponent(escape(atob(String(t).trim().replace(/^AK1\./, '')))))); } catch { return null; } },
  // Trazado muestreado cada STEP metros, igual que en Track.
  path(pts) {
    const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[2], p[1])), true, 'centripetal'); c.arcLengthDivisions = 800; const len = c.getLength(), N = Math.max(8, Math.round(len / STEP)), s = c.getSpacedPoints(N); s.pop();
    const p = s.map((a, i) => { const b = s[(i + 1) % N], z = s[(i - 1 + N) % N], dx = b.x - z.x, dz = b.z - z.z, l = Math.hypot(dx, dz) || 1; return { x: a.x, y: a.y, z: a.z, nx: dz / l, nz: -dx / l, slope: (b.y - z.y) / l, a: Math.atan2(dx, dz) }; }); return { p, N, len };
  },
  // Errores que impiden correrlo y avisos que solo aconsejan.
  check(r) {
    const { p, N, len } = Customs.path(r.pts), errors = [], warns = [], bad = new Set(), add = (l, t) => { if (!l.includes(t)) l.push(t); };
    if (len < 600) add(errors, 'Es demasiado corto: necesita al menos 600 m.'); if (len > 5000) add(errors, 'Es demasiado largo: el máximo son 5 km.');
    const raw = p.map((_, i) => wrapA(p[(i + 1) % N].a - p[(i - 1 + N) % N].a) / (2 * STEP)); let tight = 0, steep = 0;
    for (let i = 0; i < N; i++) { let c = 0; for (let j = -3; j <= 3; j++) c += raw[(i + j + N) % N]; c = Math.abs(c / 7); if (c > 1 / 13) { add(errors, 'Hay una curva demasiado cerrada. Separa los puntos.'); bad.add(i); } else if (c > 1 / 20) tight++; if (Math.abs(p[i].slope) > .5) { add(errors, 'Hay una cuesta demasiado empinada.'); bad.add(i); } else if (Math.abs(p[i].slope) > .32) steep++; }
    for (let i = 0; i < N; i += 2) for (let j = i + 26; j < N; j += 2) { if (N - (j - i) < 26) continue; const a = p[i], b = p[j]; if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 < (EDGE * 2 + 4) ** 2 && Math.abs(a.y - b.y) < 9) { add(errors, 'Dos tramos se tocan. Sepáralos o sube uno 9 m para hacer un puente.'); bad.add(i); bad.add(j); } }
    if (!r.items.length) add(warns, 'No hay cajas de objetos.'); if (tight) add(warns, 'Hay curvas muy cerradas: los karts frenarán.'); if (steep) add(warns, 'Hay cuestas muy fuertes.');
    if ([...r.obst.map(o => o[1]), ...r.ramps.map(o => o[0])].some(f => f < 25 / len || f > 1 - 40 / len)) add(warns, 'Hay obstáculos pegados a la salida.'); return { errors, warns, bad, len, p, N };
  },
};

// Herramientas del editor: [id, texto, color, ayuda].
const TOOLS = [
  ['pts', 'Mover puntos', '#ffd100', 'Arrastra los puntos blancos para cambiar el recorrido. Pulsa un + para añadir otro. Arrastra el fondo para mover la vista y usa la rueda para acercarla.'], ['soft', 'Mover tramo', '#ffe88a', 'Arrastra cualquier parte de la calzada: se mueve el tramo entero y lo de alrededor lo acompaña.'], ['free', 'Dibujar', '#ffffff', 'Dibuja el circuito entero de un solo trazo. Se cierra solo, y donde se cruce habrá un puente.'], ['items', 'Cajas', '#5ff2d6', 'Pulsa en la calzada para poner una fila de cajas de objetos.'], ['boosts', 'Acelerador', '#ffb030', 'Pulsa en la calzada donde quieras un acelerador.'], ['ramps', 'Rampa', '#ff8ad0', 'Pulsa en la calzada donde quieras una rampa de salto.'],
  ...Object.entries(OBSTACLES).filter(([, o]) => !o.city).map(([k, o], i) => [k, o.name, `hsl(${(i * 47 + 8) % 360} 78% 62%)`, `${o.text}. Pulsa en la calzada para colocarlo.`]), ['del', 'Borrar', '#ff5a3c', 'Pulsa sobre un punto o un elemento para quitarlo.'],
];
// Las tres primeras y «Borrar» cambian el recorrido; el resto coloca cosas encima.
const LAYOUT = ['pts', 'soft', 'free', 'del'];
// Formas de partida: puntos [x, z, altura].
const SHAPES = [
  ['Óvalo', [[0, 170, 6], [150, 165, 6], [260, 90, 8], [265, -50, 12], [160, -140, 14], [0, -150, 12], [-160, -140, 9], [-265, -50, 6], [-260, 90, 6], [-150, 165, 6]]],
  ['Ocho con puente', [[-190, 190, 6], [-60, 130, 6], [50, 35, 6], [150, -70, 6], [270, -120, 6], [360, -20, 8], [300, 100, 12], [170, 115, 18], [55, 40, 21], [-60, -50, 19], [-180, -120, 12], [-310, -90, 8], [-350, 50, 6], [-300, 160, 6]]],
  ['Herradura', [[0, 210, 6], [160, 205, 6], [280, 120, 9], [300, -40, 13], [250, -190, 16], [150, -210, 15], [115, -110, 12], [80, 20, 9], [0, 65, 8], [-80, 20, 9], [-115, -110, 12], [-150, -210, 15], [-250, -190, 13], [-300, -40, 9], [-280, 120, 6], [-160, 205, 6]]],
  ['Serpiente', [[-120, 230, 6], [60, 235, 6], [250, 220, 7], [330, 140, 9], [240, 75, 12], [60, 80, 14], [-20, 20, 15], [70, -45, 14], [240, -50, 12], [325, -130, 9], [230, -205, 7], [30, -215, 6], [-180, -210, 6], [-310, -120, 6], [-330, 40, 6], [-260, 180, 6]]],
  ['Triángulo', [[-60, 200, 6], [110, 200, 6], [270, 185, 8], [320, 90, 12], [230, -20, 18], [120, -140, 24], [10, -225, 26], [-90, -170, 22], [-170, -50, 15], [-275, 60, 9], [-290, 165, 6], [-190, 205, 6]]],
];
const ED = {
  d: null, tool: 'pts', sel: 0, past: [], view: null, note: '', stroke: null,
  // Cambia todos los puntos a la vez, alrededor del centro del trazado.
  warp(fn) { const P = this.d.pts, n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cz = P.reduce((s, p) => s + p[1], 0) / n, Q = P.map(p => { const [x, z] = fn(p[0] - cx, p[1] - cz); return [Math.round(cx + x), Math.round(cz + z), p[2]]; }); if (Q.some(p => Math.abs(p[0]) > 900 || Math.abs(p[1]) > 900)) { this.note = 'No cabe: se saldría del plano.'; return; } this.mark(); this.d.pts = Q; },
  turn(a) { const c = Math.cos(a), s = Math.sin(a); this.warp((x, z) => [x * c - z * s, x * s + z * c]); }, scale(k) { this.warp((x, z) => [x * k, z * k]); },
  // Pasa por todo lo colocado: fn(fracción, lateral) devuelve la nueva posición.
  shift(fn) { const d = this.d, at = (f, l = 0) => { const [a, b] = fn(f, l); return [+(((a % 1) + 1) % 1).toFixed(4) % 1, b || 0]; }; d.items = d.items.map(f => at(f)[0]); d.boosts = d.boosts.map(v => at(...v)); d.ramps = d.ramps.map(v => at(...v)); d.obst = d.obst.map(o => [o[0], ...at(o[1], o[2])]); },
  flip() { this.mark(); this.d.pts = this.d.pts.map(p => [-p[0], p[1], p[2]]); this.shift((f, l) => [f, -l]); },
  reverse() { this.mark(); const [a, ...r] = this.d.pts; this.d.pts = [a, ...r.reverse()]; this.shift((f, l) => [1 - f, -l]); this.sel = 0; },
  // La salida pasa al punto elegido; lo demás se queda en su sitio.
  begin() { if (!this.sel) { this.note = 'Elige antes otro punto del trazado: ahí irá la salida.'; return; } const f0 = this.fracs()[this.sel]; this.mark(); this.d.pts = [...this.d.pts.slice(this.sel), ...this.d.pts.slice(0, this.sel)]; this.shift((f, l) => [f - f0, l]); this.sel = 0; },
  soften() { this.mark(); const P = this.d.pts, n = P.length; this.d.pts = P.map((p, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; return p.map((v, k) => Math.round(v * .6 + (a[k] + b[k]) * .2)); }); },
  // Convierte un trazo a mano alzada en un circuito corredizo: lo cierra, abre las curvas imposibles y pone puentes en los cruces.
  fromStroke(line) {
    const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), size = P => P.reduce((s, p, i) => s + D(p, P[(i + 1) % P.length]), 0);
    const even = (P, n) => { const T = size(P), o = []; let i = 0, acc = 0; for (let k = 0; k < n; k++) { const t = k / n * T; while (acc + D(P[i], P[(i + 1) % P.length]) < t) { acc += D(P[i], P[(i + 1) % P.length]); i++; } const a = P[i], b = P[(i + 1) % P.length], u = (t - acc) / (D(a, b) || 1); o.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); } return o; };
    let P = line.filter((p, i) => !i || D(p, line[i - 1]) > .5); if (P.length < 8 || size(P) < 200) return null;
    const relax = (Q, w) => Q.map((p, i) => { const n = Q.length, a = Q[(i - 1 + n) % n], b = Q[(i + 1) % n]; return [0, 1].map(k => p[k] * (1 - 2 * w) + (a[k] + b[k]) * w); }), scale = (Q, k) => { const cx = Q.reduce((s, p) => s + p[0], 0) / Q.length, cz = Q.reduce((s, p) => s + p[1], 0) / Q.length; return Q.map(p => [cx + (p[0] - cx) * k, cz + (p[1] - cz) * k]); };
    P = even(P, Math.max(24, Math.round(size(P) / 8))); for (let i = 0; i < 6; i++) P = relax(P, .25);
    const T = clamp(size(P), 750, 4500); P = scale(P, T / size(P)); { // La salida va al sitio más recto.
      const n = P.length, bend = P.map((p, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; return Math.abs(wrapA(Math.atan2(b[0] - p[0], b[1] - p[1]) - Math.atan2(p[0] - a[0], p[1] - a[1]))); }), sum = P.map((_, i) => { let s = 0; for (let j = -6; j <= 12; j++) s += bend[(i + j + n) % n]; return s; }), at = sum.indexOf(Math.min(...sum)); P = [...P.slice(at), ...P.slice(0, at)]; }
    let Q = even(P, clamp(Math.round(T / 95), 9, LIMITS.pts[1])), pts, r;
    const make = q => q.map(p => [Math.round(clamp(p[0], -900, 900)), Math.round(clamp(p[1], -900, 900)), 6]);
    for (let t = 0; t < 40; t++) { pts = make(Q); r = Customs.check({ ...this.d, pts, items: [0], obst: [], ramps: [] }); if (!r.errors.some(e => e.includes('curva'))) break; Q = scale(relax(Q, .12), 1); Q = scale(Q, Math.min(1.06, T / size(Q))); }
    // Cruces: el segundo paso sube y baja con una rampa larga.
    const { p, N, len } = r, up = []; for (let i = 0; i < N; i += 2) for (let j = i + 26; j < N; j += 2) if (N - (j - i) >= 26 && (p[i].x - p[j].x) ** 2 + (p[i].z - p[j].z) ** 2 < 30 && Math.abs(Math.sin(p[i].a - p[j].a)) > .35 && !up.some(u => u.some(v => { const d = Math.abs(v - j) % N; return Math.min(d, N - d) < 14; }))) up.push([j, i]);
    if (up.length) { this.d.pts = pts; this.res = r; const F = this.fracs(); pts.forEach((q, i) => { for (const [j] of up) { const d = Math.abs(((F[i] - j / N + 1.5) % 1) - .5) * len; q[2] = Math.max(q[2], Math.round(6 + 16 * clamp(1 - (d - 45) / 110, 0, 1))); } }); }
    return pts;
  },
  blank() { return { id: 'u_' + Math.random().toString(36).slice(2, 10).padEnd(6, '0'), name: 'Mi circuito', author: store.get('name', 'Jugador'), zone: 'elwynn', seed: 1 + Math.floor(Math.random() * 9999), pts: [[0, 180, 6], [140, 180, 6], [250, 110, 12], [250, -30, 20], [130, -90, 14], [40, -20, 8], [-70, -10, 8], [-120, -120, 14], [-240, -100, 10], [-260, 60, 6], [-140, 175, 6]], items: [.12, .4, .7], boosts: [[.05, 0], [.55, -4]], ramps: [[.3, 0]], obst: [['bestia', .22, 0], ['torbellino', .62, 0]] }; },
  open(r) { setWidth(); this.d = JSON.parse(JSON.stringify(r)); this.sel = 0; this.past = []; this.view = null; this.tool = 'pts'; go('editor'); },
  mark() { this.past.push(JSON.stringify(this.d)); if (this.past.length > 60) this.past.shift(); }, undo() { const p = this.past.pop(); if (!p) return; this.d = JSON.parse(p); this.sel = Math.min(this.sel, this.d.pts.length - 1); go('editor', '[data-go=edUndo]'); },
  // Reparte y ajusta la vista para que quepa todo.
  fit(c) { const x = this.d.pts.map(p => -p[0]), y = this.d.pts.map(p => -p[1]), a = Math.min(...x) - 60, b = Math.max(...x) + 60, e = Math.min(...y) - 60, f = Math.max(...y) + 60; this.view = { k: Math.min(c.width / (b - a), c.height / (f - e)), x: (a + b) / 2, y: (e + f) / 2 }; },
  mount() {
    const c = $('#edmap'), h = $('#edprof'); if (!c) return; const px = Math.min(devicePixelRatio, 2); for (const e of [c, h]) { e.width = e.clientWidth * px; e.height = e.clientHeight * px; } if (!this.view) this.fit(c);
    const V = this.view, W = e => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) * px, y = (e.clientY - r.top) * px; return { x: -((x - c.width / 2) / V.k + V.x), z: -((y - c.height / 2) / V.k + V.y) }; }; let drag = null;
    const near = (w, r) => { let b = -1, bd = r * r; this.d.pts.forEach((p, i) => { const d = (p[0] - w.x) ** 2 + (p[1] - w.z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
    c.onpointerdown = e => {
      const w = W(e), grab = 13 * px / V.k; try { c.setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ } const s = this.spot(w), i = near(w, grab);
      if (this.tool === 'free') { drag = { free: 1 }; this.stroke = [[w.x, w.z]]; this.draw(); return; }
      if (this.tool === 'soft') { if (s.d < EDGE + 6) { this.mark(); const l = this.fracs(), len = this.res.len; drag = { w, from: this.d.pts.map(p => [...p]), k: l.map(f => { const d = Math.abs(((f - s.f + 1.5) % 1) - .5) * len; return d > 280 ? 0 : (1 + Math.cos(d / 280 * Math.PI)) / 2; }) }; const m = Math.max(...drag.k); this.sel = drag.k.indexOf(m); drag.k = drag.k.map(v => v / (m || 1)); } else drag = { pan: 1, e }; }
      else if (this.tool === 'pts') { const m = i < 0 && this.d.pts.length < LIMITS.pts[1] ? this.mids().find(m => Math.hypot(m.x - w.x, m.z - w.z) < grab) : null; if (m) { this.mark(); this.d.pts.splice(m.at, 0, [Math.round(m.x), Math.round(m.z), Math.round(m.y)]); this.sel = m.at; drag = { i: m.at, ox: 0, oz: 0 }; } else if (i >= 0) { this.mark(); this.sel = i; drag = { i, ox: this.d.pts[i][0] - w.x, oz: this.d.pts[i][1] - w.z }; } else if (s.d < EDGE + 4 && this.d.pts.length < LIMITS.pts[1]) { this.mark(); const at = this.segment(s.i); this.d.pts.splice(at, 0, [Math.round(w.x), Math.round(w.z), Math.round(s.y)]); this.sel = at; drag = { i: at, ox: 0, oz: 0 }; } else drag = { pan: 1, e }; }
      else if (this.tool === 'del') this.erase(w, i, grab); else if (s.d < EDGE + 6) this.add(s); else drag = { pan: 1, e }; this.touch();
    };
    c.onpointermove = e => { if (!drag) { c.style.cursor = this.tool === 'free' ? 'crosshair' : this.tool === 'soft' ? (this.spot(W(e)).d < EDGE + 6 ? 'move' : 'grab') : near(W(e), 13 * px / V.k) >= 0 ? 'grab' : 'crosshair'; return; } if (drag.free) { const w = W(e), l = this.stroke.at(-1); if (Math.hypot(w.x - l[0], w.z - l[1]) > 3) this.stroke.push([w.x, w.z]); this.draw(); return; }
      if (drag.k) { const w = W(e); this.d.pts.forEach((p, i) => { const f = drag.from[i]; p[0] = Math.round(clamp(f[0] + (w.x - drag.w.x) * drag.k[i], -900, 900)); p[1] = Math.round(clamp(f[1] + (w.z - drag.w.z) * drag.k[i], -900, 900)); }); } else if (drag.pan) { V.x -= (e.clientX - drag.e.clientX) * px / V.k; V.y -= (e.clientY - drag.e.clientY) * px / V.k; drag.e = e; } else { const w = W(e), p = this.d.pts[drag.i]; p[0] = Math.round(clamp(w.x + drag.ox, -900, 900)); p[1] = Math.round(clamp(w.z + drag.oz, -900, 900)); } this.touch(true); };
    c.onpointerup = c.onpointercancel = e => {
      if (drag?.free) { const old = this.d.pts, l = this.stroke; this.stroke = null; drag = null; const pts = e.type === 'pointerup' ? this.fromStroke(l) : null; this.d.pts = old; if (pts) { this.mark(); this.d.pts = pts; this.sel = 0; this.tool = 'pts'; this.fit(c); this.note = 'Trazado nuevo. Retócalo moviendo los puntos o deshaz para recuperar el anterior.'; go('editor', '[data-tool=pts]'); this.note = ''; return; } this.note = 'Ese trazo es muy corto. Dibuja una vuelta completa.'; this.touch(); this.note = ''; return; }
      drag = null; this.touch();
    };
    c.onwheel = e => { e.preventDefault(); const w = W(e), k = clamp(V.k * (e.deltaY < 0 ? 1.15 : .87), .15 * px, 4 * px), f = V.k / k; V.x = -w.x - (-w.x - V.x) * f; V.y = -w.z - (-w.z - V.y) * f; V.k = k; this.draw(); };
    // Perfil: arrastrar un punto cambia su altura.
    let hd = -1; const P = e => { const r = h.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, 80 * (1 - ((e.clientY - r.top) / r.height - .1) / .8)]; };
    h.onpointerdown = e => { const [f] = P(e), l = this.fracs(); let b = 0; l.forEach((x, i) => { if (Math.abs(x - f) < Math.abs(l[b] - f)) b = i; }); this.mark(); this.sel = hd = b; try { h.setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ } h.onpointermove(e); };
    h.onpointermove = e => { if (hd < 0) return; this.d.pts[hd][2] = Math.round(clamp(P(e)[1], 0, 80)); this.touch(true); }; h.onpointerup = h.onpointercancel = () => { hd = -1; this.touch(); };
    this.touch();
  },
  // Punto de la calzada más cercano a una posición.
  spot(w) { const { p, N } = this.res; let b = 0, bd = 1e12; p.forEach((q, i) => { const d = (q.x - w.x) ** 2 + (q.z - w.z) ** 2; if (d < bd) { bd = d; b = i; } }); const q = p[b]; return { i: b, f: b / N, d: Math.sqrt(bd), y: q.y, lat: +clamp((w.x - q.x) * q.nx + (w.z - q.z) * q.nz, -HALF + 1, HALF - 1).toFixed(1) }; },
  // Fracción de vuelta de cada punto de control.
  fracs() { const { p, N } = this.res; let from = 0; return this.d.pts.map((a, n) => { if (!n) return 0; let b = from, bd = 1e12; for (let i = from; i < N; i++) { const d = (p[i].x - a[0]) ** 2 + (p[i].z - a[1]) ** 2 + (p[i].y - a[2]) ** 2; if (d < bd) { bd = d; b = i; } if (bd < 9 && d > 900) break; } from = b; return b / N; }); },
  // Puntos medios de cada tramo, donde se dibuja el + para añadir.
  mids() { const l = this.fracs(), { p, N } = this.res; return l.map((f, i) => { const g = i + 1 < l.length ? l[i + 1] : 1, q = p[Math.floor((f + g) / 2 * N) % N]; return { x: q.x, z: q.z, y: q.y, at: i + 1, d: (g - f) * this.res.len }; }).filter(m => m.d > 45); },
  segment(i) { const f = i / this.res.N, l = this.fracs(); let n = l.length; for (let j = 1; j < l.length; j++) if (l[j] > f) { n = j; break; } return n; },
  add(s) {
    const t = this.tool, d = this.d, kind = OBSTACLES[t], l = kind ? d.obst : d[t], max = kind ? LIMITS.obst : LIMITS[t]; if (l.length >= max) { this.note = `Ya hay ${max}: es el máximo.`; return; } this.mark(); const f = +s.f.toFixed(4);
    l.push(kind ? [t, f, s.lat] : t === 'items' ? f : [f, s.lat]); this.note = '';
  },
  marks() { const at = (f, lat) => { const { p, N } = this.res, q = p[Math.floor(f * N) % N]; return { x: q.x + q.nx * lat, z: q.z + q.nz * lat, q }; }; const d = this.d; return [...d.items.map((f, i) => ({ l: d.items, i, k: 'items', ...at(f, 0) })), ...d.boosts.map((v, i) => ({ l: d.boosts, i, k: 'boosts', ...at(...v) })), ...d.ramps.map((v, i) => ({ l: d.ramps, i, k: 'ramps', ...at(...v) })), ...d.obst.map((v, i) => ({ l: d.obst, i, k: v[0], ...at(v[1], v[2]) }))]; },
  erase(w, i, grab) { const m = this.marks().map(m => [Math.hypot(m.x - w.x, m.z - w.z), m]).sort((a, b) => a[0] - b[0])[0]; if (m && m[0] < Math.max(grab, 14)) { this.mark(); m[1].l.splice(m[1].i, 1); } else if (i >= 0) this.drop(i); },
  drop(i) { if (this.d.pts.length <= LIMITS.pts[0]) { this.note = `El trazado necesita al menos ${LIMITS.pts[0]} puntos.`; return; } this.mark(); this.d.pts.splice(i, 1); this.sel = Math.max(0, Math.min(this.sel, this.d.pts.length - 1)); },
  touch(light) { this.res = light ? { ...this.res, ...Customs.path(this.d.pts), bad: new Set() } : Customs.check(this.d); this.draw(); if (light) return; const e = $('#edinfo'), r = this.res; if (!e) return; const p = this.d.pts[this.sel]; e.innerHTML = `<b>${(r.len / 1000).toFixed(2).replace('.', ',')} km</b>${this.note ? `<span class="tip">${this.note}</span>` : ''}${r.errors.map(t => `<span class="bad">${t}</span>`).join('')}${r.warns.map(t => `<span>${t}</span>`).join('')}${r.errors.length || r.warns.length ? '' : '<span class="ok">Listo para correr.</span>'}`; const h = $('#edh'); if (h) { h.value = p[2]; $('#edhv').textContent = `${p[2]} m`; } for (const b of ui.querySelectorAll('[data-go=edTest]')) b.disabled = r.errors.length > 0; $('[data-go=edUndo]').disabled = !this.past.length; },
  draw() {
    const c = $('#edmap'), h = $('#edprof'); if (!c || !this.res) return; const g = c.getContext('2d'), V = this.view, { p, N, bad } = this.res, z = TRACKS.find(t => t.id === this.d.zone), X = x => (-x - V.x) * V.k + c.width / 2, Y = y => (-y - V.y) * V.k + c.height / 2, px = Math.min(devicePixelRatio, 2);
    g.fillStyle = '#17131a'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath(); for (let i = -900; i <= 900; i += 100) { g.moveTo(X(i), Y(-900)); g.lineTo(X(i), Y(900)); g.moveTo(X(-900), Y(i)); g.lineTo(X(900), Y(i)); } g.stroke();
    // De abajo arriba, para que los puentes tapen lo que cruzan.
    const top = Math.max(20, ...p.map(q => q.y)), ord = [...p.keys()].sort((a, b) => p[a].y - p[b].y); for (const i of ord) { const a = p[i], b = p[(i + 1) % N], hue = a.y / top, seg = (w, col) => { g.strokeStyle = col; g.lineWidth = w * V.k; g.lineCap = 'butt'; g.beginPath(); g.moveTo(X(a.x - (b.x - a.x) * .3), Y(a.z - (b.z - a.z) * .3)); g.lineTo(X(b.x + (b.x - a.x) * .3), Y(b.z + (b.z - a.z) * .3)); g.stroke(); }; seg(EDGE * 2, bad?.has(i) ? '#e0301c' : '#0d0b10'); seg(EDGE * 2 - 3, `hsl(${34 + hue * 12} ${22 + hue * 30}% ${30 + hue * 22}%)`); seg(HALF * 2, `hsl(38 ${20 + hue * 34}% ${44 + hue * 30}%)`); }
    const s = p[0]; g.strokeStyle = '#fff'; g.lineWidth = 5 * V.k; g.beginPath(); g.moveTo(X(s.x + s.nx * HALF), Y(s.z + s.nz * HALF)); g.lineTo(X(s.x - s.nx * HALF), Y(s.z - s.nz * HALF)); g.stroke(); { const q = p[8 % N]; g.fillStyle = '#fff'; g.save(); g.translate(X(q.x), Y(q.z)); g.rotate(Math.atan2(Y(p[9 % N].z) - Y(q.z), X(p[9 % N].x) - X(q.x))); g.beginPath(); g.moveTo(9 * V.k, 0); g.lineTo(-6 * V.k, 7 * V.k); g.lineTo(-6 * V.k, -7 * V.k); g.fill(); g.restore(); }
    for (const m of this.marks()) { const x = X(m.x), y = Y(m.z), T = TOOLS.find(t => t[0] === m.k), r = Math.max(6 * px, 5 * V.k); g.fillStyle = T[2]; g.strokeStyle = '#120d0a'; g.lineWidth = 2 * px; if (m.k === 'items') { g.strokeStyle = T[2]; g.lineWidth = 4 * V.k; g.setLineDash([4 * V.k, 3 * V.k]); g.beginPath(); g.moveTo(X(m.x + m.q.nx * 9), Y(m.z + m.q.nz * 9)); g.lineTo(X(m.x - m.q.nx * 9), Y(m.z - m.q.nz * 9)); g.stroke(); g.setLineDash([]); continue; } g.beginPath(); if (m.k === 'boosts' || m.k === 'ramps') g.rect(x - r, y - r, r * 2, r * 2); else g.arc(x, y, r * 1.15, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#120d0a'; g.font = `700 ${r * 1.3}px Friz, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(T[1][0], x, y + 1); }
    if (this.tool === 'pts' && this.d.pts.length < LIMITS.pts[1]) for (const m of this.mids()) { const x = X(m.x), y = Y(m.z), r = 6 * px; g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = 'rgba(18,13,10,.8)'; g.fill(); g.strokeStyle = '#ffd100'; g.lineWidth = 1.5 * px; g.stroke(); g.beginPath(); g.moveTo(x - r * .55, y); g.lineTo(x + r * .55, y); g.moveTo(x, y - r * .55); g.lineTo(x, y + r * .55); g.stroke(); }
    if (this.stroke) { g.fillStyle = 'rgba(23,19,26,.65)'; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#ffd100'; g.lineWidth = 5 * px; g.lineJoin = g.lineCap = 'round'; g.beginPath(); this.stroke.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[1]))); g.stroke(); }
    if (['pts', 'soft', 'del'].includes(this.tool) && !this.stroke) this.d.pts.forEach((q, i) => { g.beginPath(); g.arc(X(q[0]), Y(q[1]), (i === this.sel ? 9 : 6.5) * px, 0, 7); g.fillStyle = i === this.sel ? '#ffd100' : i ? '#fff' : '#e0452a'; g.fill(); g.lineWidth = 2 * px; g.strokeStyle = '#120d0a'; g.stroke(); });
    const q = h.getContext('2d'), H = y => h.height * (.1 + .8 * (1 - y / 80)); q.fillStyle = '#17131a'; q.fillRect(0, 0, h.width, h.height); q.beginPath(); q.moveTo(0, h.height); p.forEach((a, i) => q.lineTo(i / N * h.width, H(a.y))); q.lineTo(h.width, H(p[0].y)); q.lineTo(h.width, h.height); q.fillStyle = z.sky[1]; q.globalAlpha = .45; q.fill(); q.globalAlpha = 1; this.fracs().forEach((f, i) => { q.beginPath(); q.arc(clamp(f * h.width, 7 * px, h.width), H(this.d.pts[i][2]), (i === this.sel ? 7 : 5) * px, 0, 7); q.fillStyle = i === this.sel ? '#ffd100' : '#fff'; q.fill(); });
  },
};
// Circuito del juego convertido en circuito editable (los anchos no: el editor trabaja con la calzada normal).
function fromGame(t) { const s = sampled(t).s || 1, b = ED.blank(), one = v => [[v].flat()[0], [v].flat()[1] || 0]; return { ...b, name: cleanTitle(t.name + ' (mío)'), zone: t.id, pts: t.pts.map(p => [p[0] * s, p[1] * s, p[2]]), items: t.items.map(v => one(v)[0]), boosts: t.boosts.map(one), ramps: t.ramps.map(one), obst: [...t.hazards.map(f => ['bestia', f, 0]), ...t.obst.map(o => [o[0], o[1], o[2] || 0])] }; }
const EDITOR_SCREENS = {
  // Punto de partida de un circuito nuevo.
  edstart: () => { const card = (t, n, a) => `<button class="track" ${a} style="--a:${t.sky[0]};--b:${t.sky[1]}">${trackSVG(t)}<strong>${esc(n)}</strong></button>`, z = TRACKS[0]; return `<section class="wide"><h2>Circuito nuevo</h2><p>Elige una forma para empezar. Luego podrás cambiar todo el recorrido.</p><div class="row"><button data-edshape="free">Dibujarlo a mano</button></div><div class="tracks">${SHAPES.map(([n, pts], i) => card({ ...z, length: 0, waves: null, pts }, n, `data-edshape="${i}"`)).join('')}</div><h3>O parte de un circuito del juego</h3><div class="tracks">${TRACKS.filter(t => !t.wide).map(t => card(t, t.name, `data-edfrom="${t.id}"`)).join('')}</div><div class="row"><button data-go="circuitos" data-back class="alt">Volver</button></div></section>`; },
  circuitos: () => { const l = Customs.list(); return `<section class="wide"><h2>Tus circuitos</h2>${l.length ? '' : '<p>Todavía no tienes ninguno. Crea el primero o pega el código de otra persona.</p>'}<div class="tracks">${l.map(r => { const t = Customs.build(r), bad = Customs.check(r).errors.length; return `<div class="track" style="--a:${t.sky[0]};--b:${t.sky[1]}">${trackSVG(t)}<strong>${esc(r.name)}</strong><span>${r.got ? 'Recibido de ' : 'De '}${esc(r.author)}. ${TRACKS.find(x => x.id === r.zone).name}</span>${bad ? '<em class="mut">Sin terminar</em>' : ''}<div class="row"><button data-edit="${r.id}">${r.got ? 'Editar copia' : 'Editar'}</button><button data-edcode="${r.id}" class="alt">${S.copied === r.id ? 'Copiado' : 'Copiar código'}</button><button data-eddel="${r.id}" class="alt">${S.sure === r.id ? '¿Seguro?' : 'Borrar'}</button></div></div>`; }).join('')}</div>
    <label>Código de un circuito<input id="edimport" maxlength="12000" autocomplete="off" spellcheck="false" placeholder="AK1.…"></label>${S.notice ? `<p class="mut" role="status">${esc(S.notice)}</p>` : ''}<div class="row"><button data-go="title" data-back class="alt">Volver</button><button data-go="edImport" class="alt">Añadir código</button><button data-go="edNew">Crear circuito</button></div></section>`; },
  editor: () => { const d = ED.d, t = TOOLS.find(x => x[0] === ED.tool), p = d.pts[ED.sel]; return `<section class="editor"><div class="edside"><h2>Editor</h2><label>Nombre<input id="edname" maxlength="24" value="${esc(d.name)}" autocomplete="off"></label><label>Zona<select id="edzone">${TRACKS.map(z => `<option value="${z.id}" ${z.id === d.zone ? 'selected' : ''}>${z.name}</option>`).join('')}</select></label>
    ${[['Recorrido', x => LAYOUT.includes(x)], ['Cosas en la pista', x => !LAYOUT.includes(x)]].map(([h, ok], i) => `<h3>${h}</h3><div class="tools">${TOOLS.filter(x => ok(x[0])).map(([k, n, c]) => `<button data-tool="${k}" class="alt ${k === ED.tool ? 'sel' : ''}" aria-pressed="${k === ED.tool}"><i style="background:${c}"></i>${n}</button>`).join('')}</div>${i ? '' : `<div class="shape">${[['left', '⟲', 'Girar a la izquierda'], ['right', '⟳', 'Girar a la derecha'], ['big', '+', 'Agrandar'], ['small', '−', 'Reducir'], ['flip', '⇋', 'Reflejar']].map(([k, s, t]) => `<button data-edwarp="${k}" class="alt" title="${t}" aria-label="${t}">${s}</button>`).join('')}</div><div class="tools">${[['soften', 'Suavizar curvas'], ['reverse', 'Invertir sentido'], ['begin', 'Salida en este punto']].map(([k, t]) => `<button data-edwarp="${k}" class="alt">${t}</button>`).join('')}</div>`}`).join('')}</div>
    <div class="edmain"><p class="job">${t[3]}</p><canvas id="edmap" aria-label="Plano del circuito"></canvas><div class="edhgt"><label>Altura del punto elegido <b id="edhv">${p[2]} m</b><input type="range" id="edh" min="0" max="80" value="${p[2]}"></label><button data-go="edDrop" class="alt">Quitar punto</button></div><canvas id="edprof" aria-label="Perfil de alturas"></canvas><div id="edinfo" role="status"></div>
    <div class="row"><button data-go="edExit" data-back class="alt">Salir</button><button data-go="edUndo" class="alt">Deshacer</button><button data-go="edTest" class="alt">Probar</button><button data-go="edSave">Guardar</button></div></div></section>`; },
};
const EDITOR_ACT = {
  circuitos() { S.run = null; S.copied = S.sure = S.notice = ''; ED.d = null; go('circuitos'); }, edNew() { go('edstart'); }, edUndo() { ED.undo(); }, edDrop() { ED.drop(ED.sel); ED.touch(); },
  edImport() { const r = Customs.decode($('#edimport').value); S.notice = !r ? 'Ese código no es válido.' : Customs.save({ ...r, got: true }) ? `Añadido: ${r.name}.` : 'No caben más circuitos. Borra alguno.'; go('circuitos', '#edimport'); },
  edSave() { ED.note = Customs.save(ED.d) ? 'Guardado.' : 'No caben más circuitos. Borra alguno.'; ED.saved = JSON.stringify(ED.d); Sound.fx('get'); ED.touch(); ED.note = ''; },
  // Salir guarda el borrador, para no perder nunca el trabajo.
  edExit() { if (ED.past.length) Customs.save(ED.d); EDITOR_ACT.circuitos(); }, edTest() { if (ED.res.errors.length) return; Customs.test = { ...Customs.clean(ED.d), id: 'u_prueba' }; S.testing = true; S.run = null; startRace(); }, edBack() { closeRace(); S.testing = false; Customs.test = null; ED.view = null; go('editor'); },
};
function editorClick(d) {
  if (d.tool) { ED.tool = d.tool; ED.note = ''; go('editor', `[data-tool=${d.tool}]`); }
  else if (d.edwarp) { ED.note = ''; ({ left: () => ED.turn(-Math.PI / 12), right: () => ED.turn(Math.PI / 12), big: () => ED.scale(1.1), small: () => ED.scale(1 / 1.1), flip: () => ED.flip(), soften: () => ED.soften(), reverse: () => ED.reverse(), begin: () => ED.begin() })[d.edwarp](); ED.touch(); ED.note = ''; }
  else if (d.edshape) { const b = ED.blank(), s = SHAPES[d.edshape]; if (s) b.pts = s[1].map(p => [...p]); ED.open(b); if (!s) { ED.tool = 'free'; go('editor', '[data-tool=free]'); } }
  else if (d.edfrom) ED.open(Customs.clean(fromGame(TRACKS.find(t => t.id === d.edfrom))));
  else if (d.edit) { const r = Customs.list().find(t => t.id === d.edit); ED.open(r.got ? { ...r, id: ED.blank().id, name: cleanTitle(r.name + ' (copia)'), author: store.get('name', 'Jugador'), got: false } : r); }
  else if (d.edcode) navigator.clipboard?.writeText(Customs.code(Customs.list().find(t => t.id === d.edcode))).then(() => { S.copied = d.edcode; redraw('circuitos'); }, () => { S.notice = 'El navegador no deja copiar.'; redraw('circuitos'); });
  else if (d.eddel) { if (S.sure === d.eddel) { Customs.remove(d.eddel); S.sure = ''; } else S.sure = d.eddel; go('circuitos', `[data-eddel="${d.eddel}"]`); } else return false; return true;
}
// Campos del editor. Lo llama js/main.js con cada cambio.
function editorInput(e) { if (e.id === 'edname') ED.d.name = cleanTitle(e.value); else if (e.id === 'edzone') { ED.d.zone = e.value; ED.draw(); } else if (e.id === 'edh') { if (ED.grab !== ED.sel) { ED.mark(); ED.grab = ED.sel; } ED.d.pts[ED.sel][2] = +e.value; $('#edhv').textContent = `${e.value} m`; ED.touch(true); } }
