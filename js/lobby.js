// Pantallas de la partida rápida privada.
const opt = (k, list) => { const host = Net.role === 'host', cur = Net.room.set[k]; return host ? `<div class="seg">${list.map(([v, t], i) => `<button data-set="${k}" data-i="${i}" class="${v === cur ? 'sel' : ''}" aria-pressed="${v === cur}">${esc(t)}</button>`).join('')}</div>` : `<b>${esc(list.find(([v]) => v === cur)?.[1] ?? '')}</b>`; };
// Vista previa del circuito elegido: planta con marcas, perfil de alturas y datos.
function trackCard(id, mirror) {
  const t = id === 'azar' ? null : findTrack(id); if (!t) return `<div class="track preview" style="--a:#3a2c4a;--b:#1a1420"><strong>${id === 'azar' ? 'Circuito al azar' : 'Circuito no disponible'}</strong><span>${id === 'azar' ? 'Se sortea al empezar la carrera.' : ''}</span></div>`;
  const obst = [...new Set([...(t.hazards || []).map(() => 'bestia'), ...(t.obst || []).map(o => o[0])])]; return `<div class="track preview" style="--a:${t.sky[0]};--b:${t.sky[1]}">${trackSVG(t, mirror, true)}<strong>${esc(t.name)}${mirror ? ' (espejo)' : ''}</strong><span>${esc(t.sub)}</span>${profileSVG(t)}<em>${t.level}, ${kmOf(t)}, ${heightOf(t)} m de desnivel</em><em class="legend"><i class="mr"></i>Rampa <i class="mb"></i>Acelerador <i class="mo"></i>Obstáculo</em>${obst.length ? `<em>${obst.map(k => OBSTACLES[k].name).join(', ')}</em>` : ''}</div>`;
}
const YESNO = [[true, 'Sí'], [false, 'No']];
const SETTINGS = [
  ['track', 'Circuito', () => [['azar', 'Al azar'], ...TRACKS.map(t => [t.id, t.name]), ...(Net.role === 'host' ? Customs.ready() : [Customs.room].filter(Boolean)).map(t => [t.id, '★ ' + t.name])]], ['laps', 'Vueltas', () => [[2, '2'], [3, '3'], [5, '5']]], ['level', 'Dificultad', () => Object.entries(LEVELS).map(([k, l]) => [k, l.name])],
  ['mirror', 'Espejo', () => YESNO], ['fill', 'Rellenar con rivales', () => YESNO], ['items', 'Objetos', () => YESNO], ['free', 'Todo desbloqueado', () => YESNO],
];
const LOBBY_SCREENS = {
  online: () => `<section class="panel online"><h2>Partida privada</h2>${S.notice ? `<p class="mut" role="alert">${esc(S.notice)}</p>` : ''}
    <label>Tu nombre<input id="nick" maxlength="14" value="${esc(store.get('name', 'Jugador'))}" autocomplete="off"></label>
    <button data-go="roomNew" ${Net.busy ? 'disabled' : ''}>Crear sala</button><p class="job">La carrera se ejecuta en tu ordenador. Mantén la pestaña abierta mientras jugáis.</p>
    <label>Código de la sala<input id="code" class="code" maxlength="5" value="${esc(S.typed || '')}" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>${keypad('#code', NET.abc)}
    <button data-go="roomJoin" ${Net.busy ? 'disabled' : ''}>Unirse</button>${Net.busy ? `<p role="status">${Net.busy}</p>` : ''}
    <p class="job">La conexión es directa entre los jugadores, así que cada uno puede llegar a ver la dirección IP de los demás. Juega solo con gente de confianza.</p><div class="row"><button data-go="title" data-back class="alt" ${Net.busy ? 'disabled' : ''}>Volver</button></div></section>`,
  sala: () => {
    const R = Net.room, me = R.players.find(p => p.id === Net.me), host = Net.role === 'host', wait = R.players.filter(p => !p.ready).length;
    return `<section class="wide sala"><div><p class="job">Código de la sala</p><div class="roomcode"><strong>${esc(Net.code)}</strong><button data-go="roomCopy" class="alt">${S.copied ? 'Copiado' : 'Copiar'}</button></div>
      <ul class="players">${R.players.map(p => `<li class="${p.id === Net.me ? 'me' : ''}"><img src="${FACES[p.setup.racer] || ''}" alt=""><span><b>${esc(p.name)}</b>${racer(p.setup.racer).name}. ${setupName(p.setup)}</span><em>${p.id === 'host' ? 'Anfitrión' : p.ready ? 'Listo' : 'Eligiendo'}</em></li>`).join('')}</ul><p class="job">${R.players.length} de ${NET.max} jugadores</p>
      <div class="row"><button data-go="roomPick" class="alt">Cambiar equipamiento</button>${host ? `<button data-go="roomStart" ${Net.canStart() ? '' : 'disabled'}>Empezar carrera</button>` : `<button data-go="roomReady" ${R.racing ? 'disabled' : ''}>${me?.ready ? 'No estoy listo' : 'Estoy listo'}</button>`}</div>
      <p class="job" role="status">${R.racing ? 'Hay una carrera en curso. Entrarás en la siguiente.' : host ? wait ? 'Falta que todos pulsen «Estoy listo».' : R.players.length < 2 && !R.set.fill ? 'Necesitas otro jugador o rivales de relleno.' : 'Todos listos.' : me?.ready ? 'Esperando a que empiece el anfitrión.' : 'Pulsa «Estoy listo» cuando tengas tu equipamiento.'}</p></div>
      <div>${trackCard(R.set.track, R.set.mirror)}<h3>Ajustes de la sala</h3>${host ? '<p class="job">Los circuitos con ★ son tuyos: se envían solos a los demás al empezar.</p>' : ''}<dl class="opts">${SETTINGS.map(([k, t, l]) => `<dt>${t}</dt><dd>${opt(k, l())}</dd>`).join('')}</dl><div class="row"><button data-go="roomLeave" data-back class="alt">${host ? 'Cerrar sala' : 'Salir de la sala'}</button><button data-go="controles" class="alt">Controles</button><button data-go="sonido" class="alt">Sonido</button></div></div></section>`;
  },
};
async function connect(text, fn) { const n = cleanName($('#nick')?.value); store.set('name', n); S.typed = $('#code')?.value || ''; S.notice = ''; Net.busy = text; go('online'); try { await fn(n); S.notice = ''; } catch (e) { S.notice = Net.why(e); } Net.busy = ''; if (S.screen !== 'online') { if (Net.role === 'host') Net.leave(); return; } go(Net.room ? 'sala' : 'online'); }
const LOBBY_ACT = {
  online() { S.mode = 'sala'; S.run = null; S.notice = ''; go('online', '[data-go=roomNew]'); },
  roomNew() { connect('Creando la sala…', async n => { await Net.create(n); Unlocks.open = Net.room.set.free; }); },
  roomJoin() { const c = $('#code').value; connect('Buscando la sala…', async n => { await Net.join(c, n); for (let i = 0; i < 60 && !Net.room; i++) await new Promise(r => setTimeout(r, 100)); if (!Net.room) { Net.leave(); throw new Error('El anfitrión no responde.'); } }); },
  roomCopy() { navigator.clipboard?.writeText(Net.code).then(() => { S.copied = true; redraw('sala'); setTimeout(() => { S.copied = false; redraw('sala'); }, 1500); }, () => {}); },
  roomPick() { S.mode = 'sala'; Net.mine({ ready: false }); go('racer'); }, roomReady() { Net.mine({ setup: S.setup, ready: !Net.room.players.find(p => p.id === Net.me)?.ready }); }, roomStart() { Net.begin(); },
  sala() { closeRace(); Net.role ? go('sala') : go('online'); }, roomLeave() { closeRace(); Net.leave(); S.notice = ''; go('online'); },
};
function lobbyClick(d) { if (!d.set || Net.role !== 'host') return false; Net.config(d.set, SETTINGS.find(s => s[0] === d.set)[2]()[d.i][0]); return true; }
