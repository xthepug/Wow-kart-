// Gachapón de la Feria de la Luna Negra y vestuario. Las fichas ('vales') se ganan corriendo; no hay forma de pagar con dinero.
const PULL = { one: 5, ten: 45, rates: [.5, .32, .14, .04], epic: 10, leg: 40, gift: 50 };
const Vales = { n: () => store.get('vales', PULL.gift), add(x) { store.set('vales', this.n() + x); return x; }, race(rank) { return this.add(5 + ([5, 3, 2][rank - 1] || 0)); } };
// Una tirada: nunca sale algo repetido. Si una rareza está completa, toca la siguiente que tenga premios.
function drawCos(rnd = Math.random) {
  const s = store.get('gacha', { e: 0, l: 0 }), left = q => COSMETICS.filter(c => c.q === q && !Cos.owned(c.id)); let u = rnd(), q = 0;
  if (s.l + 1 >= PULL.leg) q = 3; else if (s.e + 1 >= PULL.epic) q = u < PULL.rates[3] / (PULL.rates[2] + PULL.rates[3]) ? 3 : 2; else for (q = 0; q < 3 && (u -= PULL.rates[q]) >= 0; q++); 
  const at = [q, ...[0, 1, 2, 3].filter(x => x > q), ...[2, 1, 0].filter(x => x < q)].find(x => left(x).length); if (at === undefined) return null;
  const L = left(at), c = L[Math.floor(rnd() * L.length)]; store.set('gacha', { e: c.q >= 2 ? 0 : s.e + 1, l: c.q === 3 ? 0 : s.l + 1 }); Cos.add(c.id); return c;
}
const COSHOT = {};
function cosThumb(c) {
  if (c.k === 'c') return `<img src="${COSHOT[c.id] ||= markCanvas(c.id).toDataURL()}" alt="">`; if (c.k === 'b') return `<img class="flag" src="${COSHOT[c.id] ||= bannerCanvas(c).toDataURL()}" alt="">`;
  if (c.k === 'a' || c.k === 'm') return COSHOT[c.id] || c.k === 'a' ? `<img src="${COSHOT[c.id] || FACES[c.r] || ''}" alt="" class="${COSHOT[c.id] ? '' : 'wait'}">` : '<i class="sw wait"></i>';
  const F = c.f && FINISH[c.f], bg = F ? F.anim === 1 ? 'conic-gradient(#f44,#fb3,#fe4,#5e5,#4af,#a5f,#f44)' : `radial-gradient(circle at 34% 28%, ${F.c[2]} 0 8%, ${F.c[1]} 45%, ${F.c[0]} 100%)` : `linear-gradient(${c.k === 'e' ? 100 : 20}deg, ${c.c.concat(c.c.length < 2 ? c.c : []).join(',')})`;
  return `<i class="sw ${c.k}" style="background:${bg}${F?.glow ? `;box-shadow:0 0 16px ${F.glow}, inset 0 0 14px ${F.glow}` : ''}"></i>`;
}
const cosSub = c => c.k === 'a' ? racer(c.r).name : COSKIND[c.k][0];
const cosCard = (c, attr, cls = '') => `<button ${attr} class="card q${c.q} cos ${cls}" title="${c.name}">${cosThumb(c)}<strong>${c.name}</strong><em>${cosSub(c)}</em></button>`;
// Cómo se ve un cosmético: puesto sobre tu equipamiento, o sobre su dueño si es un atuendo.
function cosPreview(id) { const c = cosDef(id); if (c.k === 'a') return setupFor(c.r, { ...(S.setup.racer === c.r ? S.setup : { veh: racer(c.r).veh }), look: { ...Cos.look(c.r), a: id } }); return setupFor(S.setup.racer, { ...S.setup, look: { ...Cos.look(S.setup.racer), [c.k]: id } }); }
// Trae los modelos de atuendos y mascotas que hagan falta y hace sus miniaturas.
async function fetchCos(list) { for (const p of new Set(list.flatMap(c => c.k === 'a' ? ['a_' + c.r] : c.k === 'm' ? ['mascotas'] : []))) { try { await WOW.load(p); if (S.race || S.ticket) return; show.shots(); if (['vestidor', 'gacha'].includes(S.screen)) paintShots(); } catch (e) { console.error(e); } } }
function paintShots() { ui.querySelectorAll('[data-cos]').forEach(b => { const c = cosDef(b.dataset.cos); if (COSHOT[c.id] && b.querySelector('.wait')) b.querySelector('.wait').outerHTML = cosThumb(c); }); }

const Gacha = (() => {
  let sc, cam, fx, balls, crank, lever, eye, globe, gob, floats, run = null, t = 0, glow, caps = [];
  const RC = RARE.map(r => r[1]), R = 1.5, GY = 3.75, lam = (color, o) => new THREE.MeshLambertMaterial({ color, ...o }), put = (g, m, x, y, z, to = sc) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  const COLS = ['#ff5a70', '#5aa0ff', '#ffc040', '#5ad070', '#b070ff', '#ff90c8'], gold = new THREE.MeshLambertMaterial({ color: '#e0a83a', emissive: '#3a2404' }), iron = lam('#2a1a10'); let dyes;
  // Junta varias piezas [geometría, x, y, z] en una sola, para pintar cada cofre con pocas llamadas.
  const join = parts => { const L = parts.map(([g, x, y, z]) => g.translate(x, y, z).toNonIndexed()), o = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) { const v = new Float32Array(L.reduce((a, g) => a + g.attributes[k].array.length, 0)); let i = 0; for (const g of L) { v.set(g.attributes[k].array, i); i += g.attributes[k].array.length; } o.setAttribute(k, new THREE.BufferAttribute(v, n)); } return o; };
  // Cofre centrado en su origen: 1,7 de ancho, 1,15 de fondo y 1,22 de alto. La tapa es media caña y su origen es la bisagra de atrás.
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), arch = (r, w) => new THREE.CylinderGeometry(r, r, w, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), D = .575, TOP = .04;
  const BODY = join([[box(1.7, .69, 1.15), 0, TOP - .345, 0]]), LID = join([[arch(D, 1.7), 0, 0, D]]), INSIDE = new THREE.PlaneGeometry(1.5, .95).rotateX(-Math.PI / 2);
  const TRIM = join([...[-.68, 0, .68].map(x => [box(.17, .72, 1.23), x, TOP - .345, 0]), [box(1.76, .09, .06), 0, TOP - .05, D], [box(1.76, .09, .06), 0, TOP - .05, -D]]), TRIM_LID = join([...[-.68, 0, .68].map(x => [arch(D + .04, .17), x, 0, D]), [box(1.76, .09, .06), 0, .045, D * 2], [box(.36, .36, .1), 0, -.04, D * 2 + .06]]), HOLE = join([[box(.09, .16, .04), 0, -.05, D * 2 + .11]]);
  const chest = (r, m, light, shadow = true) => { const g = new THREE.Group(), up = new THREE.Group(), add = (to, geo, mat) => { const o = new THREE.Mesh(geo, mat); o.castShadow = shadow; to.add(o); return o; }; add(g, BODY, m); add(g, TRIM, gold); add(up, LID, m); add(up, TRIM_LID, gold); add(up, HOLE, iron); up.position.set(0, TOP, -D); g.add(up); if (light) { const i = add(g, INSIDE, new THREE.MeshBasicMaterial({ color: light })); i.position.y = TOP + .02; i.castShadow = false; } g.scale.setScalar(r); return Object.assign(g, { up }); };
  function build() {
    sc = new THREE.Scene(); cam = new THREE.PerspectiveCamera(34, 1, .1, 400); fx = new Particles(sc, 900); sc.fog = new THREE.Fog('#1c0c30', 24, 70);
    sc.background = canvasTexture(512, 512, g => { const s = g.createLinearGradient(0, 0, 0, 512); s.addColorStop(0, '#0a0618'); s.addColorStop(.55, '#2c1250'); s.addColorStop(1, '#5a2468'); g.fillStyle = s; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,${200 + hash(i) * 55 | 0},230,${.2 + hash(i + 9) * .8})`; g.fillRect(hash(i * 3) * 512, hash(i * 7) * 330, 1.4, 1.4); } g.fillStyle = '#f0e6ff'; g.beginPath(); g.arc(392, 92, 25, 0, 7); g.fill(); g.fillStyle = '#1a0c34'; g.beginPath(); g.arc(382, 86, 23, 0, 7); g.fill(); });
    sc.add(new THREE.HemisphereLight('#c8a8ff', '#4a2a3a', 1.5)); const L = new THREE.DirectionalLight('#ffe0b0', 2.8); L.position.set(5, 10, 9); L.castShadow = true; L.shadow.mapSize.set(1024, 1024); Object.assign(L.shadow.camera, { left: -10, right: 10, top: 10, bottom: -4 }); L.shadow.bias = -.001; L.shadow.normalBias = .04; sc.add(L); const rim = new THREE.DirectionalLight('#8a50ff', 2.4); rim.position.set(-6, 5, -7); sc.add(rim);
    glow = new THREE.PointLight('#ffc060', 30, 16); glow.position.set(0, 3, 5); sc.add(glow);
    const wood = WOW.tile('pedestal'); const planks = canvasTexture(256, 256, g => { for (let i = 0; i < 4; i++) { const v = 205 + hash(i + 2) * 45 | 0; g.fillStyle = `rgb(${v},${v * .93 | 0},${v * .84 | 0})`; g.fillRect(0, i * 64, 256, 64); for (let j = 0; j < 16; j++) { g.fillStyle = `rgba(50,25,10,${.06 + hash(i * 31 + j) * .16})`; g.fillRect(hash(i * 17 + j * 3) * 200 - 40, i * 64 + hash(i * 5 + j * 7) * 60, 60 + hash(j + i) * 160, 2); } g.fillStyle = '#3a2010'; g.fillRect(0, i * 64, 256, 5); } }); dyes = COLS.map(c => lam(c, { map: planks, side: THREE.DoubleSide })); put(new THREE.CylinderGeometry(9.5, 10, 1, 40), [lam('#3a2450'), new THREE.MeshLambertMaterial({ map: wood, color: '#c8a8e0' }), lam('#222')], 0, -.5, 1);
    const prop = (id, h, x, y, z, ry = 0) => { const m = WOW.mesh(id), b = WOW.info(id).box; m.scale.setScalar(h / (b[1][1] - b[0][1])); m.position.set(x, y, z); m.rotation.y = ry; sc.add(m); return m; };
    prop('f_entrada', 9.5, 0, 0, -4.2); prop('f_carro', 2.4, -6.2, 0, -.6, .9); prop('f_carro2', 2.4, 6.4, 0, -1.4, -.9); prop('f_poste', 8.5, -7.6, 0, -4, .5); prop('f_poste', 8.5, 7.8, 0, -4, -.5); prop('f_maq3', 2.6, -3.7, 0, -1.3, .7);
    for (const [x, y, z, ry] of [[-7.4, 6.6, -3.6, .1], [.6, 7.2, -3.6, -.1]]) { const m = WOW.mesh('f_banda'); m.scale.setScalar(.8); m.position.set(x, y, z); m.rotation.y = ry; sc.add(m); }
    floats = [['f_murloc', 1.7, -4.6, 4.4, -1.5], ['f_lobo', 1.8, 4.5, 5, -2], ['f_caballo', 2, -7, 6, -3], ['f_zep', 2.4, 6.6, 7.4, -5]].map(([id, h, x, y, z], n) => { const b = WOW.info(id).box, g = new THREE.Group(), m = prop(id, h, 0, 0, 0); m.position.y = -(b[0][1] + b[1][1]) / 2 * m.scale.x; g.add(m); g.position.set(x, y, z); sc.add(g); return { g, y, n, x }; });
    gob = WOW.actor('gob2'); gob.root.scale.setScalar(1.55); gob.root.position.set(3.1, 0, 1.4); gob.root.rotation.y = -.35; gob.play('stand'); sc.add(gob.root);
    // La máquina: peana, urna de cristal con cofrecitos, manivela, boca y tejadillo con el ojo de la Feria.
    const M = new THREE.Group(); sc.add(M); const pur = lam('#4c2478'), dark = lam('#120a18');
    put(new THREE.CylinderGeometry(1.75, 2, .35, 8), gold, 0, .17, 0, M); put(new THREE.CylinderGeometry(1.5, 1.7, 2, 8), pur, 0, 1.3, 0, M); put(new THREE.CylinderGeometry(1.62, 1.55, .25, 8), gold, 0, 2.38, 0, M);
    for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4, o = put(new THREE.BoxGeometry(.13, 2, .13), gold, Math.sin(a) * 1.58, 1.3, Math.cos(a) * 1.58, M); o.rotation.y = a; }
    put(new THREE.BoxGeometry(1.25, .95, .5), gold, 0, .78, 1.42, M); put(new THREE.BoxGeometry(1.02, .74, .52), dark, 0, .78, 1.45, M);
    crank = new THREE.Group(); crank.position.set(0, 1.78, 1.55); put(new THREE.CylinderGeometry(.36, .36, .16, 20), gold, 0, 0, 0, crank).rotation.x = Math.PI / 2; lever = put(new THREE.BoxGeometry(.95, .17, .14), lam('#c03048'), 0, 0, .13, crank); for (const s of [1, -1]) put(new THREE.SphereGeometry(.14, 12, 8), gold, s * .48, 0, .15, crank); M.add(crank);
    globe = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 22), new THREE.MeshPhongMaterial({ color: '#d8c8ff', transparent: true, opacity: .2, shininess: 140, specular: '#ffffff', depthWrite: false })); globe.position.y = GY; globe.renderOrder = 3; M.add(globe);
    for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(new THREE.TorusGeometry(R + .03, .045, 6, 40, Math.PI), gold); h.position.y = GY; h.rotation.set(0, i * Math.PI / 4 + Math.PI / 8, Math.PI / 2); h.rotation.order = 'YXZ'; M.add(h); }
    put(new THREE.CylinderGeometry(1.15, 1.3, .22, 8), gold, 0, GY + R - .28, 0, M); put(new THREE.ConeGeometry(1.5, 1, 8), pur, 0, GY + R + .3, 0, M);
    eye = put(new THREE.SphereGeometry(.42, 24, 16), new THREE.MeshBasicMaterial({ map: canvasTexture(256, 128, g => { g.fillStyle = '#ff9a1c'; g.fillRect(0, 0, 256, 128); for (let i = 0; i < 70; i++) { g.strokeStyle = i % 2 ? '#ffd040' : '#d04a08'; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(i) * 60, 64 + Math.sin(i) * 60); g.stroke(); } g.fillStyle = '#120400'; g.beginPath(); g.ellipse(64, 64, 9, 38, 0, 0, 7); g.fill(); }) }), 0, GY + R + 1, 0, M); const eh = halo('#ff9a30', 2.6); eh.position.copy(eye.position); M.add(eh);
    balls = Array.from({ length: 30 }, (_, i) => { const g = chest(.29, dyes[i % 6], null, false), a = i * 2.4, k = Math.sqrt(hash(i + 3)) * .9; g.userData = { p: new THREE.Vector3(Math.cos(a) * k, -.9 + i * .05, Math.sin(a) * k), v: new THREE.Vector3(), w: new THREE.Vector3(hash(i) - .5, hash(i + 1) - .5, hash(i + 2) - .5) }; g.rotation.set(i, i * 2, i * 3); M.add(g); return g; }); for (let i = 0; i < 120; i++) shake(1 / 60);
  }
  // Cofrecitos sueltos dentro de la urna: gravedad, choque entre ellos y contra el cristal.
  function shake(dt, stir = 0) {
    for (const g of balls) { const { p, v } = g.userData; v.y -= 9 * dt; if (stir) v.add(new THREE.Vector3((Math.random() - .5) * 60 * dt * stir, Math.random() * 52 * dt * stir, (Math.random() - .5) * 60 * dt * stir)); v.multiplyScalar(1 - 1.6 * dt); p.addScaledVector(v, dt); }
    const d = new THREE.Vector3(); for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) { const a = balls[i].userData, b = balls[j].userData, l = d.subVectors(b.p, a.p).length(); if (l < .58 && l > 0) { d.multiplyScalar((.58 - l) / 2 / l); a.p.sub(d); b.p.add(d); d.multiplyScalar(6); a.v.sub(d); b.v.add(d); } }
    for (const g of balls) { const { p, v, w } = g.userData, l = p.length(), m = R - .37; if (l > m) { const n = p.clone().divideScalar(l), k = v.dot(n); p.copy(n).multiplyScalar(m); if (k > 0) v.addScaledVector(n, -1.4 * k); } g.position.set(p.x, GY + p.y, p.z); const s = v.length() * dt; if (s > .004) { g.rotation.x += w.x * s * 6; g.rotation.z += w.z * s * 6; } }
  }
  const spot = (i, n) => n === 1 ? [0, .55, 5] : [((i % 5) - 2) * 1.35, .4, i < 5 ? 4 : 5.5];
  return {
    ready: () => WOW.load('feria').then(() => { if (!sc) build(); }), get busy() { return !!run; }, skip() { if (run) run.t = Math.max(run.t, run.end - .05); },
    // Anima la tirada y termina cuando los cofres se han abierto.
    play(items) {
      const n = items.length, best = Math.max(...items.map(c => c.q)); for (const c of caps) sc.remove(c.g, c.h, c.beam); caps = items.map((c, i) => { const size = n === 1 ? .85 : .6, g = chest(size, dyes[(i * 5 + c.q) % 6], RC[c.q]), h = halo(RC[c.q], n === 1 ? 5 : 3.4), beam = new THREE.Mesh(new THREE.CylinderGeometry(.9, .28, 7, 16, 1, true), new THREE.MeshBasicMaterial({ color: RC[c.q], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false })); g.visible = h.visible = beam.visible = false; sc.add(g, h, beam); return { g, h, beam, c, i, size, yaw: n === 1 ? -.4 : (2 - i % 5) * .12, to: spot(i, n), born: 1.5 + i * .17, snd: 0 }; });
      const land = 1.5 + (n - 1) * .17 + .8, open = land + (best === 3 ? 1.9 : best === 2 ? 1.3 : .7); Sound.fx('start'); gob.gesture('cast'); return new Promise(ok => { run = { t: 0, land, open, end: open + 1.1, best, ok, tick: 0, n }; });
    },
    render(dt) {
      if (!sc) { renderer.setClearColor('#120a1c', 1); renderer.clear(); return; } t += dt; let close = 0;
      if (run) {
        const r = run, was = r.t; r.t += dt; const T = r.t; close = smooth(1.5, r.land, T); if (T < 1.6) { crank.rotation.z = -smooth(0, 1.5, T) * Math.PI * 4; if ((r.tick -= dt) < 0) { r.tick = .19; Sound.fx('metal' + (1 + Math.floor(Math.random() * 3))); } }
        for (const c of caps) { const u = (T - c.born) / .8; if (u < 0) continue; c.g.visible = true; const k = clamp(u, 0, 1), [x, y, z] = c.to, hop = Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * 1.7, wob = T > r.land && T < r.open ? Math.sin(T * 34 + c.i * 2) * .16 * smooth(r.land, r.open, T) * (1 + c.c.q * .3) : 0; if (!c.snd) { c.snd = 1; Sound.fx('box'); } if (c.snd === 1 && u > 1) { c.snd = 2; Sound.fx('coin'); }
          const o = clamp((T - r.open - c.i * .03) / .5, 0, 1); c.g.position.set(lerp(0, x, k), lerp(.8, y, k) + hop + Math.abs(wob) * .5, lerp(1.6, z, k)); c.g.rotation.set((1 - k) * 12, c.yaw, wob); c.g.scale.setScalar(c.size * lerp(.5, 1, k)); c.g.up.rotation.x = -1.9 * (1 - (1 - o) ** 3) - Math.sin(o * Math.PI) * .25; const tw = smooth(r.land - .3, r.land + .3, T); c.h.visible = tw > 0; c.h.position.set(x, y + .1, z); c.h.material.opacity = tw * (.35 + .3 * Math.sin(T * 9 + c.i)) + o * .5; c.beam.visible = o > 0; c.beam.position.set(x, y + 3.4, z); c.beam.material.opacity = Math.sin(Math.min(1, o * 1.2) * Math.PI * .5) * (.25 + c.c.q * .14) * clamp((r.end + .4 - T) * 2, 0, 1); }
        if (was < r.land && T >= r.land && r.best > 1) Sound.fx(r.best === 3 ? 'gong' : 'bell');
        if (was < r.open && T >= r.open) { Sound.fx(['get', 'relic', 'boost', 'levelup'][r.best]); gob.gesture('cheer'); for (const c of caps) fx.burst({ x: c.to[0], y: c.to[1] - .8, z: c.to[2] }, RC[c.c.q], 16 + c.c.q * 22, 7 + c.c.q * 3); }
        glow.color.set(T > r.land - .2 ? RC[r.best] : '#ffc060'); glow.intensity = T > r.open ? 130 : 30 + close * 30; if (T >= r.end) { run = null; r.ok(); }
      } else { glow.intensity = 30; glow.color.set('#ffc060'); }
      shake(Math.min(dt, .03), run && run.t < 1.6 ? 1 : 0); gob.update(dt); fx.update(dt); eye.rotation.y = Math.sin(t * .7) * .5; for (const f of floats) { f.g.position.y = f.y + Math.sin(t * .8 + f.n) * .3; f.g.rotation.y = Math.sin(t * .4 + f.n * 2) * .6; if (f.n === 3) { f.g.position.x = Math.sin(t * .16) * 9; f.g.rotation.y = Math.cos(t * .16) > 0 ? Math.PI / 2 : -Math.PI / 2; } }
      const wide = innerWidth > 860, a = innerWidth / innerHeight, back = Math.max(1, 1.35 / a); cam.aspect = a; cam.position.set(Math.sin(t * .3) * .5 * (1 - close), lerp(4, 4.2, close), lerp(15.5, 13, close) * back); cam.lookAt(0, lerp(3.1, 1.9, close), lerp(0, 3.6, close)); cam.setViewOffset(innerWidth, innerHeight, wide && !run ? -innerWidth * .19 : 0, 0, innerWidth, innerHeight); cam.updateProjectionMatrix(); renderer.render(sc, cam);
    },
  };
})();

const GACHA_SCREENS = {
  gacha: () => {
    const n = Vales.n(), own = COSMETICS.filter(c => Cos.owned(c.id)).length, all = COSMETICS.length, s = store.get('gacha', { e: 0, l: 0 }), P = S.pulls;
    if (Gacha.busy) return '<button data-go="gachaSkip" class="alt skip">Saltar</button>';
    if (P) { const c = cosDef(S.see) || P[0]; return `<section class="panel gachares"><h2>${P.length > 1 ? 'Tus premios' : '¡Premio!'}</h2><div class="cards n${P.length}">${P.map((x, i) => cosCard(x, `data-cos="${x.id}" style="--i:${i}"`, (x === c ? 'sel ' : '') + (S.flip ? 'flip' : ''))).join('')}</div><div class="look"><div><h3 class="t${c.q}">${c.name}</h3><p>${RARE[c.q][0]}. ${COSKIND[c.k][0]}${c.k === 'a' ? ' para ' + racer(c.r).name : ''}.</p></div></div>
      <div class="row"><button data-wear="${c.id}">${Cos.on(c.id) ? 'Puesto' : 'Ponérmelo'}</button><button data-go="gachaBack" data-back class="alt">Volver a la máquina</button></div></section>`; }
    return `<section class="panel gachapon"><h2>Gachapón de la Luna Negra</h2><p class="gold">${img('vale')}${n} ${n === 1 ? 'vale' : 'vales'}</p><p>Mete unos vales, gira la manivela y abre el cofre que caiga. Todo es aspecto: nada te hace correr más.</p>
      <nav><button data-go="pull1" ${n < PULL.one || own === all ? 'disabled' : ''}>Una tirada, ${PULL.one} vales</button><button data-go="pull10" ${n < PULL.ten || own === all ? 'disabled' : ''}>Diez tiradas, ${PULL.ten} vales</button></nav>
      <ul class="odds">${RARE.map(([t], q) => { const L = COSMETICS.filter(c => c.q === q); return `<li class="t${q}"><b>${t}</b><span>${(PULL.rates[q] * 100).toFixed(0)} %</span><em>${L.filter(c => Cos.owned(c.id)).length} de ${L.length}</em></li>`; }).join('')}</ul>
      <p class="job">Épico o mejor asegurado en ${PULL.epic - s.e} ${PULL.epic - s.e === 1 ? 'tirada' : 'tiradas'}; legendario, en ${PULL.leg - s.l}. Nunca sale repetido. ${own === all ? 'Has vaciado la máquina: lo tienes todo.' : `Tienes ${own} de ${all}.`}</p><p class="job">Cada carrera terminada da 5 vales, y hasta 5 más si subes al podio.</p>
      <div class="row"><button data-go="title" data-back class="alt">Volver</button><button data-go="vestidor" class="alt">Vestuario</button></div></section>`;
  },
  vestidor: () => {
    const k = S.wk ||= 'p', r = S.setup.racer, L = COSMETICS.filter(c => c.k === k).sort((a, b) => (b.r === r) - (a.r === r) || Cos.has(b.id) - Cos.has(a.id) || a.q - b.q), c = L.find(x => x.id === S.see) || L.find(x => Cos.on(x.id)) || L[0], has = Cos.has(c.id), n = L.filter(x => Cos.owned(x.id)).length;
    return `<section class="panel vestidor"><h2>Vestuario</h2><div class="seg">${Object.entries(COSKIND).map(([x, [t]]) => `<button data-wk="${x}" class="${x === k ? 'sel' : ''}">${t}</button>`).join('')}</div><p class="job">${COSKIND[k][1]}. ${n} de ${L.length} conseguidos.</p>
      <div class="cards grid">${L.map(x => cosCard(x, `data-cos="${x.id}"`, `${x === c ? 'sel' : ''} ${Cos.has(x.id) ? '' : 'locked'} ${Cos.on(x.id) && Cos.has(x.id) ? 'on' : ''}`)).join('')}</div>
      <div class="look"><div><h3 class="t${c.q}">${c.name}</h3><p>${RARE[c.q][0]}${c.k === 'a' ? `. Para ${racer(c.r).name}` : ''}. ${has ? '' : '<span class="mut">Sale en el gachapón.</span>'}</p></div></div>
      <div class="row"><button data-go="vestBack" data-back class="alt">Volver</button><button data-go="gacha" class="alt">Gachapón</button><button data-wear="${c.id}" ${has ? '' : 'disabled'}>${Cos.on(c.id) ? 'Quitar' : 'Ponérmelo'}</button></div></section>`;
  },
};
// Aplica lo que llevas puesto a tu equipamiento actual y, en una sala, avisa a los demás.
function redress() { S.setup = Cos.dress(S.setup); if (S.draft) S.draft = Cos.dress(S.draft); if (Net.role && Net.room) Net.mine({ setup: S.setup }); }
async function pull(n) {
  const cost = n === 1 ? PULL.one : PULL.ten; if (Gacha.busy || S.pulling || Vales.n() < cost) return; S.pulling = true; const got = []; for (let i = 0; i < n; i++) { const c = drawCos(); if (c) got.push(c); } if (!got.length) { S.pulling = false; return; }
  Vales.add(-(got.length < n ? Math.min(cost, got.length * PULL.one) : cost)); S.pulls = null; const packs = fetchCos(got), show10 = Gacha.play(got); S.pulling = false; go('gacha'); await show10; if (S.screen !== 'gacha') return; await Promise.race([packs, new Promise(r => setTimeout(r, 2500))]); if (S.screen !== 'gacha') return;
  S.pulls = got; S.flip = true; S.see = got.reduce((a, b) => b.q > a.q ? b : a).id; go('gacha', '[data-wear]'); got.forEach((c, i) => setTimeout(() => { if (S.screen === 'gacha' && S.pulls === got) Sound.fx(['tier', 'get', 'relic', 'levelup'][c.q]); }, 180 + i * 170)); setTimeout(() => { S.flip = false; }, 600 + got.length * 170);
}
const GACHA_ACT = {
  gacha() { S.pulls = null; S.see = null; Gacha.ready().then(() => { if (S.screen === 'gacha') redraw('gacha'); }).catch(() => go('fail')); go('gacha'); }, gachaBack() { S.pulls = null; go('gacha'); }, gachaSkip() { Gacha.skip(); }, pull1() { pull(1); }, pull10() { pull(10); },
  vestidor() { if (S.screen !== 'gacha') S.vfrom = S.screen; S.see = null; S.pulls = null; go('vestidor'); atSel(); fetchCos(COSMETICS.filter(c => c.k === S.wk)); }, vestBack() { S.see = null; const f = S.vfrom; S.vfrom = null; go(f === 'garaje' && S.draft ? 'garaje' : f === 'sala' && Net.room ? 'sala' : 'title'); },
};
const atSel = () => ui.querySelector('.cards .sel')?.scrollIntoView({ block: 'nearest' });
function gachaClick(d) {
  if (d.wk) { S.wk = d.wk; S.see = null; go('vestidor', `[data-wk=${d.wk}]`); atSel(); fetchCos(COSMETICS.filter(c => c.k === d.wk)); return true; }
  if (d.cos) { S.see = d.cos; S.flip = false; const y = ui.querySelector('.cards')?.scrollTop; redraw(S.screen); const e = ui.querySelector('.cards'); if (e) e.scrollTop = y; return true; }
  if (d.wear) { Cos.wear(d.wear, cosDef(d.wear).k); redress(); S.see = d.wear; Sound.fx('get'); const y = ui.querySelector('.cards')?.scrollTop; redraw(S.screen); const e = ui.querySelector('.cards'); if (e) e.scrollTop = y; return true; } return false;
}
