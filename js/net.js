// Partidas privadas entre navegadores (WebRTC con PeerJS). Quien crea la sala ejecuta la carrera en su ordenador;
// el servicio público de PeerJS solo pone en contacto a los jugadores con el código.
const NET = {
  lib: 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', prefix: 'azeroth-kart-1-', version: 2, max: 8, abc: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  // Si algunos amigos no logran conectar, añade aquí un servidor TURN propio: { urls: 'turn:...', username: '...', credential: '...' }.
  ice: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }],
};
const ROOM = { track: 'azar', mirror: false, laps: 3, level: 'normal', fill: true, items: true, free: true };
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), cleanName = t => String(t ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 14) || 'Jugador';

const Net = {
  peer: null, role: '', code: '', room: null, me: null, conns: new Map(), busy: '', error: '', race: null,
  async lib() { if (window.Peer) return; await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = NET.lib; s.onload = ok; s.onerror = () => { s.remove(); ko(new Error('No se pudo descargar el módulo de red. Revisa tu conexión.')); }; document.head.append(s); }); },
  open(id) { return new Promise((ok, ko) => { const p = new Peer(id, { config: { iceServers: NET.ice }, debug: 0 }), t = setTimeout(() => { p.destroy(); ko(new Error('El servicio de salas no responde. Prueba otra vez.')); }, 15000); p.on('open', () => { clearTimeout(t); ok(p); }); p.on('error', e => { clearTimeout(t); ko(e); }); }); },
  why(e) { return { 'peer-unavailable': 'No hay ninguna sala con ese código.', 'browser-incompatible': 'Este navegador no permite conexiones directas.', network: 'Se ha perdido la conexión con el servicio de salas.', 'server-error': 'El servicio de salas no responde. Prueba otra vez.' }[e?.type] || e?.message || 'No se pudo conectar.'; },

  // ---------- Anfitrión ----------
  async create(name) {
    await this.lib(); let p; for (let i = 0; !p; i++) { this.code = Array.from({ length: 5 }, () => pick([...NET.abc])).join(''); try { p = await this.open(NET.prefix + this.code); } catch (e) { if (e.type !== 'unavailable-id' || i > 4) throw e; } }
    this.peer = p; this.role = 'host'; this.me = 'host'; this.room = { set: { ...ROOM, ...store.get('sala', {}) }, players: [{ id: 'host', name: cleanName(name), setup: S.setup, ready: true }], racing: false }; this.beat();
    p.on('connection', c => this.guest(c)); p.on('disconnected', () => { if (this.peer === p && !p.destroyed) setTimeout(() => { try { p.reconnect(); } catch { /* cerrado */ } }, 2000); }); p.on('error', e => console.warn('Red:', e.type));
  },
  guest(c) {
    c.on('open', () => { c.seen = performance.now(); });
    c.on('data', m => {
      if (!m || typeof m !== 'object' || this.role !== 'host') return; c.seen = performance.now(); const id = c.peer, p = this.room.players.find(x => x.id === id);
      if (m.t === 'hola') {
        const no = m.v !== NET.version ? 'La sala usa otra versión del juego. Recarga la página.' : this.room.players.length >= NET.max ? 'La sala está llena.' : p ? 'Ya estás en la sala.' : ''; if (no) { c.send({ t: 'no', why: no }); setTimeout(() => c.close(), 800); return; }
        this.conns.set(id, c); this.room.players.push({ id, name: cleanName(m.name), setup: setupFor(m.setup?.racer, m.setup), ready: false }); c.send({ t: 'si', me: id, code: this.code }); this.share();
      } else if (!p) return;
      else if (m.t === 'yo') { if (m.setup) p.setup = setupFor(m.setup.racer, m.setup); if ('ready' in m) p.ready = !!m.ready; this.share(); }
      else if (m.t === 'cargado') this.race?.loaded.add(id);
      else if (m.t === 'adios') this.drop(id);
      else if (S.race && this.race) { const k = S.race.kart(this.race.uids[id]); if (!k || k.human !== 'remote') return; if (m.t === 'p') S.race.setPose(k, m.p); else if (m.t === 'usar') S.race.useItem(k); }
    });
    c.on('close', () => { if (this.conns.get(c.peer) === c) this.drop(c.peer); }); c.on('error', () => {});
  },
  // Un jugador se va o se cae: su kart lo sigue llevando la máquina.
  drop(id) {
    const c = this.conns.get(id); if (!c) return; this.conns.delete(id); setTimeout(() => c.close(), 200); const p = this.room.players.find(x => x.id === id); this.room.players = this.room.players.filter(x => x.id !== id);
    if (this.race) { const u = this.race.uids[id], k = S.race?.kart(u); this.race.gone.add(id); if (k?.human === 'remote') { k.human = ''; S.race.ev('ai', u); msg(`${p.name} se ha ido. Sigue la máquina`); } } this.share();
  },
  // Manda la sala a todos y repinta la pantalla. Si el circuito elegido es de un jugador, va dentro.
  share() { if (this.role === 'host') { const id = this.room.set.track; if (id !== 'azar' && !TRACKS.some(t => t.id === id)) { this.room.custom = Customs.list().find(t => t.id === id) || null; if (!this.room.custom) this.room.set.track = 'azar'; } else this.room.custom = null; this.send({ t: 'sala', room: this.room }); } redraw('sala'); },
  config(k, v) { this.room.set[k] = v; store.set('sala', this.room.set); if (k === 'free') { Unlocks.open = v; for (const p of this.room.players) if (p.id !== 'host') p.ready = false; const me = this.room.players[0]; if (!v && Unlocks.missing(me.setup).length) me.setup = S.setup = savedSetup(); } this.share(); },
  canStart() { return this.role === 'host' && !this.race && this.room.players.every(p => p.ready) && (this.room.players.length > 1 || this.room.set.fill); },
  begin() {
    if (!this.canStart()) return; const s = this.room.set; if (s.track !== 'azar' && !findTrack(s.track)) return this.config('track', 'azar'); const hum = shuffle([...this.room.players]), ai = s.fill ? rivals(NET.max - hum.length, hum.map(p => p.setup.racer)) : [];
    const grid = [...ai.map(setup => ({ setup })), ...hum.map(p => ({ setup: p.setup, name: p.name, pid: p.id }))].map((e, uid) => ({ ...e, uid })), def = { track: s.track === 'azar' ? pick(TRACKS).id : s.track, mirror: s.mirror, laps: s.laps, level: s.level, items: s.items, grid, custom: TRACKS.some(t => t.id === s.track) || s.track === 'azar' ? null : Customs.raw(s.track) };
    this.race = { loaded: new Set(), gone: new Set(), uids: Object.fromEntries(grid.filter(e => e.pid).map(e => [e.pid, e.uid])), t: performance.now(), snap: 0, go: false }; this.room.racing = true; for (const p of this.room.players) p.ready = p.id === 'host'; this.send({ t: 'carrera', def }); this.share(); startOnline(def);
  },
  end() { const res = S.race.results().map(({ player, ...r }) => r); this.send({ t: 'fin', res }); this.race = null; this.room.racing = false; finishOnline(res); this.share(); },

  // ---------- Invitado ----------
  async join(code, name) {
    await this.lib(); code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length !== 5) throw new Error('El código tiene 5 letras o números.'); const p = await this.open();
    await new Promise((ok, ko) => {
      const c = p.connect(NET.prefix + code, { reliable: true, serialization: 'json' }), t = setTimeout(() => ko(new Error('No se pudo conectar con el anfitrión. Puede que una de las dos redes bloquee la conexión directa.')), 20000), bad = e => { clearTimeout(t); ko(e); };
      p.on('error', bad); c.on('open', () => { c.seen = performance.now(); c.send({ t: 'hola', v: NET.version, name: cleanName(name), setup: S.setup }); });
      c.on('data', m => { if (!m || typeof m !== 'object') return; c.seen = performance.now(); if (m.t === 'no') bad(new Error(String(m.why).slice(0, 120))); else if (m.t === 'si') { clearTimeout(t); this.peer = p; this.role = 'client'; this.me = m.me; this.code = code; this.conns.set('host', c); this.beat(); ok(); } else if (this.role === 'client') this.hear(m); });
      c.on('close', () => { if (this.conns.get('host') === c) this.lost(); }); c.on('error', () => {});
    }).catch(e => { p.destroy(); throw e; });
  },
  hear(m) {
    if (m.t === 'sala') { const r = m.room; if (!r?.set || !Array.isArray(r.players)) return; if (!this.race) Customs.room = Customs.clean(r.custom); const free = !!r.set.free, first = !this.room, changed = first || free !== this.room.set.free; this.room = { set: { ...ROOM, ...r.set }, racing: !!r.racing, players: r.players.slice(0, NET.max).map(p => ({ id: String(p.id), name: cleanName(p.name), ready: !!p.ready, setup: setupFor(p.setup?.racer, p.setup) })) }; Unlocks.open = free; if (changed && Unlocks.missing(S.setup).length) { S.setup = savedSetup(); this.mine({ setup: S.setup }); } if (first) go('sala'); else redraw('sala'); }
    else if (m.t === 'carrera') { const d = m.def; if (d?.custom) Customs.receive(d.custom); if (!findTrack(d?.track) || !LEVELS[d.level] || !Array.isArray(d.grid)) return; this.race = { go: false, snap: 0 }; startOnline({ ...d, laps: clamp(Math.floor(d.laps) || 3, 1, 9), grid: d.grid.slice(0, NET.max).map(e => ({ uid: e.uid, pid: e.pid, name: e.pid && cleanName(e.name), setup: setupFor(e.setup?.racer, e.setup) })) }); }
    else if (m.t === 'ya') { if (this.race) { this.race.go = true; if (S.race) S.race.state = 'count'; } }
    else if (m.t === 's') { if (S.race && this.race) { for (const e of m.e || []) S.race.play(e); if (m.s) S.race.applySnapshot(m.s); } }
    else if (m.t === 'fin') { if (this.race && Array.isArray(m.res)) { this.race = null; finishOnline(m.res.slice(0, NET.max).filter(r => racer(r.id)).map(r => ({ ...r, name: r.human ? cleanName(r.name) : racer(r.id).name, time: +r.time || 0, best: +r.best || null, rank: Math.floor(+r.rank) || 1 }))); } }
    else if (m.t === 'adios') this.lost();
  },
  lost() { this.leave(); closeRace(); S.notice = 'El anfitrión ha cerrado la sala o se ha perdido la conexión.'; go('online'); },
  // Cambios propios: equipamiento o «listo».
  mine(o) { if (this.role === 'host') { Object.assign(this.room.players[0], o, { ready: true }); this.share(); } else if (this.role) this.send({ t: 'yo', ...o }); },

  // ---------- Común ----------
  send(m) { for (const c of this.conns.values()) if (c.open) { try { c.send(m); } catch (e) { console.warn('Red:', e.message); } } },
  loaded() { if (this.role === 'client') this.send({ t: 'cargado' }); else this.race?.loaded.add('host'); if (this.race?.go && S.race) S.race.state = 'count'; },
  // Se llama tras cada avance de la carrera.
  tick(dt) {
    const R = this.race, r = S.race; if (!R || !r) return; R.snap += dt;
    if (this.role === 'client') { for (const [t] of r.out.splice(0)) if (t === 'use') this.send({ t: 'usar' }); if (R.go && R.snap > .045) { R.snap = 0; this.send({ t: 'p', p: r.pose(r.player) }); } return; }
    if (!R.go) { const wait = Object.keys(R.uids).filter(id => !R.loaded.has(id) && !R.gone.has(id)); if (!wait.length || performance.now() - R.t > 60000) { R.go = true; r.state = 'count'; this.send({ t: 'ya' }); } return; }
    const s = R.snap > .062, e = r.out.splice(0); if (s || e.length) this.send({ t: 's', e, ...(s ? { s: r.snapshot() } : {}) }); if (s) R.snap = 0;
    // Acaba cuando llegan todos los jugadores, o pasado un margen desde el primero.
    const hum = r.karts.filter(k => k.human), done = r.karts.filter(k => k.finished), fh = hum.filter(k => k.finished).map(k => k.finished), all = fh.length === hum.length;
    if ((all && r.time > Math.max(...fh) + 3.8) || (fh.length && r.time > Math.min(...fh) + 40) || (done.length && r.time > Math.min(...done.map(k => k.finished)) + 90)) this.end();
  },
  // Pulso cada 2 s desde un Worker, que no se frena con la pestaña en segundo plano. También hace avanzar la carrera si la ventana no dibuja (pestaña oculta o tapada).
  beat() {
    this.worker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); let n = 0;
    this.worker.onmessage = () => { if (performance.now() - painted > 250) advance(false); if (++n % 60) return; this.send({ t: 'hb' }); for (const [id, c] of this.conns) if (performance.now() - c.seen > 20000) { if (this.role === 'host') this.drop(id); else return this.lost(); } };
  },
  leave() { this.send({ t: 'adios' }); const p = this.peer; if (p) setTimeout(() => p.destroy(), 300); this.worker?.terminate(); Object.assign(this, { peer: null, role: '', code: '', room: null, me: null, conns: new Map(), race: null, worker: null }); Customs.room = null; if (Unlocks.open) { Unlocks.open = false; if (Unlocks.missing(S.setup).length) S.setup = savedSetup(); } },
};
addEventListener('pagehide', () => { if (Net.role) { Net.send({ t: 'adios' }); Net.peer?.destroy(); } });
