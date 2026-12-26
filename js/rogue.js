// Modo Roguelike: cinco niveles con mapa ramificado, oro, reliquias, encuentros, élites, duelos y jefes. Los datos están en js/relics.js.
// n rivales con equipamientos variados; el jefe ocupa la última plaza con el suyo. Como mucho tres monturas distintas por carrera, para no cargar de más.
function rivals(n, taken, boss) {
  const who = shuffle(RACERS.filter(r => !taken.includes(r.id) && r.id !== boss && (!r.boss || Unlocks.owned('r', r.id)))).slice(0, n - (boss ? 1 : 0)), herd = shuffle([...MOUNTS]).slice(0, 3);
  const list = who.map(r => { const u = Math.random(), M = pick(herd); return setupFor(r.id, { form: Math.floor(Math.random() * 2), mode: u < .55 ? 'v' : u < .78 ? 'vm' : 'm', veh: Math.random() < .6 ? r.veh : pick(VEHICLES.filter(v => !v.boss)).id, mount: M.id, skin: Math.floor(Math.random() * M.skins.length), look: Cos.random(r.id) }); });
  return boss ? [...list, setupFor(boss)] : list;
}

const Rogue = {
  meta: () => store.get('meta', { esencia: 0, runs: 0, wins: 0 }), lvl(id) { return this.meta()[id] || 0; },
  // Cada fila ofrece 1 a 3 nodos; se conecta con los contiguos de la siguiente. Un nivel son ocho filas y la última es el jefe.
  start() {
    const T = Array.from({ length: 6 }, () => shuffle(TRACKS.map(t => t.id))).flat(), boss = BOSSES.map(b => pick(b.filter(x => x.id !== S.setup.racer))), hp = 3 + this.lvl('vida'); let n = 0;
    const node = (k, act) => {
      const o = { k }; if (k === 'jefe') return Object.assign(o, { track: boss[act].track, boss: boss[act].id, laps: 3, final: act === BOSSES.length - 1 });
      if (['carrera', 'elite', 'duelo'].includes(k)) Object.assign(o, { track: T[n++], mirror: Math.random() < .3, laps: 2, mutator: k === 'elite' || (act > 1 && k === 'carrera' && Math.random() < .12 * act) ? pick(Object.keys(MUTATORS)) : null }); return o;
    };
    S.run = { row: -1, col: 1, hp, max: hp, gold: 30 + 25 * this.lvl('oro'), own: {}, won: false, setup: S.setup, rerolls: this.lvl('reroll'), safe: this.lvl('seguro'), rows: BOSSES.flatMap((_, act) => STAGES.map(v => { const r = pick(v); return (r.length === 3 ? shuffle(r) : r).map(k => node(k, act)); })) };
    if (this.lvl('reliquia')) this.gift(0); if (this.lvl('reliquia') > 1) this.gift(1); if (this.lvl('fenix')) this.take('phoenix'); this.goto('map');
  },
  // ---------- Partida guardada: se puede cerrar el juego y seguir otro día ----------
  goto(screen) { S.run.at = screen; this.save(); go(screen); },
  save() { store.set('run', S.run); },
  saved() { const r = store.get('run', null); return r && Array.isArray(r.rows) && r.rows.length === BOSSES.length * STAGES.length && r.rows.flat().every(n => !n.track || TRACKS.some(t => t.id === n.track)) && Object.keys(r.own || {}).every(relic) ? r : null; },
  resume() { const r = this.saved(); if (!r) return; S.run = r; S.mode = 'run'; S.setup = Cos.dress(setupFor(r.setup?.racer, r.setup || {})); r.at === 'after' ? this.after() : go(['map', 'brief', 'reward', 'shop', 'camp', 'event'].includes(r.at) ? r.at : 'map'); },
  act: (row = Math.max(0, S.run.row)) => Math.min(BOSSES.length - 1, Math.floor(row / STAGES.length)),
  node: () => S.run.rows[S.run.row][S.run.col],
  open(row, col) { const r = S.run; if (row !== r.row + 1) return false; if (r.row < 0) return true; const a = r.rows[r.row].length, b = r.rows[row].length; if (a === 1 || b === 1) return true; return Math.abs(col / (b - 1) - r.col / (a - 1)) <= .5; },
  // Dificultad: los rivales mejoran poco a poco durante toda la partida.
  extra() { const n = this.node(), x = S.run.row; return -.032 + x * .004 + x * x * .00006 + (S.run.heat || 0) + (n.k === 'duelo' ? .012 : 0); },
  // Desde el segundo nivel los rivales también llevan reliquias.
  rivalMods() { const m = {}; for (const x of shuffle(RELICS.filter(x => x.r < 3 && ['Defensa', 'Objetos', 'Conducción'].includes(x.tag) && x.id !== 'phoenix')).slice(0, this.act() * 2)) for (const [k, v] of Object.entries(x.mods || { [x.id]: x.v })) m[k] = (m[k] || 0) + v; return m; },
  mods() {
    const m = {}, add = (o, n) => { for (const k in o) m[k] = (m[k] || 0) + o[k] * n; }; for (const [id, n] of Object.entries(S.run.own)) { const x = relic(id); add(x.mods || { [id]: x.v }, n); }
    for (const u of META) if (u.mods) add(u.mods, this.lvl(u.id)); if (S.run.row >= 0 && this.node().boss) add({ speed: .015 }, this.lvl('cazador')); return m;
  },
  // Reliquias que aún caben, barajadas según su rareza.
  pool(max = 3, min = 0, ok = () => true) {
    const luck = 1 + this.lvl('fortuna') * .3 + this.act() * .15, w = x => RARITY[x.r][2] / RELICS.filter(q => q.r === x.r).length * (x.r > 1 ? luck : 1);
    return RELICS.filter(x => x.r <= max && x.r >= min && (S.run.own[x.id] || 0) < (x.max || 3) && ok(x)).map(x => [Math.random() ** (1 / w(x)), x]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  },
  take(id) { S.run.own[id] = (S.run.own[id] || 0) + 1; if (id === 'r_corazon') { S.run.max++; S.run.hp++; } },
  // Quita una reliquia al azar y devuelve cuál.
  lose() { const id = pick(Object.keys(S.run.own)); if (!--S.run.own[id]) delete S.run.own[id]; return id; },
  grant(x) { if (!x) { S.run.gold += 30; return 'Recibes 30 de oro.'; } this.take(x.id); return `Obtienes ${x.name}: ${x.text}.`; },
  gift(r) { return this.grant(this.pool(r, r)[0] || this.pool()[0]); },
  offer(n, min = 0) { S.run.min = min; S.run.offer = this.pool(3, min).slice(0, n + this.lvl('ojo') + (S.run.own.r_catalejo ? 1 : 0)).map(x => x.id); },
  enter(row, col) {
    const r = S.run; if (!this.open(row, col)) return; const act = this.act(); r.row = row; r.col = col; const n = this.node(); if (this.act() !== act) r.rerolls = Math.max(r.rerolls || 0, this.lvl('reroll')); r.camps = 1 + this.lvl('forja');
    if (r.own.r_banco) r.gold += Math.min(25, Math.floor(r.gold * .1));
    if (n.track) return this.goto('brief'); if (n.k === 'tesoro') { this.offer(2); Sound.fx('relic'); return this.goto('reward'); }
    if (n.k === 'tienda') { const c = [1, .8, .7][this.lvl('regateo')] * (r.own.r_cupon ? .8 : 1) * (1 + this.act() * .4); r.restock = 0; r.price = c; r.shop = this.pool().slice(0, 3 + this.lvl('mercader')).map(x => ({ id: x.id, cost: Math.round(RARITY[x.r][1] * c) })); r.heal = Math.round(35 * c); return this.goto('shop'); }
    if (n.k === 'evento') { const left = EVENTS.filter(e => !(r.seen ||= []).includes(e.t)); r.ev = pick(left.length ? left : EVENTS).t; r.seen.push(r.ev); r.evDone = null; } this.goto(n.k === 'hoguera' ? 'camp' : 'event');
  },
  stockCost: () => Math.round(25 * (1 + Rogue.act() * .4) * 2 ** (S.run.restock || 0)),
  stock() { const r = S.run; r.gold -= this.stockCost(); r.restock = (r.restock || 0) + 1; r.shop = this.pool().slice(0, r.shop.length).map(x => ({ id: x.id, cost: Math.round(RARITY[x.r][1] * r.price) })); },
  // Resuelve la carrera: oro, vidas y recompensa.
  settle(res) {
    const r = S.run, n = this.node(), me = res.find(x => x.player).rank, boss = n.boss && res.find(x => x.id === n.boss).rank, ok = n.boss ? me < boss : me <= { elite: 3, duelo: 1 }[n.k] || (n.k === 'carrera' && me <= 4), big = n.k === 'elite' || n.k === 'duelo'; r.reborn = r.spared = false;
    const g = Math.round((n.k === 'duelo' ? ok ? 60 : 0 : [48, 40, 34, 28, 18, 14, 10, 8][me - 1] * (n.k === 'elite' ? 1.6 : 1)) * (1 + (this.mods().gold || 0))) + (big && ok ? 20 * this.lvl('recompensa') : 0) + (me === 1 ? 25 * (r.own.r_podio || 0) : 0) + (S.race?.bounty || 0); r.gold += g;
    if (!ok && n.k === 'duelo') { r.fee = Math.min(r.gold, 25); r.gold -= r.fee; } else if (!ok && r.safe) { r.safe--; r.spared = true; } else if (!ok && --r.hp <= 0 && r.own.phoenix) { delete r.own.phoenix; r.hp = 2; r.reborn = true; } r.last = { ok, g, me, k: n.k };
    // Los rivales aprenden: si ganas con mucha ventaja aprietan más; si pierdes, aflojan.
    const mine = res.find(x => x.player), next = res.find(x => x.rank === 2); r.heat = clamp((r.heat || 0) + (me === 1 ? Math.min(.03, (next.time - mine.time) / mine.time * .4) : ok ? 0 : -.015), 0, .05 + this.act() * .05); r.at = 'after'; this.save();
  },
  verdict() { const r = S.run, l = r.last; return `Ganas ${l.g} de oro` + (l.ok ? '.' : l.k === 'duelo' ? ` y pagas ${r.fee} por perder el duelo.` : r.spared ? '. El seguro cubre la derrota: no pierdes ninguna vida.' : r.reborn ? '. La pluma de fénix te devuelve a la carrera.' : ' y pierdes una vida.'); },
  after() {
    const r = S.run, n = this.node(); closeRace(); if (n.boss && r.last.ok) { const u = store.get('unlocked', []); if (!u.includes(n.boss)) { store.set('unlocked', [...u, n.boss]); r.freed = [...(r.freed || []), n.boss]; } r.beaten = (r.beaten || 0) + 1; if (n.final) { r.won = true; return this.end(); } r.hp = Math.min(r.max, r.hp + 1 + this.lvl('veterano')); } if (r.hp <= 0) return this.end(); if (n.k === 'jefe' && !r.last.ok) return this.goto('brief'); if (!r.last.ok) return this.goto('map');
    this.offer(3, n.k === 'elite' || n.k === 'duelo' || n.boss ? 1 : 0); this.goto(r.offer.length ? 'reward' : 'map');
  },
  end() { const r = S.run, m = this.meta(); r.gain = Math.round(Math.max(5, (r.row + 1) * 4 + (r.beaten || 0) * 15 + (r.won ? 100 : 0)) * (1 + .12 * this.lvl('erudito'))); m.esencia += r.gain; m.runs++; if (r.won) m.wins++; store.set('meta', m); store.set('run', null); go('over'); },
  goal(n) { return n.boss ? `Termina por delante de ${racer(n.boss).name}, el jefe.` : n.k === 'duelo' ? 'Un solo rival. Si ganas, eliges una reliquia rara o mejor; si pierdes, pagas 25 de oro, pero no pierdes vidas.' : `Termina entre los ${n.k === 'elite' ? 'tres' : 'cuatro'} primeros o perderás una vida.`; },
};

const img = (k, c = "ic") => `<img class="${c}" src="${WOW.icon(k)}" alt="">`, icon = k => img("n_" + k);
const status = () => `<div class="purse"><span class="lamps" aria-label="Vidas: ${S.run.hp} de ${S.run.max}">${Array.from({ length: S.run.max }, (_, i) => `<b class="lamp ${i < S.run.hp ? 'on' : ''}"></b>`).join('')}</span><span class="job">Nivel ${Rogue.act() + 1} de ${BOSSES.length}</span><span class="gold">${img("gold")}${S.run.gold} de oro</span></div>`;
const pouch = () => { const e = Object.entries(S.run.own); return e.length ? `<ul class="pouch">${e.map(([id, n]) => { const x = relic(id); return `<li class="q${x.r}" title="${x.text}">${img(relicIcon(x))}${x.name}${n > 1 ? ' ×' + n : ''}</li>`; }).join('')}</ul>` : '<p class="job">Aún no llevas reliquias.</p>'; };
const relicBtn = (x, attr, extra = '') => { const n = S.run.own[x.id]; return `<button ${attr} class="relic q${x.r} ${x.tag === 'Maldita' ? 'curse' : ''}">${img(relicIcon(x))}<em>${RARITY[x.r][0]}, ${x.tag.toLowerCase()}${n ? `. Llevas ${n}` : ''}</em><strong>${x.name}</strong><span>${x.text}</span>${extra}</button>`; };

const ROGUE_SCREENS = {
  hub: () => { const m = Rogue.meta(), old = Rogue.saved(), g = [...new Set(META.map(u => u.g))], cur = g.includes(S.shelf) ? S.shelf : g[0], have = META.reduce((s, u) => s + (m[u.id] || 0), 0), all = META.reduce((s, u) => s + u.cost.length, 0); return `<section class="wide hub"><div><h2>Roguelike</h2><p>Cinco niveles, cada uno con su mapa y su jefe. Elige ruta, gana oro y reliquias y no te quedes sin vidas. Si caes, la partida termina, pero la esencia que ganes mejora las siguientes. Los jefes vencidos se unen a tu plantilla.</p><p>La partida se guarda sola en cada parada: puedes dejarla y seguir otro día.</p><p class="job">Partidas: ${m.runs}. Victorias: ${m.wins}. Esencia: <b>${m.esencia}</b></p><div class="row"><button data-go="title" data-back class="alt">Volver</button>${old ? `<button data-go="runResume">Continuar (nivel ${Rogue.act(Math.max(0, old.row)) + 1})</button>` : ''}<button data-go="rogueRacer" class="${old ? 'alt' : ''}">Nueva partida</button></div>${old ? '<p class="job">Empezar otra borra la que tienes a medias.</p>' : ''}</div>
    <div><h3>Mejoras permanentes</h3><p class="job">${have} de ${all} conseguidas</p><div class="seg shelf">${g.map(x => `<button data-shelf="${x}" class="${x === cur ? 'sel' : ''}">${x}</button>`).join('')}</div><div class="meta">${META.filter(u => u.g === cur).map(u => { const l = m[u.id] || 0, c = u.cost[l]; return `<button data-meta="${u.id}" class="alt" ${c === undefined || c > m.esencia ? 'disabled' : ''}><strong>${u.name} ${l}/${u.cost.length}</strong><span>${u.text}</span><em>${c === undefined ? 'Completa' : c + ' de esencia'}</em></button>`; }).join('')}</div></div></section>`; },
  map: () => { const r = S.run, L = STAGES.length, act = Rogue.act(r.row + 1); return `<section class="wide">${status()}<h2>Nivel ${act + 1}: ${ACTS[act]}</h2><div class="map">${r.rows.slice(act * L, act * L + L).map((row, x) => { const i = act * L + x; return `<div class="stage">${row.map((n, j) => { const o = Rogue.open(i, j), h = i === r.row && j === r.col; return `<button class="node ${n.k} ${h ? 'here' : ''} ${i < r.row ? 'past' : ''}" data-node="${i},${j}" ${o ? '' : 'disabled'} title="${n.track ? findTrack(n.track).name : ''}">${n.boss ? `<img class="ic" src="${FACES[n.boss] || WOW.icon('n_jefe')}" alt="">` : icon(n.k)}<span>${n.boss ? racer(n.boss).name : NODE[n.k]}${n.mutator ? ' *' : ''}</span></button>`; }).join('')}</div>`; }).join('')}</div><ol class="acts">${ACTS.map((t, i) => `<li class="${i < act ? 'done' : i === act ? 'now' : ''}">${t}</li>`).join('')}</ol>${pouch()}<div class="row"><button data-go="title" class="alt">Guardar y salir</button><button data-go="runQuit" class="alt">${S.sure ? '¿Seguro? Terminar partida' : 'Terminar partida'}</button></div></section>`; },
  brief: () => { const n = Rogue.node(), t = findTrack(n.track); return `<section class="panel">${status()}<h2>${n.boss ? racer(n.boss).name : NODE[n.k]}</h2>${n.boss ? `<img class="boss" src="${FACES[n.boss] || WOW.icon('n_jefe')}" alt=""><p class="job">${racer(n.boss).job}. ${racer(n.boss).bio}</p>` : ''}<div class="track big" style="--a:${t.sky[0]};--b:${t.sky[1]}">${trackSVG(t, n.mirror)}<strong>${t.name}${n.mirror ? ' (espejo)' : ''}</strong><em>${n.laps} vueltas</em></div>${n.mutator ? `<p class="mut">${MUTATORS[n.mutator]}</p>` : ''}<p>${Rogue.goal(n)}</p><div class="row"><button data-go="start">Correr</button><button data-go="title" class="alt">Guardar y salir</button></div></section>`; },
  reward: () => { const r = S.run; return `<section class="wide">${status()}<h2>Elige una reliquia</h2><div class="tal">${r.offer.map(id => relicBtn(relic(id), `data-tal="${id}"`)).join('')}</div><div class="row">${r.rerolls ? `<button data-go="runReroll" class="alt">Cambiar las opciones (${r.rerolls})</button>` : ''}<button data-go="map" class="alt">No elegir ninguna (+15 de oro)</button></div></section>`; },
  shop: () => { const r = S.run; return `<section class="wide">${status()}<h2>Mercader goblin</h2><div class="tal">${r.shop.map((s, i) => relicBtn(relic(s.id), `data-buy="${i}" ${s.sold || s.cost > r.gold ? 'disabled' : ''}`, `<b>${s.sold ? 'Vendida' : s.cost + ' de oro'}</b>`)).join('')}</div><div class="row"><button data-buy="heal" class="alt" ${r.hp >= r.max || r.gold < r.heal ? 'disabled' : ''}>Curar una vida (${r.heal} de oro)</button><button data-buy="stock" class="alt" ${r.gold < Rogue.stockCost() ? 'disabled' : ''}>Renovar el género (${Rogue.stockCost()} de oro)</button><button data-go="map">Seguir el camino</button></div></section>`; },
  camp: () => `<section class="panel">${status()}<h2>Hoguera</h2><p>La leña cruje y nadie te persigue, de momento. ${S.run.camps > 1 ? 'Con el yunque portátil hay tiempo para dos cosas.' : 'Solo hay tiempo para una cosa.'}</p><nav><button data-camp="rest">Descansar: recuperas 2 vidas</button><button data-camp="forge" class="alt">Forjar: ganas una reliquia rara</button><button data-camp="swap" class="alt" ${Object.keys(S.run.own).length ? '' : 'disabled'}>Refundir: cambias una reliquia al azar por otra de rareza superior</button></nav>${S.run.campDone ? `<p class="mut">${S.run.campDone}</p>` : ''}</section>`,
  event: () => { const r = S.run, ev = EVENTS.find(e => e.t === r.ev) || EVENTS[0]; return `<section class="panel">${status()}<h2>${ev.t}</h2><p>${r.evDone || ev.p}</p><nav>${r.evDone ? '<button data-go="map">Seguir el camino</button>' : ev.o.map((o, i) => `<button data-ev="${i}" class="alt" ${o[1](r) ? '' : 'disabled'}>${o[0]}</button>`).join('')}</nav></section>`; },
  over: () => { const r = S.run, L = STAGES.length; return `<section class="panel"><h2>${r.won ? 'Azeroth es tuyo' : 'Fin de la partida'}</h2><p>${r.won ? 'Has vencido a los cinco jefes. En las tabernas ya exageran tu historia.' : `Llegaste al nivel ${Rogue.act() + 1}, parada ${Math.max(0, r.row) % L + 1} de ${L}.`}</p>${(r.freed || []).map(id => `<p class="mut">Nuevo corredor: ${racer(id).name}</p>`).join("")}<p class="job">Ganas ${r.gain} de esencia para mejoras permanentes.</p>${pouch()}<div class="row"><button data-go="title" class="alt">Menú</button><button data-go="hub">Mejoras y nueva partida</button></div></section>`; },
};
const ROGUE_ACT = {
  hub() { S.run = null; S.sure = false; go('hub'); }, rogueRacer() { S.mode = 'run'; pickRacer(); }, runResume() { Rogue.resume(); },
  map() { if (S.screen === 'reward') S.run.gold += 15; S.sure = false; Rogue.goto('map'); }, runReroll() { const r = S.run; if (!r.rerolls) return; r.rerolls--; const n = r.offer.length, was = r.offer; r.offer = Rogue.pool(3, r.min || 0, x => !was.includes(x.id)).slice(0, n).map(x => x.id); Sound.fx('relic'); Rogue.goto('reward'); },
  runQuit() { if (S.sure) { S.sure = false; Rogue.end(); } else { S.sure = true; go('map', '[data-go=runQuit]'); } },
};
function rogueClick(d) {
  const r = S.run; if (d.node) { S.sure = false; Rogue.enter(...d.node.split(',').map(Number)); } else if (d.tal) { Rogue.take(d.tal); Sound.fx('get'); Rogue.goto('map'); } else if (d.shelf) { S.shelf = d.shelf; go('hub', `[data-shelf="${d.shelf}"]`); }
  else if (d.buy) { if (d.buy === 'heal') { r.gold -= r.heal; r.hp++; } else if (d.buy === 'stock') Rogue.stock(); else { const s = r.shop[d.buy]; r.gold -= s.cost; s.sold = true; Rogue.take(s.id); } Sound.fx('coin'); Rogue.goto('shop'); }
  else if (d.camp) {
    if (d.camp === 'rest') { r.hp = Math.min(r.max, r.hp + 2); r.campDone = 'Recuperas el aliento.'; } else if (d.camp === 'forge') r.campDone = Rogue.gift(1); else { const id = Rogue.lose(); r.campDone = `Fundes ${relic(id).name}. ${Rogue.gift(Math.min(3, relic(id).r + 1))}`; }
    if (--r.camps > 0) Rogue.goto('camp'); else { r.campDone = ''; Rogue.goto('map'); }
  }
  else if (d.ev) { r.evDone = EVENTS.find(e => e.t === r.ev).o[d.ev][2](r); Rogue.goto('event'); }
  else if (d.meta) { const m = Rogue.meta(), u = META.find(x => x.id === d.meta), l = m[d.meta] || 0; if (u.cost[l] <= m.esencia) { m.esencia -= u.cost[l]; m[d.meta] = l + 1; store.set('meta', m); Sound.fx('coin'); } go('hub', `[data-meta=${d.meta}]`); } else return false; return true;
}
