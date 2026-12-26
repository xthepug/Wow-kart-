// Colección: qué está desbloqueado, compras con esencia, caídas del 5 % tras cada carrera y códigos de desarrollador.
const DROP = .05;
const Unlocks = {
  open: false, // Sala privada con todo desbloqueado: vale solo mientras dura la sala.
  dev: () => store.get('dev', false),
  list: k => k === 'r' ? RACERS : k === 'v' ? VEHICLES : MOUNTS,
  def(k, id) { return this.list(k).find(x => x.id === id); },
  // Conseguido de verdad, sin contar códigos ni salas.
  owned(k, id) {
    const d = this.def(k, id); if (!d) return false;
    if (d.boss) return store.get('unlocked', []).includes(k === 'v' ? d.boss : d.id);
    return !d.get || d.get === 'libre' || store.get('own', []).includes(k + ':' + id) || (k === 'v' && RACERS.some(r => r.veh === id && r.get !== 'libre' && r.get && this.owned('r', r.id)));
  },
  has(k, id) { return this.open || this.dev() || this.owned(k, id); },
  // Lo que falta para usar un equipamiento: [[tipo, id], ...].
  missing(s) { const l = [['r', s.racer]]; if (s.mode !== 'm') l.push(['v', s.veh]); if (s.mode !== 'v') l.push(['m', s.mount]); return l.filter(([k, id]) => !this.has(k, id)); },
  how(k, id) { const d = this.def(k, id); if (d.boss) return `Vence a ${racer(k === 'v' ? d.boss : d.id).name} en el modo roguelike`; if (d.get === 'caida') return '5 % de probabilidad tras cada carrera terminada'; return `${d.get} de esencia en la Colección`; },
  add(k, id) { const o = store.get('own', []); if (!o.includes(k + ':' + id)) store.set('own', [...o, k + ':' + id]); },
  buy(k, id) { const d = this.def(k, id), m = Rogue.meta(); if (typeof d?.get !== 'number' || this.owned(k, id) || m.esencia < d.get) return false; m.esencia -= d.get; store.set('meta', m); this.add(k, id); return true; },
  // Tirada tras terminar una carrera. Nunca sale algo repetido.
  roll(rnd = Math.random) { if (rnd() >= DROP) return null; const pool = ['r', 'v', 'm'].flatMap(k => this.list(k).filter(d => d.get === 'caida' && !this.owned(k, d.id)).map(d => [k, d.id])); if (!pool.length) return null; const x = pool[Math.floor(rnd() * pool.length)]; this.add(...x); return x; },
  code(t) {
    const c = String(t).toUpperCase().replace(/[^A-Z]/g, '');
    if (c === 'MRGLGLGL') { store.set('dev', !this.dev()); return this.dev() ? 'Todo desbloqueado. Repite el código para volver a tu progreso.' : 'Código desactivado. Tu progreso sigue intacto.'; }
    if (c === 'ORODEAZEROTH') { const m = Rogue.meta(); m.esencia += 500; store.set('meta', m); Vales.add(100); return `Recibes 500 de esencia y 100 vales de la Feria. Tienes ${m.esencia} de esencia.`; }
    return null;
  },
};
