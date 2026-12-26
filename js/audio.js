// Música y efectos del cliente de WoW (assets/mus y assets/snd) y motores hechos con sus bucles (assets/motores.js).
// MOTORS: capas de cada tipo de vehículo: [bucle, volumen parado, volumen a tope, ritmo parado, ritmo a tope].
const MOTORS = {
  carro: [['piedra', 0, .8, .7, 1.5], ['molino', 0, .5, .75, 1.6]], pesado: [['piedra', 0, 1, .55, 1.15], ['molino', 0, .5, .6, 1.2]], ligero: [['piedra', 0, .45, .9, 1.9], ['molino', 0, .65, .9, 1.9]],
  tauren: [['piedra', 0, .8, .65, 1.35], ['tauren', .04, .5, .7, 1.5]], muerto: [['piedra', 0, .7, .65, 1.4], ['ascensor', 0, .55, .7, 1.4]], elfo: [['piedra', 0, .5, .9, 1.7], ['luna', .12, .4, .9, 1.25]],
  tanque: [['tanque', .4, 1, .65, 1.2], ['vapor', .08, .2, .8, 1.3]], tren: [['tanque', .3, .6, .55, 1], ['metro', 0, .7, .6, 1.25], ['vapor', .06, .16, .7, 1.1]], rieles: [['metro', 0, .9, .6, 1.35]],
  cohete: [['tritura', .4, .4, .8, 1.35], ['cohete', .12, .9, .65, 1.25]], gnomo: [['tonk', .45, .7, .8, 1.5], ['cohete', .05, .55, .8, 1.4]], helice: [['zepelin', .5, .9, .8, 1.45], ['tonk', .2, .4, .8, 1.3]],
  mecha: [['piedra', 0, .8, .7, 1.5], ['molino', 0, .4, .75, 1.6], ['mecha', .22, .35, 1, 1.15]], lava: [['piedra', 0, .9, .55, 1.15], ['llama', .3, .6, .9, 1.2]], agua: [['molino', 0, .4, .7, 1.3], ['agua', .1, .7, .8, 1.35]], barril: [['piedra', 0, .8, .7, 1.4], ['agua', .1, .45, .8, 1.3]],
  zancudo: [['zancudo', .4, .8, .8, 1.5]], arana: [['arana', .4, .8, .8, 1.5]], nada: [],
};
const MOTOR_OF = {
  orco: 'pesado', cuadriga: 'muerto', baldios: 'tauren', vudu: 'cohete', cartel: 'cohete', balista: 'pesado', gemas: 'rieles', mina: 'rieles', lunar: 'elfo', voladora: 'helice', bomba: 'mecha', dinamita: 'mecha', despojos: 'muerto', catapulta: 'lava', barca: 'agua', carretilla: 'ligero', vapor: 'tanque', giro: 'helice', gitano: 'carro', feria: 'carro', gujas: 'elfo', elfico: 'elfo', gnomeran: 'gnomo', gigante: 'tren', heno: 'carro', peste: 'muerto', barrica: 'barril', caravana: 'tauren', canoa: 'agua', minero: 'cohete',
  zepelin: 'helice', cazacielos: 'helice', dirigible: 'cohete', explorador: 'helice', mecamogul: 'helice', mecaciclo: 'gnomo', infernal: 'gnomo', chopper: 'gnomo', horda: 'gnomo', alianza: 'gnomo', triciclo: 'gnomo', motocross: 'gnomo', goblinair: 'cohete', cohetelunar: 'cohete', extremo: 'cohete', trono: 'cohete', r21: 'cohete', triturador: 'arana', hierronegro: 'tanque', diligencia: 'carro', cervecero: 'barril',
};
// Pasos de las monturas: los demás llevan cascos.
const STEPS = { wolf: 'paw', saber: 'paw', raptor: 'paw', tall: 'paw', kodo: 'big', turtle: 'big', qiraji: 'big', mecha: 'metal', spider: 'metal', gryphon: 'flap', wyvern: 'flap', hippo: 'flap', drake: 'flap' };
const motorOf = s => (s.mode === 'm' ? { mecha: 'zancudo', spider: 'arana' }[s.mount] || 'nada' : MOTOR_OF[s.veh] || 'carro');
const Sound = {
  ctx: null, muted: false, track: null, want: null, pool: {},
  // Volúmenes elegidos por el jugador, de 0 a 1.
  set: { mus: .7, fx: .8, eng: .7 },
  config(k, v) { this.set[k] = clamp(v, 0, 1); if (this.track) this.track.volume = this.musicVol(); this.keep(); }, musicVol() { return Math.min(1, .6 * this.set.mus); }, keep() { store.set('sonido', { ...this.set, muted: this.muted }); },
  restore() { const s = store.get('sonido', {}); for (const k in this.set) if (Number.isFinite(s[k])) this.set[k] = clamp(s[k], 0, 1); this.muted = !!s.muted; },
  init() {
    if (this.ctx) { this.ctx.resume(); if (this.want) this.play(this.want); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .6; this.master.connect(c.destination);
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.engG = c.createGain(); this.engG.gain.value = 0; this.engG.connect(this.master); this.voices = [0, 1, 2].map(i => { const g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); g.gain.value = 0; g.connect(p); p.connect(this.engG); return { g, p, kind: '', L: [], main: !i }; }); this.motors();
    const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = .6; this.skid = c.createGain(); this.skid.gain.value = 0; s.connect(bp); bp.connect(this.skid); this.skid.connect(this.master); s.start();
    if (this.want) this.play(this.want);
  },
  mute() { this.muted = !this.muted; if (this.ctx) this.master.gain.value = this.muted ? 0 : .6; if (this.track) this.track.muted = this.muted; this.keep(); },
  // Decodifica los bucles e iguala su volumen.
  async motors() {
    if (this.loops) return; this.loops = {}; try { await WOW.load('motores'); const P = WOW.packs.motores; for (const [k, [o, n]] of Object.entries(P.snd)) { const b = await this.ctx.decodeAudioData(P.buf.slice(o, o + n)), d = b.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i += 7) s += d[i] * d[i]; this.loops[k] = { b, k: Math.min(6, .13 / Math.sqrt(s / (d.length / 7) + 1e-9)) }; } } catch (e) { console.error(e); }
  },
  // Pone en una voz el motor de un vehículo y lo ajusta a su velocidad.
  rev(V, kind, v, vol, pan, boost) {
    const c = this.ctx, t = c.currentTime; if (V.kind !== kind) { for (const l of V.L) { l.g.gain.setTargetAtTime(0, t, .06); l.s.stop(t + .4); } V.kind = kind; V.L = [...MOTORS[kind], ...(V.main ? [['viento', 0, .3, .8, 1.2]] : [])].filter(l => this.loops[l[0]]).map(m => { const { b, k } = this.loops[m[0]], s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(V.g); s.start(t, Math.random() * b.duration); return { s, g, k, m }; }); }
    const u = clamp(Math.abs(v) / 52, 0, 1.35); for (const { s, g, k, m: [, g0, g1, r0, r1] } of V.L) { g.gain.setTargetAtTime(k * lerp(g0, g1, Math.min(1, u)), t, .08); s.playbackRate.setTargetAtTime(lerp(r0, r1, u) * (boost ? 1.14 : 1), t, .1); }
    V.g.gain.setTargetAtTime(vol, t, .1); if (V.p.pan) V.p.pan.setTargetAtTime(pan, t, .1);
  },
  // me: kart del jugador. near: otros karts cercanos, [kart, volumen, lado].
  engine(v, drift, on, me = null, near = []) {
    if (!this.ctx) return; const t = this.ctx.currentTime; this.engG.gain.setTargetAtTime(on ? .9 * this.set.eng : 0, t, .08); this.skid.gain.setTargetAtTime(on && drift ? .07 * this.set.fx : 0, t, .05); if (!on || !me || !this.loops?.viento) return;
    this.rev(this.voices[0], motorOf(me.setup), v, 1, 0, me.boost > 0); for (const i of [1, 2]) { const [k, vol, pan] = near[i - 1] || []; if (k) this.rev(this.voices[i], motorOf(k.setup), k.v, vol, pan, k.boost > 0); else this.voices[i].g.gain.setTargetAtTime(0, t, .15); }
  },
  // Volumen por efecto; los que no aparecen suenan a .55.
  vol: { box: .3, get: .5, tier: .3, boost: .6, bump: .25, jump: .25, count: .5, go: .45, win: .6, winH: .6, ui: .5, hit: .6, boom: .8, throw: .45, raven: .8, zap: .7, wind: .35, hoof1: .3, hoof2: .3, hoof3: .3, paw1: .4, paw2: .4, paw3: .4, big1: .4, big2: .4, big3: .4, metal1: .35, metal2: .35, metal3: .35, flap1: .4, flap2: .4, flap3: .4 },
  fx(n) {
    if (this.muted || !this.ctx || !this.set.fx) return; const file = { jump: 'throw', bump: 'hit' }[n] || n, l = this.pool[file] ||= [], now = performance.now(); if (l.at && now - l.at < 60) return; l.at = now;
    let a = l.find(x => x.paused || x.ended); if (!a) { if (l.length > 4) return; a = new Audio(`assets/snd/${file}.wav`); l.push(a); } a.volume = Math.min(1, (this.vol[n] ?? .55) * this.set.fx * 1.25); a.currentTime = 0; a.play().catch(() => {});
  },
  voice(v) { this.vol['v_' + v] = .9; this.fx('v_' + v); },
  play(name) {
    this.want = name; if (!this.ctx) return; if (this.track?.name === name) { this.track.playbackRate = 1; if (this.track.paused) this.track.play().catch(() => {}); return; }
    this.track?.pause(); const a = this.track = new Audio(`assets/mus/${name}.mp3`); a.name = name; a.loop = true; a.volume = this.musicVol(); a.muted = this.muted; a.play().catch(() => {});
  },
  setRate(r) { if (this.track) this.track.playbackRate = r; },
  stop() { this.track?.pause(); this.track = null; this.want = null; },
};
