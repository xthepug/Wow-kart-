// Objetos de carrera añadidos a los clásicos, efectos de las reliquias durante la carrera y condiciones especiales del Roguelike.
// Lo que se queda en la pista: r es el radio al cuadrado y end los segundos que dura.
const TRAPS = { trap: {}, ice: { end: 9 }, snake: { r: 9, end: 40 }, oil: { r: 26, end: 28 }, mine: { r: 9, end: 60 }, wall: { r: 8, end: 14 }, totem: { r: 200, end: 12 }, flame: { r: 6, end: 3.5 } };
const EXTRA_DANGER = [['roca', .13], ['geiser', .34], ['pinchos', .66]];
const PROTO2 = (g, m) => {
  const flame = (r, h, c) => { const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), glow(c, { opacity: .85, blending: THREE.AdditiveBlending })); f.position.y = h / 2; return f; };
  const wall = m('icespike', 1.1), oil = new THREE.Mesh(new THREE.CircleGeometry(5, 30), new THREE.MeshStandardMaterial({ color: '#17131c', roughness: .05, metalness: .7, transparent: true, opacity: .92 })); oil.rotation.x = -Math.PI / 2; oil.position.y = .14;
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.8, 1), new THREE.MeshBasicMaterial({ color: '#ffd080' })), blade = new THREE.Group(); for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.TorusGeometry(1.1, .16, 5, 9, 1.9), new THREE.MeshStandardMaterial({ color: '#cfc4ff', emissive: '#6a48d0', emissiveIntensity: .8, metalness: .6, roughness: .3 })); s.rotation.set(Math.PI / 2, 0, i * 2.09); blade.add(s); }
  const nest = g(halo('#7fe04a', 4)); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.TorusGeometry(.55, .16, 6, 14, 4.6), lambert(i % 2 ? '#5f9a34' : '#3f7426')); s.position.set(Math.cos(i * 1.6) * .8, .35 + i * .12, Math.sin(i * 1.6) * .8); s.rotation.set(1.2 + i * .3, i, 0); nest.add(s); }
  const zone = ring(14, '#9ad04a'); zone.material.opacity = .4; zone.position.y = .25;
  return { snake: nest, oil: g(oil), mine: g(m('x_mine', 2.4), halo('#ff5030', 2.6)), wall, totem: g(m('x_totem', 2.2), halo('#9ad04a', 5), zone), flame: g(flame(1.1, 2.6, '#ff6a1c'), flame(.6, 1.8, '#ffe080')), fire: g(ball, halo('#ff7a20', 5)), glaive: g(blade, halo('#a080ff', 4)), tornado: new THREE.Group() };
};
// Estados que hacen inmune a todo.
const m0 = k => k.ghost > 0 || k.rage > 0 || k.rocket > 0 || k.holy > 0 || k.giant > 0 || k.fly > 0;

const POWERS = {
  cohete(k, prey, sfx) { this.cleanse(k); k.rocket = 3.5; sfx('boost'); this.sound('boom', k); },
  invocacion(k, prey, sfx) { if (!prey) return this.doBoost(k, 1.4); const N = this.track.N, me = k.total(N); this.send(k, Math.max(me + 6, Math.min(me + 60, prey.total(N) - 4)), clamp(prey.lat, -7, 7)); k.inv = Math.max(k.inv, 1); sfx('blink'); },
  meteoro(k, prey, sfx) { const T = this.track; let n = 0; for (const o of this.front(k, 100).slice(-3)) { const wait = 1.25 + n * .15, p = T.point(o.prog + Math.max(0, o.v) * wait / T.ds, T.fit(o.prog, o.lat)); this.strike(p.x, p.y, p.z, wait, 6.5, k); this.ev('strike', +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), wait, 6.5); this.tell(o, '¡Lluvia de fuego! Cambia de carril'); n++; } if (!n) this.doBoost(k, 1.4); sfx('throw'); },
  ventisca(k, prey, sfx) { for (const o of this.front(k)) if (!this.block(o, k) && !o.mods.noslip) { o.slip = 2.3; this.puff(o, '#d8f4ff', 34, 10); this.tell(o, 'Una ventisca congela la pista'); } this.sound('ice'); },
  reloj(k, prey, sfx) { for (const o of this.karts) if (o !== k && !o.finished && !this.block(o, k)) { o.lag = 3.6; this.puff(o, '#ffd890', 16, 6); this.tell(o, 'El tiempo se espesa a tu alrededor'); } this.sound('bell'); },
  intercambio(k, prey, sfx) { if (!prey || this.block(prey, k)) return this.doBoost(k, 1.4); const N = this.track.N, a = k.total(N), la = k.lat, b = prey.total(N), lb = prey.lat; this.send(k, b, clamp(lb, -8, 8)); this.send(prey, Math.max(a, prey.lap === 0 ? 0 : a), clamp(la, -8, 8)); this.tell(prey, `${k.name} te cambia el sitio`); sfx('blink'); this.sound('blink', prey); },
  titanes(k) { if (k.titan <= 0) k.titan = 6; k.itemT = .7 + Math.random() * .3; if (k.boost < .8) this.doBoost(k, .85); },
  bomba(k, prey, sfx) { const o = prey || this.order.find(o => o !== k && !o.finished); if (!o || this.block(o, k)) return; this.stick(o, 6.5, k); sfx('throw'); },
  tornado(k, prey, sfx) { this.shoot(k, { kind: 'tornado', speed: 58, life: 5, lat0: clamp(k.lat, -6, 6), pierce: 1 }); sfx('wind'); },
  serpientes(k, prey, sfx) { [-5, 0, 5].forEach((l, n) => this.drop(k, 'snake', l, 1.7 + (n === 1 ? 1.4 : 0))); sfx('throw'); },
  aceite(k, prey, sfx) { this.drop(k, 'oil', 0, 2.6); sfx('throw'); },
  mina(k, prey, sfx) { [-6, 0, 6].forEach((l, n) => this.drop(k, 'mine', l, 2 + n * 1.6)); sfx('throw'); },
  muro(k, prey, sfx) { for (let n = -2; n <= 2; n++) this.drop(k, 'wall', n * 2.7, 2.4); sfx('ice'); },
  totem(k, prey, sfx) { this.drop(k, 'totem', 0, 2); sfx('throw'); },
  reflejo(k, prey, sfx) { k.mirror = 10; sfx('shield'); },
  silencio(k, prey, sfx) { for (const o of this.front(k)) if (!this.block(o, k)) { o.item = o.bag = null; o.uses = o.roll = 0; o.mute = 5; this.puff(o, '#8a6ad8', 20, 8); this.tell(o, 'Silencio: no puedes usar objetos'); } this.sound('ghost'); },
  bolsa(k) { const no = ['bolsa', 'titanes', 'trio'], bag = this.draw(k, no); if (k.bag && k.item) return; if (k.item) k.bag = bag; else { this.give(k, this.draw(k, no)); k.bag = bag; } this.tell(k, `${ITEMS[k.item][0]} y ${ITEMS[k.bag][0]}`); this.sound('get', k); },
  grifo(k, prey, sfx) { this.cleanse(k); k.fly = 4; this.doBoost(k, 1); sfx('raven'); },
  gigante(k, prey, sfx) { this.cleanse(k); k.giant = 6; sfx('rage'); },
  encoger(k, prey, sfx) { for (const o of this.front(k)) if (!this.block(o, k)) { o.small = 4.5; this.puff(o, '#a0ffb0', 22, 8); this.tell(o, '¡Has encogido!'); } this.sound('zap'); },
  guja(k, prey, sfx) { this.shoot(k, { kind: 'glaive', target: prey, speed: 96, life: 6, chain: 3 }); sfx('throw'); },
  fuego(k, prey, sfx) { k.itemT = .35 + Math.random() * .3; this.shoot(k, { kind: 'fire', speed: 100, life: 1.7 }); sfx('throw'); },
  estatica(k, prey, sfx) { k.volt = 8; sfx('zap'); },
  luz(k, prey, sfx) { this.cleanse(k); k.holy = 4; this.doBoost(k, 1.2); this.puff(k, '#fff0a0', 34, 10); sfx('shield'); },
  ceguera(k) { for (const o of this.front(k)) if (!this.block(o, k)) { o.blind = 4; this.tell(o, 'Polvo en los ojos'); } this.sound('throw'); },
};

Object.assign(Race.prototype, {
  // Rivales por delante, del líder al más cercano; con dist, solo los que estén a esas muestras o menos.
  front(k, dist = 1e9) { const N = this.track.N, me = k.total(N); return this.order.filter(o => o !== k && o.rank < k.rank && !o.finished && o.total(N) - me < dist); },
  cleanse(k) { for (const t of ['stun', 'sleep', 'slip', 'sheep', 'lag', 'small', 'mute', 'blind', 'bomb']) k[t] = 0; k.ticking = false; },
  // Velocidad máxima según estados y reliquias.
  pace(k) {
    const m = k.mods; let f = 1; if (k.lag > 0) f *= .74; if (k.small > 0) f *= .8; if (k.giant > 0) f *= 1.1; if (k.fly > 0) f *= 1.14; if (k.blind > 0 && k.aiMul) f *= .93;
    if (m.lead && k.rank === 1) f *= 1 + m.lead; if (m.last && k.lap === this.laps - 1) f *= 1 + m.last; if (m.stack) f *= 1 + m.stack * Math.min(6, k.hits); return f;
  },
  // Levantar por los aires: el dueño del kart hace el salto y el anfitrión lo deja aturdido un momento.
  toss(k, by) { if (!this.auth || k.inv > 0 || k.stun > 0 || k.finished || !this.hit(k, by, .9)) return; if (k.human === 'remote') this.ev('toss', k.uid); else this.lift(k); this.sound('wind', k); },
  lift(k) { k.vy = 15 * Math.sqrt(this.grav / 34); k.air = true; k.jumped = k.trick = false; k.y += .2; },
  stick(k, t, by) { k.bomb = t; k.bombBy = by; k.bombAt = this.time; this.tell(k, '¡Bomba lapa! Choca con otro para pasársela'); this.sound('tier', k); },
  // Decide qué rival esquiva qué: prueba varios carriles y se queda con el menos peligroso.
  dodgeLane(k, want) {
    const T = this.track, N = T.N, L = [], near = p => (p.i - k.i + N) % N; if (k.fly > 0 || k.rocket > 0) return want;
    for (const h of T.hazards) for (const p of h.pts) if ((p.on || p.soon) && near(p) < 19) L.push(p); for (const t of this.traps) if (t.owner !== k && near(t) < 15 && t.kind !== 'totem') L.push({ i: t.i, lat: t.lat, r: t.kind === 'oil' ? 5 : 2.6 }); for (const s of this.strikes) if (near(s) < 19) L.push(s);
    if (!L.length) return want; let best = want, cost = 1e9; for (const lane of [want, ...[-9, -6, -3, 0, 3, 6, 9].map(l => l * this.track.wide)]) { let c = Math.abs(lane - want) * .12 + Math.abs(lane - k.lat) * .1; for (const p of L) { const gap = Math.abs(p.lat - lane) - p.r - 1.4; if (gap < 0) c += (4 - gap) * (p.eff === 'slip' ? .4 : 1); } if (c < cost) { cost = c; best = lane; } } return best;
  },
  // Algo que estaba en la pista alcanza a un kart.
  spring(t, k) {
    const end = () => { t.dead = true; }, mine = t.owner === k;
    if (t.kind === 'ice') { if (!mine && k.slip <= 0 && k.inv <= 0 && !k.mods.noslip && !this.block(k)) { k.slip = 1.2; this.puff(k, '#bdeeff', 14); this.sound('ice', k); } }
    else if (t.kind === 'oil') { if (!mine && k.slip <= 0 && k.inv <= 0 && !k.mods.noslip && !m0(k)) { k.slip = 1.5; this.puff(k, '#2a2430', 16); this.sound('ice', k); } }
    else if (t.kind === 'totem') { if (!mine && !m0(k) && k.lag < .2) k.lag = .45; }
    else if (t.kind === 'snake') { if (!mine) { end(); if (k.inv <= 0 && !this.block(k, t.owner)) { k.sleep = 2.4; this.puff(k, '#7fe04a', 26); this.sound('hit', k); this.tell(k, 'Veneno: vas más lento'); } } }
    else if (t.kind === 'mine') { end(); this.blast(t.x, t.y, t.z, 7, null, '#ff8a30'); this.sound('boom', k); }
    else if (t.kind === 'wall' || t.kind === 'flame') { if (!mine) { if (t.kind === 'wall') end(); this.hit(k, t.owner, t.kind === 'wall' ? .8 : .7); } }
    else { end(); this.hit(k, t.owner); }
  },
  // Un proyectil da en el blanco.
  impact(s, k) {
    if (s.kind === 'tornado') { this.toss(k, s.owner); return; } if (s.chain && s.last === k) return;
    this.hit(k, s.owner, s.kind === 'glaive' || s.kind === 'fire' ? .9 : 1.1); if (s.chain && --s.chain > 0) { s.last = k; s.target = this.order[k.rank - 2] || null; if (s.target && !s.target.finished) return; } s.life = 0;
  },
  crash(a, b) {
    if (a.rage > 0) this.hit(b, a); if (a.giant > 0 && b.giant <= 0 && this.auth && b.inv <= 0 && !m0(b) && this.hit(b, a, .7)) b.small = 2.5; if (a.rocket > 0) this.hit(b, a, .8);
    if (this.auth && a.bomb > 0 && b.bomb <= 0 && this.time - a.bombAt > .8 && !b.finished) { const t = a.bomb; a.bomb = 0; a.ticking = false; this.stick(b, t, a.bombBy); }
  },
  strike(x, y, z, wait, r, by) { const mark = ring(r, '#ff4a20'), ball = new THREE.Group(); ball.add(scaled('x_ball', 1.5), halo('#ff7a20', 10)); mark.position.set(x, y + .3, z); this.scene.add(mark, ball); const L = this.track.nearest(x, z); this.strikes.push({ x, y, z, t: wait, wait, r, by, mark, ball, i: L.i, lat: (x - this.track.p[L.i].x) * this.track.p[L.i].nx + (z - this.track.p[L.i].z) * this.track.p[L.i].nz }); },
  moveStrikes(dt) {
    this.strikes = this.strikes.filter(s => { s.t -= dt; const u = Math.max(0, s.t / s.wait); s.mark.scale.setScalar(.55 + .45 * (1 - u)); s.ball.position.set(s.x + u * 24, s.y + 1 + u * 58, s.z); this.fx.emit(s.ball.position.x, s.ball.position.y, s.ball.position.z, 0, 4, 0, '#ff9a30', 1.8, .4); if (s.t > 0) return true; this.scene.remove(s.mark, s.ball); if (this.auth) { this.blast(s.x, s.y, s.z, s.r, s.by, '#ff6a20'); this.sound('boom'); } return false; });
  },
  dice(k) { const r = Math.random(); if (r < .5) k.uses = Math.max(k.uses, 2); else if (r > .8) { k.item = null; this.tell(k, 'El dado sale en blanco'); } },
  // Condiciones especiales de una carrera del Roguelike.
  mutate(dt) {
    if (this.opt.mutator !== 'meteoros' || this.state === 'done' || (this.mutT = (this.mutT ?? 3) - dt) > 0) return; this.mutT = 1.9; const T = this.track, k = Math.random() < .6 ? this.player : pick(this.karts); if (k.finished) return;
    const wait = 1.5, p = T.point(k.prog + Math.max(12, k.v * wait) / T.ds, T.fit(k.prog, k.lat + (Math.random() - .5) * 12)); this.strike(p.x, p.y, p.z, wait, 5.5, null);
  },
  // Reliquias y efectos que actúan solos. Solo los calcula quien manda en la carrera.
  perks(k, dt) {
    const m = k.mods; if (k.item === 'titanes' && k.titan <= 0 && k.tit) { k.item = null; k.uses = 0; if (k.bag) { this.give(k, k.bag); k.bag = null; } } k.tit = k.titan > 0;
    if (k.bomb > 0) { k.ticking = true; } else if (k.ticking) { k.ticking = false; if (!k.finished) { this.blast(k.x, k.y, k.z, 9, null, '#ff8a30'); this.sound('boom'); } }
    if (k.volt > 0 && (k.voltT = (k.voltT || 0) - dt) <= 0) { k.voltT = .25; for (const o of this.karts) if (o !== k && o.inv <= 0 && o.stun <= 0 && !o.finished && (o.x - k.x) ** 2 + (o.z - k.z) ** 2 < 81 && Math.abs(o.y - k.y) < 6) { this.arc(k, o); this.ev('zap', k.uid, o.uid); this.hit(o, k, .8); this.sound('zap', k); } }
    if (k.venge && k.stun <= 0) { k.venge = false; k.rage = Math.max(k.rage, m.revenge); this.doBoost(k, .8); }
    if (k.finished) return;
    if (m.reshield && k.shield <= 0) { if ((k.shT = (k.shT ?? 12) - dt) <= 0) { k.shT = 22 / m.reshield; k.shield = 30; this.sound('shield', k); } }
    if (m.zapper && (k.zapT = (k.zapT ?? 10) - dt) <= 0) { const o = this.front(k, 22).pop(); if (o) { k.zapT = 12 / m.zapper; this.arc(k, o); this.ev('zap', k.uid, o.uid); this.hit(o, k, .8); this.sound('zap', k); } else k.zapT = .5; }
    if (m.storm && (k.stT = (k.stT ?? 8) - dt) <= 0) { const L = this.front(k, 90).slice(-3); if (L.length) { k.stT = 11; let a = k; for (const o of L.reverse()) { this.arc(a, o); this.ev('zap', a.uid, o.uid); this.hit(o, k, .8); a = o; } this.sound('zap'); } else k.stT = .5; }
    if (m.cinder && k.boost > 0 && !k.air && (k.cinT = (k.cinT || 0) - dt) <= 0) { k.cinT = .22; this.drop(k, 'flame'); }
    if (m.cenarius && (k.cenT = (k.cenT || 0) - dt) <= 0 && ['stun', 'sleep', 'slip', 'sheep', 'lag', 'small', 'mute', 'blind'].some(t => k[t] > .3)) { k.cenT = 22; this.cleanse(k); k.inv = Math.max(k.inv, 1); this.doBoost(k, 1.2); this.puff(k, '#7fe04a', 34, 10); this.sound('roots', k); }
  },
  // Lo que pasa cuando un golpe entra de verdad.
  afterHit(k, by) {
    const m = k.mods; if (m.nova) { this.blast(k.x, k.y, k.z, 13, k, '#9ad8ff'); this.sound('boom', k); } if (m.revenge) k.venge = true; if (!by || by === k) return; by.hits++;
    if (by.mods.thief && k.item && !by.item && by.roll <= 0) { this.give(by, k.item); k.item = null; k.uses = 0; this.tell(by, `Robas: ${ITEMS[by.item][0]}`); } if (by.mods.sulf) { this.blast(k.x, k.y, k.z, 12, by, '#ff6a20'); this.sound('boom', by); }
  },
  // Aspecto de los estados: tamaño, grifo, cohete, bomba y chispas.
  aura(k, M, dt) {
    const want = (k.giant > 0 ? 1.75 : k.small > 0 ? .55 : 1); k.size = lerp(k.size, want, 1 - Math.exp(-7 * dt)); M.root.scale.setScalar(k.big * k.size);
    const on = (n, yes, make) => { if (yes && !M[n]) M.root.add((M[n] = make()).root); else if (!yes && M[n]) { M.root.remove(M[n].root); M[n].mesh?.skeleton.dispose(); M[n] = null; } return M[n]; };
    on('wings', k.fly > 0, () => { const id = WOW.models.m_gryphon ? 'm_gryphon' : 'crow', a = WOW.actor(id); a.root.scale.setScalar(id === 'crow' ? 3 : 1.5); a.play(id === 'crow' ? 'fly' : 'run'); a.root.position.y = -2.6; return a; })?.update(dt);
    on('jet', k.rocket > 0, () => { const g = new THREE.Group(); for (const s of [-1.5, 1.5]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, 3, 12), lambert('#b8321c')), c = new THREE.Mesh(new THREE.ConeGeometry(.45, 1, 12), lambert('#d8c8a0')); b.rotation.x = c.rotation.x = Math.PI / 2; b.position.set(s, 1.7, -.6); c.position.set(s, 1.7, 1.4); const f = halo('#ffa030', 3.4); f.position.set(s, 1.7, -2.6); g.add(b, c, f); } return { root: g }; });
    const b = on('fuse', k.bomb > 0, () => { const g = new THREE.Group(), h = halo('#ff4020', 3); g.add(scaled('x_mine', 2.2), h); g.position.y = 5.2; return { root: g, h }; }); if (b) { b.root.rotation.y += dt * 4; b.h.material.opacity = .4 + .5 * Math.abs(Math.sin(k.bomb * (k.bomb < 2 ? 14 : 5))); }
    if (Math.abs(k.x - this.player.x) + Math.abs(k.z - this.player.z) > 160) return; const r = () => Math.random() - .5, at = (c, s, p) => { if (Math.random() < p) this.fx.emit(k.x + r() * 4, k.y + 1 + Math.random() * 3, k.z + r() * 4, r() * 5, 2, r() * 5, c, s, .35); };
    if (k.volt > 0) at('#8fdcff', .8, .7); if (k.lag > 0) at('#ffd890', .6, .3); if (k.blind > 0) at('#c8b48a', 1.4, .5); if (k.mute > 0) at('#8a6ad8', .6, .3);
  },
});
