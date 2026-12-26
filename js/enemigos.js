// Enemigos y trampas de las ciudades. Mismas reglas que js/obstacles.js: todo sale del reloj del circuito, así que en una sala todos ven lo mismo.
// city: solo se usan en circuitos con def.foe (modelos propios); el editor de circuitos no los ofrece.
const FAR2 = 260 ** 2;
// Lateral a partir de una fracción del ancho real de la calle en ese punto (1 = borde izquierdo, -1 = borde derecho).
const wid = (T, i, s) => Math.min(HALF, T.lim(i, s)), across = (T, i, u, m = 2.2) => u * Math.max(0, wid(T, i, u >= 0 ? 1 : -1) - m);
const seen = (T, p) => !T.eye || (T.eye.x - p.x) ** 2 + (T.eye.z - p.z) ** 2 < FAR2;
// Llama: tres conos que tiemblan y un resplandor.
function flame(T, size, colors) {
  const g = new THREE.Group(), L = [[1, 1.9, 0, .55], [.72, 1.6, .1, .7], [.42, 1.15, .1, .9]].map(([r, h, y, o], n) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r * size, h * size * 1.7, 9, 1, true), glow(colors[Math.min(n, colors.length - 1)], { opacity: o, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); m.position.y = y + h * size * .85; g.add(m); return m; }), H = halo(colors[0], size * 5); H.position.y = size; g.add(H); T.scene.add(g);
  return { g, set(k, t, ph) { g.visible = k > .02; g.scale.set(.5 + k * .5, Math.max(.01, k), .5 + k * .5); L.forEach((m, n) => { m.rotation.y = t * (3 + n) + ph; m.scale.y = 1 + Math.sin(t * (13 + n * 5) + ph * 3 + n) * .16; }); } };
}
const foeActor = (T, [id, sc], clip) => { const a = WOW.actor(id); a.root.scale.setScalar(sc); a.play(clip); a.mixer.setTime(T.actors.length * .37); T.scene.add(a.root); T.actors.push(a); return a; };

Object.assign(OBSTACLES, {
  dragon: { name: 'Pasada de dragón', text: 'Vuela sobre la calle e incendia medio carril: el suelo avisa antes', city: 1, make(T, h) {
    const [id, sc, colors] = T.def.foe.dragon, a = foeActor(T, [id, sc], 'fly'), n = 7, LEN = 46; h.pts = Array.from({ length: n }, (_, k) => ({ r: 4.4, eff: 'hit', high: 4, k, mark: ring(4.4, colors[0]), f: flame(T, 2.3, colors) })); for (const p of h.pts) T.scene.add(p.mark);
    h.tick = t => {
      const c = t / 11 + h.ph * .37, k = Math.floor(c), u = c - k, side = hash(k * 3 + h.ph) > .5 ? 1 : -1; if (h.k !== k) { h.k = k; for (const p of h.pts) { const i = h.i + 16 - p.k * 5; T.put(p, i, across(T, i, side * (.34 + .3 * hash(k + p.k * 5)), 3)); T.flat(p.mark, p, .2); p.f.g.position.set(p.x, p.y, p.z); } }
      // El dragón baja, recorre la calle en sentido contrario y se va.
      const v = (u - .12) / .5, pr = h.i + LEN - v * LEN * 2, q = T.point(pr, across(T, pr, side * .45, 3)), up = 9 + 34 * (2 * v - 1) ** 4; a.root.visible = v > -.1 && v < 1.1 && seen(T, q); a.root.position.set(q.x, q.y + up, q.z); a.root.rotation.set(clamp((v - .5) * 1.2, -.5, .5), q.a + Math.PI, 0, 'YXZ');
      for (const p of h.pts) { const w = .12 + .5 * ((LEN - 16 + p.k * 5) / (LEN * 2)), on = clamp((u - w) * 22, 0, 1) * clamp((w + .3 - u) * 14, 0, 1); p.soon = u < w + .3; p.on = on > .55; p.mark.visible = u > .02 && u < w + .02; p.f.set(on, t, p.k); if (p.on) T.puff(p.x, p.y + 3, p.z, colors[1], 1.7, 7); }
    };
  } },
  centinela: { name: 'Centinelas', text: 'Patrullan la calle y sueltan tajos a los lados', city: 1, make(T, h) {
    h.pts = [0, 1, 2].map(n => { const a = foeActor(T, T.def.foe.guard[n % T.def.foe.guard.length], 'walk'), p = { r: 2.5, on: true, eff: 'hit', n, a, mark: ring(4.6, '#ff4a20') }; T.scene.add(p.mark); return p; });
    h.tick = t => { for (const p of h.pts) {
      const c = t / 4.4 + p.n * .37 + h.ph, u = c - Math.floor(c), w = t * .34 + p.n * 2.1 + h.ph, i = h.i + p.n * 7; T.put(p, i, across(T, i, [-.62, .02, .64][p.n] + Math.sin(w) * .24)); const hit = u > .72 && u < .9; p.r = hit ? 4.6 : 2.5; p.mark.visible = u > .5 && u < .9; T.flat(p.mark, p, .15); p.mark.scale.setScalar(clamp((u - .5) * 5, .2, 1)); p.a.root.visible = seen(T, p); p.a.root.position.set(p.x, p.y, p.z);
      const q = T.at(p.i), walk = Math.atan2(q.nx, q.nz) + (Math.cos(w) > 0 ? 0 : Math.PI), want = u > .5 ? q.a + Math.PI : walk; p.ry = p.ry === undefined ? want : p.ry + wrapA(want - p.ry) * .14; p.a.root.rotation.y = p.ry; if (u > .66 && u < .72 && !p.sw) { p.sw = true; p.a.play('attack', { fade: .1 }); } if (u > .95 && p.sw) { p.sw = false; p.a.play('walk'); }
    } };
  } },
  canon: { name: 'Fuego de cañón', text: 'Balas que cruzan la calle de lado a lado', city: 1, make(T, h) {
    h.pts = [0, 1, 2].map(n => { const s = n % 2 ? -1 : 1, i = h.i + n * 8, q = T.point(i, across(T, i, s, .4)), g = scaled(T.def.foe.cannon[0], T.def.foe.cannon[1]), c = T.at(i); g.position.set(q.x, q.y, q.z); g.rotation.y = Math.atan2(-c.nx * s, -c.nz * s) + (T.def.foe.cannon[2] || 0); T.scene.add(g); const ball = new THREE.Group(); ball.add(scaled('x_ball', .75), halo('#ff9a40', 5)); T.scene.add(ball); return { r: 2.3, eff: 'hit', high: 3, n, s, at: i, ball, q }; });
    h.tick = t => { for (const p of h.pts) { const c = t / 3.4 + p.n / 3 + h.ph, u = c - Math.floor(c), v = (u - .45) / .5; p.on = v > 0 && v < 1; p.soon = u > .35 && u < .95; T.put(p, p.at, across(T, p.at, p.s * (1 - 2 * clamp(v, 0, 1)), 1)); p.ball.visible = p.on; p.ball.position.set(p.x, p.y + 1.7, p.z); if (u > .36 && u < .5) T.puff(p.q.x, p.q.y + 2, p.q.z, u < .45 ? '#ffb050' : '#8a8078', 1.3, 4); } };
  } },
  barriles: { name: 'Barriles rodantes', text: 'Bajan en fila y siempre dejan un hueco', city: 1, make(T, h) {
    const L = 62; h.pts = [0, 1, 2, 3, 4, 5].map(n => { const g = new THREE.Group(), b = scaled('barrel', 2.5), s = new THREE.Group(); b.rotation.z = Math.PI / 2; b.position.x = 1.6; s.add(b); g.add(s); T.scene.add(g); return { r: 2.3, eff: 'hit', high: 1.6, n, g, s }; });
    h.tick = t => { const c = t / 9.5 + h.ph, k = Math.floor(c), u = c - k, f = clamp(Math.min(u, 1 - u) * 14, 0, 1), i = h.i + L / 2 - L * u, W = wid(T, i, 1) + wid(T, i, -1) - 4, M = Math.min(6, Math.floor(W / 4.6)), hole = Math.floor(hash(k * 5 + h.ph) * M);
      for (const p of h.pts) { const on = p.n < M && p.n !== hole && p.n !== (hole + 1) % M; T.put(p, i + (p.n % 2) * 1.6, wid(T, i, 1) - 2 - W * (p.n + .5) / M); p.on = on && f > .6; p.g.visible = on && f > .02 && seen(T, p); p.g.position.set(p.x, p.y + 1.7 * f, p.z); p.g.scale.setScalar(Math.max(.01, f)); p.g.rotation.y = T.at(p.i).a; p.s.rotation.x = -u * L * STEP / 1.7; if (p.on) T.puff(p.x, p.y + .3, p.z, T.def.dust, .9, 1); } };
  } },
  llamas: { name: 'Rejillas de fuego', text: 'Escupen llamas por turnos: pasa por las apagadas', city: 1, make(T, h) {
    const W = wid(T, h.i, 1) + wid(T, h.i, -1), M = clamp(Math.floor(W / 6), 3, 7), plate = lambert('#2c2622'), bar = lambert('#6a5a48'); h.pts = [];
    for (let r = 0; r < 2; r++) for (let n = 0; n < M; n++) { const p = { r: 2.7, eff: 'hit', high: 4, n: n + r, f: flame(T, 1.6, T.def.foe.fire) }, g = new THREE.Group(); T.put(p, h.i + r * 5, wid(T, h.i + r * 5, 1) - 2.4 - (wid(T, h.i + r * 5, 1) + wid(T, h.i + r * 5, -1) - 4.8) * n / (M - 1)); g.add(box(4.6, .14, 4.6, plate)); for (const x of [-1.6, -.8, 0, .8, 1.6]) { const b = box(.22, .2, 4.2, bar); b.position.set(x, .08, 0); g.add(b); } const q = T.at(p.i); g.position.set(p.x, p.y + .05, p.z); g.rotation.set(-Math.atan(q.slope), q.a, 0, 'YXZ'); T.scene.add(g); p.f.g.position.set(p.x, p.y + .1, p.z); h.pts.push(p); }
    h.tick = t => { for (const p of h.pts) { const c = t / 2.6 + h.ph + (p.n % 2) * .5, u = c - Math.floor(c), k = clamp((u - .5) * 9, 0, 1) * clamp((1 - u) * 9, 0, 1); p.on = k > .5; p.soon = u > .3; p.f.set(k || (u > .3 ? .12 : 0), t, p.n); } };
  } },
  puas: { name: 'Barricadas móviles', text: 'Van de lado a lado. No aturden, pero frenan en seco', city: 1, make(T, h) {
    h.pts = []; [0, 1, 2].forEach(n => { const [id, sc, w] = T.def.foe.wall[n % T.def.foe.wall.length], m = scaled(id, sc), three = [-1, 0, 1].map(d => ({ r: w / 3.4, on: true, eff: 'solid', d: d * w / 3, m: d ? null : m, n, w })); T.scene.add(m); h.pts.push(...three); T.solids.push(...three); });
    h.tick = t => { for (const p of h.pts) { const i = h.i + p.n * 11, u = Math.sin(t * .42 + p.n * 2.2 + h.ph) * .62; T.put(p, i, across(T, i, u, p.w * .6) + p.d); if (p.m) { const q = T.at(p.i); p.m.position.set(p.x, p.y, p.z); p.m.rotation.set(-Math.atan(q.slope), q.a + Math.PI, 0, 'YXZ'); p.m.visible = seen(T, p); } } };
  } },
  infernal: { name: 'Infernales', text: 'Caen del cielo en el círculo y embisten calle abajo', city: 1, make(T, h) {
    const [, , fire] = T.def.foe.brute; h.pts = [0, 1].map(n => { const a = foeActor(T, T.def.foe.brute, 'run'), mark = ring(5, fire[0]), H = halo(fire[0], 10); T.scene.add(mark, H); return { r: 5, eff: 'hit', high: 4, n, a, mark, H }; });
    h.tick = t => { for (const p of h.pts) { const c = t / 8.5 + p.n * .5 + h.ph, k = Math.floor(c), u = c - k; if (p.k !== k) { p.k = k; p.at = h.i + 12 + (hash(k * 3 + p.n + h.ph) - .5) * 14; p.u = (hash(k * 7 + p.n * 5 + h.ph) - .5) * 1.5; T.put(p, p.at, across(T, p.at, p.u, 4)); T.flat(p.mark, p, .2); }
      const fall = clamp((u - .16) / .12, 0, 1), run = clamp((u - .34) / .6, 0, 1), i = p.at - run * 34, end = clamp((1 - u) * 20, 0, 1); p.r = u < .36 ? 5 : 3.2; p.mark.visible = u < .28; p.mark.scale.setScalar(.6 + .4 * Math.min(1, u * 7)); p.soon = u < .3; T.put(p, i, across(T, i, p.u, 4)); p.on = u > .26 && end > .5; p.a.root.visible = fall > 0 && seen(T, p); p.a.root.position.set(p.x + (1 - fall) * 22, p.y + (1 - fall) * 60, p.z); p.a.root.scale.setScalar(T.def.foe.brute[1] * Math.max(.01, end)); p.a.root.rotation.y = T.at(p.i).a + Math.PI; p.H.visible = fall > 0 && fall < 1; p.H.position.copy(p.a.root.position); if (u > .27 && u < .32) for (let j = 0; j < 4; j++) T.puff(p.x, p.y + 1, p.z, j % 2 ? fire[0] : '#5a4a40', 2, 13); else if (run > 0 && end === 1) T.puff(p.x, p.y + .4, p.z, fire[1], 1.4, 3); } };
  } },
});
