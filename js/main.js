// Menús, HUD y controles. Lo carga index.html cuando el paquete de modelos está listo.
const $ = s => document.querySelector(s);
const canvas = $('#game'), ui = $('#ui'), hudEl = $('#hud');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('wk_' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('wk_' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } } };
// Último equipamiento guardado que el jugador puede usar de verdad.
function savedSetup() { const a = store.get('setup', null), s = setupFor(a?.racer || store.get('racer', 'thrall'), a || {}); return Cos.dress(Unlocks.missing(s).length ? setupFor('thrall') : s); }
Sound.restore();
// Un récord por circuito y número de vueltas. Los guardados sin número son de 3 vueltas, o de 2 en las ciudades.
const bestKey = t => 'best_' + t.id + (S.laps === (t.city ? 2 : 3) ? '' : '_' + S.laps);
const S = { screen: 'title', mode: 'libre', setup: savedSetup(), draft: null, track: 'elwynn', level: store.get('level', 'normal'), laps: [2, 3, 5].includes(store.get('laps', 3)) ? store.get('laps', 3) : 3, mirror: false, race: null, paused: false, run: null };
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

// ---------- Escaparate 3D ----------
const show = (() => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .1, 100), holder = new THREE.Group();
  scene.add(new THREE.HemisphereLight('#b8ccec', '#5a3a26', 1.5), holder);
  const l = new THREE.DirectionalLight('#ffdca8', 3.4); l.position.set(5, 9, 7); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); Object.assign(l.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); l.shadow.bias = -.001; l.shadow.normalBias = .04; scene.add(l);
  const rim = new THREE.DirectionalLight('#ff8a40', 2.2); rim.position.set(-6, 4, -6); scene.add(rim);
  const st = WOW.tile('pedestal'), ped = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5, 1, 24), [new THREE.MeshLambertMaterial({ color: "#4a4038" }), new THREE.MeshLambertMaterial({ map: st }), new THREE.MeshLambertMaterial({ map: st })]); ped.position.y = -.5; ped.receiveShadow = true; scene.add(ped);
  const backdrop = new THREE.Texture(WOW.images.bg); backdrop.colorSpace = THREE.SRGBColorSpace; backdrop.needsUpdate = true;
  const dust = new Particles(scene, 500); let id = null, t = 0, model = null;
  // Carga lo que haga falta y cambia el modelo cuando está listo.
  const set = o => { const n = JSON.stringify(o), s = { ...o }; if (n === id) return; id = n; loadSetups([s]).then(() => { if (id !== n) return; model?.dispose(); holder.clear(); model = makeKartModel(s); const pull = s.mode === 'vm'; model.root.position.z = pull ? -2.6 : 0; model.root.scale.setScalar(pull ? .66 : s.mode === 'm' && s.mount === 'kodo' ? .85 : 1); holder.add(model.root); }).catch(e => console.error(e)); };
  const studio = (px, fn) => { const pr = renderer.getPixelRatio(); renderer.setPixelRatio(1); renderer.setSize(px, px, false); try { fn(); } finally { renderer.setPixelRatio(pr); resize(); } };
  return {
    set,
    render(dt) { t += dt; model?.run(dt, 3); const hy = holder.rotation.y = .55 + Math.sin(t * .5) * .75; if (model) { const at = { x: 0, y: 0, z: 0 }, s = Math.sin(hy), c = Math.cos(hy), l = model.look; trailFx(dust, l, at, s, c, 13); if (l.l && ['gacha', 'vestidor'].includes(S.screen)) for (let n = 0; n < 2; n++) dust.emit(-s * 2.4 + Math.random() - .5, 1.2, -c * 2.4 + Math.random() - .5, -s * 11, Math.random() * 2, -c * 11, pick(flameOf(l)), .95, .4); } dust.update(dt); ped.visible = true; const wide = innerWidth > 860; cam.aspect = innerWidth / innerHeight; cam.fov = 32; cam.position.set(0, 4.6, 19 * (wide ? Math.max(1, 1.5 / cam.aspect) : 1)); cam.lookAt(0, 2.2, 0); cam.setViewOffset(innerWidth, innerHeight, wide ? -innerWidth * .25 : 0, wide ? 0 : innerHeight * .24, innerWidth, innerHeight); cam.updateProjectionMatrix(); { const a = cam.aspect / (4 / 3), w = Math.min(1, a) * .8, h = Math.min(1, 1 / a) * .8; backdrop.repeat.set(w, -h); backdrop.offset.set((1 - w) / 2, .98); } scene.background = backdrop; renderer.render(scene, cam); },
    // Miniaturas de los vehículos cuyo paquete ya está cargado.
    thumbs() {
      const list = VEHICLES.filter(d => !THUMBS[d.id] && WOW.models[d.model]); if (!list.length) return;
      const sc = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, .1, 100), k = new THREE.DirectionalLight('#fff0d8', 3); k.position.set(4, 7, 6); sc.add(new THREE.HemisphereLight('#dfe8ff', '#776655', 2), k);
      studio(128, () => { for (const d of list) { const V = vehicle(d), g = new THREE.Group(), box = new THREE.Box3(), p = new THREE.Vector3(), s = new THREE.Vector3(); for (const x of [V.body, ...V.wheels.map(w => w.g), ...V.blades.map(w => w.g)]) { g.add(new THREE.Mesh(x, V.mats)); const P = x.attributes.position, I = x.index; for (let i = 0; i < I.count; i += 3) box.expandByPoint(p.fromBufferAttribute(P, I.getX(i))); } box.getCenter(p); box.getSize(s); const r = s.length() * 1.28; c.position.set(p.x + r * .95, p.y + r * .62, p.z + r * 1.15); c.lookAt(p); sc.add(g); renderer.setClearColor('#2b323c', 1); renderer.render(sc, c); THUMBS[d.id] = canvas.toDataURL('image/jpeg', .88); sc.remove(g); } });
    },
    // Miniaturas de atuendos y mascotas.
    shots() {
      const list = COSMETICS.filter(c => !COSHOT[c.id] && (c.k === 'a' ? WOW.models['a_' + c.r + c.i] : c.k === 'm' && WOW.models[c.i])); if (!list.length) return;
      const sc = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, .01, 400), k = new THREE.DirectionalLight('#fff0d8', 2.8); k.position.set(3, 5, 6); sc.add(new THREE.HemisphereLight('#fff', '#776655', 2), k);
      studio(144, () => { for (const x of list) { const a = WOW.actor(x.k === 'a' ? 'a_' + x.r + x.i : x.i), v = new THREE.Vector3(), b = new THREE.Box3(), z = new THREE.Vector3(); a.play('stand'); a.update(.4); sc.add(a.root); a.root.updateMatrixWorld(true); const P = a.mesh.geometry.attributes.position; for (let i = 0; i < P.count; i += 2) { a.mesh.getVertexPosition(i, v); b.expandByPoint(v); } b.getCenter(v); b.getSize(z); let d = Math.max(z.y, Math.min(z.x, z.y * 1.4)) * 2.5; if (x.k === 'a') { d = z.y * 1.5; v.y = b.max.y - z.y * .28; } c.position.set(v.x + d * .4, v.y + d * .12, v.z + d * .92); c.near = d * .05; c.far = d * 6; c.updateProjectionMatrix(); c.lookAt(v); renderer.setClearColor(['#2c3a2c', '#24364e', '#3a2450', '#4a2f18'][x.q], 1); renderer.render(sc, c); COSHOT[x.id] = canvas.toDataURL('image/jpeg', .9); sc.remove(a.root); a.mesh.skeleton.dispose(); } });
    },
    // Retratos de los corredores: la cabeza de cada modelo, vista de tres cuartos.
    portraits() {
      const list = RACERS.filter(r => !FACES[r.id] && WOW.models[r.actor || r.id]); if (!list.length) return;
      const out = FACES, sc = new THREE.Scene(), c = new THREE.PerspectiveCamera(26, 1, .05, 200); studio(160, () => { sc.add(new THREE.HemisphereLight('#fff', '#776655', 2)); const k = new THREE.DirectionalLight('#fff0d8', 2.6); k.position.set(3, 4, 6); sc.add(k);
      for (const r of list) { const a = WOW.actor(r.actor || r.id), h = WOW.info(r.actor || r.id); a.play('stand'); a.update(.4); sc.add(a.root); a.root.updateMatrixWorld(true); const b = new THREE.Box3(), v = new THREE.Vector3(), P = a.mesh.geometry.attributes.position, S = []; for (let i = 0; i < P.count; i += 3) { a.mesh.getVertexPosition(i, v); S.push(v.clone()); } const [fy, fs, fz] = r.face || [.86, .3, 0], top = S.reduce((m, q) => Math.max(m, q.y), 0), H = top * fs, hd = S.filter(q => q.y > top * fy); for (const q of hd) b.expandByPoint(q); b.getCenter(v); v.y = top * (fy + .02); v.z += fz * top; c.position.set(v.x + H * 1.1, v.y + H * .25, v.z + H * 2.7); c.near = H * .3; c.far = H * 20; c.updateProjectionMatrix(); c.lookAt(v); renderer.setClearColor(r.color, 1); renderer.render(sc, c); out[r.id] = canvas.toDataURL('image/jpeg', .9); sc.remove(a.root); } });
    },
  };
})();
const FACES = {}, THUMBS = {}; function resize() { renderer.setSize(innerWidth, innerHeight, false); } addEventListener('resize', resize); resize();
const draw = () => { show.portraits(); show.thumbs(); }; draw(); show.set(S.setup);

// Silueta del circuito para menús y minimapa.
function pathFor(def, mirror) { const v = def.pts.map(p => new THREE.Vector3(p[0] * (mirror ? -1 : 1), 0, p[1])); return new THREE.CatmullRomCurve3(v, true, 'centripetal').getPoints(140); }
// detail: añade rampas, aceleradores y obstáculos.
function trackSVG(def, mirror, detail) {
  const p = pathFor(def, mirror), xs = p.map(q => -q.x), zs = p.map(q => -q.z), x = Math.min(...xs), y = Math.min(...zs), w = Math.max(...xs) - x, h = Math.max(...zs) - y; return `<svg viewBox="${x - 30} ${y - 30} ${w + 60} ${h + 60}" aria-hidden="true"><path d="M${p.map(q => `${(-q.x).toFixed(0)} ${(-q.z).toFixed(0)}`).join('L')}Z"/><circle cx="${-p[0].x}" cy="${-p[0].z}" r="17"/>${detail ? dotsFor(def, mirror) : ''}</svg>`; }
const CP = new Map();
// Recorrido muestreado de un circuito, con su longitud real.
function sampled(def) { const k = JSON.stringify([def.pts, def.length, def.waves]); if (!CP.has(k)) { let r = Customs.path(def.pts); if (def.length) { const s = def.length / r.len; r = Customs.path(def.pts.map(q => [q[0] * s, q[1] * s, q[2]])); r.s = s; } for (const [a, b, h, l] of def.waves || []) for (let i = Math.round(a * r.N); i < b * r.N; i++) r.p[i % r.N].y += h * (1 - Math.cos((i - a * r.N) * STEP / l * 6.283)) / 2; CP.set(k, r); if (CP.size > 80) CP.delete(CP.keys().next().value); } return CP.get(k); }
function dotsFor(def, mirror) { const { p, N, s = 1 } = sampled(def), at = (v, c) => { const q = p[Math.floor([v].flat()[0] * N) % N]; return `<circle class="${c}" cx="${(-q.x / s * (mirror ? -1 : 1)).toFixed(0)}" cy="${(-q.z / s).toFixed(0)}" r="13"/>`; }; return def.boosts.map(v => at(v, 'mb')).join('') + def.ramps.map(v => at(v, 'mr')).join('') + [...(def.hazards || []), ...(def.obst || []).map(o => o[1])].map(v => at(v, 'mo')).join(''); }
const kmOf = t => `${(sampled(t).len / 1000).toFixed(2).replace('.', ',')} km`, heightOf = t => { const y = sampled(t).p.map(q => q.y); return Math.round(Math.max(...y) - Math.min(...y)); };
function profileSVG(t) { const { p, N } = sampled(t), y = p.map(q => q.y), a = Math.min(...y), k = 46 / Math.max(24, Math.max(...y) - a); return `<svg class="profile" viewBox="0 0 300 54" preserveAspectRatio="none" aria-hidden="true"><path d="M0 54L${y.filter((_, i) => i % 3 === 0).map((v, i) => `${(i * 3 / N * 300).toFixed(0)} ${(50 - (v - a) * k).toFixed(1)}`).join('L')}L300 ${(50 - (y[0] - a) * k).toFixed(1)}L300 54Z"/></svg>`; }
// Mandos de volumen: se usan en Ajustes, en la pausa y en la sala.
const VOLS = [['mus', 'Música'], ['fx', 'Efectos'], ['eng', 'Motor']];
const volumes = () => `<div class="vols">${VOLS.map(([k, t]) => `<label>${t} <b>${Math.round(Sound.set[k] * 100)} %</b><input type="range" id="vol-${k}" data-vol="${k}" min="0" max="100" step="5" value="${Math.round(Sound.set[k] * 100)}"></label>`).join('')}</div><button data-go="mute" class="alt">Sonido: ${Sound.muted ? 'no' : 'sí'}</button>`;
const KEYS = `<dl class="keys"><dt>W / ↑</dt><dd>Acelerar</dd><dt>S / ↓</dt><dd>Frenar y marcha atrás</dd><dt>A D / ← →</dt><dd>Girar</dd><dt>Mayús o Espacio</dt><dd>Saltar y derrapar</dd><dt>E o Ctrl</dt><dd>Usar objeto</dd><dt>Q</dt><dd>Mirar atrás</dd><dt>R</dt><dd>Volver a la pista</dd><dt>Esc / M</dt><dd>Pausa / Silencio</dd></dl>`;
const PADKEYS = `<dl class="keys"><dt>RT o A</dt><dd>Acelerar</dd><dt>LT o B</dt><dd>Frenar</dd><dt>Palanca o cruceta</dt><dd>Girar</dd><dt>RB</dt><dd>Saltar y derrapar</dd><dt>X o LB</dt><dd>Usar objeto</dd><dt>Y / Select</dt><dd>Mirar atrás / Volver a la pista</dd><dt>Start</dt><dd>Pausa</dd></dl>`;

// ---------- Pantallas ----------
const bar = (n, t, base = n) => `<div class="stat"><span>${t}</span><i style="--n:${n};--b:${base}" class="${n > base ? 'up' : n < base ? 'down' : ''}"></i></div>`;
const KIND = { r: 'Personajes', v: 'Vehículos', m: 'Monturas' }, thumbOf = (k, id) => (k === 'r' ? FACES[id] : k === 'v' ? THUMBS[id] : WOW.icon('i_' + id)) || '';
const lack = s => Unlocks.missing(s).map(([k, id]) => `<p class="mut">${Unlocks.def(k, id).name}: ${Unlocks.how(k, id).replace(/^./, c => c.toLowerCase())}.</p>`).join('');
const cell = (k, id, sel, attr) => { const d = Unlocks.def(k, id), has = Unlocks.has(k, id); return `<button ${attr} class="cell ${k} ${sel ? 'sel' : ''} ${has ? '' : 'locked'}" title="${d.name}${has ? '' : '. ' + Unlocks.how(k, id)}" aria-label="${d.name}${has ? '' : ', bloqueado'}" aria-pressed="${!!sel}"><img src="${thumbOf(k, id)}" alt=""></button>`; };
const SCREENS = {
  ...ROGUE_SCREENS, ...LOBBY_SCREENS, ...GACHA_SCREENS, ...EDITOR_SCREENS,
  controles: () => `<section class="wide controls"><h2>Controles</h2><div class="two"><div><h3>Teclado</h3>${KEYS}</div><div><h3>Mando</h3>${PADKEYS}</div></div><p><b>Derrape:</b> mantén el botón mientras giras y suéltalo para salir disparado. <b>Pirueta:</b> pulsa derrape al saltar, justo antes o en cualquier momento del salto. <b>Salida perfecta:</b> acelera cuando aparezca el 1.</p><div class="row"><button data-go="from" data-back>Volver</button></div></section>`,
  sonido: () => `<section class="panel"><h2>Sonido</h2>${volumes()}<div class="row"><button data-go="from" data-back>Volver</button></div></section>`,
  title: () => `<section class="title"><h1>Azeroth<br>Kart</h1><p>${RACERS.filter(r => !r.boss).length} campeones, ${RACERS.filter(r => r.boss).length} jefes y ${TRACKS.length} circuitos que no perdonan una mala curva.</p>
    <nav><button data-go="hub">Roguelike</button><button data-go="libre" class="alt">Carrera libre</button><button data-go="online" class="alt">Partida privada</button><button data-go="gacha" class="alt fair">Gachapón</button><button data-go="vestidor" class="alt">Vestuario</button><button data-go="circuitos" class="alt">Editor de circuitos</button><button data-go="coleccion" class="alt">Colección</button><button data-go="ajustes" class="alt">Ajustes</button><button data-go="controles" class="alt">Controles</button><button data-go="help" class="alt">Cómo se juega</button></nav></section>`,
  coleccion: () => {
    const k = S.kind ||= 'v', all = Unlocks.list(k), d = all.find(x => x.id === S.look) || all[0], own = Unlocks.owned(k, d.id), m = Rogue.meta(), n = all.filter(x => Unlocks.owned(k, x.id)).length, o = d.m && PERKS[d.perk];
    return `<section class="wide coleccion"><div class="purse"><h2>Colección</h2><span class="gold">${m.esencia} de esencia</span></div><div class="seg">${Object.entries(KIND).map(([x, t]) => `<button data-kind="${x}" class="${x === k ? 'sel' : ''}">${t}</button>`).join('')}</div>
      <div class="cells big">${all.map(x => `<button data-look="${x.id}" class="card ${x === d ? 'sel' : ''} ${Unlocks.owned(k, x.id) ? '' : 'locked'}"><img src="${thumbOf(k, x.id)}" alt=""><strong>${x.name}</strong><em>${Unlocks.owned(k, x.id) ? 'Conseguido' : typeof x.get === 'number' ? x.get + ' de esencia' : x.boss ? 'Vence al jefe' : 'Caída del 5 %'}</em></button>`).join('')}</div>
      <div class="look"><div><h3>${d.name}</h3><p>${d.bio || `${o[0]}: ${o[1].toLowerCase()}.`} ${own ? '' : `<span class="mut">${Unlocks.how(k, d.id)}.</span>`}</p><p class="job">${n} de ${all.length} conseguidos${Unlocks.dev() ? '. Código de desarrollador activo: puedes usarlo todo' : ''}</p></div>
      <div class="row">${typeof d.get === 'number' && !own ? `<button data-go="buy" ${m.esencia < d.get ? 'disabled' : ''}>Comprar por ${d.get}</button>` : ''}<button data-go="title" data-back class="alt">Volver</button></div></div></section>`;
  },
  ajustes: () => `<section class="panel"><h2>Ajustes</h2>${volumes()}<nav><button data-go="vib" class="alt">Vibración del mando: ${store.get('vib', true) ? 'sí' : 'no'}</button><button data-go="full" class="alt">Pantalla completa</button></nav>
    <label>Código<input id="cheat" maxlength="16" autocomplete="off" spellcheck="false" value="${esc(S.typed || '')}"></label>${keypad('#cheat', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ')}<div class="row"><button data-go="title" data-back class="alt">Volver</button><button data-go="cheat">Usar código</button></div>${S.notice ? `<p class="mut" role="status">${esc(S.notice)}</p>` : ''}</section>`,
  help: () => `<section class="wide help"><div><h2>Cómo se juega</h2><p>Las teclas y los botones del mando están en <b>Controles</b>, en el menú principal, en la sala y en la pausa.</p>
    <p><b>Rebufo:</b> pégate detrás de un rival y ganarás hasta un 6 % de velocidad.</p><p><b>Choques:</b> los karts rebotan y apenas pierden velocidad. Cuanto más pesas, menos te mueven.</p><p><b>Cuestas:</b> subir frena un poco y bajar lanza. En los cambios de rasante, con velocidad, despegas.</p>
    <p><b>Derrape:</b> mantén el botón mientras giras. Las chispas cambian de color tres veces; suelta para salir disparado.</p><p><b>Pirueta:</b> pulsa derrape al saltar, justo antes o en cualquier momento del salto.</p><h3>Obstáculos</h3><ul class="plain">${Object.values(OBSTACLES).map(o => `<li><b>${o.name}.</b> ${o.text}.</li>`).join('')}</ul><p><b>Salida:</b> empieza a acelerar cuando aparezca el 1.</p><h3>Cosméticos</h3><p>Cada carrera terminada te da vales para el <b>Gachapón</b>. Los premios se ponen en el <b>Vestuario</b> y solo cambian tu aspecto.</p><button data-go="title" data-back>Volver</button></div>
    <div><h2>Objetos</h2><p>Los que llevan ▲ son los más potentes: cuanto más atrás vas, más probable es que te toquen.</p><ul class="items">${Object.entries(ITEMS).map(([k, i]) => `<li>${img(k)}<span><b>${i[0]}${COMEBACK.includes(k) ? ' <i class="up">▲</i>' : ''}</b>${i[1]}</span></li>`).join("")}</ul></div></section>`,
  racer: () => { const r = racer(S.draft.racer), ok = Unlocks.has('r', r.id); return `<section class="panel racer"><h2>Elige campeón</h2><div class="cells faces">${RACERS.map(x => cell('r', x.id, x === r, `data-racer="${x.id}"`)).join('')}</div>
    <h3>${r.name}</h3><p class="job">${r.job}</p><p>${r.bio}</p>${ok ? '' : `<p class="mut">${Unlocks.how('r', r.id)}.</p>`}${bar(r.spd, 'Velocidad')}${bar(r.acc, 'Aceleración')}${bar(r.han, 'Manejo')}${bar(r.wei, 'Peso')}
    <div class="row"><button data-go="${S.mode === 'run' ? 'hub' : S.mode === 'sala' ? 'sala' : 'title'}" data-back class="alt">Volver</button><button data-go="racerOk" ${ok ? '' : 'disabled'}>Elegir vehículo</button></div></section>`; },
  garaje: () => {
    const s = S.draft, r = racer(s.racer), st = statsOf(s), p = PERKS[st.perk], M = mountDef(s.mount), miss = lack(s);
    return `<section class="panel garaje"><h2>Elige en qué corres</h2><div class="seg">${Object.entries(MODES).map(([k, t]) => `<button data-mode="${k}" class="${k === s.mode ? 'sel' : ''}">${t}</button>`).join('')}</div>
      ${s.mode === 'm' ? '' : `<p class="job">Vehículo</p><div class="cells vehs">${VEHICLES.map(x => cell('v', x.id, x.id === s.veh, `data-veh="${x.id}"`)).join('')}</div>${formNames(vehicleDef(s.veh)).length > 1 ? `<div class="skin"><button data-form="-1" class="alt" aria-label="Versión anterior">‹</button><span>${formNames(vehicleDef(s.veh))[s.form || 0]}</span><button data-form="1" class="alt" aria-label="Versión siguiente">›</button></div>` : ''}`}
      ${s.mode === 'v' ? '' : `<p class="job">${s.mode === 'vm' ? 'Montura que tira. Es solo aspecto: no cambia las estadísticas' : 'Montura'}</p><div class="cells mounts">${MOUNTS.map(x => cell('m', x.id, x === M, `data-mount="${x.id}"`)).join('')}</div>${M.skins.length > 1 ? `<div class="skin"><button data-skin="-1" class="alt" aria-label="Color anterior">‹</button><span>${M.skins[s.skin][2]}</span><button data-skin="1" class="alt" aria-label="Color siguiente">›</button></div>` : ''}`}
      <h3>${setupName(s)}</h3><p><b>${p[0]}.</b> ${p[1]}</p>${miss}${bar(st.spd, 'Velocidad', r.spd)}${bar(st.acc, 'Aceleración', r.acc)}${bar(st.han, 'Manejo', r.han)}${bar(st.wei, 'Peso', r.wei)}
      <div class="row"><button data-go="racerBack" data-back class="alt">Volver</button><button data-go="vestidor" class="alt">Vestuario</button><button data-go="setupOk" ${miss ? 'disabled' : ''}>${S.mode === 'run' ? 'Empezar partida' : S.mode === 'sala' ? 'Listo' : 'Elegir circuito'}</button></div></section>`;
  },
  track: () => `<section class="wide"><h2>Elige circuito</h2><div class="tracks">${[...TRACKS, ...Customs.ready().map(Customs.build)].map(t => `<button data-track="${t.id}" class="track ${t.id === S.track ? 'sel' : ''}" style="--a:${t.sky[0]};--b:${t.sky[1]}">${trackSVG(t, S.mirror)}<strong>${esc(t.name)}</strong><span>${esc(t.sub)}</span><em>${t.level}, ${kmOf(t)}, ${S.laps} vueltas</em><em>${store.get(bestKey(t), 0) ? 'Tu récord: ' + fmt(store.get(bestKey(t), 0)) : 'Sin récord'}</em></button>`).join('')}</div>
    <div class="row"><div class="seg">${Object.entries(LEVELS).map(([k, l]) => `<button data-level="${k}" class="${k === S.level ? 'sel' : ''}">${l.name}</button>`).join('')}</div><div class="seg">${[2, 3, 5].map(n => `<button data-laps="${n}" class="${n === S.laps ? 'sel' : ''}">${n} vueltas</button>`).join('')}</div><button data-go="mirror" class="alt">Espejo: ${S.mirror ? 'sí' : 'no'}</button></div>
    <div class="row"><button data-go="racerBack" data-back class="alt">Volver</button><button data-go="start">Correr</button></div></section>`,
  results: () => { const me = S.last.find(r => r.player) || S.last[0], l = S.run?.last, won = S.drop && Unlocks.def(...S.drop); return `<section class="panel results"><h2>${l ? (l.ok ? 'Objetivo cumplido' : 'Objetivo fallido') : me.rank === 1 ? 'Victoria' : me.rank <= 4 ? 'Buen puesto' : 'Derrota'}</h2><ol>${S.last.map(r => `<li class="${r.player ? 'me' : ''}"><b>${r.rank}</b><img src="${FACES[r.id] || ''}" alt=""><span>${esc(r.name)}</span><time>${fmt(r.time)}</time></li>`).join('')}</ol>${won ? `<p class="drop"><img src="${thumbOf(...S.drop)}" alt=""><span><b>¡Botín! ${won.name}</b>${{ r: 'Nuevo personaje, con su vehículo', v: 'Nuevo vehículo', m: 'Nueva montura' }[S.drop[0]]}</span></p>` : ''}${S.won ? `<p class="gold">${img('vale')}+${S.won} vales para el gachapón</p>` : ''}${l ? `<p>${Rogue.verdict()}</p>${status()}` : `<p>Tu mejor vuelta: ${me.best ? fmt(me.best) : 'sin datos'}${S.record ? '. ¡Nuevo récord del circuito!' : ''}</p>`}<div class="row">${S.testing ? '<button data-go="start" class="alt">Repetir</button><button data-go="edBack">Volver al editor</button>' : S.run ? '<button data-go="next">Continuar</button>' : Net.role ? '<button data-go="sala">Volver a la sala</button>' : '<button data-go="track" class="alt">Otro circuito</button><button data-go="start">Repetir</button>'}</div></section>`; },
  fail: () => `<section class="panel"><h2>No se pudo cargar el circuito</h2><p>Falta un archivo de la carpeta assets. Vuelve a exportarlo con la herramienta de tools/export.</p><div class="row"><button data-go="title">Volver al menú</button></div></section>`,
  pause: () => Net.role ? `<section class="panel"><h2>Menú</h2><p>La carrera sigue en marcha para todos.</p><nav><button data-go="resume" data-back>Seguir</button><button data-go="controles" class="alt">Controles</button></nav>${volumes()}<nav><button data-go="roomLeave" class="alt">${Net.role === 'host' ? 'Cerrar la sala' : 'Salir de la sala'}</button></nav></section>` : `<section class="panel"><h2>Pausa</h2><nav><button data-go="resume" data-back>Seguir</button>${S.run ? '' : '<button data-go="start" class="alt">Reiniciar</button>'}<button data-go="controles" class="alt">Controles</button></nav>${volumes()}<nav>${S.testing ? '<button data-go="edBack" class="alt">Volver al editor</button>' : `<button data-go="title" class="alt">${S.run ? 'Guardar y salir (repetirás esta carrera)' : 'Salir al menú'}</button>`}</nav></section>`,
};
const FIRST = { racer: '.cell.sel', garaje: '.cell.sel', sala: '[data-go=roomStart]:not(:disabled), [data-go=roomReady]:not(:disabled)', coleccion: '.card.sel', ajustes: '[data-go=mute]', pause: '[data-go=resume]', circuitos: '[data-go=edNew]' };
// Firma de un control, para recuperar el foco cuando se repinta la pantalla.
const sig = e => !e?.matches?.('#ui button, #ui input') ? '' : e.id ? '#' + e.id : 'button' + Object.entries(e.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('');
function redraw(screen) { if (S.screen !== screen) return; const y = ui.scrollTop, q = sig(document.activeElement); go(screen, q); ui.scrollTop = y; }
function go(screen, focus) { if (!S.race && !['pause', 'results'].includes(screen)) Sound.play(['map', 'reward', 'shop', 'camp', 'event', 'brief'].includes(screen) ? 'mapa' : 'menu'); S.screen = screen; const boss = screen === 'brief' && Rogue.node().boss; show.set(boss ? setupFor(boss) : screen === 'gacha' && S.pulls || screen === 'vestidor' ? cosPreview(S.see || seenCos()) : ['racer', 'garaje'].includes(screen) ? S.draft : S.setup); ui.className = 'on ' + screen; ui.innerHTML = SCREENS[screen](); ui.scrollTop = 0; if (screen === 'editor') ED.mount(); (focus && ui.querySelector(focus) || FIRST[screen] && ui.querySelector(FIRST[screen]) || ui.querySelector('.sel') || ui.querySelector('button:not(.alt):not(:disabled)') || ui.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true }); }
// Lo que enseña el vestuario al entrar: lo puesto o lo primero de la lista.
function seenCos() { const k = S.wk ||= 'p', L = COSMETICS.filter(c => c.k === k); return (L.find(c => Cos.on(c.id)) || L.find(c => c.r === S.setup.racer) || L[0]).id; }
function closeRace() { S.race?.dispose(); S.race = null; S.paused = false; S.ticket = null; hudEl.hidden = true; clearTimeout(S.endT); }

function startRace() {
  if (!findTrack(S.track)) S.track = 'elwynn'; const n = S.run && Rogue.node(), e = n || (S.testing ? { track: 'u_prueba', laps: 2 } : { track: S.track, mirror: S.mirror, laps: S.laps });
  launch({
    track: e.track, mirror: e.mirror, laps: e.laps, mutator: e.mutator, boss: e.boss, level: S.run ? 'normal' : S.level, extra: S.run ? Rogue.extra() : 0, chase: S.run ? Rogue.act() * .025 : 0, items: e.mutator !== 'ayuno',
    grid: [...rivals(n?.k === 'duelo' ? 1 : 7, [S.setup.racer], e.boss).map(setup => ({ setup, mods: S.run ? Rogue.rivalMods() : {} })), { setup: S.setup, human: 'local', mods: S.run ? Rogue.mods() : {} }].map((x, uid) => ({ ...x, uid })),
    hud: { big, msg, rumble: (f, t) => Pad.rumble(f, t), finish: () => { S.endT = setTimeout(() => finish(S.race.results(), S.race.track.def), 3800); } },
  }, () => { Sound.play(e.boss ? 'jefe' : n?.k === 'elite' ? 'elite' : S.race.track.zone); if (e.boss) Sound.voice(racer(e.boss).voice); });
}
// Carrera de una sala: el anfitrión la dirige y los demás la siguen.
function startOnline(def) {
  const grid = def.grid.map(e => ({ ...e, human: !e.pid ? '' : e.pid === Net.me ? 'local' : Net.role === 'host' && !Net.conns.has(e.pid) ? '' : 'remote' })); S.uid = grid.find(e => e.human === 'local')?.uid; if (S.uid === undefined) return;
  launch({ ...def, grid, role: Net.role, hud: { big, msg, rumble: (f, t) => Pad.rumble(f, t), finish: () => { setTimeout(() => { if (Net.race) msg('Esperando a los demás…'); }, 2500); } } }, () => { S.race.state = 'wait'; msg('Esperando a que carguen todos…'); Sound.play(S.race.track.zone); Net.loaded(); });
}
function finishOnline(res) { const did = S.race?.player.finished; if (S.race) S.paused = true; else closeRace(); S.record = false; S.drop = did ? Unlocks.roll() : null; S.won = did ? Vales.race(res.findIndex(r => r.uid === S.uid) + 1) : 0; if (S.drop) Sound.fx('levelup'); S.last = res.map(r => ({ ...r, player: r.uid === S.uid })); Sound.engine(0, 0, false); hudEl.hidden = true; $('#load').hidden = true; go('results'); }
function launch(o, ready) {
  closeRace(); const def = findTrack(o.track), zone = def.zone || def.id;
  ui.className = ''; ui.innerHTML = ''; S.screen = 'race'; S.record = false; $('#load').hidden = false;
  $('#load').style.backgroundImage = `url(${WOW.icon(['agujas', 'invierno', 'stv', 'dunmorogh', 'tanaris', 'ungoro', 'vallefresno'].includes(zone) ? 'bg2' : 'bg')})`; $('#load span').textContent = def.name; const ticket = S.ticket = {};
  Promise.all([loadTrack(def), loadSetups(o.grid.map(e => e.setup)), new Promise(r => setTimeout(r, 60))]).then(() => {
    if (S.ticket !== ticket) return; draw(); S.race = new Race(renderer, o);
    S.mini = miniFor(S.race.track); hudEl.hidden = false; $('#load').hidden = true; last = performance.now(); ready();
  }).catch(err => { console.error(err); $('#load').hidden = true; go('fail'); });
}
function finish(res, def) {
  S.last = res; if (!S.testing) S.won = Vales.race(res.findIndex(r => r.player) + 1); if (S.testing) { S.drop = null; S.won = 0; hudEl.hidden = true; return go('results'); } S.drop = Unlocks.roll(); if (S.drop) Sound.fx('levelup'); const me = res.find(r => r.player), key = bestKey(def), old = store.get(key, 0);
  if (S.run) Rogue.settle(res); else if (!old || me.time < old) { store.set(key, me.time); S.record = true; }
  hudEl.hidden = true; go('results');
}
const ACT = {
  ...LOBBY_ACT, ...ROGUE_ACT, ...GACHA_ACT, ...EDITOR_ACT,
  // Pantallas a las que se entra desde varios sitios y que vuelven al de partida.
  controles() { S.from = S.screen; go('controles'); }, sonido() { S.from = S.screen; go('sonido'); }, from() { const f = S.from; go(f === 'sala' && !Net.room ? 'online' : f === 'pause' && !S.race ? 'title' : f || 'title', `[data-go=${S.screen}]`); },
  title() { closeRace(); if (Net.role) Net.leave(); S.run = null; S.testing = false; Customs.test = null; S.typed = S.notice = ''; go('title'); }, help() { go('help'); }, libre() { S.mode = 'libre'; S.run = null; pickRacer(); }, racer() { pickRacer(); },
  racerOk() { go('garaje'); }, racerBack() { S.draft ||= { ...S.setup }; go(S.screen === 'track' ? 'garaje' : 'racer'); }, roomPick() { S.mode = 'sala'; Net.mine({ ready: false }); pickRacer(); },
  setupOk() { S.setup = Cos.dress(setupFor(S.draft.racer, S.draft)); if (Unlocks.dev() || [['r', S.setup.racer], ['v', S.setup.veh], ['m', S.setup.mount]].every(x => Unlocks.owned(...x))) store.set('setup', S.setup); if (S.mode === 'run') Rogue.start(); else if (S.mode === 'sala') { Net.mine({ setup: S.setup }); LOBBY_ACT.sala(); } else go('track'); },
  coleccion() { go('coleccion'); }, buy() { const id = S.look || Unlocks.list(S.kind)[0].id; if (Unlocks.buy(S.kind, id)) Sound.fx('levelup'); redraw('coleccion'); }, ajustes() { S.typed = S.notice = ''; go('ajustes'); },
  cheat() { const t = Unlocks.code($('#cheat').value); S.notice = t || 'Ese código no existe.'; S.typed = ''; Sound.fx(t ? 'levelup' : 'lose'); if (Unlocks.missing(S.setup).length) S.setup = savedSetup(); go('ajustes', '#cheat'); }, vib() { store.set('vib', !store.get('vib', true)); redraw('ajustes'); Pad.rumble(.6, 200); }, full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); },
  track() { closeRace(); go('track'); }, mirror() { S.mirror = !S.mirror; go('track', '[data-go=mirror]'); }, start: startRace, next: () => Rogue.after(),
  resume() { S.paused = false; ui.className = ''; ui.innerHTML = ''; S.screen = 'race'; last = performance.now(); }, mute() { Sound.mute(); redraw(S.screen); },
};
function pickRacer() { S.draft = Cos.dress(S.setup); go('racer'); }
// Elección de personaje, vehículo, montura y color. Lo bloqueado se puede mirar, pero no usar.
function setupClick(d) {
  const s = S.draft; if (d.racer) { const was = racer(s.racer), r = racer(d.racer); if (s.veh === was.veh || !Unlocks.has('v', s.veh)) { if (s.veh !== r.veh) s.form = 0; s.veh = r.veh; } s.racer = r.id; s.look = Cos.look(r.id); Sound.voice(r.voice); }
  else if (d.mode) s.mode = d.mode; else if (d.veh) { if (s.veh !== d.veh) s.form = 0; s.veh = d.veh; } else if (d.form) { const n = formNames(vehicleDef(s.veh)).length; s.form = ((s.form || 0) + +d.form + n) % n; } else if (d.mount) { if (s.mount !== d.mount) s.skin = 0; s.mount = d.mount; } else if (d.skin) { const n = mountDef(s.mount).skins.length; s.skin = (s.skin + +d.skin + n) % n; }
  else if (d.kind) { S.kind = d.kind; S.look = null; } else if (d.look) S.look = d.look; else if (d.key) { const e = $(d.to); e.value = d.key === 'del' ? e.value.slice(0, -1) : (e.value + d.key).slice(0, e.maxLength); return true; } else return false;
  redraw(S.screen); return true;
}
ui.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; Sound.init(); Sound.fx('ui'); const d = b.dataset;
  if (gachaClick(d) || setupClick(d) || lobbyClick(d) || editorClick(d)) return;
  if (d.track) { S.track = d.track; go('track'); } else if (d.laps) { S.laps = +d.laps; store.set('laps', S.laps); go('track', `[data-laps="${d.laps}"]`); } else if (d.level) { S.level = d.level; store.set('level', d.level); go('track', `[data-level=${d.level}]`); }
  else if (!rogueClick(d)) ACT[d.go]?.();
});
ui.addEventListener('input', e => { const t = e.target, v = t.dataset.vol; if (v) { Sound.init(); Sound.config(v, t.value / 100); t.parentElement.querySelector('b').textContent = `${t.value} %`; if (v === 'fx') Sound.fx('get'); } else editorInput(t); });
function pause() { if (S.screen === 'race' && S.race && (Net.role || S.race.state !== 'finish')) { if (!Net.role) { S.paused = true; Sound.engine(0, 0, false); } go('pause'); } else if (S.screen === 'pause') ACT.resume(); }

// ---------- Controles ----------
const keys = {}, GAMEKEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
addEventListener('keydown', e => {
  const text = e.target.matches?.('input:not([type=range]), select'); if (text && e.key === 'Enter') return e.target.id === 'code' ? ACT.roomJoin() : e.target.id === 'cheat' ? ACT.cheat() : e.target.blur();
  if (e.code === 'KeyM' && !e.repeat && !text) { Sound.mute(); if (['pause', 'ajustes', 'sonido'].includes(S.screen)) redraw(S.screen); } if (e.code === 'Escape' && !e.repeat) return ['race', 'pause'].includes(S.screen) ? pause() : goBack();
  if (S.screen === 'race') { if (GAMEKEYS.includes(e.code) || e.ctrlKey) e.preventDefault(); if (!e.repeat && S.race) { if (e.code === 'KeyE' || e.code.startsWith('Control')) S.race.input.item = true; if (e.code === 'KeyR' && S.race.state === 'race') S.race.reset(S.race.player); } keys[e.code] = true; return; }
  if (S.screen === 'editor' && !text) { if (e.code === 'KeyZ' && e.ctrlKey) return ED.undo(); if (e.code === 'Delete') return EDITOR_ACT.edDrop(); }
  if (e.code.startsWith('Arrow') && !e.target.matches?.('select') && !(text && /Left|Right/.test(e.code))) { moveFocus(e.code.slice(5).toLowerCase()); e.preventDefault(); }
});
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (S.screen === 'race' && S.race?.state === 'race' && !S.race.auto && !Net.role) pause(); });
function readInput() {
  const i = S.race.input; if (S.screen !== 'race') { Object.assign(i, { steer: 0, gas: 0, brake: 0, drift: false, back: false, item: false }); return; } const p = Pad.read() || {};
  i.steer = clamp((keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0) + (p.steer || 0), -1, 1);
  i.gas = keys.KeyW || keys.ArrowUp ? 1 : p.gas || 0; i.brake = keys.KeyS || keys.ArrowDown ? 1 : p.brake || 0; i.drift = !!(keys.ShiftLeft || keys.ShiftRight || keys.Space || p.drift); i.back = !!(keys.KeyQ || p.back);
  if (p.item) i.item = true; if (p.reset && S.race.state === 'race') S.race.reset(S.race.player);
}

// ---------- HUD ----------
let bigT, msgT;
function big(t) { const e = $('#big'); e.textContent = t; e.className = ''; void e.offsetWidth; e.className = 'pop'; clearTimeout(bigT); bigT = setTimeout(() => { e.className = ''; }, 950); }
function msg(t) { const e = $('#msg'); e.textContent = t; e.className = 'show'; clearTimeout(msgT); msgT = setTimeout(() => { e.className = ''; }, 1700); }
function miniFor(T) {
  const xs = T.p.map(q => -q.x), zs = T.p.map(q => -q.z), x = Math.min(...xs), y = Math.min(...zs), k = 176 / Math.max(Math.max(...xs) - x, Math.max(...zs) - y), ox = (200 - (Math.max(...xs) - x) * k) / 2, oy = (200 - (Math.max(...zs) - y) * k) / 2;
  const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'), at = (a, b) => [(-a - x) * k + ox, (-b - y) * k + oy];
  g.lineJoin = 'round'; for (const [w, s] of [[11, '#17120f'], [6, '#d9c79c']]) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); T.p.forEach(q => g.lineTo(...at(q.x, q.z))); g.closePath(); g.stroke(); }
  g.fillStyle = '#e4573d'; g.fillRect(at(T.p[0].x, T.p[0].z)[0] - 4, at(T.p[0].x, T.p[0].z)[1] - 4, 8, 8); return { c, at };
}
const HU = { pos: $('#pos'), lap: $('#lap'), time: $('#time'), item: $('#item'), iname: $('#iname'), spd: $('#spd'), warn: $('#warn'), order: $('#order'), mini: $('#mini').getContext('2d'), draft: $('#draft'), fx: $('#haze') }; let shown = {};
const setT = (k, v, html) => { if (shown[k] !== v) { shown[k] = v; HU[k][html ? 'innerHTML' : 'textContent'] = v; } };
function drawHud() {
  const r = S.race, p = r.player; setT('pos', p.rank + '.º'); setT('lap', `Vuelta ${clamp(p.lap + 1, 1, r.laps)}/${r.laps}`); setT('time', fmt(p.finished || r.time)); setT('spd', Math.round(Math.abs(p.v) * 2.6) + ' km/h');
  const ids = Object.keys(ITEMS), id = p.roll > 0 ? ids[Math.floor(r.time * 14) % ids.length] : p.item; setT('item', id ? `${img(id)}${p.bag && p.roll <= 0 ? '<b>+1</b>' : p.uses > 1 && p.roll <= 0 ? `<b>×${p.uses}</b>` : ''}` : '', true); setT('iname', p.item && p.roll <= 0 ? ITEMS[p.item][0] : '');
  const haze = p.blind > 0 ? 'blind' : p.lag > .5 ? 'lag' : p.bomb > 0 ? 'bomb' : p.mute > 0 ? 'mute' : ''; if (shown.haze !== haze) HU.fx.className = shown.haze = haze; if (haze === 'bomb') HU.fx.dataset.n = Math.ceil(p.bomb); else delete HU.fx.dataset.n;
  HU.warn.hidden = !(p.wrong > .8); setT('order', r.order.map(k => `<span class="${k.isPlayer ? 'me' : ''}"><img src="${FACES[k.id]}" alt="">${r.role && k.human && !k.isPlayer ? esc(k.name) : ''}</span>`).join(''), true);
  HU.draft.classList.toggle('on', p.draft > .04); HU.draft.classList.toggle('full', p.draft > .95); HU.draft.style.setProperty('--n', p.draft.toFixed(2));
  const g = HU.mini, { c, at } = S.mini; g.clearRect(0, 0, 200, 200); g.drawImage(c, 0, 0); for (const k of [...r.order].reverse().sort((a, b) => a.isPlayer - b.isPlayer)) { const [x, y] = at(k.x, k.z); g.beginPath(); g.arc(x, y, k.isPlayer ? 8 : 5.5, 0, 7); g.fillStyle = k.def.color; g.fill(); g.lineWidth = k.isPlayer ? 3.5 : 1.5; g.strokeStyle = k.isPlayer ? '#fff' : '#10201f'; g.stroke(); }
}

let last = performance.now(), painted = last;
// Un paso del juego. Con la pestaña oculta, en una sala, lo llama el Worker de js/net.js sin dibujar.
function advance(paint) {
  const now = performance.now(), dt = clamp((now - last) / 1000, 0, .1); last = now; if (paint) Pad.poll(dt, S.screen === 'race');
  if (S.race) { if (!S.paused) { readInput(); S.race.update(dt); Net.tick(dt); if (paint && S.race) drawHud(); } if (paint) S.race?.render(); } else if (paint) (S.screen === 'gacha' && !S.pulls ? Gacha : show).render(dt);
}
function frame() { requestAnimationFrame(frame); painted = performance.now(); advance(true); }
go('title'); requestAnimationFrame(frame);
document.getElementById('load').hidden = true;
// El contenido nuevo se carga con el menú ya en pantalla; las miniaturas se dibujan fuera de carrera.
const later = () => { if (S.race || S.ticket) return setTimeout(later, 1500); draw(); if (['racer', 'garaje', 'coleccion', 'sala', 'map', 'brief'].includes(S.screen)) redraw(S.screen); };
WOW.load('corredores').then(later).then(() => WOW.load('vehiculos')).then(later).then(() => WOW.load('jefes')).then(later).then(() => WOW.load('miticos')).then(() => WOW.load('legion')).then(later).then(() => WOW.load('modernos')).then(later).catch(e => console.error(e));
