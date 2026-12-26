// Obstáculos de la pista. Todos se calculan a partir del reloj del circuito (t), así que en una sala online cada ordenador los ve igual.
// Cada obstáculo tiene puntos peligrosos (pts) que el circuito mueve y la carrera comprueba:
// { i, lat, x, y, z, r: radio, on: activo, soon: a punto de activarse, eff: 'hit' | 'toss' | 'slip', high: también alcanza en el aire }.
const lambert = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o }), glow = (color, o = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, ...o });
const box = (w, h, l, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); b.castShadow = b.receiveShadow = true; return b; };
const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const scaled = (id, s) => { const m = WOW.mesh(id); m.scale.setScalar(s); return m; };
const swirl = () => canvasTexture(128, 128, g => { g.clearRect(0, 0, 128, 128); for (let i = 0; i < 9; i++) { g.strokeStyle = `rgba(255,255,255,${.25 + (i % 3) * .25})`; g.lineWidth = 3 + (i % 4) * 3; g.beginPath(); g.moveTo(-10, i * 18); g.lineTo(138, i * 18 - 26); g.stroke(); } });
// Aviso circular en el suelo.
const ring = (r, color) => { const m = new THREE.Mesh(new THREE.RingGeometry(r * .78, r, 36), glow(color, { side: THREE.DoubleSide, opacity: .85 })); m.rotation.x = -Math.PI / 2; return m; };

const OBSTACLES = {
  bestia: { name: 'Bestia que cruza', text: 'Va de un lado a otro de la calzada', make(T, h) {
    const [id, sc] = T.def.beast, a = WOW.actor(id), p = { r: 3.2, on: true, eff: 'hit' }; a.root.scale.setScalar(sc); a.play('run'); T.scene.add(a.root); T.actors.push(a); h.pts = [p];
    h.tick = t => { const u = t * h.w + h.ph, q = T.at(h.i); T.put(p, h.i, Math.sin(u) * (HALF - 1)); a.root.position.set(p.x, p.y, p.z); const want = Math.atan2(q.nx, q.nz) + (Math.cos(u) > 0 ? 0 : Math.PI); h.ry = h.ry === undefined ? want : h.ry + wrapA(want - h.ry) * .12; a.root.rotation.y = h.ry; };
  } },
  patrulla: { name: 'Estampida', text: 'Un grupo corre en dirección contraria', make(T, h) {
    const [id, sc] = T.def.beast, L = 44; h.pts = [0, 1, 2].map(n => { const a = WOW.actor(id); a.root.scale.setScalar(sc * .85); a.play('run'); T.scene.add(a.root); T.actors.push(a); return { r: 2.8, on: true, eff: 'hit', a, n }; });
    h.tick = t => { const c = t * .13 + h.ph, u = c - Math.floor(c), side = hash(Math.floor(c) + h.ph) > .5 ? 1 : -1, fade = clamp(Math.min(u, 1 - u) * 14, 0, 1); for (const p of h.pts) { T.put(p, h.i + L / 2 - L * u + p.n * 2.2, side * (1.5 + p.n * 3.6)); p.on = fade > .6; p.a.root.visible = fade > 0; p.a.root.scale.setScalar(sc * .85 * Math.max(.01, fade)); p.a.root.position.set(p.x, p.y, p.z); p.a.root.rotation.y = T.at(p.i).a + Math.PI; } };
  } },
  roca: { name: 'Roca rodante', text: 'Baja rodando hacia ti y serpentea', make(T, h) {
    const m = scaled('x_ball', 2.7), g = new THREE.Group(), p = { r: 4, on: true, eff: 'hit', high: 3 }, L = 56; g.add(m); T.scene.add(g); h.pts = [p];
    h.tick = t => { const c = t * .14 + h.ph, u = c - Math.floor(c), k = clamp(Math.min(u, 1 - u) * 16, 0, 1); T.put(p, h.i + L / 2 - L * u, Math.sin(u * 7 + h.ph * 3) * 7.4); p.on = k > .6; g.position.set(p.x, p.y + 3 * k, p.z); g.scale.setScalar(Math.max(.01, k)); g.rotation.y = T.at(p.i).a; m.rotation.x = -u * L * STEP / 3.2; if (k === 1) T.puff(p.x, p.y + .4, p.z, T.def.dust, 1.5); };
  } },
  geiser: { name: 'Géiseres', text: 'Te lanzan por los aires cuando revientan', make(T, h) {
    const hot = T.def.lava, col = hot ? '#ff8a2c' : '#d8f4ff'; h.pts = [-7, 0, 7].map((lat, n) => { const p = { r: 3.3, eff: 'toss', n, high: 6 }; T.put(p, h.i + n * 3, lat); const base = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.1, .5, 14), lambert(hot ? '#3a2018' : '#6d6a60')), pool = new THREE.Mesh(new THREE.CircleGeometry(1.9, 18), glow(hot ? '#ff6a1c' : '#7fd8ec', { opacity: .95 })), jet = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.1, 1, 14, 1, true), glow(col, { opacity: .62, side: THREE.DoubleSide })); base.position.set(p.x, p.y + .1, p.z); pool.rotation.x = -Math.PI / 2; pool.position.set(p.x, p.y + .4, p.z); T.scene.add(base, pool, jet); p.jet = jet; return p; });
    h.tick = t => { for (const p of h.pts) { const u = (t * .24 + h.ph * .3 + p.n / 3) % 1; p.on = u > .7; p.soon = u > .5; const k = p.on ? Math.sin((u - .7) / .3 * Math.PI) : 0, H = k * 13 + .01; p.jet.visible = p.on; p.jet.scale.set(1, H, 1); p.jet.position.set(p.x, p.y + H / 2, p.z); if (p.soon) T.puff(p.x, p.y + 1, p.z, col, 1.1, p.on ? 16 : 3); } };
  } },
  hacha: { name: 'Hacha péndulo', text: 'Barre el centro de la pista. Pasa por los lados', make(T, h) {
    const q = T.point(h.i), f = new THREE.Group(), wood = lambert('#5a3c22'), iron = lambert('#4a4a52'), H = 14.5, L = 11.5, p = { r: 2.9, eff: 'hit', high: 2.5 }, arm = new THREE.Group(), axe = scaled('x_axe', 4.6);
    for (const s of [1, -1]) { const post = box(1.1, H + 1, 1.1, wood); post.position.set(s * (EDGE - .6), (H + 1) / 2 - .5, 0); f.add(post); const st = box(.7, 6, .7, wood); st.position.set(s * (EDGE - 2.2), H - 2, 0); st.rotation.z = s * .75; f.add(st); } const beam = box(EDGE * 2, 1.1, 1.3, wood); beam.position.y = H; f.add(beam);
    const rod = box(.35, L - 3, .35, iron); rod.position.y = -(L - 3) / 2; axe.position.y = -L + 1.6; axe.rotation.set(Math.PI / 2, 0, Math.PI / 2); arm.add(rod, axe); arm.position.y = H; f.add(arm); f.position.set(q.x, q.y, q.z); f.rotation.y = q.a; T.scene.add(f); h.pts = [p];
    h.tick = t => { const a = Math.sin(t * 1.75 + h.ph) * .98; arm.rotation.z = a; T.put(p, h.i, Math.sin(a) * L); p.on = Math.cos(a) * L > H - 6; p.soon = Math.abs(p.lat) < 8; };
  } },
  pinchos: { name: 'Trampa de pinchos', text: 'Tres placas que suben por turnos', make(T, h) {
    const cone = new THREE.ConeGeometry(.42, 2.5, 6), metal = lambert('#b9b4a8'), plate = lambert('#3d3630');
    h.pts = (T.wide > 1 ? [-14.8, -7.4, 0, 7.4, 14.8] : [-7.4, 0, 7.4]).map((lat, n) => { const p = { r: 3.7, eff: 'hit', n }, g = new THREE.Group(), b = box(7, .16, 6, plate), I = new THREE.InstancedMesh(cone, metal, 20), o = new THREE.Object3D(); T.put(p, h.i, lat); for (let i = 0; i < 20; i++) { o.position.set((i % 5) * 1.35 - 2.7, 0, Math.floor(i / 5) * 1.5 - 2.25); o.updateMatrix(); I.setMatrixAt(i, o.matrix); } I.castShadow = true; b.position.y = .06; g.add(b, I); g.position.set(p.x, p.y, p.z); g.rotation.set(-Math.atan(T.at(h.i).slope), T.at(h.i).a, 0, 'YXZ'); T.scene.add(g); p.m = I; return p; });
    h.tick = t => { for (const p of h.pts) { const u = (t * .36 + h.ph * .2 + p.n / 3) % 1; p.on = u > .62; p.soon = u > .45; p.m.position.y = p.on ? 1.2 * Math.min(1, (u - .62) * 16) * Math.min(1, (1 - u) * 12) : p.soon ? -.85 : -1.3; } };
  } },
  torbellino: { name: 'Torbellino', text: 'Vaga por la pista y te levanta', make(T, h) {
    const g = tornadoMesh(T.def.lava ? '#ff9a50' : T.def.dust), p = { r: 3.4, on: true, eff: 'toss', high: 6 }; T.scene.add(g); h.pts = [p];
    h.tick = t => { T.put(p, h.i + Math.sin(t * .31 + h.ph) * 9, Math.sin(t * .62 + h.ph * 2) * 8.5); g.position.set(p.x, p.y, p.z); g.spin(t); T.puff(p.x, p.y + .4, p.z, T.def.dust, 1.3, 3); };
  } },
  charco: { name: 'Charcos', text: 'Resbalan: endereza antes de pisarlos', make(T, h) {
    const z = T.def, ice = z.weather?.color === '#ffffff', col = z.lava ? '#5a1c08' : ice ? '#cfefff' : z.slime || '#23333c'; h.pts = [0, 1].map(n => { const p = { r: 3.9, on: true, eff: 'slip' }; T.put(p, h.i + n * 5, (n ? -1 : 1) * (h.lat ?? 4.5)); const m = new THREE.Mesh(new THREE.CircleGeometry(4.2, 26), new THREE.MeshStandardMaterial({ color: col, roughness: .08, metalness: .55, transparent: true, opacity: .86 })); m.scale.set(1, 1.25, 1); T.flat(m, p, .13); m.receiveShadow = true; T.scene.add(m); return p; });
  } },
  barricada: { name: 'Barricada', text: 'No aturde, pero te frena en seco', make(T, h) {
    h.pts = []; const s = h.ph % 2 ? 1 : -1; for (const [prog, lats] of [[0, [9.4, 6.6]], [9, [-1.4, 1.4]], [18, [-9.4, -6.6]]]) for (const l of lats) { const q = { r: 2.3, on: true, eff: 'solid' }; T.put(q, h.i + prog, l * s); for (const [y, id, k] of [[0, 'x_crate', 3], [2.3, 'x_crate2', 2.7]]) { const m = scaled(id, k); m.position.set(q.x, q.y + y, q.z); m.rotation.y = T.at(q.i).a + hash(l + y + prog) * .7; T.scene.add(m); } h.pts.push(q); T.solids.push(q); }
  } },
  meteoros: { name: 'Lluvia de meteoros', text: 'El círculo rojo avisa de dónde caen', make(T, h) {
    h.pts = [0, 1].map(n => { const p = { r: 4.6, eff: 'hit', n, high: 5 }, mark = ring(4.6, '#ff4a20'), ball = new THREE.Group(), core = scaled('x_ball', 1.3); ball.add(core, halo('#ff7a20', 9)); T.scene.add(mark, ball); return Object.assign(p, { mark, ball }); });
    h.tick = t => { for (const p of h.pts) { const c = t * .42 + p.n * .5 + h.ph, k = Math.floor(c), u = c - k; if (p.k !== k) { p.k = k; T.put(p, h.i + (hash(k * 3 + p.n + h.ph) - .5) * 46, (hash(k * 7 + p.n * 5 + h.ph) - .5) * 18); T.flat(p.mark, p, .2); } p.on = u > .8 && u < .9; p.soon = u < .9; const fall = clamp((u - .45) / .35, 0, 1); p.mark.visible = u < .82; p.mark.scale.setScalar(.6 + .4 * Math.min(1, u * 3)); p.ball.visible = u > .45 && u < .84; p.ball.position.set(p.x + (1 - fall) * 26, p.y + 1 + (1 - fall) * 60, p.z); if (p.on) for (let i = 0; i < 3; i++) T.puff(p.x, p.y + 1, p.z, i ? '#ff8a30' : '#5a4a40', 1.8, 12); } };
  } },
  aspas: { name: 'Aspas giratorias', text: 'Un tronco que gira: sáltalo con el derrape', make(T, h) {
    const q = T.point(h.i), g = new THREE.Group(), bar = box(20, .9, .9, lambert('#6b472c')), post = new THREE.Mesh(new THREE.CylinderGeometry(.9, 1.2, 3.2, 10), lambert('#4a4038')); post.castShadow = true; post.position.set(q.x, q.y + 1.5, q.z); bar.position.y = 1.1; g.add(bar);
    for (const s of [1, -1]) for (const d of [4, 7, 9.6]) { const c = new THREE.Mesh(new THREE.ConeGeometry(.35, 1.3, 6), lambert('#b9b4a8')); c.position.set(s * d, 1.1, .8); c.rotation.x = Math.PI / 2; g.add(c); } g.position.set(q.x, q.y, q.z); T.scene.add(g, post);
    h.pts = [-8.6, -5.6, 5.6, 8.6].map(d => ({ r: 1.9, on: true, eff: 'hit', d })); const s = { eff: 'solid', r: 1.4, on: true }; T.put(s, h.i, 0); T.solids.push(s); h.pts.push(s);
    h.tick = t => { const a = t * 1.05 + h.ph; g.rotation.y = q.a + a; for (const p of h.pts) if (p.d) T.put(p, h.i - Math.sin(a) * p.d / T.ds, Math.cos(a) * p.d); };
  } },
};

function tornadoMesh(color) {
  const g = new THREE.Group(), tex = swirl(), L = [[1.1, .35, 3, 1.5], [2.1, 1, 3.4, 4.3], [3.4, 1.9, 3.8, 7.6]].map(([a, b, h, y], n) => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(1 + n, 1); const m = new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, 18, 1, true), glow(color, { map: t, side: THREE.DoubleSide, opacity: .8 })); m.position.y = y; g.add(m); return m; }); tex.dispose();
  g.spin = t => L.forEach((m, n) => { m.rotation.y = -t * (7 - n * 1.4); m.position.x = Math.sin(t * 2.3 + n) * .3 * n; m.position.z = Math.cos(t * 1.9 + n) * .3 * n; }); return g;
}
