// Cosméticos: pinturas, acabados, atuendos, estelas, llamas, marcas, estandartes y mascotas. Solo cambian el aspecto: ninguno toca las estadísticas.
// k: tipo, q: rareza (0 común, 1 raro, 2 épico, 3 legendario). Se consiguen en el gachapón (js/gachapon.js) y se guardan en 'cosm'.
const RARE = [['Común', '#1eff00'], ['Raro', '#2f8cff'], ['Épico', '#b048f8'], ['Legendario', '#ff8a1c']];
const COSKIND = {
  p: ['Pintura', 'Recolorea el vehículo y la montura'], a: ['Atuendo', 'Otro aspecto para un personaje concreto'], q: ['Acabado', 'Recubre a tu personaje'], e: ['Estela', 'Lo que dejas detrás al correr'],
  l: ['Llamas', 'El color de tus turbos'], c: ['Marca', 'Flota sobre tu cabeza'], b: ['Estandarte', 'Ondea en la parte de atrás'], m: ['Mascota', 'Corre a tu lado'],
};
// Los recolores tiñen la textura original según su luz: [sombra, medio, brillo], glow: color que brilla solo, anim: 1 arcoíris, 2 vetas que fluyen, 3 latido; ghost: transparencia; metal: reflejos.
const FINISH = {
  rojo: { c: ['#1c0403', '#a01810', '#ff9a78'] }, azul: { c: ['#040a1c', '#1c4aa8', '#a8ccff'] }, verde: { c: ['#06120a', '#2c7a34', '#c0f0a0'] }, negro: { c: ['#040404', '#1e1d22', '#8a8894'] }, hueso: { c: ['#2a2018', '#c0ae8c', '#fffaf0'] }, tonk: { c: ['#1c1202', '#c8901a', '#fff0a0'] }, rosa: { c: ['#2a0818', '#d84a90', '#ffd8ea'] }, morado: { c: ['#0c0418', '#5a2a9a', '#d8b0ff'] }, turquesa: { c: ['#02161a', '#1c8a90', '#b8fff4'] },
  cobre: { c: ['#1c0a04', '#9a4c22', '#ffd0a0'], metal: 1 }, plata: { c: ['#0c0e12', '#7c8694', '#ffffff'], metal: 1.2 }, vil: { c: ['#030a02', '#1c5a14', '#b8ff50'], glow: '#58ff20', anim: 3 }, hielo: { c: ['#06182a', '#3a8ac0', '#f0fcff'], metal: .8, glow: '#2a6a9a', anim: 3 }, sangre: { c: ['#0a0000', '#6a0408', '#ff5030'], metal: .7 },
  oro: { c: ['#241002', '#c88414', '#fff4b0'], metal: 1.5 }, lava: { c: ['#080302', '#2a120c', '#6a3a24'], glow: '#ff5a10', anim: 2 }, vacio: { c: ['#04020c', '#1c0c3a', '#6a4ac0'], glow: '#9a40ff', anim: 2 }, espectro: { c: ['#0a2a34', '#3aa0b8', '#d8ffff'], glow: '#1c6a80', anim: 3, ghost: .5 },
  arcoiris: { c: ['#101010', '#888888', '#ffffff'], anim: 1, metal: .8 }, titan: { c: ['#0a0c18', '#3a4a70', '#ffe8a0'], glow: '#40b8ff', anim: 2, metal: 1.3 },
  sepia: { c: ['#140c06', '#7a5a3a', '#f0dcb8'] }, marmol: { c: ['#3a3a3e', '#b8b8bc', '#ffffff'], metal: .3 }, carbon: { c: ['#020202', '#141416', '#5a5a60'] }, sombra: { c: ['#020104', '#0c0616', '#38206a'], glow: '#4a18a0', anim: 3, ghost: .72 }, sagrado: { c: ['#3a2408', '#d8a840', '#ffffff'], glow: '#8a6a20', anim: 3 },
};
const cos = (k, q, id, name, o = {}) => ({ k, q, id: k + '_' + id, name, ...o });
const COSMETICS = [
  ...[[0, 'rojo', 'Rojo fragua'], [0, 'azul', 'Azul real'], [0, 'verde', 'Verde orco'], [0, 'negro', 'Negro mate'], [0, 'hueso', 'Blanco hueso'], [0, 'tonk', 'Amarillo tonk'], [0, 'rosa', 'Rosa chicle goblin'], [0, 'morado', 'Morado nigromante'], [0, 'turquesa', 'Turquesa Lanza Negra'], [1, 'cobre', 'Cobre bruñido'], [1, 'plata', 'Plata lunar'], [1, 'hielo', 'Escarcha de Rasganorte'], [1, 'sangre', 'Rojo sangre lacado'], [2, 'vil', 'Fuego vil'], [2, 'oro', 'Oro macizo'], [2, 'lava', 'Lava viva'], [2, 'vacio', 'Vetas del Vacío'], [3, 'espectro', 'Kart fantasma'], [3, 'arcoiris', 'Prisma de la Luna Negra'], [3, 'titan', 'Forjado por titanes']].map(([q, f, n]) => cos('p', q, f, n, { f })),
  ...[[0, 'sepia', 'Retrato antiguo'], [0, 'carbon', 'Tiznado de mina'], [0, 'marmol', 'Estatua de mármol'], [1, 'cobre', 'Estatua de bronce'], [1, 'hielo', 'Congelado'], [1, 'sangre', 'Baño de sangre'], [2, 'vil', 'Bebió sangre de demonio'], [2, 'lava', 'Hijo de Ragnaros'], [2, 'sombra', 'Forma de las Sombras'], [2, 'espectro', 'Espíritu errante'], [3, 'sagrado', 'Forjado por la Luz'], [3, 'oro', 'Oro viviente'], [3, 'arcoiris', 'Prismático']].map(([q, f, n]) => cos('q', q, f, n, { f })),
  // r: corredor al que viste, i: número de modelo en el paquete a_<corredor>; s: escala si no vale la del corredor.
  ...[['varian', 1, 1, 'Rey gladiador'], ['anduin', 1, 1, 'Príncipe de Ventormenta'], ['anduin', 2, 1, 'De incógnito'], ['anduin', 3, 2, 'Rey león'], ['anduin', 4, 3, 'Campeón del Carcelero'], ['guldan', 1, 1, 'Consejo de la Sombra'], ['guldan', 2, 2, 'Infierno abrasador'], ['guldan', 3, 3, 'Corazón de la Legión'], ['thrall', 1, 2, 'Chamán errante'], ['sylvanas', 1, 1, 'Jefa de Guerra'], ['sylvanas', 2, 3, 'Reina alma en pena'], ['jaina', 1, 1, 'Señora de Theramore clásica'], ['tyrande', 1, 2, 'Sacerdotisa de la luna'], ['tyrande', 2, 3, 'Guerrera de la noche'], ['voljin', 1, 2, 'Jefe de Guerra trol'], ['cairne', 1, 3, 'Baine Pezuña de Sangre'], ['illidan', 1, 1, 'Señor de Terrallende'], ['illidan', 2, 3, 'Demonio interior rojo'], ['illidan', 3, 3, 'Demonio interior morado'], ['garrosh', 1, 1, 'Jefe Mag’har'], ['garrosh', 2, 3, 'Corrompido por Y’Shaarj'], ['arthas', 1, 3, 'Caballero de la Muerte'], ['forestal', 1, 2, 'Tocada por el Vacío'], ['forestal', 2, 3, 'Forma del Vacío'], ['murloc', 1, 2, 'Murloc cruzado'], ['murloc', 2, 1, 'Murloc de la Alianza'], ['murloc', 3, 1, 'Murloc de la Horda'], ['kelthuzad', 1, 2, 'Archilich dorado'], ['goblin', 1, 2, 'Príncipe mercante'], ['huargen', 1, 2, 'Genn Cringris']].map(([r, i, q, n]) => cos('a', q, r + i, n, { r, i })),
  // c: colores, n: partículas por fotograma, z: tamaño, up: subida, g: gravedad, w: anchura, form: 'helice' o 'cinta'.
  ...[[0, 'polvo', 'Polvo dorado', { c: ['#ffd86a', '#c89a3a'], n: .5, z: .5 }], [0, 'nieve', 'Copos de Dun Morogh', { c: ['#ffffff', '#cfe8ff'], n: .6, z: .5, up: 2, w: 2.4 }], [0, 'hojas', 'Hojas de Vallefresno', { c: ['#8a5ae0', '#4ab04a', '#c0d850'], n: .5, z: .6, up: 3, g: -4, w: 2 }], [0, 'burbujas', 'Burbujas murloc', { c: ['#8fe8ff', '#c8fff4'], n: .45, z: .8, up: 5, g: 3 }], [0, 'brasas', 'Brasas', { c: ['#ff7a20', '#ffc040', '#8a2a10'], n: .6, z: .45, up: 4 }], [1, 'arcano', 'Runas arcanas', { c: ['#ff80f0', '#a060ff', '#80c0ff'], n: .8, z: .7, w: 1.6 }], [1, 'veneno', 'Rastro de peste', { c: ['#80e030', '#3a8a1c', '#d0ff60'], n: .8, z: 1, up: 1 }], [1, 'sangre', 'Sed de sangre', { c: ['#ff2010', '#8a0808'], n: .8, z: .7, w: .8 }], [2, 'sombras', 'Hélice de las Sombras', { c: ['#a040ff', '#5a18c0'], n: 2, z: .7, form: 'helice' }], [2, 'vil', 'Hélice vil', { c: ['#70ff30', '#20b010'], n: 2, z: .7, form: 'helice' }], [2, 'elune', 'Luz de Elune', { c: ['#e8f0ff', '#80a8ff'], n: 2, z: .75, form: 'cinta' }], [3, 'arcoiris', 'Arcoíris de la Feria', { c: ['#ff4040', '#ff9a30', '#ffe040', '#50e050', '#40a0ff', '#a050ff'], n: 3, z: .8, form: 'cinta' }], [3, 'fenix', 'Alas de fénix', { c: ['#ffef90', '#ff8a20', '#ff4010'], n: 3, z: 1.1, form: 'alas' }]].map(([q, i, n, o]) => cos('e', q, i, n, o)),
  ...[[0, 'azul', 'Turbo azul', ['#70c0ff', '#2a60ff']], [0, 'verde', 'Turbo verde', ['#a0ff70', '#30b040']], [0, 'rosa', 'Turbo rosa', ['#ffc0e8', '#ff50a8']], [1, 'hielo', 'Aliento de escarcha', ['#ffffff', '#90e8ff']], [1, 'vil', 'Fuego vil', ['#e0ff70', '#50ff20']], [2, 'sombra', 'Llama de las Sombras', ['#d080ff', '#5010b0']], [2, 'sagrado', 'Fuego sagrado', ['#fffbe0', '#ffd040']], [3, 'arcoiris', 'Turbo prismático', ['#ff4040', '#ffe040', '#50e050', '#40a0ff', '#c050ff']]].map(([q, i, n, c]) => cos('l', q, i, n, { c })),
  ...[[0, 'estrella', 'Estrella'], [0, 'circulo', 'Círculo'], [0, 'diamante', 'Diamante'], [0, 'triangulo', 'Triángulo'], [0, 'luna', 'Luna'], [0, 'cuadrado', 'Cuadrado'], [1, 'cruz', 'Equis: matar primero'], [1, 'calavera', 'Calavera'], [2, 'mision', 'Misión disponible'], [2, 'entrega', 'Misión completada'], [3, 'corona', 'Corona de campeón']].map(([q, i, n]) => cos('c', q, i, n)),
  ...[[0, 'dragon', 'Cabeza de dragón', '#5a2010', 'cb_dragon'], [0, 'murloc', 'Embajada murloc', '#1c6a80', 'cb_murloc'], [0, 'cerveza', 'Fiesta de la Cerveza', '#8a5a18', 'cb_cerveza'], [0, 'kobold', 'Sindicato kobold', '#5a4020', 'cb_kobold'], [1, 'horda', 'Horda', '#8a1210', 'cb_horda'], [1, 'alianza', 'Alianza', '#1c3a8a', 'cb_alianza'], [1, 'calavera', 'Bucaneros', '#101014', 'cb_calavera'], [2, 'corona', 'Casa real', '#4a1c7a', 'cb_corona'], [3, 'feria', 'Feria de la Luna Negra', '#3a1460', 'vale']].map(([q, i, n, c, ic]) => cos('b', q, i, n, { c, ic })),
  // h: altura que ocupa, y: a qué altura va (las que vuelan).
  ...[[0, 'murloc', 'Murloc bebé', 1.7], [0, 'pollo', 'Pollo cohete', 1.3], [0, 'zorro', 'Cachorro de zorro', 1.5], [0, 'arana', 'Tanque araña de cuerda', 1.6], [0, 'sable', 'Cachorro astral', 1.4], [1, 'murloc2', 'Murloc azabache', 1.7], [1, 'lechu', 'Lechúcico', 1.9], [1, 'nucleo', 'Can del Núcleo', 1.7], [1, 'leon', 'León alado', 1.8], [1, 'onyxia', 'Cría de Onyxia', 1.5, 1.4], [1, 'robot', 'Triturador de bolsillo', 1.8], [2, 'corgi', 'Corgi de magma', 1.5], [2, 'diablo', 'Murloc infernal', 1.7], [2, 'lich', 'Mini Kel’Thuzad', 2, .3], [2, 'buho', 'Búho espiritual', .8, 2.6], [2, 'tesoro', 'Duende del tesoro', 1.9], [2, 'cromatico', 'Draco cromático', 1.4, 2], [2, 'atracador', 'Atracador vil', 2.2], [3, 'fenix', 'Polluelo de fénix', .75, 2.6], [3, 'tyrael', 'Pequeño Tyrael', 1.8, .8], [3, 'naxx', 'Mini Naxxramas', 2.3, 1.7], [3, 'ragnaros', 'Mini Ragnaros', 2.3]].map(([q, i, n, h, y = 0]) => cos('m', q, i, n, { h, y, i: 'p_' + i })),
];
const cosDef = id => COSMETICS_BY[id], COSMETICS_BY = Object.fromEntries(COSMETICS.map(c => [c.id, c]));
// Deja solo lo que exista y le valga a ese corredor (los datos pueden venir de la red).
function cleanLook(l, r) { const o = {}; for (const k in COSKIND) { const c = COSMETICS_BY[l?.[k]]; if (c && c.k === k && (k !== 'a' || c.r === r)) o[k] = c.id; } return o; }

const Cos = {
  owned: id => store.get('cosm', []).includes(id), has(id) { return Unlocks.open || Unlocks.dev() || this.owned(id); },
  add(id) { const o = store.get('cosm', []); if (!o.includes(id)) store.set('cosm', [...o, id]); },
  // Lo que llevas puesto: un hueco por tipo y un atuendo por personaje.
  worn: () => store.get('look', {}),
  look(r) { const w = Cos.worn(), l = { ...w, a: w.a?.[r] }; for (const k in l) if (!l[k] || !Cos.has(l[k])) delete l[k]; return cleanLook(l, r); },
  dress: s => ({ ...s, look: Cos.look(s.racer) }),
  wear(id, k, r) { const w = Cos.worn(), c = COSMETICS_BY[id]; if (k === 'a') { const who = c ? c.r : r; w.a = { ...w.a, [who]: id && w.a?.[who] !== id ? id : '' }; } else w[k] = id && w[k] !== id ? id : ''; store.set('look', w); },
  on(id, r) { const c = COSMETICS_BY[id], w = Cos.worn(); return c.k === 'a' ? w.a?.[c.r] === id : w[c.k] === id; },
  // Aspecto al azar para los rivales.
  random(r) { const o = {}; if (Math.random() < .35) return o; for (const [k, p] of [['p', .4], ['q', .1], ['a', .35], ['e', .35], ['l', .3], ['c', .15], ['b', .25], ['m', .2]]) if (Math.random() < p) { const L = COSMETICS.filter(c => c.k === k && (k !== 'a' || c.r === r)); if (L.length) o[k] = pick(L).id; } return o; },
  packs(l) { const p = []; if (l?.a) p.push('a_' + COSMETICS_BY[l.a].r); if (l?.m) p.push('mascotas'); return p; },
};

// ---------- Recolores ----------
const FTIME = { value: 0 }, finCache = new Map();
function finished(mats, f) {
  const F = FINISH[f]; if (!F) return mats; return mats.map(m => {
    if (m.blending !== THREE.NormalBlending) return m; const key = m.uuid + f; if (finCache.has(key)) return finCache.get(key);
    const n = m.clone(), v = c => { const q = new THREE.Color(c); return `vec3(${[q.r, q.g, q.b].map(x => x.toFixed(4))})`; }, lit = m.isMeshLambertMaterial;
    if (F.ghost) { n.transparent = true; n.opacity = F.ghost; n.depthWrite = true; if (n.alphaTest) n.alphaTest = .25; }
    const code = `{ float L=clamp(sqrt(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*1.15,0.,1.); vec3 A=${v(F.c[0])},B=${v(F.c[1])},C=${v(F.c[2])};
      ${F.anim === 1 ? 'vec3 H=.5+.5*cos(6.2832*(vC.y*.22+vC.z*.13+uT*.22+vec3(0.,.33,.67))); B=H*H*.85; C=mix(H,vec3(1.),.45);' : ''}
      vec3 k=L<.5?mix(A,B,L*2.):mix(B,C,L*2.-1.); diffuseColor.rgb=mix(k,diffuseColor.rgb*1.1,.12); }`;
    const after = `${F.metal && lit ? `{ vec3 N=normalize(vNormal),V=normalize(vViewPosition),R=reflect(-V,N); float b=smoothstep(.1,.9,R.y*.5+.5)*.55+pow(max(0.,sin(R.y*7.+R.x*2.)),6.)*.5+pow(1.-max(0.,dot(N,V)),3.)*.7; gl_FragColor.rgb+=gl_FragColor.rgb*b*${(F.metal * 1.5).toFixed(2)}; }` : ''}
      ${F.glow ? F.anim === 2 ? `{ float a=sin(vC.x*3.1+sin(vC.y*2.3+uT*1.1)*1.7+vC.z*2.+uT*.7), g=pow(1.-abs(a),5.); gl_FragColor.rgb+=${v(F.glow)}*g*(1.3+.5*sin(uT*2.+vC.z)); }` : `gl_FragColor.rgb+=${v(F.glow)}*(.22+.2*sin(uT*2.6))*(.3+dot(gl_FragColor.rgb,vec3(.6)));` : ''}
      ${F.ghost && lit ? `gl_FragColor.a=min(1.,gl_FragColor.a+pow(1.-max(0.,dot(normalize(vNormal),normalize(vViewPosition))),2.)*.6);` : ''}`;
    n.onBeforeCompile = s => { s.uniforms.uT = FTIME; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC; uniform float uT;').replace('#include <color_fragment>', '#include <color_fragment>\n' + code).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + after); };
    n.customProgramCacheKey = () => 'fin' + f + lit; n.userData.shared = true; finCache.set(key, n); return n;
  });
}

// ---------- Marcas y estandartes ----------
const drawn = {};
function markCanvas(id) {
  if (drawn[id]) return drawn[id]; const c = drawn[id] = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), P = (pts, fill) => { g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#140c08'; g.stroke(); const s = g.createLinearGradient(0, 14, 0, 114); s.addColorStop(0, fill[0]); s.addColorStop(1, fill[1]); g.fillStyle = s; g.fill(); }, ring = (n, a, b, o = -Math.PI / 2) => Array.from({ length: n }, (_, i) => { const r = i % 2 ? b : a, t = o + i * 2 * Math.PI / n; return [64 + Math.cos(t) * r, 64 + Math.sin(t) * r]; });
  const word = (t, f) => { g.font = '900 122px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#140c08'; g.strokeText(t, 64, 68); const s = g.createLinearGradient(0, 14, 0, 114); s.addColorStop(0, f[0]); s.addColorStop(1, f[1]); g.fillStyle = s; g.fillText(t, 64, 68); };
  if (id === 'c_estrella') P(ring(10, 54, 24), ['#fff48a', '#e8a81a']); if (id === 'c_circulo') { P(ring(40, 50, 50), ['#ffb060', '#e05a10']); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(64, 64, 24, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; g.lineWidth = 6; g.strokeStyle = '#140c08'; g.beginPath(); g.arc(64, 64, 24, 0, 7); g.stroke(); }
  if (id === 'c_diamante') P([[64, 8], [106, 64], [64, 120], [22, 64]], ['#f0a0ff', '#8a1cc0']); if (id === 'c_triangulo') P([[14, 26], [114, 26], [64, 114]], ['#a0ff80', '#1c8a1c']); if (id === 'c_cuadrado') P([[20, 20], [108, 20], [108, 108], [20, 108]], ['#80c8ff', '#1c4ac0']);
  if (id === 'c_luna') { const o = []; for (let i = 0; i <= 24; i++) { const t = -2.2 + i * 4.4 / 24 + Math.PI; o.push([70 + Math.cos(t) * 52, 64 + Math.sin(t) * 52]); } for (let i = 24; i >= 0; i--) { const t = -1.9 + i * 3.8 / 24 + Math.PI; o.push([92 + Math.cos(t) * 46, 64 + Math.sin(t) * 46]); } P(o, ['#f4fbff', '#8ab0d0']); }
  if (id === 'c_cruz') P([[14, 34], [34, 14], [64, 44], [94, 14], [114, 34], [84, 64], [114, 94], [94, 114], [64, 84], [34, 114], [14, 94], [44, 64]], ['#ff7a5a', '#b01408']);
  if (id === 'c_calavera') { P([[64, 10], [92, 16], [110, 40], [108, 68], [92, 82], [90, 112], [38, 112], [36, 82], [20, 68], [18, 40], [36, 16]], ['#ffffff', '#b8b0a0']); g.fillStyle = '#140c08'; for (const x of [44, 84]) { g.beginPath(); g.arc(x, 56, 13, 0, 7); g.fill(); } g.beginPath(); g.moveTo(64, 68); g.lineTo(72, 84); g.lineTo(56, 84); g.fill(); for (const x of [50, 64, 78]) g.fillRect(x - 2, 94, 4, 18); }
  if (id === 'c_mision') word('!', ['#fff48a', '#f0a010']); if (id === 'c_entrega') word('?', ['#fff48a', '#f0a010']);
  if (id === 'c_corona') { P([[14, 38], [38, 66], [64, 20], [90, 66], [114, 38], [104, 106], [24, 106]], ['#fff6a0', '#d08a10']); for (const [x, y, k] of [[64, 88, '#e02030'], [40, 90, '#2a70ff'], [88, 90, '#2a70ff']]) { g.fillStyle = k; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); } }
  return c;
}
function bannerCanvas(c) {
  if (drawn[c.id]) return drawn[c.id]; const k = drawn[c.id] = document.createElement('canvas'); k.width = 192; k.height = 256; const g = k.getContext('2d'), im = WOW.images[c.ic];
  g.fillStyle = c.c; g.beginPath(); g.moveTo(0, 0); g.lineTo(192, 0); g.lineTo(192, 208); g.lineTo(96, 254); g.lineTo(0, 208); g.closePath(); g.fill(); g.save(); g.clip(); g.strokeStyle = '#d8a848'; g.lineWidth = 22; g.stroke(); const s = g.createLinearGradient(0, 0, 192, 0); s.addColorStop(0, 'rgba(0,0,0,.35)'); s.addColorStop(.5, 'rgba(255,255,255,.14)'); s.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = s; g.fillRect(0, 0, 192, 256); g.restore();
  g.save(); g.beginPath(); g.arc(96, 104, 58, 0, 7); g.fillStyle = '#120c08'; g.fill(); g.lineWidth = 9; g.strokeStyle = '#e8c060'; g.stroke(); g.clip(); if (im) g.drawImage(im, 4, 4, 56, 56, 38, 46, 116, 116); g.restore(); return k;
}
const cosTex = {}; const texOf = (id, make) => cosTex[id] ||= (() => { const t = new THREE.CanvasTexture(make()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })();
const FLAG_GEO = (() => { const g = new THREE.PlaneGeometry(1.8, 2.4, 6, 8); g.translate(-.95, -1.25, 0); g.userData.shared = true; return g; })();
function makeBanner(c) {
  const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: '#5a3c22' }), pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 4.6, 7), wood), tip = new THREE.Mesh(new THREE.ConeGeometry(.16, .45, 6), new THREE.MeshLambertMaterial({ color: '#e0b050' })); pole.position.y = 2.3; tip.position.y = 4.8;
  const m = new THREE.MeshLambertMaterial({ map: texOf(c.id, () => bannerCanvas(c)), side: THREE.DoubleSide, alphaTest: .5 }); m.onBeforeCompile = s => { s.uniforms.uT = FTIME; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float a=-position.x; transformed.z+=sin(position.x*3.2+uT*9.+position.y)*.17*a; transformed.x*=.94; }'); }; m.customProgramCacheKey = () => 'cosflag';
  const cloth = new THREE.Mesh(FLAG_GEO, m); cloth.position.y = 4.5; cloth.rotation.y = .4; cloth.castShadow = pole.castShadow = true; g.add(pole, tip, cloth); return g;
}
// Añade al modelo del kart lo que cuelga de él: marca, estandarte y mascota. Devuelve lo que hay que animar y soltar.
function dressKart(M, look, back) {
  const out = { mark: null, pet: null }; if (look.b) { const b = makeBanner(cosDef(look.b)); b.position.set(-1.15, .7, back); b.rotation.x = -.12; M.body.add(b); }
  if (look.c) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texOf(look.c, () => markCanvas(look.c)), fog: false, depthWrite: false })); s.scale.setScalar(1.15); M.tilt.add(s); out.mark = s; }
  if (look.m) { const c = cosDef(look.m), a = WOW.actor(c.i), b = WOW.info(c.i).box, k = c.h / (b[1][1] - Math.max(0, b[0][1])); a.root.scale.setScalar(k); a.play('stand'); a.lift = c.y - (c.y ? Math.max(0, b[0][1]) * k : 0); M.root.add(a.root); out.pet = a; }
  return out;
}
function runDress(D, dt, v, air) {
  FTIME.value = performance.now() / 1000; const t = FTIME.value; if (D.mark) D.mark.position.set(0, 5.9 + Math.sin(t * 2.4) * .12, 0);
  if (D.pet) { const p = D.pet; p.play(Math.abs(v) > 1.5 && p.clips.run ? 'run' : 'stand', { speed: clamp(Math.abs(v) / 26, .8, 1.7) }); p.root.position.set(3.1, p.lift + (air ? .8 : 0) + (p.lift > .5 ? Math.sin(t * 2) * .25 : 0), -.6 + Math.sin(t * .9) * .5); p.update(dt); }
}
// Partículas de estela y de turbo. k: { x, y, z } del kart, s y c: seno y coseno del rumbo, push: velocidad hacia atrás que se les da.
const flameOf = l => l?.l ? cosDef(l.l).c : ['#ffcf5c', '#ff7a3c'];
function trailFx(fx, look, k, s, c, push = 0) {
  const E = look?.e && cosDef(look.e); if (!E) return; const t = performance.now() / 1000, r = () => Math.random() - .5; let n = Math.floor(E.n) + (Math.random() < E.n % 1);
  while (n--) {
    const i = Math.floor(Math.random() * E.c.length), col = E.c[i]; let x = r() * 2 * (E.w || 1.2), y = .5 + Math.random() * .6, sx = r() * 3, up = (E.up ?? 2) * (.5 + Math.random()), back = 2.3;
    if (E.form === 'helice') { const a = t * 11 + (n % 2) * Math.PI; x = Math.cos(a) * 1.7; y = 1.7 + Math.sin(a) * 1.4; sx = up = 0; } else if (E.form === 'cinta') { const j = E.c.length > 2 ? i : n; x = (j / Math.max(1, (E.c.length > 2 ? E.c.length : 2) - 1) - .5) * 2.6; y = 1 + Math.sin(t * 5 + j) * .25; sx = up = 0; } else if (E.form === 'alas') { const w = Math.random(), d = Math.random() < .5 ? 1 : -1; x = d * (.8 + w * 3); y = 2 + w * 1.6 + Math.sin(t * 7) * w * .9; sx = d * 2; up = .5; back = 1.4 + w; }
    fx.emit(k.x - s * back + c * x, k.y + y, k.z - c * back - s * x, -s * push + c * sx, up, -c * push - s * sx, col, E.z * (.7 + Math.random() * .6), E.form ? .55 : .6, E.g || 0);
  }
}
