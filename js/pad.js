// Mando: menús, conducción, vibración, varios mandos y desconexiones. Usa el último mando que se haya tocado.
const Pad = {
  id: null, on: false, prev: {}, hold: 0, dir: '',
  all: () => [...(navigator.getGamepads?.() || [])].filter(p => p?.connected),
  get cur() { const l = this.all(); return l.find(p => p.index === this.id) || l[0]; },
  // Se llama una vez por fotograma. racing: los botones conducen en lugar de mover el menú.
  poll(dt, racing) {
    for (const p of this.all()) if (p.buttons.some(b => b.pressed) || p.axes.slice(0, 2).some(a => Math.abs(a) > .5)) { this.id = p.index; this.use(true); }
    const p = this.cur; if (!p) { this.prev = {}; return; }
    const now = {}, x = p.axes[0] || 0, y = p.axes[1] || 0; p.buttons.forEach((b, i) => { now[i] = b.pressed || b.value > .5; }); const was = this.prev; this.hit = i => now[i] && !was[i];
    if (this.hit(9)) pause(); else if (!racing) {
      const d = now[12] || y < -.6 ? 'up' : now[13] || y > .6 ? 'down' : now[14] || x < -.6 ? 'left' : now[15] || x > .6 ? 'right' : '';
      if (d !== this.dir) { this.dir = d; this.hold = .38; if (d) moveFocus(d); } else if (d && (this.hold -= dt) < 0) { this.hold = .11; moveFocus(d); }
      if (this.hit(0)) { const e = document.activeElement; if (e?.matches?.('#ui button')) e.click(); else if (!e?.matches?.('#ui input')) moveFocus('down'); } if (this.hit(1)) goBack();
      if (p.axes[3] && Math.abs(p.axes[3]) > .25) ui.scrollTop += p.axes[3] * 900 * dt;
    }
    this.prev = now;
  },
  // Volante, gatillos y botones de carrera.
  read() {
    const p = this.cur; if (!p) return null; const v = i => p.buttons[i]?.value || 0, b = i => !!p.buttons[i]?.pressed, hit = this.hit || (() => false), raw = p.axes[0] || 0, a = Math.max(0, Math.abs(raw) - .14) / .86;
    this.hit = null; // cada pulsación cuenta una sola vez
    return { steer: -Math.sign(raw) * Math.pow(a, 1.25) + (b(14) ? 1 : 0) - (b(15) ? 1 : 0), gas: b(0) ? 1 : v(7) > .06 ? v(7) : 0, brake: b(1) ? 1 : v(6) > .06 ? v(6) : 0, drift: b(5) || b(10), back: b(3), item: hit(2) || hit(4), reset: hit(8) };
  },
  rumble(f, ms) { if (!this.on || !store.get('vib', true)) return; const a = this.cur?.vibrationActuator; try { a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, f), weakMagnitude: Math.min(1, f * .7) })?.catch?.(() => {}); } catch { /* mando sin vibración */ } },
  use(v) { if (this.on !== v) { this.on = v; document.body.classList.toggle('pad', v); } },
};
addEventListener('gamepadconnected', e => { Pad.id = e.gamepad.index; msg('Mando conectado'); });
addEventListener('gamepaddisconnected', e => { if (Pad.id !== e.gamepad.index) return; Pad.id = null; if (Pad.on) { Pad.use(false); if (S.screen === 'race') { msg('Mando desconectado'); pause(); } } });
addEventListener('keydown', () => Pad.use(false)); addEventListener('mousemove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) Pad.use(false); });

// Mueve el foco al control más cercano en esa dirección (mando y flechas).
function moveFocus(dir) {
  if (document.activeElement?.type === 'range' && (dir === 'left' || dir === 'right')) { const r = document.activeElement; dir === 'left' ? r.stepDown() : r.stepUp(); r.dispatchEvent(new Event('input', { bubbles: true })); return; }
  const all = [...ui.querySelectorAll('button:not(:disabled), input, select')].filter(e => e.offsetParent !== null || e.getClientRects().length), at = document.activeElement; if (!all.length) return;
  if (!all.includes(at)) return all[0].focus();
  const c = at.getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2, v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir]; let best = null, bd = 1e9;
  for (const e of all) { if (e === at) continue; const r = e.getBoundingClientRect(), dx = r.left + r.width / 2 - x, dy = r.top + r.height / 2 - y;
    // Distancia al borde en la dirección pedida; el desvío lateral solo cuenta fuera de la franja del control.
    const f = v[0] ? (v[0] > 0 ? r.left - c.right : c.left - r.right) : v[1] > 0 ? r.top - c.bottom : c.top - r.bottom; if (f < -6 || dx * v[0] + dy * v[1] <= 0) continue;
    const gap = v[0] ? Math.max(0, r.top - c.bottom, c.top - r.bottom) : Math.max(0, r.left - c.right, c.left - r.right), d = Math.max(0, f) + gap * 3 + Math.abs(v[0] ? dy : dx) * .3; if (v[0] && gap > 40) continue; if (d < bd) { bd = d; best = e; } }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); }
}
function goBack() { ui.querySelector('[data-back]')?.click(); }
// Teclado en pantalla para escribir con el mando. target: selector del campo; set: letras disponibles.
const keypad = (target, set) => `<div class="keypad">${[...set].map(c => `<button class="alt" data-key="${c}" data-to="${target}">${c}</button>`).join('')}<button class="alt" data-key="del" data-to="${target}" aria-label="Borrar">⌫</button></div>`;
