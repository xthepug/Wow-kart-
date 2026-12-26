// Simulación de carrera: física, rivales, objetos, efectos y cámara.
const SAMPLE = STEP;
const BOX_BACK = .6;       // segundos que tarda en volver un cofre de objetos
const GHOST = new THREE.MeshStandardMaterial({ color: '#8fd0e0', emissive: '#2f7088', emissiveIntensity: .6, transparent: true, opacity: .4, depthWrite: false });

const LEVELS = {
  facil: { name: 'Aprendiz', skill: .9 }, normal: { name: 'Veterano', skill: .965 }, dificil: { name: 'Leyenda', skill: 1.02 },
};

// Objetos que vuelan o se quedan en la pista.
const PROTO = () => {
  const g = (...o) => { const h = new THREE.Group(); h.add(...o); return h; }, m = (id, s, y = 0, ry = 0) => { const o = WOW.mesh(id); o.scale.setScalar(s); o.position.y = y; o.rotation.y = ry; return g(o); };
  const star = new THREE.Mesh(new THREE.IcosahedronGeometry(.6, 2), new THREE.MeshBasicMaterial({ color: '#f0dcff' })), ice = g(new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, .12, 9), new THREE.MeshLambertMaterial({ color: '#bfeaff', transparent: true, opacity: .8 })));
  for (let i = 0; i < 6; i++) { const s = WOW.mesh('icespike'); s.scale.setScalar(.3); s.position.set(Math.cos(i * 1.05) * 1.3, 0, Math.sin(i * 1.05) * 1.3); ice.add(s); }
  const raven = WOW.actor('crow'); raven.root.scale.setScalar(1); raven.play('fly'); raven.root.userData.actor = raven;
  return { orb: g(star, halo('#a060ff', 5), halo('#60a0ff', 2.6)), trap: g(m('trap', 3.2), Object.assign(halo('#60c8ff', 3), {})), dagger: m('axe', 2.2, 0, Math.PI / 2), raven: raven.root, barrel: m('barrel', 1.9, -1), ice, ...PROTO2(g, m) };
};

class Particles {
  constructor(scene, n = 1400) {
    this.n = n; this.i = 0; this.l = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3).fill(-999); this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('rgba', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 rgba; attribute float size; varying vec4 c; void main(){ c=rgba; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=size*620./max(1.,-p.z); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec4 c; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(c.rgb,c.a*pow(1.-d*2.,1.4)); }',
    }));
    this.mesh.frustumCulled = false; scene.add(this.mesh); this.cache = {};
  }
  emit(x, y, z, vx, vy, vz, color, size, life, grav = 0) {
    const c = this.cache[color] ||= new THREE.Color(color).convertLinearToSRGB();
    Object.assign(this.l[this.i], { x, y, z, vx, vy, vz, c, size, life, max: life, grav }); this.i = (this.i + 1) % this.n;
  }
  burst(p, color, n = 24, v = 12) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; this.emit(p.x, p.y + 1.5, p.z, Math.cos(a) * v * Math.random(), Math.random() * v, Math.sin(a) * v * Math.random(), color, .5 + Math.random() * .6, .5 + Math.random() * .4, -18); } }
  update(dt) {
    this.l.forEach((p, i) => {
      if (p.life <= 0) { this.col[i * 4 + 3] = 0; return; }
      p.life -= dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = Math.max(0, p.life / p.max); this.pos.set([p.x, p.y, p.z], i * 3); this.col.set([p.c.r, p.c.g, p.c.b, k * .9], i * 4); this.size[i] = p.size * (1.5 - k * .5);
    });
    for (const a of Object.values(this.g.attributes)) a.needsUpdate = true;
  }
}

// Estados temporales que el anfitrión de una sala online manda a su dueño cuando cambian.
const TIMERS = ['boost', 'stun', 'inv', 'shield', 'sleep', 'pull', 'ghost', 'rage', 'slip', 'frost', 'sheep', 'rocket', 'fly', 'lag', 'mirror', 'giant', 'small', 'mute', 'volt', 'blind', 'titan', 'holy', 'bomb'];
// De estos, los que se ven desde fuera viajan también en cada instantánea.
const SHOWN = TIMERS.slice(TIMERS.indexOf('rocket'));

// Cuánto influye el manejo en la velocidad en curva (medido con tools/balance.js para que un punto valga como los demás).
const GRIP = .3;

class Kart {
  // e: { setup, uid, name, human: '' | 'local' | 'remote', mods }
  constructor(e) {
    const d = this.def = racer(e.setup.racer), st = statsOf(e.setup); this.id = d.id; this.uid = e.uid; this.setup = e.setup; this.human = e.human || ''; this.isPlayer = this.human === 'local'; this.name = e.name || d.name;
    const m = this.mods = { speed: 0, accel: 0, charge: 0, boost: 0, offroad: 0, turn: 0, double: 0, start: 0, guard: 0, fury: 0, lapItem: 0, trick: 0, shield: 0, item: 0, thorns: 0, slip: 0, rage: 0, mini: 0, pirate: 0, draft: 0, bump: 0, lead: 0, last: 0, jump: 0, sling: 0, boxBoost: 0, master: 0, hill: 0, itemBoost: 0, echo: 0, luck: 0, nova: 0, zapper: 0, thief: 0, ram: 0, noslip: 0, reshield: 0, dodge: 0, temple: 0, frail: 0, revenge: 0, stack: 0, lapBoost: 0, dice: 0, sulf: 0, storm: 0, cinder: 0, cenarius: 0, hazard: 0, weight: 0 };
    for (const o of [st.mods, e.mods || {}]) for (const k in o) m[k] = (m[k] || 0) + o[k];
    this.max = st.max * (1 + m.speed); this.acc = st.pull * (1 + m.accel); this.turn = st.turn * (1 + m.turn); this.wei = st.wei + m.weight;
    this.model = makeKartModel(e.setup); this.bumpT = 0; this.shadow = {}; this.net = null;
    this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(3.4, 3), new THREE.MeshStandardMaterial({ color: '#8fc8ff', transparent: true, opacity: .26, roughness: .1, emissive: '#2f6ab0', emissiveIntensity: .7, depthWrite: false }));
    this.shieldMesh.position.y = 2.2; this.powT = 6; this.sheep = 0; this.draft = 0; this.miniT = 20; this.model.root.add(this.shieldMesh);
    Object.assign(this, { x: 0, y: 0, z: 0, h: 0, mv: 0, v: 0, vy: 0, air: false, lap: -1, i: 0, prog: 0, lat: 0, drift: 0, charge: 0, boost: 0, boostMul: 1, stun: 0, inv: 0, shield: 0, sleep: 0, pull: 0, pullTarget: null, item: null, uses: 0, roll: 0, finished: 0, lane: 0, laneT: 0, itemT: 0, stuck: 0, steerS: 0, yaw: 0, pitch: 0, trick: false, tier: 0, guard: m.guard, rank: 1, laps: [], lapT: 0, ghost: 0, rage: 0, slip: 0, frost: 0, frostT: 0, stunMax: 1.1, kx: 0, kz: 0, jolt: 0, hits: 0, bag: null, size: 1, big: 1 }); for (const t of SHOWN) this[t] = 0;
  }
  total(N) { return this.lap * N + this.prog; }
}

class Race {
  // opt: { track, mirror, grid: [equipamientos en orden de salida], level, laps, items, boss, hud, role, seed }
  // role: '' en solitario; 'host' decide rivales, objetos y golpes; 'client' solo mueve su kart y dibuja lo que manda el anfitrión.
  constructor(renderer, opt) {
    this.renderer = renderer; this.opt = opt; this.laps = opt.laps || 3; this.rings = []; this.hud = opt.hud || {}; this.role = opt.role || ''; this.auth = this.role !== 'client'; this.out = []; this.seq = 0;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, .3, 3000);
    const def = findTrack(opt.track); this.grav = opt.mutator === 'gravedad' ? 17 : 34; this.strikes = []; this.massT = 0;
    this.track = new (def.city ? CityTrack : Track)(opt.mutator === 'peligros' ? { ...def, obst: [...def.obst || [], ...EXTRA_DANGER] } : def, this.scene, opt.mirror, RACERS.filter(r => !r.boss && !r.pack && !opt.grid.some(e => e.setup.racer === r.id)).map(r => r.id));
    if (opt.mutator === 'niebla') { this.scene.fog.near = 20; this.scene.fog.far = 170; }
    this.fx = this.track.fx = new Particles(this.scene, 2600); this.time = 0; this.count = 3.6; this.state = 'count'; this.karts = []; this.shots = []; this.traps = []; this.vines = []; this.auto = false; this.shake = 0; this.input = {}; this.gasAt = null; this.order = [];
    opt.grid.forEach((e, n) => {
      const k = new Kart(e), prog = this.track.N - 4 - n * 1.7, lat = this.track.fit(prog, (n % 2 ? 4.5 : -4.5) * this.track.wide, 1.6), p = this.track.point(prog, lat);
      Object.assign(k, { x: p.x, y: p.y, z: p.z, h: p.a, mv: p.a, i: Math.floor(prog), prog, lat, lane: lat, skill: LEVELS[opt.level].skill + (opt.extra || 0) + (opt.mutator === 'furia' ? .02 : 0) - n * .006 + .02, seed: Math.random() * 9 });
      this.scene.add(k.model.root); this.karts.push(k); if (k.isPlayer) this.player = k; else if (k.human) k.model.root.add(this.label(k.name));
    });
    this.rankAll(); const pm = this.player.mods; if (pm.item) { this.give(this.player, this.draw(this.player)); } if (pm.start) this.give(this.player, 'brebaje'); this.bounty = 0; if (pm.shield) this.player.shield = 15;
    // El jefe es más grande, más pesado y aguanta golpes.
    if (opt.items === false) { this.track.boxes.forEach(b => { b.off = 1e9; }); }
    if (opt.boss) { const b = this.boss = this.karts.find(k => k.id === opt.boss); b.skill += .03; b.wei = 9; b.guard = 3; b.big = b.def.big || 1.3; }
    this.track.eye = this.player; this.camA = this.player.h; this.camP = new THREE.Vector3(); this.camReady = false;
    this.proto = PROTO();
    this.rankAll(); this.place(0); this.camera(1);
  }

  // Nombre flotante sobre los demás jugadores de una sala.
  label(t) { const c = document.createElement('canvas'); c.width = 256; c.height = 56; const g = c.getContext('2d'); g.font = '700 32px Friz, Georgia, serif'; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = '#120d0a'; g.strokeText(t, 128, 38, 244); g.fillStyle = '#ffe9ae'; g.fillText(t, 128, 38, 244); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, fog: false })); s.scale.set(6.4, 1.4, 1); s.position.y = 7.6; s.userData.own = true; return s; }

  // ---------- Bucle ----------
  update(dt) {
    dt = Math.min(dt, .1); const n = Math.max(1, Math.ceil(dt / (1 / 60)));
    for (let i = 0; i < n; i++) this.step(dt / n);
    this.place(dt); this.fx.update(dt); this.camera(dt);
    // Se oyen el motor propio, los dos rivales más cercanos y los pasos (o las alas) de la montura.
    const p = this.player, b = p.model.beast, near = this.karts.filter(k => k !== p).map(k => { const dx = k.x - p.x, dz = k.z - p.z, d = Math.hypot(dx, dz); return [k, d < 60 ? .55 * (1 - d / 60) ** 2 : 0, clamp((dz * Math.sin(p.h) - dx * Math.cos(p.h)) / 25, -.8, .8)]; }).filter(x => x[1] > .01).sort((x, y) => y[1] - x[1]).slice(0, 2);
    Sound.engine(p.v, p.drift && !p.air, this.state !== 'done', p, near);
    if (b) { const st = STEPS[b.def.id] || 'hoof', fly = st === 'flap'; if ((fly || !p.air) && p.v > 3 && (this.hoof = (this.hoof || 0) - (fly ? 14 + p.v * .35 : p.v) * dt) < 0) { this.hoof = fly ? 26 : st === 'big' ? 17 : 11; Sound.fx(st + (1 + Math.floor(Math.random() * 3))); } }
  }
  // Quién calcula el movimiento de ese kart en este ordenador.
  owns(k) { return this.role === 'client' ? k.isPlayer : k.human !== 'remote'; }
  step(dt) {
    if (this.state === 'wait') return;
    this.track.update(dt);
    if (this.state === 'count') {
      const a = Math.ceil(this.count); this.count -= dt; const b = Math.ceil(this.count);
      if (this.input.gas && this.gasAt === null) this.gasAt = this.count; if (!this.input.gas) this.gasAt = null;
      if (b !== a && b > 0 && b <= 3) { this.hud.big?.(b); Sound.fx('count'); }
      if (this.count <= 0) {
        this.state = 'race'; this.hud.big?.('¡YA!'); Sound.fx('go');
        if (this.gasAt !== null && this.gasAt < 1.15 && this.gasAt > .15) { this.doBoost(this.player, 1.2); this.hud.msg?.('¡Salida perfecta!'); }
      }
      return;
    }
    this.time += dt; this.rankAll();
    for (const k of this.karts) {
      if (!this.owns(k)) { this.puppet(k, dt); if (this.auth) { this.touch(k, dt); this.items(k, dt); } continue; }
      const pilot = k.isPlayer && k.rocket > 0, useAI = !k.isPlayer || k.finished || this.auto || pilot;
      const inp = useAI ? this.think(k, dt) : { steer: this.input.steer || 0, gas: this.input.gas, brake: this.input.brake, drift: this.input.drift };
      if (k.isPlayer && !useAI && this.input.item) { this.auth ? this.useItem(k) : this.ev('use'); this.input.item = false; }
      if (!useAI) k.aiMul = 0; this.drive(k, inp, dt); if (this.auth) { this.touch(k, dt); this.items(k, dt); }
    }
    this.collide(dt); this.moveShots(dt); this.moveStrikes(dt); if (this.auth) this.mutate(dt); if (this.role === 'host') this.notify(dt);
  }

  // ---------- Red ----------
  // Lo que ocurre se dibuja aquí y, si somos el anfitrión, se apunta para enviarlo.
  ev(...e) { if (this.role) this.out.push(e); }
  kart(uid) { return this.karts.find(k => k.uid === uid); }
  // Sonido y mensaje para el dueño de un kart (o para todos si k es null).
  sound(n, k = null) { if (!k || k.isPlayer) Sound.fx(n); if (this.role === 'host' && (!k || k.human === 'remote')) this.ev('snd', n, k?.uid ?? -1); }
  tell(k, t) { if (k.isPlayer) this.hud.msg?.(t); else if (this.role === 'host' && k.human === 'remote') this.ev('msg', t, k.uid); }
  puff(k, color, n = 24, v = 12) { this.fx.burst(k, color, n, v); if (this.role === 'host') this.ev('puff', k.uid, color, n, v); }
  act(k, g) { const a = k.model.actor; a.gesture(g === 'cast' && !a.clips.cast ? 'atk' : g); }
  gesture(k, g) { this.act(k, g); if (this.role === 'host') this.ev('ges', k.uid, g); }
  // Avisa al dueño cuando un efecto suyo cambia por algo que decidió el anfitrión.
  notify(dt) { for (const k of this.karts) if (k.human === 'remote') { const d = {}; let n = 0; for (const t of TIMERS) { const was = Math.max(0, (k.shadow[t] || 0) - dt), now = Math.max(0, k[t]); if (Math.abs(now - was) > .06) { d[t] = +now.toFixed(2); n++; } k.shadow[t] = now; } if (n) this.ev('set', k.uid, d, +k.stunMax.toFixed(2)); } }
  // Kart movido por otro ordenador: avanza con su última velocidad y corrige hacia la posición recibida.
  puppet(k, dt) {
    for (const t of TIMERS) if (k[t] > 0) k[t] -= dt; const n = k.net; if (!n) return; n.x += Math.sin(n.mv) * n.v * dt; n.z += Math.cos(n.mv) * n.v * dt; n.age += dt; if (n.age > .5) n.v *= Math.exp(-2 * dt);
    const e = 1 - Math.exp(-10 * dt), far = (n.x - k.x) ** 2 + (n.z - k.z) ** 2 > 220; k.v = n.v; k.mv = n.mv; if (far) { k.x = n.x; k.z = n.z; k.h = n.h; } else { k.x += Math.sin(n.mv) * n.v * dt; k.z += Math.cos(n.mv) * n.v * dt; k.x += (n.x - k.x) * e; k.z += (n.z - k.z) * e; k.h += wrapA(n.h - k.h) * e; }
    const L = this.track.locate(k.x, k.z, k.i); k.i = far ? n.i : L.i; k.lat = L.lat; k.prog = far ? n.prog : L.prog; k.steerS = lerp(k.steerS, n.steer, e); if (k.fly > 0) k.y = lerp(k.y, L.y + 6.8, 1 - Math.exp(-5 * dt)); else if (k.air) { k.vy -= this.grav * dt; k.y = Math.max(L.y, k.y + k.vy * dt); } else k.y = lerp(k.y, L.y, 1 - Math.exp(-20 * dt));
    // Cerca de la meta la vuelta la dicta quien conduce; aquí solo se evita contar de más.
    k.lap = n.lap; k.prog = n.lap === k.lap && Math.abs(k.prog - n.prog) > this.track.N / 2 ? n.prog : k.prog; this.effects(k, this.track.offroad(k.lat), dt); k.slope = L.q.slope * Math.cos(k.h - L.q.a) + (L.ramp ? 2.4 / 9 : 0);
  }
  pose(k) { const r = (x, d = 2) => +x.toFixed(d); return [r(k.x), r(k.y), r(k.z), r(k.h, 3), r(k.mv, 3), r(k.v), r(k.steerS), k.drift, k.tier, k.air ? 1 : 0, r(k.vy), k.i, r(k.prog), k.lap, r(Math.max(0, k.boost)), r(Math.max(0, k.spinT || 0)), r(k.finished, 3)]; }
  // Aplica la posición que manda otro ordenador.
  setPose(k, a) {
    if (!Array.isArray(a) || a.length < 17 || !a.every(Number.isFinite)) return; const N = this.track.N; k.net = { x: a[0], z: a[2], h: a[3], mv: a[4], v: a[5], steer: a[6], i: ((Math.floor(a[11]) % N) + N) % N, prog: a[12], lap: this.role === 'host' ? k.lap : a[13], age: 0 };
    k.drift = a[7]; k.tier = clamp(Math.floor(a[8]), 0, 3); if (a[9] && !k.air) k.y = a[1]; k.air = !!a[9]; k.vy = a[10]; if (this.role !== 'host' || Math.abs(k.boost - (k.shadow.boost || 0)) < .06) k.boost = k.shadow.boost = a[14]; if (a[15] > 0 && !(k.spinT > 0)) k.spinT = a[15];
    // El anfitrión cuenta la vuelta (de una en una) cuando el jugador dice haber cruzado la meta.
    if (this.role === 'host') { if (this.state !== 'count' && a[13] === k.lap + 1) { this.crossLine(k, a[16]); } else if (a[13] < k.lap) k.lap = a[13]; k.net.lap = k.lap; } else { k.lap = a[13]; if (a[16] && !k.finished) { k.finished = a[16]; this.rankAll(); k.model.actor.play(k.rank <= 4 ? 'cheer' : k.model.pose); } }
  }
  snapshot() { const r = x => +Math.max(0, x).toFixed(2); return { T: +this.track.time.toFixed(3), k: this.karts.map(k => [k.uid, k.human === 'remote' && !k.net ? 0 : this.pose(k), k.item, k.uses, r(k.roll), k.guard, r(k.shield), r(k.ghost), r(k.rage), r(k.sheep), r(k.stun), r(k.inv), r(k.stunMax), Object.fromEntries(SHOWN.filter(t => k[t] > 0).map(t => [t, r(k[t])]))]) }; }
  applySnapshot(s) {
    if (!s || !Array.isArray(s.k)) return; if (Math.abs(s.T - this.track.time) > .15) this.track.time = s.T;
    for (const [uid, p, item, uses, roll, guard, shield, ghost, rage, sheep, stun, inv, sm, more] of s.k) { const k = this.kart(uid); if (!k) continue; k.item = ITEMS[item] ? item : null; k.uses = uses; k.roll = roll; k.guard = guard; if (k.isPlayer) continue; if (p) this.setPose(k, p); Object.assign(k, { shield, ghost, rage, sheep, stun, inv, stunMax: sm || 1.1 }); for (const t of SHOWN) k[t] = more?.[t] || 0; }
  }
  // Sucesos del anfitrión en el ordenador de un invitado.
  play(e) {
    const [t, a, b, c, d] = e, k = this.kart(a);
    if (t === 'snd') { if (b === -1 || this.kart(b)?.isPlayer) Sound.fx(a); } else if (t === 'msg') { if (this.kart(b)?.isPlayer) this.hud.msg?.(a); } else if (t === 'puff') k && this.fx.burst(k, b, c, d); else if (t === 'ges') k && this.act(k, b);
    else if (t === 'set') { if (!k?.isPlayer) return; for (const n of TIMERS) if (n in b) k[n] = b[n]; k.stunMax = c || 1.1; if (b.boost > 0) k.v = Math.max(k.v, k.max * .85); if (b.boost > 0) Sound.fx('boost'); if (b.stun > 0) { k.drift = 0; this.shake = .8; this.hud.rumble?.(1, 350); } }
    else if (t === 'box') { const x = this.track.boxes[a]; if (x) { x.off = BOX_BACK; this.fx.burst(x.m.position, '#5ff2d6', 16, 9); } } else if (t === 'drop') this.lay(b, c, d, e[5], this.kart(e[6]), a); else if (t === 'undrop') { const q = this.traps.find(x => x.id === a); if (q) q.dead = true; this.sweep(); }
    else if (t === 'shoot') { const o = b; this.launch({ ...o, id: a, owner: this.kart(o.owner), target: this.kart(o.target) || null }); } else if (t === 'unshoot') { const q = this.shots.find(x => x.id === a); if (q) q.life = 0; }
    else if (t === 'blast') this.shock(a, b, c, d, e[5]); else if (t === 'zap') { const q = this.kart(b); if (k && q) this.arc(k, q); } else if (t === 'vine') { const q = this.kart(b); if (k && q) this.vine(k, q, c); } else if (t === 'tp') { if (k?.isPlayer) this.moveTo(k, b, c); } else if (t === 'toss') { if (k?.isPlayer) this.lift(k); } else if (t === 'strike') this.strike(a, b, c, d, e[5]);
    else if (t === 'ai') { if (k) k.human = ''; }
  }

  rankAll() {
    const N = this.track.N;
    this.order = [...this.karts].sort((a, b) => (a.finished && b.finished) ? a.finished - b.finished : a.finished ? -1 : b.finished ? 1 : b.total(N) - a.total(N));
    this.order.forEach((k, i) => { k.rank = i + 1; });
  }

  // ---------- Conducción ----------
  drive(k, inp, dt) {
    const T = this.track, m = k.mods;
    for (const t of TIMERS) if (k[t] > 0) k[t] -= dt;
    k.lapT += dt;
    const off = T.offroad(k.lat) && !k.air && k.ghost <= 0 && k.rocket <= 0 && k.giant <= 0, boosted = k.boost > 0 || k.pull > 0;
    let steer = k.stun > 0 ? 0 : clamp(inp.steer, -1, 1), top = k.max * (k.aiMul || 1);
    if (off && !boosted) top *= Math.min(1, .55 + m.offroad); top *= this.pace(k); if (k.sleep > 0) top *= .62; if (k.sheep > 0) top *= .5; top *= 1 + this.rebufo(k, dt, off) * (.06 + k.mods.slip * .06); if (k.mods.rage && k.rank > 5) top *= 1 + k.mods.rage; if (k.slip > 0) { top *= .74; steer *= .35; } if (k.rage > 0) top *= 1.2; if (k.rocket > 0) top = k.max * 1.52; else if (boosted) top *= 1.32;
    // Cuestas: subir frena un poco y bajar lanza.
    { const s = T.at(k.i).slope * Math.cos(k.h - T.at(k.i).a) * .4; top *= 1 - clamp(m.hill ? (s > 0 ? 0 : s * 2) : s, -.09 - m.hill, .07); }
    k.steerS = lerp(k.steerS, steer, 1 - Math.exp(-11 * dt));
    // Agarre: con buen manejo se toman las curvas más rápido, y con malo se pierde velocidad.
    top *= 1 + clamp((k.turn - 1.77) * GRIP, -.1, .1) * (k.drift ? .8 : Math.abs(k.steerS));

    // Derrape: fija el lado, acumula carga y suelta impulso.
    // Pirueta: vale pulsar desde medio segundo antes de despegar hasta un instante después de caer.
    const press = inp.drift && !k.driftHeld, late = press && !k.air && k.landT > 0; k.landT = Math.max(0, (k.landT || 0) - dt); k.trickT = press ? .5 : Math.max(0, (k.trickT || 0) - dt); if (late) { k.landT = k.trickT = 0; this.trickEnd(k); }
    if (press && !late && !k.air && k.v > 18 && k.stun <= 0) { k.vy = 5.5 * Math.sqrt(this.grav / 34); k.air = true; k.hop = true; if (k.isPlayer) Sound.fx('jump'); }
    if (k.trickT > 0 && k.air && k.jumped && !k.trick) { k.trick = true; k.trickT = 0; k.spinT = .5; this.fx.burst(k, '#ffcf5c', 14, 8); }
    k.driftHeld = inp.drift;
    if (inp.drift && !k.drift && Math.abs(steer) > .25 && k.v > 18 && !k.jumped) { k.drift = Math.sign(steer); k.charge = 0; k.tier = 0; }
    if (k.drift) {
      if (!inp.drift || k.v < 14 || k.stun > 0) {
        if (k.tier && k.stun <= 0) this.doBoost(k, [0, .7, 1.25, 2 + m.master][k.tier]);
        k.drift = 0; k.charge = 0; k.tier = 0;
      } else if (!k.air) {
        k.charge += dt * (.8 + .45 * steer * k.drift) * (1 + k.mods.charge);
        const t = k.charge > 2.7 ? 3 : k.charge > 1.55 ? 2 : k.charge > .7 ? 1 : 0; if (t > k.tier) { k.tier = t; if (k.isPlayer) Sound.fx('tier'); }
      }
    }
    // Velocidad
    if (k.stun > 0) k.v *= Math.exp(-2.6 * dt);
    else if (inp.brake) k.v = Math.max(-13, k.v - (k.v > 0 ? 58 : 22) * inp.brake * dt);
    else if (inp.gas || boosted || k.rocket > 0) { if (!boosted) top *= .4 + .6 * inp.gas; // gatillo a medias, velocidad a medias
      if (k.v < top) k.v = Math.min(top, k.v + (boosted || k.rocket > 0 ? 70 : k.acc * (1.25 - .85 * Math.max(0, k.v) / top)) * dt); else k.v += (top - k.v) * 1.9 * dt; }
    else k.v -= k.v * .75 * dt;
    // Giro
    const f = clamp(k.v / 15, -1, 1), rate = k.drift ? k.drift * (1.02 + .72 * k.steerS * k.drift) * k.turn / 1.72 : k.steerS * k.turn * (1 - .16 * clamp(k.v / 55, 0, 1));
    k.h += rate * f * dt * (k.air && k.fly <= 0 ? .5 : 1) * (k.aiMul ? 1.25 : 1);
    k.mv += wrapA(k.h - k.mv) * (1 - Math.exp(-(k.slip > 0 ? 1.4 : k.drift ? 4.2 : this.opt.mutator === 'hielo' && !m.noslip && !k.aiMul ? 3.4 : 10) * dt));
    // kx, kz: impulso de los rebotes, que se apaga enseguida.
    k.x += (Math.sin(k.mv) * k.v + k.kx) * dt; k.z += (Math.cos(k.mv) * k.v + k.kz) * dt; const damp = Math.exp(-5 * dt); k.kx *= damp; k.kz *= damp;
    for (const s of T.solids) { const dx = k.x - s.x, dz = k.z - s.z, R = s.r + 1.5, d2 = dx * dx + dz * dz; if (d2 > R * R || k.y > s.y + 4.5 || k.y < s.y - 4 || k.ghost > 0) continue; const d = Math.sqrt(d2) || 1, nx = dx / d, nz = dz / d; k.x = s.x + nx * R; k.z = s.z + nz * R; const head = -(Math.sin(k.mv) * nx + Math.cos(k.mv) * nz); if (head > 0 && k.rocket <= 0 && k.giant <= 0) { if (k.v > 10) { k.kx += nx * 9; k.kz += nz * 9; if (k.isPlayer) { Sound.fx('bump'); this.shake = .5; this.hud.rumble?.(.6, 180); } } k.v *= 1 - .7 * head; const side = Math.sign(Math.sin(k.mv) * nz - Math.cos(k.mv) * nx) || 1; if (k.aiMul) k.h -= side * 1.6 * dt; } }

    // Proyección sobre la pista y vueltas
    const L = T.locate(k.x, k.z, k.i), N = T.N, delta = L.i - k.i;
    if (delta < -N / 2) this.crossLine(k); else if (delta > N / 2) k.lap--;
    k.i = L.i; k.prog = L.prog; k.lat = L.lat;
    // Vallas
    const lim = T.lim(L.prog, L.lat);
    if (Math.abs(k.lat) > lim) {
      const s = Math.sign(k.lat), over = Math.abs(k.lat) - lim; k.x -= L.q.nx * s * over; k.z -= L.q.nz * s * over; k.lat = s * lim;
      const rel = wrapA(k.mv - L.q.a), out = Math.sin(rel) * s * Math.sign(k.v || 1);
      if (out > 0) { const imp = out * Math.abs(k.v); k.v *= 1 - .55 * out; const base = Math.cos(rel) >= 0 ? L.q.a : L.q.a + Math.PI; k.mv = base - s * .06 * (Math.cos(rel) >= 0 ? 1 : -1); k.h += wrapA(k.mv - k.h) * .6; if (imp > 9 && k.isPlayer) { Sound.fx('bump'); this.shake = .35; } if (imp > 16) k.drift = 0; }
    }
    // Altura, saltos y aterrizajes
    if (k.fly > 0) { k.air = true; k.jumped = k.hop = false; k.vy = 0; k.y = lerp(k.y, L.y + 6.8, 1 - Math.exp(-5 * dt)); }
    else if (k.air && !(k.hop && this.takeoff(k, L))) {
      k.vy -= this.grav * dt; k.y += k.vy * dt;
      if (k.y <= L.y && k.vy <= 0) { k.air = false; k.y = L.y; if (k.jumped) { if (k.trick) this.trickEnd(k); else { k.landT = .2; if (m.jump) this.doBoost(k, m.jump); } if (k.isPlayer) this.shake = .25; } k.jumped = k.trick = k.hop = false; k.vy = 0; }
    } else if (!k.air && !this.takeoff(k, L)) k.y = L.y;
    k.ramp = L.ramp;
    if (!k.air) for (const b of T.boosts) if (L.prog >= b.i && L.prog < b.i + 3 && Math.abs(k.lat - b.lat) < 3.8 && k.boost < .7) this.doBoost(k, 1);
    // Rescate
    k.stuck = Math.abs(k.v) < 3 && k.stun <= 0 && (inp.gas || !k.isPlayer) ? k.stuck + dt : 0; if (k.stuck > 2.2) this.reset(k);
    if (k.isPlayer) { const back = Math.cos(k.h - L.q.a) < -.35 && k.v > 5; k.wrong = back ? (k.wrong || 0) + dt : 0; }
    this.effects(k, off, dt); k.slope = L.q.slope * Math.cos(k.h - L.q.a) + (L.ramp ? 2.4 / 9 : 0);
  }

  // Peligros y estela de hielo: los resuelve quien manda en la carrera.
  touch(k, dt) {
    if (k.frost > 0 && (k.frostT -= dt) <= 0) { k.frostT = .16; if (!k.air) this.drop(k, 'ice'); }
    for (const z of this.track.hazards) for (const p of z.pts) {
      if (!p.on || p.eff === 'solid' || (k.x - p.x) ** 2 + (k.z - p.z) ** 2 > p.r * p.r || k.y < p.y - 4 || k.y > p.y + (p.high || .8)) continue;
      if (p.eff === 'toss') this.toss(k); else if (p.eff === 'slip') { if (k.slip <= 0 && k.inv <= 0 && !m0(k)) { k.slip = .95; this.sound('ice', k); } } else this.hit(k, null, 1.1 * (1 - k.mods.hazard));
    }
    this.perks(k, dt);
  }
  // Rebufo: ir pegado detrás de un rival carga velocidad (hasta un 6 %; más con la reliquia).
  rebufo(k, dt, off) { const on = !off && !k.air && k.v > 22 && this.karts.some(o => { if (o === k) return false; const dx = o.x - k.x, dz = o.z - k.z, f = dx * Math.sin(k.h) + dz * Math.cos(k.h), l = Math.abs(dx * Math.cos(k.h) - dz * Math.sin(k.h)); return f > 3 && f < 22 && l < 3 && o.v > 18 && Math.cos(o.h - k.h) > .5; });
    if (on && k.isPlayer && k.draft < .95 && k.draft + dt * .9 * (1 + k.mods.draft) >= .95) { Sound.fx('wind'); this.hud.rumble?.(.25, 120); }
    if (on && k.mods.sling && k.draft > .97 && k.boost <= 0) { k.draft = 0; this.doBoost(k, k.mods.sling); }
    k.drafting = on; return k.draft = clamp(k.draft + (on ? dt * .9 * (1 + k.mods.draft) : -dt * .5), 0, 1); }
  reset(k) { const q = this.track.at(k.i); Object.assign(k, { x: q.x, z: q.z, y: q.y, h: q.a, mv: q.a, v: 8, stuck: 0, drift: 0, kx: 0, kz: 0, air: false, vy: 0, inv: 1.5 }); }
  // Despegue en una rampa o, con velocidad, en un cambio de rasante. También convierte en salto el saltito del derrape.
  takeoff(k, L) {
    if (k.ramp && !L.ramp && k.v > 22) { k.vy = 12.5; k.y = Math.max(k.y, L.y + .1); if (k.isPlayer) Sound.fx('jump'); }
    else if (k.v > 30 && this.track.crest[L.i] * k.v * k.v > this.grav * 1.05 && L.q.slope * Math.cos(k.mv - L.q.a) > -.04) { k.vy = Math.max(k.hop ? k.vy : -99, L.q.slope * k.v + 3); k.y = Math.max(k.y, L.y); }
    else return false; k.air = k.jumped = true; k.hop = false; return true;
  }
  trickEnd(k) { this.doBoost(k, Math.max(.45 + k.mods.trick, k.mods.jump)); if (k.isPlayer) this.hud.msg?.('¡Pirueta!'); }
  doBoost(k, t) { k.boost = Math.max(k.boost, t * (1 + k.mods.boost)); k.v = Math.max(k.v, k.max * .85); if (k.isPlayer && !k.finished) Sound.fx('boost'); }

  crossLine(k, at) {
    k.lap++; if (k.lap > 0 && k.lap > k.laps.length) { k.laps.push(k.lapT); } if (k.lap === 0 || k.lap === k.laps.length) k.lapT = 0;
    if (k.finished) return; if (this.auth && k.lap > 0 && k.mods.lapItem && !k.item) k.roll = .8; if (k.lap > 0 && k.mods.lapBoost) { this.doBoost(k, k.mods.lapBoost); k.shield = Math.max(k.shield, 6); }
    if (k.lap >= this.laps) {
      k.finished = at > 0 ? Math.min(at, this.time) : this.time; this.rankAll();
      k.model.actor.play(k.rank <= 4 ? 'cheer' : k.model.pose); if (k.isPlayer) { this.state = 'finish'; Sound.fx(k.rank <= 4 ? k.def.faction === 'H' ? 'winH' : 'win' : 'lose'); if (k.rank <= 4) Sound.voice(k.def.voice); this.hud.big?.(k.rank + '.º'); this.hud.finish?.(this.results()); }
    } else if (k.isPlayer && k.lap > 0) { Sound.fx('lap'); this.hud.msg?.(k.lap === this.laps - 1 ? '¡Última vuelta!' : `Vuelta ${k.lap + 1}`); if (k.lap === this.laps - 1) Sound.setRate(1.1); }
  }
  results() {
    const N = this.track.N; this.rankAll();
    return this.order.map((k, i) => ({ uid: k.uid, id: k.id, name: k.name, human: !!k.human, rank: i + 1, player: k.isPlayer, time: k.finished || this.time + (this.laps * N - k.total(N)) * SAMPLE / 45, best: k.laps.length ? Math.min(...k.laps) : null }));
  }

  // ---------- Rivales ----------
  think(k, dt) {
    const T = this.track, N = T.N, look = 4 + Math.max(0, k.v) * .17;
    if ((k.laneT -= dt) < 0) { k.laneT = 1.5 + Math.random() * 2.5; k.lane = (Math.random() - .5) * 13 * T.wide; const row = T.itemRows.find(i => { const d = (i - k.i + N) % N; return d > 3 && d < 45; }); if (row !== undefined && !k.item) k.lane = T.slot(row, Math.floor(Math.random() * T.per)); }
    let lane = this.dodgeLane(k, T.fit(k.prog + look, k.lane + T.curv[(k.i + 10) % N] * 190, 2)); lane = T.fit(k.prog + look, lane, 1); if (k.blind > 0) lane += Math.sin(this.time * 2.3 + k.seed) * 8;
    const t = T.point(k.prog + look, lane), diff = wrapA(Math.atan2(t.x - k.x, t.z - k.z) - k.h);
    let c = 0; for (let j = 0; j < 14; j++) c = Math.max(c, Math.abs(T.curv[(k.i + j) % N]));
    const gap = ((this.order.find(o => o.human) || this.player).total(N) - k.total(N)) * SAMPLE;
    k.aiMul = k.isPlayer ? 1 : k.skill + clamp(gap * .00045 * (1 + (this.opt.chase || 0) * 4), -.075, .075 + (this.opt.chase || 0)) + Math.sin(this.time * .4 + k.seed) * .012;
    // Los rivales obtienen el impulso de derrape al salir de curvas cerradas.
    if (c > .017 && !k.air) k.aiCh = (k.aiCh || 0) + dt; else { if (k.aiCh > 1.1 && Math.random() < .6) this.doBoost(k, .6); k.aiCh = 0; }
    if (k.def.power && k === this.boss && (k.powT -= dt) < 0 && !k.item) { k.powT = 8; k.item = k.def.power; k.uses = 1; k.itemT = 0; }
    if (k.item && k.roll <= 0 && !(k.human && k.rocket > 0 && !this.auto) && (k.itemT -= dt) < 0) { if (this.auth) this.useItem(k); else { this.ev('use'); k.itemT = 2; } }
    // El tronco giratorio se salta con el derrape; casi siempre a tiempo.
    const hop = k.v > 24 && !k.air && T.hazards.some(h => h.kind === 'aspas' && (h.i - k.i + N) % N < 3) && Math.sin(this.time * 3 + k.seed * 7) > -.75;
    return { steer: diff * 2.9, gas: Math.abs(diff) < .85 || k.v < 20, brake: false, drift: hop };
  }

  // ---------- Objetos ----------
  give(k, id) { k.item = id; k.uses = id === 'trio' ? 3 : 1; k.itemT = 1 + Math.random() * 5; }
  // Cuanto más atrás (en puesto y en metros hasta el líder), más probables son los objetos potentes.
  draw(k, no = []) {
    const back = clamp((this.order[0].total(this.track.N) - k.total(this.track.N)) * SAMPLE / 320, 0, 1), rank = (k.rank - 1) / Math.max(1, this.karts.length - 1), u = clamp((rank * .75 + (k.rank > 1 ? back * .35 : 0)) + k.mods.luck, 0, 1);
    const e = Object.entries(ODDS).filter(([id]) => !no.includes(id) && !(MASS.includes(id) && this.time < this.massT)).map(([id, [a, b, p = 1]]) => [id, lerp(a, b, u ** p)]); let r = Math.random() * e.reduce((s, x) => s + x[1], 0);
    for (const [id, w] of e) if ((r -= w) <= 0) return id; return 'brebaje';
  }
  items(k, dt) {
    if (k.mods.mini && !k.item && k.roll <= 0 && (k.miniT -= dt) < 0) { k.miniT = 25; k.roll = .5; }
    if (k.roll > 0 && (k.roll -= dt) <= 0) { this.give(k, this.draw(k)); if (Math.random() < k.mods.double && !['trio', 'titanes', 'fuego'].includes(k.item)) k.uses = 2; if (k.mods.dice) this.dice(k); this.sound('get', k); }
    for (const b of this.track.boxes) if (b.off <= 0 && Math.abs(b.x - k.x) < 2.7 && Math.abs(b.z - k.z) < 2.7 && Math.abs(b.m.position.y - k.y - 1.9) < 4) { b.off = BOX_BACK; this.ev('box', this.track.boxes.indexOf(b)); this.fx.burst(b.m.position, '#5ff2d6', 16, 9); if (!k.item && k.roll <= 0) k.roll = 1.1; if (k.mods.boxBoost) this.doBoost(k, k.mods.boxBoost); this.sound('box', k); }
    for (const t of this.traps) if (!t.dead && this.time > t.arm && (!k.air || t.kind === 'totem') && Math.abs(t.y - k.y) < 4 && (t.x - k.x) ** 2 + (t.z - k.z) ** 2 < (TRAPS[t.kind].r ?? 7)) this.spring(t, k);
    this.sweep();
  }
  sweep() { this.traps = this.traps.filter(t => { if (this.time > t.end) t.dead = true; if (t.dead) { this.scene.remove(t.m); if (this.auth) this.ev('undrop', t.id); } return !t.dead; }); }
  useItem(k) {
    if (!k.item || k.roll > 0 || k.stun > 0 || k.sheep > 0 || k.mute > 0 || k.rocket > 0 || k.finished) return; const id = k.item, T = this.track, N = T.N, ahead = this.order[k.rank - 2], prey = ahead && !ahead.finished ? ahead : null, mine = k.isPlayer, sfx = n => this.sound(n, k);
    this.gesture(k, 'cast'); if (id !== 'titanes' && !(k.mods.echo && Math.random() < k.mods.echo) && --k.uses <= 0) { k.item = null; if (k.bag) { this.give(k, k.bag); k.bag = null; } } else k.itemT = .8 + Math.random();
    if (k.mods.itemBoost) this.doBoost(k, k.mods.itemBoost); if (MASS.includes(id)) this.massT = this.time + 11;
    if (id === 'brebaje' || id === 'trio') this.doBoost(k, 1.5);
    else if (id === 'egida') { k.shield = 9; sfx('shield'); }
    else if (id === 'zarza') { this.drop(k, 'trap'); sfx('throw'); }
    else if (id === 'escarcha') { k.frost = 2.4; sfx('ice'); }
    else if (id === 'orbe') { this.shoot(k, { kind: 'orb', target: prey, speed: 82, life: 6 }); sfx('throw'); }
    else if (id === 'dagas') { for (const o of [-1.6, 1.6]) this.shoot(k, { kind: 'dagger', speed: 98, life: 1.9, lat: k.lat + o }); sfx('throw'); }
    else if (id === 'cuervo') { const L = this.order.find(o => !o.finished && o !== k); if (L) { this.shoot(k, { kind: 'raven', target: L, speed: 118, life: 14, only: true }); this.sound('raven'); this.tell(L, '¡El cuervo de tormenta viene a por ti!'); } }
    else if (id === 'barril') { this.shoot(k, { kind: 'barrel', speed: 62 + k.v * .5, life: .95, arc: true }); sfx('throw'); }
    else if (id === 'campana') { this.sound('bell'); for (const o of this.karts) if (o.rank < k.rank && !o.finished && !this.block(o, k)) { o.sleep = 3.2; this.tell(o, 'El letargo te vence…'); } }
    else if (id === 'raiz') { if (prey) { k.pull = 1.9; if (!this.block(prey, k)) prey.sleep = 1.1; this.vine(k, prey, 1.9); this.ev('vine', k.uid, prey.uid, 1.9); sfx('roots'); } else this.doBoost(k, 1.2); }
    else if (id === 'oveja') { if (prey && !this.block(prey, k)) { prey.sheep = 3.6; prey.drift = prey.boost = 0; this.puff(prey, '#d8b8ff', 40, 12); this.sound('sheep', prey); sfx('sheep'); this.tell(prey, '¡Beeeee!'); } else if (!prey) this.doBoost(k, 1.2); }
    else if (id === 'etereo') { k.ghost = 5; if (prey?.item && !k.item) { this.give(k, prey.item); prey.item = null; prey.uses = 0; this.tell(k, `Robas: ${ITEMS[k.item][0]}`); } sfx('ghost'); }
    else if (id === 'martillo') { this.blast(k.x, k.y, k.z, 19, k, '#ffb050'); if (mine) this.shake = .6; this.sound('boom'); }
    else if (id === 'rayo') { let a = k, n = 0; for (let r = k.rank - 2; r >= 0 && n < 3; r--) { const o = this.order[r]; if (o.finished || (o.total(N) - k.total(N)) * SAMPLE > 190) break; this.arc(a, o); this.ev('zap', a.uid, o.uid); this.hit(o, k, .75); a = o; n++; } if (!n) this.doBoost(k, 1); this.sound('zap'); }
    else if (id === 'furia') { k.rage = 5; k.sleep = 0; sfx('rage'); }
    else if (id === 'grieta') { this.send(k, k.total(N) + 17, clamp(k.lat, -6, 6)); sfx('blink'); }
    else POWERS[id]?.call(this, k, prey, sfx);
  }
  // Teletransporte: lo ejecuta el dueño del kart.
  send(k, total, lat) { this.puff(k, '#a060ff', 34, 14); if (k.human === 'remote') this.ev('tp', k.uid, +total.toFixed(2), +lat.toFixed(2)); else this.moveTo(k, total, lat); }
  moveTo(k, total, lat) { const T = this.track, N = T.N, lap = Math.floor(total / N), to = total - lap * N; lat = T.fit(to, lat, 1); const p = T.point(to, lat); if (lap > k.lap) this.crossLine(k); else if (lap < k.lap) k.lap--; Object.assign(k, { i: Math.floor(to) % N, prog: to, lat, x: p.x, y: p.y, z: p.z, h: p.a, mv: p.a, air: false, vy: 0, drift: 0, kx: 0, kz: 0, inv: Math.max(k.inv, .5) }); k.v = Math.max(k.v, k.max * .9); this.fx.burst(k, '#a060ff', 34, 14); }
  arc(a, o) { for (let j = 0; j <= 14; j++) { const u = j / 14; this.fx.emit(lerp(a.x, o.x, u) + Math.random() * 2 - 1, lerp(a.y, o.y, u) + 2.4 + Math.random() * 2, lerp(a.z, o.z, u) + Math.random() * 2 - 1, 0, 0, 0, j % 2 ? '#8fdcff' : '#ffffff', 1.3, .4); } }
  vine(a, b, t) { const m = new THREE.Mesh(new THREE.CylinderGeometry(.16, .24, 1, 7), new THREE.MeshStandardMaterial({ color: '#6b472c' })); this.scene.add(m); this.vines.push({ m, a, b, t }); }
  shoot(k, o) { const s = { t: k.total(this.track.N) + 1.8, lat: k.lat, owner: k, target: null, max: o.life, id: ++this.seq, ...o }; this.ev('shoot', s.id, { ...s, owner: k.uid, target: s.target?.uid ?? -1 }); this.launch(s); }
  launch(s) { if (s.kind !== 'raven' && !this.proto[s.kind]) return; s.m = s.kind === 'raven' ? this.crow() : s.kind === 'tornado' ? tornadoMesh('#dfe8ea') : this.proto[s.kind].clone(); s.spin = s.m.spin; s.lat0 ??= s.lat; this.scene.add(s.m); this.shots.push(s); }
  crow() { const a = WOW.actor('crow'); a.play('fly'); a.root.userData.actor = a; a.root.scale.setScalar(1.1); return a.root; }
  drop(k, kind, side = 0, back = 1.7) {
    const b = k.prog - back, lat = this.track.fit(b, k.lat + side), id = ++this.seq; this.lay(kind, b, lat, 0, k, id); this.ev('drop', id, kind, +b.toFixed(2), +lat.toFixed(2), 0, k.uid); if (this.traps.length > 110) this.traps[0].dead = true;
  }
  lay(kind, b, lat, _, owner, id) { if (!this.proto[kind]) return; const T = this.track, p = T.point(b, lat), m = this.proto[kind].clone(); m.position.set(p.x, p.y, p.z); m.rotation.y = Math.random() * 6; this.scene.add(m); this.traps.push({ id, m, kind, x: p.x, y: p.y, z: p.z, i: Math.floor((b + T.N) % T.N), lat, arm: this.time + .4, end: this.time + (TRAPS[kind].end ?? 90), owner }); }
  blast(x, y, z, r, by, color) {
    this.shock(x, y, z, r, color); this.ev('blast', +x.toFixed(1), +y.toFixed(1), +z.toFixed(1), r, color);
    for (const k of this.karts) if (k !== by && (k.x - x) ** 2 + (k.z - z) ** 2 < r * r && Math.abs(k.y - y) < 9) this.hit(k, by);
  }
  shock(x, y, z, r, color) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, .09, 8, 40), new THREE.MeshBasicMaterial({ color, transparent: true })); m.rotation.x = -Math.PI / 2; m.position.set(x, y + .6, z); this.scene.add(m); this.rings.push({ m, r, t: .45 });
    this.fx.burst({ x, y, z }, color, 40, 20); this.fx.burst({ x, y, z }, '#6b5a4c', 24, 12);
  }
  block(k, by) { if (m0(k)) return true; if (k.mirror > 0) { k.mirror = 0; k.inv = Math.max(k.inv, .8); this.puff(k, '#c890ff', 24); if (by && by !== k) this.hit(by, null, .8); return true; } if (k.shield > 0) { k.shield = 0; k.inv = .6; this.puff(k, '#8fc8ff', 20); return true; } if (k.guard > 0) { k.guard--; k.inv = 1; this.puff(k, '#ffcf5c', 20); this.tell(k, 'Tu talismán absorbe el golpe'); return true; } return false; }
  hit(k, by, dur = 1.1) {
    if (!this.auth || k.inv > 0 || k.stun > 0 || k.finished || this.block(k, by)) return false;
    if (k.mods.dodge && Math.random() < k.mods.dodge) { k.inv = .9; this.tell(k, '¡Esquivas el golpe!'); return false; }
    k.stun = k.stunMax = dur * (1 - k.mods.temple) * (1 + k.mods.frail) * (this.opt.mutator === 'fragil' && k.isPlayer ? 1.5 : 1); k.inv = k.stun + 1.5; k.drift = 0; k.boost = 0; k.pull = 0; this.puff(k, '#ffcf5c', 26); this.sound('hit', k); if (k.isPlayer) { this.shake = .8; this.hud.rumble?.(1, 350); }
    this.gesture(k, 'wound'); if (by?.mods.fury) this.doBoost(by, 1); if (by?.isPlayer && by.mods.pirate) { this.bounty += by.mods.pirate; Sound.fx('coin'); } if (by && by !== k && k.mods.thorns) this.hit(by, null);
    this.afterHit(k, by); return true;
  }
  moveShots(dt) {
    const T = this.track, N = T.N;
    for (const s of this.shots) {
      s.life -= dt; s.t += s.speed * dt / T.ds; const g = s.target ? s.target.total(N) - s.t : 99, near = s.target && g < 18; if (s.kind === 'orb') s.lat = lerp(s.lat, near ? s.target.lat : 0, 1 - Math.exp(-(near ? 7 : 1) * dt)); else if (near) s.lat = lerp(s.lat, s.target.lat, 1 - Math.exp(-9 * dt));
      const p = T.point(((s.t % N) + N) % N, s.lat), u = 1 - s.life / s.max, y = p.y + (s.arc ? 1.5 + 34 * u * (1 - u) : s.kind === 'raven' ? 2 + clamp(g * .35, 0, 7) : 1.5); s.m.position.set(p.x, y, p.z);
      if (s.kind === 'tornado') { s.lat = T.fit(s.t, s.lat0 + Math.sin(s.life * 2.4) * 5); s.m.position.y = p.y; s.spin(this.time); } else if (s.kind === 'glaive') s.m.rotation.set(0, s.life * 22, 0); else if (s.kind === 'orb') s.m.rotation.y += dt * 9; else if (s.arc) s.m.rotation.set(s.life * 9, p.a, 0); else s.m.rotation.set(0, p.a, s.kind === 'dagger' ? s.life * 16 : 0); s.m.userData.actor?.update(dt);
      this.fx.emit(p.x, y, p.z, 0, .5, 0, { orb: '#c79bff', dagger: '#d8e0ea', raven: '#5a3a78', barrel: '#ff9a30', fire: '#ff7a20', glaive: '#b8a0ff', tornado: '#c8d4d8' }[s.kind] || '#ffffff', s.kind === 'dagger' ? .4 : .8, .35);
      if (!this.auth) continue;
      if (s.arc) { if (s.life <= 0) { this.blast(p.x, p.y, p.z, 11, s.owner, '#ff8a30'); this.sound('boom'); } continue; }
      for (const k of this.karts) if (k !== s.owner && (!s.only || k === s.target) && (k.x - p.x) ** 2 + (k.z - p.z) ** 2 < (s.only ? 16 : 9) && Math.abs(k.y - p.y) < 6) this.impact(s, k);
      if (s.target?.finished || (s.target && !s.only && g < -8)) s.target = null; if (s.only && (!s.target || g < -6)) s.life = 0;
    }
    this.shots = this.shots.filter(s => { if (s.life <= 0) { this.scene.remove(s.m); if (this.auth) this.ev('unshoot', s.id); } return s.life > 0; });
    this.rings = this.rings.filter(r => { r.t -= dt; const u = 1 - r.t / .45; r.m.scale.setScalar(Math.max(.1, r.r * u)); r.m.material.opacity = 1 - u; if (r.t <= 0) this.scene.remove(r.m); return r.t > 0; });
    this.vines = this.vines.filter(v => { v.t -= dt; if (v.t <= 0) { this.scene.remove(v.m); return false; } const a = new THREE.Vector3(v.a.x, v.a.y + 1.5, v.a.z), b = new THREE.Vector3(v.b.x, v.b.y + 1.5, v.b.z), d = b.clone().sub(a); v.m.position.copy(a).addScaledVector(d, .5); v.m.scale.y = d.length(); v.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return true; });
  }
  // Choque: los karts rebotan según el peso y pierden muy poca velocidad. Ni suena, ni aturde, ni hace daño.
  bump(k, o, nx, nz) {
    if (k.bumpT > 0 || !this.owns(k)) return; const soft = 1 - Math.min(1, k.mods.bump); k.bumpT = .25; k.kx += nx * soft; k.kz += nz * soft; k.jolt = clamp((nx * Math.cos(k.h) - nz * Math.sin(k.h)) * .02, -.22, .22);
    k.v *= 1 - (clamp(.018 * Math.sqrt(o.wei / k.wei), .01, .026) + (o.mods.ram || 0)) * soft; if (k.isPlayer) { this.shake = Math.max(this.shake, .16); this.hud.rumble?.(.4, 110); }
  }
  sparks(a, b) { const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2 + 1.1, z = (a.z + b.z) / 2, r = () => Math.random() - .5; for (let i = 0; i < 16; i++) this.fx.emit(x + r(), y + r(), z + r(), r() * 20 + Math.sin(a.mv) * a.v * .5, 3 + Math.random() * 9, r() * 20 + Math.cos(a.mv) * a.v * .5, i % 3 ? '#ffd060' : '#fff6d8', .4 + Math.random() * .3, .35 + Math.random() * .2, -26); for (let i = 0; i < 5; i++) this.fx.emit(x + r(), y - .4, z + r(), r() * 5, 2, r() * 5, this.track.def.dust, 1.4, .5); }
  collide(dt) {
    const K = this.karts; for (const k of K) if (k.bumpT > 0) k.bumpT -= dt;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), R = 1.55 * (a.size + b.size); if (d > R || d < .01 || Math.abs(a.y - b.y) > 3) continue;
      if (a.ghost > 0 || b.ghost > 0) continue; this.crash(a, b); this.crash(b, a); const o = R - d, w = b.wei / (a.wei + b.wei), nx = dx / d, nz = dz / d; if (this.owns(a)) { a.x -= nx * o * w; a.z -= nz * o * w; } if (this.owns(b)) { b.x += nx * o * (1 - w); b.z += nz * o * (1 - w); }
      if (a.bumpT <= 0 || b.bumpT <= 0) { if (!a.contact || this.time - a.contact > .5) this.sparks(a, b); a.contact = this.time; const rel = (Math.sin(a.mv) * a.v - Math.sin(b.mv) * b.v) * nx + (Math.cos(a.mv) * a.v - Math.cos(b.mv) * b.v) * nz, J = 2 * clamp(6 + rel * .5, 6, 15), q = clamp(w, .3, .7); this.bump(a, b, -nx * J * q, -nz * J * q); this.bump(b, a, nx * J * (1 - q), nz * J * (1 - q)); if (!this.owns(a)) a.bumpT = .25; if (!this.owns(b)) b.bumpT = .25; }
    }
  }

  // ---------- Imagen ----------
  effects(k, off, dt) {
    const s = Math.sin(k.h), c = Math.cos(k.h), r = () => Math.random() - .5, near = Math.abs(k.x - this.player.x) + Math.abs(k.z - this.player.z) < 140; if (!near || k.air) return;
    if (k.drift) { const col = ['#fff6e0', '#5ff2d6', '#ffb52e', '#ff5fb0'][k.tier]; for (const q of [1.2, -1.2]) this.fx.emit(k.x - s * 1.6 + c * q, k.y + .3, k.z - c * 1.6 - s * q, r() * 6, 2 + Math.random() * 4, r() * 6, col, k.tier ? .55 : .35, .3, -9); }
    if (k.boost > 0 || k.pull > 0 || k.rage > 0 || k.rocket > 0) for (let n = 0; n < 2; n++) this.fx.emit(k.x - s * 2.4 + r(), k.y + 1.2, k.z - c * 2.4 + r(), -s * 9 + r() * 3, r() * 2 + 1, -c * 9 + r() * 3, pick(flameOf(k.model.look)), .95, .3);
    if (k.v > 10 && k.sheep <= 0) trailFx(this.fx, k.model.look, k, s, c);
    // Estelas de viento al ir a rebufo.
    if (k.drafting && k.draft > .15 && Math.random() < k.draft * .9) { const q = Math.random() < .5 ? 1.9 : -1.9; this.fx.emit(k.x + s * 3 + c * q, k.y + .8 + Math.random() * 2.4, k.z + c * 3 - s * q, -s * 26, 0, -c * 26, '#dff4ff', .28 + k.draft * .22, .32); }
    if (off && k.v > 12 && Math.random() < .6) this.fx.emit(k.x - s * 1.8 + r() * 2, k.y + .4, k.z - c * 1.8 + r() * 2, r() * 3, 2, r() * 3, this.track.def.shoulder, 1.1, .5);
    if (k.sleep > 0 && Math.random() < .2) this.fx.emit(k.x, k.y + 4.5, k.z, r() * 2, 2, r() * 2, '#c9b8ff', .7, .8);
  }
  place(dt) {
    for (const k of this.karts) {
      const M = k.model, e = 1 - Math.exp(-10 * dt || -99); k.yaw = lerp(k.yaw, k.drift * .42, e); k.pitch = lerp(k.pitch, k.air ? clamp(k.vy * .02, -.25, .3) : Math.atan(k.slope || 0), e); if (k.spinT > 0) k.spinT -= dt;
      const spin = k.stun > 0 ? (1 - k.stun / k.stunMax) * 12.566 : k.spinT > 0 ? (0.5 - k.spinT) * 12.57 : 0;
      M.root.position.set(k.x, k.y, k.z); M.root.rotation.set(0, k.h + k.yaw + spin, 0); M.tilt.rotation.set(-k.pitch, 0, -k.steerS * .07 * clamp(k.v / 30, 0, 1) - k.drift * .06 + k.jolt); k.jolt *= Math.exp(-6 * dt); this.aura(k, M, dt);
      M.body.position.y = Math.sin(this.time * 24 + k.seed) * .025; if ((k.x - this.player.x) ** 2 + (k.z - this.player.z) ** 2 < 32000) M.run(dt, k.v, k.steerS, k.air); M.seat.rotation.set(k.boost > 0 ? -.12 : 0, k.steerS * .25, k.steerS * .16);
      if ((k.sheep > 0) !== !!M.sheep) { if (k.sheep > 0) { const a = M.sheep = WOW.actor('sheep'); a.root.scale.setScalar(3); a.play('run'); M.root.add(a.root); M.tilt.visible = false; } else { M.root.remove(M.sheep.root); M.sheep.mesh.skeleton.dispose(); M.sheep = null; M.tilt.visible = true; this.fx.burst(k, '#d8b8ff', 30, 10); } } M.sheep?.update(dt);
      const tint = k.rage > 0 ? ['#ff7040', '#c02808'] : k.holy > 0 ? ['#fff0a0', '#b08a20'] : k.mirror > 0 ? ['#d8a0ff', '#7030c0'] : k.shield > 0 ? ['#8fc8ff', '#2f6ab0'] : null; k.shieldMesh.visible = !!tint; if (tint) { k.shieldMesh.material.color.set(tint[0]); k.shieldMesh.material.emissive.set(tint[1]); } if ((k.ghost > 0) !== !!k.isGhost) { k.isGhost = k.ghost > 0; M.tilt.traverse(o => { if (o.isMesh) { o.userData.m ||= o.material; o.material = k.isGhost ? GHOST : o.userData.m; } }); } k.shieldMesh.rotation.y += dt; M.root.visible = !(k.inv > 0 && k.stun <= 0 && Math.floor(k.inv * 12) % 2);
    }
  }
  camera(dt) {
    if (this.state === 'wait') this.camReady = false;
    const k = this.player; let a = k.finished ? k.h + 2.5 + this.time * .15 : k.stun > 0 ? this.camA : k.mv; this.camA += wrapA(a - this.camA) * (1 - Math.exp(-(k.finished ? 2 : 6.5) * dt));
    a = this.camA + (this.input.back && !k.finished ? Math.PI : 0); const D = 10.2 + (k.boost > 0 ? 1.2 : 0);
    this.camY = this.camReady ? lerp(this.camY, k.y, 1 - Math.exp(-9 * dt)) : k.y; this.camD = this.camReady ? lerp(this.camD, D, 1 - Math.exp(-5 * dt)) : D; this.camReady = true;
    this.cam.position.set(k.x - Math.sin(a) * this.camD, this.camY + 5.6, k.z - Math.cos(a) * this.camD);
    if (this.shake > 0) { this.shake -= dt * 1.8; this.cam.position.x += (Math.random() - .5) * this.shake; this.cam.position.y += (Math.random() - .5) * this.shake; }
    this.cam.lookAt(k.x + Math.sin(a) * 7, this.camY + 2.4, k.z + Math.cos(a) * 7);
    this.cam.fov = lerp(this.cam.fov, 66 + clamp(k.v / 50, 0, 1) * 6 + (k.boost > 0 ? 11 : 0), 1 - Math.exp(-5 * dt)); this.cam.aspect = innerWidth / innerHeight; this.cam.updateProjectionMatrix();
    // Un rival pegado a la cámara taparía toda la vista.
    for (const o of this.karts) if (o !== k && (o.x - this.cam.position.x) ** 2 + (o.z - this.cam.position.z) ** 2 < 30) o.model.root.visible = false;
    this.track.follow(new THREE.Vector3(k.x, k.y, k.z));
  }
  render() { this.renderer.render(this.scene, this.cam); }
  dispose() {
    this.state = 'done'; Sound.engine(0, 0, false);
    this.scene.traverse(o => {
      if (o.isInstancedMesh) o.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose(); if (o.isSprite) { if (o.userData.own) { o.material.map.dispose(); o.material.dispose(); } return; } if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      for (const m of [o.material].flat()) if (m && m !== GHOST && !m.userData.shared) { if (m.map?.isCanvasTexture) m.map.dispose(); m.dispose(); }
    }); this.track.sun.shadow.map?.dispose();
  }
}
