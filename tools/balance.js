// Mide el equilibrio de vehículos y monturas. En la consola del juego: await balance() devuelve la tabla de tiempos por opción.
// Un mismo piloto automático, que derrapa en las curvas, corre solo cada circuito con cada opción. Resultado en % respecto a la media.
// Quita los peligros y promedia varios trazados: pillar o no un impulsor por centímetros cambia una vuelta un 5 %.
async function balance({ corredor = 'thrall', vueltas = 1, circuitos = TRACKS.map(t => t.id), solo, trazos = [-3, -1.5, 0, 1.5, 3], cambios } = {}) {
  closeRace(); S.screen = 'prueba'; Sound.engine(0, 0, false); const fx = Sound.fx; Sound.fx = () => {}; const opts = [...VEHICLES.map(v => ({ mode: 'v', veh: v.id })), ...MOUNTS.map(m => ({ mode: 'm', mount: m.id }))].filter(o => !solo || solo.includes(o.veh || o.mount)), out = opts.map(o => ({ id: o.veh || o.mount, t: [] }));
  // cambios: { nombre: { max, acc, turn, mods } } mide variaciones sueltas en lugar de las opciones.
  if (cambios) { opts.length = out.length = 0; for (const [id, x] of Object.entries(cambios)) { opts.push({ mode: 'v', veh: 'orco', x }); out.push({ id, t: [] }); } }
  await loadSetups(opts.map(o => setupFor(corredor, o)));
  try {
    for (const id of circuitos) {
      await loadTrack(findTrack(id)); const race = new Race(renderer, { track: id, laps: vueltas, level: 'normal', items: false, grid: [{ uid: 0, human: 'local', setup: setupFor(corredor) }] }), p = race.player, T = race.track; T.hazards = []; T.solids = [];
      for (const [n, o] of opts.entries()) { const k = new Kart({ uid: 0, human: 'local', setup: setupFor(corredor, o) }); if (o.x) for (const c in o.x) if (c === 'mods') k.mods = { ...k.mods, ...o.x.mods }; else k[c] += o.x[c]; k.model.dispose(); let s = 0; for (const lado of trazos) s += tiempo(race, p, k, T.point(T.N - 4, lado), lado); out[n].t.push(s / trazos.length); if (n % 2) await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); }
      race.dispose();
    }
  } finally { Sound.fx = fx; S.screen = 'title'; go('title'); }
  const media = circuitos.map((_, i) => out.reduce((s, o) => s + o.t[i], 0) / out.length); for (const o of out) { o.pct = o.t.map((t, i) => +((t / media[i] - 1) * 100).toFixed(2)); o.total = +(o.pct.reduce((a, b) => a + b) / o.pct.length).toFixed(2); }
  return out.sort((a, b) => a.total - b.total).map(o => [o.id, o.total, ...o.pct]);
}
// Reutiliza la carrera cambiando solo los números del kart: montar 50 circuitos sería lentísimo.
// El volante se corrige según el giro del kart, como haría una persona.
function tiempo(race, p, k, q, lado) {
  Object.assign(p, { max: k.max, acc: k.acc, turn: k.turn, wei: k.wei, mods: k.mods, x: q.x, y: q.y, z: q.z, h: q.a, mv: q.a, v: 0, vy: 0, i: race.track.N - 4, prog: race.track.N - 4, lat: 0, kx: 0, kz: 0, bag: null, lap: -1, laps: [], finished: 0, drift: 0, charge: 0, tier: 0, boost: 0, stun: 0, slip: 0, sleep: 0, inv: 0, air: false, jumped: false, stuck: 0, steerS: 0, item: null, roll: 0, draft: 0, driftHeld: false });
  race.time = 0; race.state = 'race'; race.track.time = 0; const T = race.track, N = T.N; let drift = false;
  for (let i = 0; i < 60 * 400 && !p.finished; i++) {
    race.time += 1 / 60; T.update(1 / 60); const look = 4 + Math.max(0, p.v) * .17, c = T.curv[(p.i + 8) % N], lane = clamp(c * 190 + lado, -HALF + 2.5, HALF - 2.5), t = T.point(p.prog + look, lane), d = wrapA(Math.atan2(t.x - p.x, t.z - p.z) - p.h); let m = 0; for (let j = 0; j < 12; j++) m = Math.max(m, Math.abs(T.curv[(p.i + j) % N]));
    if (!drift) drift = m > .013 && Math.abs(d) > .1 && p.v > 24 && Math.abs(p.lat) < HALF - 1; else if (p.tier >= 2 || (m < .008 && !p.air) || Math.abs(p.lat) > HALF + 1 || (p.drift && d * p.drift < -.22)) drift = false;
    race.drive(p, { steer: d * 2.9 * 1.77 / p.turn, gas: Math.abs(d) < .85 || p.v < 20, brake: false, drift }, 1 / 60); race.touch(p, 1 / 60);
  }
  return p.finished || 400;
}
