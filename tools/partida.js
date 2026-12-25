// Prueba automática para la consola del navegador: juega una partida roguelike pulsando los botones reales.
// await partida({ ventaja: 1.12 }) devuelve el registro de pantallas y el final.
async function partida({ ventaja = 1.12, id = 'jaina', modo = '', hasta } = {}) {
  const log = [], C = s => { const b = document.querySelector('#ui ' + s); if (!b) throw new Error(`Falta ${s} en ${S.screen}`); b.click(); }, espera = ms => new Promise(r => setTimeout(r, ms));
  ACT.title(); C('[data-go=hub]'); C('[data-go=rogueRacer]'); C(`[data-racer=${id}]`); C('[data-go=racerOk]'); if (modo) C(`[data-mode=${modo}]`); C('[data-go=setupOk]');
  for (let g = 0; g < 400; g++) {
    const s = S.screen, any = q => [...document.querySelectorAll('#ui ' + q)].filter(b => !b.disabled);
    if (s === 'over') { log.push(S.run.won ? 'VICTORIA' : 'DERROTA fila ' + S.run.row); return log; } if (hasta?.()) return log;
    if (s === 'map') pick(any('[data-node]')).click();
    else if (s === 'brief') {
      C('[data-go=start]'); while (!S.race || hudEl.hidden) await espera(20); S.paused = true; const r = S.race, n = Rogue.node(); r.auto = true; r.player.max *= ventaja; for (let i = 0; i < 20000 && !r.player.finished; i++) r.step(1 / 60);
      clearTimeout(S.endT); finish(r.results(), r.track.def); log.push(`${n.k} ${n.boss || ''} ${n.track}: ${S.run.last.me}.º ${S.run.last.ok ? 'ok' : 'fallo'}, vidas ${S.run.hp}, oro ${S.run.gold}, botín ${r.bounty}, margen ${Math.round(S.last.find(x => !x.player).time - S.last.find(x => x.player).time)}`);
    } else if (s === 'results') C('[data-go=next]'); else if (s === 'camp') pick(any('[data-camp]')).click(); else (pick(any('[data-tal],[data-buy],[data-ev]')) || any('[data-go=map]')[0]).click();
    if (S.run && Object.values(S.run.own).some(n => !(n > 0))) throw new Error('Reliquia con cantidad inválida'); await espera(2);
  }
  throw new Error('La partida no termina: ' + log.slice(-4).join(' | '));
}
