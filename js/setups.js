// Equipamiento: vehículos, monturas y la combinación que lleva cada corredor.
// m: [velocidad, aceleración, manejo, peso] que suma o resta la opción. perk: rasgo (ver PERKS). trim: ajuste fino medido con tools/balance.js.
// get: 'libre', 'caida' (5 % tras cada carrera), un número (precio en esencia) o 'jefe'.
// Forma del vehículo: model, len (largo final), turn (giro para mirar a +Z), cut ([zMin, zMax] en fracción del largo), seat (asiento), mid (cuánto corre el centro a lo ancho), lift (altura a la que flota),
// forms: otros aspectos del mismo vehículo, con las mismas estadísticas: { name, model, skin, len, seat... }.
// wheels: [x, y, z, radio, semiancho] ya a escala; se separan del cuerpo y giran (sin wheels se detectan por su forma; plus añade las que se escapan y twin repite una rueda, [índice, x, y, z], donde al modelo le falta). blades: hélices [x, y, z, radio, semigrosor, eje].
const PERKS = {
  // Cada opción suma cero contando el peso a un 30 %, y cada punto vale lo mismo en tiempo de vuelta: por eso no usa la escala de los corredores.
  offroad: ['Todoterreno', 'El arcén frena menos', { offroad: .1 }], charge: ['Buen derrape', 'El derrape carga un 8 % antes', { charge: .08 }], boost: ['Turbo largo', 'Los impulsos duran un 10 % más', { boost: .1 }],
  draft: ['Buen rebufo', 'El rebufo carga un 40 % antes', { draft: .4 }], bump: ['Macizo', 'Pierde la mitad de velocidad al chocar', { bump: .5 }],
};
const VEHICLES = [
  { id: 'orco', name: 'Carro de guerra orco', m: [.6, -.5, -.4, 1], perk: 'bump', get: 'libre', model: 'v_orc', len: 6.2, seat: [0, 1.5, -.9],
    forms: [{ name: 'Moderno', model: 'w_orc', len: 6.6, turn: Math.PI / 2, seat: [0, 1.7, -.4] }] },
  { id: 'cuadriga', name: 'Cuadriga de la peste', m: [.3, -.2, .3, -1.5], perk: 'charge', trim: -.005, get: 'libre', model: 'v_chariot', len: 3.1, cut: [0, .72], seat: [0, 1.6, -.1], wheels: [[.96, 1.27, -.3, 1.27, .32], [-1.1, 1.27, -.3, 1.27, .3]] },
  { id: 'baldios', name: 'Carreta de los Baldíos', m: [.7, -.8, -.3, 1.5], perk: 'offroad', get: 'libre', model: 'v_tauren', len: 6.4, seat: [0, 2.2, -.7],
    forms: [{ name: 'Moderno', model: 'w_tauren', len: 6.4, seat: [0, 2.2, -.7] }] },
  { id: 'vudu', name: 'Cohete vudú', m: [1, 0, -1, 0], perk: 'boost', get: 'libre', model: 'v_troll', plus: [[2.56, .3, -.38, .31, .24]], twin: [[0, -.46, .53, .19], [3, -2.2, .3, -.3]], len: 5.2, turn: Math.PI / 2, seat: [0, 2.0, -.2] },
  { id: 'cartel', name: 'Cohete del cártel', m: [.9, .5, -1.1, -1], perk: 'boost', get: 'libre', model: 'v_goblin', len: 5.4, turn: Math.PI / 2, seat: [0, 2.3, -.4],
    forms: [{ name: 'Moderno', model: 'w_goblin', len: 6.4, seat: [0, 1.4, -.6] }] },
  { id: 'balista', name: 'Balista de asedio', m: [.1, 0, -.4, 1], perk: 'bump', get: 'libre', model: 'v_ballista', len: 6, seat: [0, 1.6, -.6],
    forms: [{ name: 'Moderno', model: 'w_ballista', len: 6, seat: [0, 1.6, -.6] }] },
  { id: 'gemas', name: 'Vagoneta de gemas', m: [-.6, .8, -.1, -.5], perk: 'charge', get: 'libre', model: 'v_gem', len: 4, seat: [0, 2.9, -.5],
    forms: [{ name: 'Moderno', model: 'w_gem', len: 4.4, seat: [0, 1.9, -.4] }] },
  { id: 'mina', name: 'Vagoneta de mina', m: [-.6, -.1, .4, 1], perk: 'bump', get: 'libre', model: 'v_mine', len: 4, seat: [0, 2.7, -.1],
    forms: [{ name: 'Moderno', model: 'w_mine', len: 4.4, seat: [0, 1.5, -.1] }] },
  { id: 'lunar', name: 'Carro lunar', m: [-.2, -.3, .8, -1], perk: 'draft', get: 'libre', model: 'v_elf', len: 5, turn: Math.PI / 2, seat: [0, 1.7, .1], wheels: [[.02, .77, -1.42, .79, .4]] },
  { id: 'voladora', name: 'Máquina voladora sin licencia', m: [-.2, .3, .3, -1.5], perk: 'offroad', get: 'libre', model: 'v_fly', len: 5, seat: [0, 2.4, -.7], blades: [[1.62, 2.39, 2.2, 1.7, .4, 2], [-1.74, 2.39, 2.2, 1.7, .4, 2]],
    forms: [{ name: 'Moderno', model: 'w_fly', len: 5.4, mid: -.7, lift: .5, seat: [0, 1.3, 1.1], wheels: [], blades: [[0, 3.85, .2, 4.4, .2, 1]] }] },
  { id: 'bomba', name: 'Carreta bomba', m: [0, 0, 0, 0], perk: 'bump', get: 'jefe', boss: 'hogger', model: 'v_bomb', len: 5.4, seat: [0, 1.9, -.8],
    forms: [{ name: 'Moderno', model: 'w_bomb', len: 4.8, seat: [0, 2.2, -.4] }] },
  { id: 'dinamita', name: 'Carro de dinamita', m: [.5, .5, -1, 0], perk: 'boost', get: 'jefe', boss: 'vancleef', model: 'v_tnt', len: 5.6, cut: [0, .8], seat: [0, 2.4, -.6],
    forms: [{ name: 'Moderno', model: 'w_tnt', len: 5.4, turn: Math.PI / 2, seat: [0, 1.6, -.6] }] },
  { id: 'despojos', name: 'Carro de despojos', m: [.6, -1, .1, 1], perk: 'charge', get: 'jefe', boss: 'kelthuzad', model: 'v_meat', len: 7, seat: [0, 1.9, -1],
    forms: [{ name: 'Moderno', model: 'w_meat', len: 7, seat: [0, 1.9, -1] }] },
  { id: 'catapulta', name: 'Catapulta fundida', m: [.6, -1, .1, 1], perk: 'boost', get: 'jefe', boss: 'ragnaros', model: 'v_catapult', len: 6.4, seat: [0, 1.5, -.8],
    forms: [{ name: 'Moderno', model: 'w_catapult', len: 6.4, seat: [0, 1.5, -.8], wheels: [[1.55, .75, 1.29, .75, .7], [-1.57, .75, 1.29, .75, .7], [1.54, .76, -.82, .74, .7], [-1.48, .77, -.82, .74, .7]] }] },
  { id: 'barca', name: 'Barca de la costa', m: [-.6, .3, .4, -.5], perk: 'offroad', get: 'libre', model: 'v_boat', len: 6, seat: [0, 1.3, -.6],
    forms: [{ name: 'Moderno', model: 'w_boat', len: 6.4, seat: [0, .9, -.6] }] },
  { id: 'carretilla', name: 'Carretilla de minero', m: [-.7, .3, .8, -1.5], perk: 'draft', get: 'caida', model: 'v_barrow', len: 5, seat: [0, 1.9, 0],
    forms: [{ name: 'Moderno', model: 'w_barrow', len: 5.4, seat: [0, 1.3, 0] }] },
  { id: 'vapor', name: 'Tanque de vapor de Forjaz', m: [.6, -1.3, .1, 2], perk: 'bump', trim: .005, get: 150, model: 'v_tank', len: 6.6, seat: [0, 2.6, -1], wheels: [[1.37, .94, -.09, .93, .4], [-1.39, .94, -.09, .93, .4], [-1.48, .71, -2.05, .71, .4], [1.46, .71, -2.05, .71, .4], [-.02, .84, 1.91, .86, 1.8]],
    forms: [{ name: 'Moderno', model: 'w_tank', len: 6.6, seat: [0, 2.6, -1] }] },
  { id: 'giro', name: 'Girocóptero enano', m: [.3, .3, -.2, -1.5], perk: 'boost', get: 130, model: 'v_gyro', len: 6, seat: [0, 2.2, -.6], blades: [[1.28, 1.12, .8, .9, .13, 2], [-1.28, 1.12, .8, .9, .13, 2]],
    forms: [{ name: 'Moderno', model: 'w_gyro', len: 5.4, mid: -.7, lift: .5, seat: [0, 1.3, 1.1], wheels: [], blades: [[0, 3.85, .2, 4.4, .2, 1]] }] },
  { id: 'gitano', name: 'Carromato del Ocaso', m: [-.6, .4, -.1, 1], perk: 'charge', get: 'caida', model: 'v_gypsy', len: 6.4, seat: [0, 2, 2],
    forms: [{ name: 'Moderno', model: 'w_gypsy', len: 5.8, turn: Math.PI / 2, seat: [0, 1.7, 1] }] },
  { id: 'feria', name: 'Carroza de la Luna Negra', m: [0, .5, -.5, 0], perk: 'boost', get: 120, model: 'v_carni', len: 7, seat: [0, 1.6, 1],
    forms: [{ name: 'Moderno', model: 'w_carni', len: 5.6, seat: [0, 1, -1.2] }] },
  { id: 'gujas', name: 'Lanzagujas élfico', m: [.4, -.7, .4, -.5], perk: 'charge', get: 140, model: 'v_glaive', len: 6, seat: [0, 1.6, -.8],
    forms: [{ name: 'Moderno', model: 'w_glaive', len: 6, seat: [0, 1.6, -.8] }] },
  { id: 'elfico', name: 'Carruaje de Darnassus', m: [-.2, -.6, .8, 0], perk: 'draft', get: 'caida', model: 'v_newagon', len: 5.6, turn: Math.PI / 2, seat: [0, 2, 1.6], wheels: [[1.05, .77, -1.49, .7, .4], [-1.05, .77, -1.49, .7, .4], [.62, .54, 1.12, .56, .36], [-.62, .54, 1.12, .56, .36]],
    forms: [{ name: 'Moderno', model: 'w_newagon', len: 5.8, turn: Math.PI / 2, seat: [0, 2, 1.6] }] },
  { id: 'gnomeran', name: 'Bicohete de Gnomeregan', m: [.9, 0, -.6, -1], perk: 'boost', get: 110, model: 'v_twin', len: 7.4, turn: Math.PI / 2, seat: [0, 1.7, -2.6], wheels: [[.26, .75, -2.64, .62, .4], [-1.03, .76, -2.65, .62, .4]],
    forms: [{ name: 'Moderno', model: 'w_troll', len: 5.4, turn: Math.PI / 2, seat: [0, 1.6, -1] }] },
  { id: 'gigante', name: 'Locomotora de Forjaz', m: [1.1, -1.3, -.4, 2], perk: 'bump', trim: .003, get: 'caida', model: 'v_giant', len: 5.4, seat: [0, 2, .85] },
  { id: 'heno', name: 'Carro de heno', m: [-.6, .4, 0, .5], perk: 'offroad', get: 'caida', model: 'v_hay', len: 6, seat: [0, 3, -.6],
    forms: [{ name: 'Moderno', model: 'w_hay', len: 6, seat: [0, 3, -.6] }] },
  { id: 'peste', name: 'Carro de los apestados', m: [0, 0, 0, 0], perk: 'draft', get: 'caida', model: 'v_plague', len: 6, seat: [0, 2.6, -.6],
    forms: [{ name: 'Moderno', model: 'w_plague', len: 5, turn: Math.PI / 2, seat: [0, 2.6, -.6], wheels: [] }] },
  { id: 'barrica', name: 'Barrica de Kharanos', m: [.1, -.5, .1, 1], perk: 'boost', get: 'caida', model: 'v_barrel', len: 6, seat: [0, 3.4, -.8],
    forms: [{ name: 'Moderno', model: 'w_barrel', len: 6.6, seat: [0, 3.4, -.8] }] },
  { id: 'caravana', name: 'Caravana de kodo', m: [.1, .5, -.9, 1], perk: 'offroad', get: 'caida', model: 'v_kodo', len: 6.6, seat: [0, 2, 0],
    forms: [{ name: 'Moderno', model: 'w_kodo', len: 5, seat: [0, 2, 0] }] },
  { id: 'canoa', name: 'Canoa tauren', m: [-.1, -.2, .4, -.5], perk: 'draft', get: 80, model: 'v_canoe', len: 6.4, turn: Math.PI / 2, seat: [0, 1.3, -.4],
    forms: [{ name: 'Moderno', model: 'w_canoe', len: 6.4, turn: Math.PI / 2, seat: [0, 1.1, -.4] }] },
  { id: 'minero', name: 'Bólido de Mirage', m: [.4, 1, -1.1, -1], perk: 'draft', get: 100, model: 'v_rocket2', plus: [[-1.92, .31, -.16, .3, .12], [1.78, .27, -.09, .3, .12]], len: 5.4, turn: Math.PI / 2, seat: [0, 2.2, -.4],
    forms: [{ name: 'Moderno', model: 'w_rocket2', len: 6.4, seat: [0, 1.5, -.9] }] },
  // Modelos modernos independientes. form: nombre del primer aspecto cuando hay varios.
  { id: 'zepelin', name: 'Interceptor de Orgrimmar', m: [.5, -.3, -.2, 0], perk: 'draft', get: 'libre', model: 'z_zepe', len: 8.4, seat: [0, 1.02, .44], lift: .9, wheels: [] },
  { id: 'cazacielos', name: 'Cazacielos de Ventormenta', m: [.2, -.2, .3, -1], perk: 'boost', trim: -.004, get: 'libre', model: 'z_storm', len: 6, seat: [0, 1.74, -.13], lift: .4 },
  { id: 'dirigible', name: 'Dirigible de la Luna Negra', m: [.3, .3, -.3, -1], perk: 'boost', get: 'libre', model: 'z_luna', len: 6, seat: [.1, 3.24, -.05], lift: .5, wheels: [] },
  { id: 'explorador', name: 'Dirigible de explorador', m: [-.2, .1, .4, -1], perk: 'offroad', get: 'libre', model: 'z_delve', len: 5, seat: [0, 1.65, 0], form: 'Profundidades',
    forms: [{ name: 'Trotón de Minahonda', model: 'z_delve2', len: 6.2, seat: [0, 1, .55], wheels: [], blades: [[0, 3.44, -.57, 3.45, .21, 1]] }, { name: 'Flotamaná', model: 'z_delve3', len: 5.8, seat: [0, 1, 0] }] },
  { id: 'mecamogul', name: 'Mecamogul Mk2', m: [-.4, -.3, .4, 1], perk: 'bump', get: 160, model: 'z_mogul', len: 6, seat: [0, 1.5, .3], wheels: [], blades: [[0, 3.73, -.9, 2.5, .14, 1]], lift: .4 },
  { id: 'mecaciclo', name: 'Mecaciclo modelo W', m: [.6, .2, -.5, -1], perk: 'charge', get: 150, model: 'z_rueda', len: 5.4, seat: [0, 1.23, -.35], form: 'Latón', forms: [{ name: 'Chatarralandia', model: 'z_rueda', skin: 1 }] },
  { id: 'infernal', name: 'Motoinfernal odioforjada', m: [.8, -.4, -.4, 0], perk: 'charge', get: 180, model: 'z_inf', len: 6.2, seat: [0, 1.07, -.58], wheels: [[0, 1.21, -1.7, .91, .35], [.01, .85, 2.3, .84, .3]] },
  { id: 'chopper', name: 'Chopper de mekigeniero', m: [.4, 0, -.1, -1], perk: 'draft', get: 'libre', model: 'z_chop', len: 6.2, seat: [0, 1.1, -.57], mid: .83, wheels: [[0, .86, -1.65, .86, .4], [0, .78, 2.36, .72, .3]] },
  { id: 'horda', name: 'Chopper de la Horda', m: [.6, -.5, -.4, 1], perk: 'bump', get: 'caida', model: 'z_horda', len: 6.2, seat: [0, 1.17, -.8], wheels: [[.01, .76, 1.81, .7, .4]] },
  { id: 'alianza', name: 'Chopper de la Alianza', m: [.3, .2, -.2, -1], perk: 'charge', trim: -.003, get: 'libre', model: 'z_ali', len: 6.6, seat: [0, 1.05, -.6], wheels: [] },
  { id: 'triciclo', name: 'Triciclo goblin', m: [-.3, .6, 0, -1], perk: 'offroad', get: 'libre', model: 'z_trike2', len: 5, seat: [0, .89, -.06], form: 'De serie', forms: [{ name: 'Turbo', model: 'z_trike', len: 5, seat: [0, .82, .12] }] },
  { id: 'motocross', name: 'Motocross de las profundidades', m: [-.2, -.1, .3, 0], perk: 'offroad', get: 'caida', model: 'z_moto', len: 5.6, seat: [0, .78, .44] },
  { id: 'goblinair', name: 'Máquina voladora goblin', m: [.2, .4, -.3, -1], perk: 'boost', get: 140, model: 'z_mill', len: 4.2, seat: [0, 1.79, -.25], lift: .4, form: 'Amarilla', forms: [{ name: 'Verde', model: 'z_mill', skin: 1 }] },
  { id: 'cohetelunar', name: 'Cohete del Festival Lunar', m: [.7, .1, -.5, -1], perk: 'boost', get: 'caida', model: 'z_ano', len: 5.8, seat: [0, 1.64, .87], lift: .8 },
  { id: 'extremo', name: 'Cohete extremo', m: [1.1, -.1, -.7, -1], perk: 'boost', get: 170, model: 'z_turbo', len: 6.6, seat: [0, 1.6, 1.33], lift: .8, form: 'Azul', forms: [{ name: 'Rojo', model: 'z_turbo', skin: 1 }] },
  { id: 'trono', name: 'Trono cohete goblin', m: [.4, -.4, -.3, 1], perk: 'charge', get: 'caida', model: 'z_trono', len: 3.8, seat: [-.18, 2.75, -.27], lift: .4, wheels: [] },
  { id: 'r21', name: 'Unidad aérea R-21/X', m: [0, .2, .1, -1], perk: 'draft', get: 'caida', model: 'z_r21', len: 4.2, seat: [0, 2.8, -.6], lift: .5 },
  { id: 'triturador', name: 'Tanque triturador', m: [.3, -.8, .2, 1], perk: 'bump', get: 190, model: 'z_tank', len: 5.4, seat: [0, 2.32, .72] },
  { id: 'hierronegro', name: 'Tanque Hierro Negro', m: [.9, -1.2, -.3, 2], perk: 'bump', trim: .005, get: 'caida', model: 'z_dark', len: 6.4, seat: [0, 3, -1.4] },
  { id: 'diligencia', name: 'Diligencia de Gilneas', m: [-.3, .2, -.2, 1], perk: 'draft', get: 'caida', model: 'z_gilneas', len: 6, seat: [0, 2.4, 1.6] },
  { id: 'cervecero', name: 'Carro cervecero pandaren', m: [-.5, .3, .2, 0], perk: 'charge', get: 'caida', model: 'z_brew', len: 6, seat: [0, 1.6, 0] },
];
// skins: [modelo, índice de color, nombre, altura propia si la tiene]. El 0 es el color de serie. s: escala, y: altura extra (voladoras).
const SK = (id, base, war = []) => [...base.map((n, i) => ['m_' + id, i, n]), ...war.map((n, i) => [`m_${id}P`, i, n])];
// Versión moderna de la misma montura: se añade detrás de la clásica, con las mismas estadísticas. sets: colores de cada modelo; tags: letra de cada modelo extra; y: altura propia.
const NU = (id, sets, tags = 'P', y) => sets.flatMap((names, k) => names.map((n, i) => [`n_${id}${k ? tags[k - 1] : ''}`, i, `${n} (moderno)`, y]));
const MOUNTS = [
  { id: 'horse', name: 'Caballo', m: [-.1, -.2, .4, -.5], perk: 'draft', get: 'libre', s: 1.5, skins: [...SK('horse', ['Castaño', 'Negro', 'Palomino', 'Pinto', 'Blanco'], ['De guerra pardo', 'De guerra negro', 'De guerra blanco', 'De guerra beis']), ...NU('horse', [['Castaño', 'Negro', 'Palomino', 'Pinto', 'Blanco'], ['De guerra dorado', 'De guerra rojo', 'De guerra morado', 'De guerra crema']])] },
  { id: 'wolf', name: 'Lobo huargo', m: [.3, -.3, .3, -1], perk: 'charge', get: 'libre', s: 1.75, skins: [...SK('wolf', ['Pardo', 'Negro', 'Azul hielo', 'Rojizo', 'Gris'], ['De guerra pardo', 'De guerra negro', 'De guerra burdeos', 'De guerra gris']), ...NU('wolf', [['Pardo', 'Negro', 'Rojizo', 'Ceniza', 'Gris'], ['Aullador de guerra'], ['Horda de Hierro'], ['De guerra negro'], ['De guerra dorado']], 'PQRS')] },
  { id: 'ram', name: 'Carnero', m: [-.6, .4, -.1, 1], perk: 'bump', trim: .003, get: 'libre', s: 1.55, skins: [...SK('ram', ['Pardo', 'Gris', 'Negro', 'Blanco', 'Azul'], ['De guerra gris', 'De guerra blanco', 'De guerra pardo', 'Pico Tormenta']), ...NU('ram', [['Pardo', 'Canela', 'Negro', 'Blanco', 'Azul'], ['Paladín plata', 'Paladín oro'], ['Despiadado'], ['Pico Tormenta']], 'PQR')] },
  { id: 'saber', name: 'Sable de hielo', m: [.1, -.2, .6, -1.5], perk: 'charge', trim: -.005, get: 'libre', s: 1.75, skins: [...SK('saber', ['Nieve', 'Dorado', 'Rojo', 'Negro', 'Lavanda'], ['De guerra blanco', 'De guerra negro', 'De guerra morado', 'De guerra naranja']), ...NU('saber', [['Nieve', 'Dorado', 'Rojo', 'Negro'], ['Lavanda'], ['De guerra naranja', 'De guerra blanco', 'De guerra gris', 'De guerra negro']], 'NP')] },
  { id: 'raptor', name: 'Raptor', m: [.8, -.3, -.2, -1], perk: 'boost', get: 'libre', s: 1.3, skins: [...SK('raptor', ['Esmeralda', 'Rojo', 'Marfil', 'Turquesa', 'Violeta'], ['De guerra carmesí', 'De guerra aguamarina', 'De guerra negro', 'De guerra naranja']), ...NU('raptor', [['Esmeralda', 'Rojo', 'Ocre', 'Turquesa', 'Obsidiana']])] },
  { id: 'kodo', name: 'Kodo', m: [.7, -.8, -.3, 1.5], perk: 'bump', get: 'libre', s: .92, skins: [...SK('kodo', ['Pardo', 'Amarillo', 'Morado', 'Blanco', 'Verde azulado'], ['De guerra pardo', 'De guerra negro', 'De guerra blanco', 'De guerra gris']), ...NU('kodo', [['Pardo', 'Amarillo', 'Morado', 'Blanco', 'Verde azulado'], ['Despiadado']])] },
  { id: 'war', name: 'Corcel de guerra', m: [.1, -.5, .1, 1], perk: 'bump', get: 120, s: 1.5, skins: [...SK('war', ['Azul'], ['Destrero plateado']), ...NU('war', [['León de la Alianza'], ['Corcel de la Horda']])] },
  { id: 'mecha', name: 'Mecazancudo', m: [-.2, .7, -.2, -1], perk: 'boost', get: 100, s: 1.75, skins: [...SK('mecha', ['Azul', 'Rojo', 'Negro', 'Verde', 'Amarillo'], ['Blindado azul', 'Blindado negro', 'Blindado verde', 'Blindado rojo']), ...NU('mecha', [[], ['Despiadado'], ['Mecagnomo']], 'PQ')] },
  { id: 'undead', name: 'Caballo esquelético', m: [.4, .3, -.6, -.5], perk: 'draft', get: 'caida', s: 1.5, skins: [...SK('undead', ['Azul', 'Negro', 'Rojo', 'Ocre'], ['De guerra verde', 'De guerra negro', 'De guerra rojo', 'De guerra morado']), ...NU('undead', [['Verde', 'Pálido', 'Morado', 'Ocre'], ['De guerra azul', 'De guerra verde', 'De guerra rojo', 'De guerra blanco']])] },
  { id: 'night', name: 'Corcel nefasto', m: [1, -.5, -.5, 0], perk: 'boost', get: 160, s: 1.5, skins: [...SK('night', ['Corcel vil'], ['Corcel nefasto rojo', 'Corcel nefasto plata']), ...NU('night', [['Corcel vil'], ['Corcel nefasto rojo'], ['Corcel nefasto astral']], 'PQ')] },
  { id: 'qiraji', name: 'Tanque qiraji', m: [0, -.7, .5, .5], perk: 'offroad', get: 180, s: 1.6, skins: SK('qiraji', ['Rojo', 'Negro', 'Azul', 'Verde', 'Amarillo']) },
  { id: 'turtle', name: 'Tortuga de montar', m: [-1.4, .6, .6, .5], perk: 'offroad', get: 'caida', s: 1.8, skins: [...SK('turtle', ['Verde']), ...NU('turtle', [['Verde', 'Azul', 'Negra', 'Parda', 'Roja']])] },
  { id: 'deer', name: 'Reno del Festival de Invierno', m: [-.2, .2, .3, -1], perk: 'draft', get: 'caida', s: 1.5, skins: [...SK('deer', ['Festivo']), ...NU('deer', [['Festivo']])] },
  { id: 'mule', name: 'Mula de carga', m: [-.5, .1, 0, 1.5], perk: 'offroad', trim: .003, get: 'caida', s: 1.45, skins: SK('mule', ['Parda', 'Negra', 'Azul', 'Rosa', 'Blanca']) },
  { id: 'tall', name: 'Zancaalta', m: [.3, .3, -.2, -1.5], perk: 'charge', get: 'caida', s: 1.45, skins: [...SK('tall', ['Turquesa', 'Pardo', 'Gris', 'Marfil', 'Morado', 'Rosa']), ...NU('tall', [['Turquesa', 'Pardo', 'Gris', 'Marfil', 'Morado', 'Rosa']])] },
  { id: 'gryphon', name: 'Grifo', m: [.3, -.3, .3, -1], perk: 'draft', get: 150, s: 1.25, y: -.4, pull: 2, skins: [...SK('gryphon', ['Dorado']), ...NU('gryphon', [['Dorado', 'Nevado', 'Ébano'], ['Salvaje']])] },
  { id: 'wyvern', name: 'Dracoleón', m: [.9, -.7, -.1, -.5], perk: 'offroad', get: 150, s: 1.15, y: -1.5, pull: 2, skins: [...SK('wyvern', ['Leonado', 'Verde', 'Azul']), ...NU('wyvern', [['Blindado'], ['Verde', 'Morado', 'Rojo', 'Dorado']], 'P', 0)] },
  { id: 'hippo', name: 'Hipogrifo', m: [-.4, .2, .6, -1.5], perk: 'charge', trim: -.004, get: 140, s: 1.25, y: -.4, pull: 2, skins: [...SK('hippo', ['Azul', 'Bosque', 'Morado', 'Blanco']), ...NU('hippo', [['Azul', 'Carmesí'], ['Morado'], ['De guerra']], 'PQ')] },
  { id: 'drake', name: 'Draco', m: [1.1, -1, -.4, 1], perk: 'boost', get: 200, s: .72, y: -1.1, pull: 2, skins: [...SK('drake', ['Verde', 'Rojo']), ...NU('drake', [['Verde', 'Rojo', 'Bronce', 'Azul', 'Cobrizo', 'Crepuscular']], '', .3)] },
  { id: 'spider', name: 'Tanque araña gnomo', m: [-.7, .2, .3, .5], perk: 'bump', get: 'caida', s: 1.6, skins: [...SK('spider', ['Azul', 'Verde', 'Rojo', 'Negro']), ...NU('spider', [['Azul', 'Verde', 'Rojo'], ['Negro']], 'N')] },
];
const byId = (list, id) => list.find(x => x.id === id), vehicleDef = id => byId(VEHICLES, id), mountDef = id => byId(MOUNTS, id);
const MODES = { v: 'Vehículo', vm: 'Vehículo con montura', m: 'Solo montura' };

// Equipamiento completo y válido a partir de datos parciales (guardados, de red o de un corredor suelto).
function setupFor(racerId, s = {}) {
  const r = racer(racerId) || RACERS[0], M = mountDef(s.mount) || MOUNTS[0], skin = Math.floor(+s.skin) || 0, V = vehicleDef(s.veh) || vehicleDef(r.veh), form = Math.floor(+s.form) || 0;
  return { racer: r.id, mode: MODES[s.mode] ? s.mode : 'v', veh: vehicleDef(s.veh) ? s.veh : r.veh, mount: M.id, skin: skin >= 0 && skin < M.skins.length ? skin : 0, form: V.forms?.[form - 1] ? form : 0, look: cleanLook(s.look, r.id) };
}
// Vehículo con el aspecto elegido: 0 es el de serie. Lo que no diga el aspecto en largo y asiento se hereda.
const formOf = s => { const d = vehicleDef(s.veh), f = d.forms?.[(s.form || 0) - 1]; return f ? { len: d.len, seat: d.seat, ...f, id: d.id + '.' + s.form } : d; };
const formNames = d => [d.form || 'Clásico', ...(d.forms || []).map(f => f.name)];
// Lo que cuenta para correr. La montura de tiro no aporta nada: es solo aspecto.
const optionOf = s => s.mode === 'm' ? mountDef(s.mount) : vehicleDef(s.veh);
function statsOf(s) { const r = racer(s.racer), o = optionOf(s), k = ['spd', 'acc', 'han', 'wei'], v = {}; k.forEach((n, i) => { v[n] = Math.max(.5, r[n] + o.m[i]); }); return { ...v, max: (45 + r.spd * .9 + o.m[0] * .42) * (1 + (o.trim || 0)), pull: 17 + r.acc * 3.2 + o.m[1] * 5.6, turn: 1.5 + r.han * .09 + o.m[2] * .12, perk: o.perk, mods: PERKS[o.perk][2] }; }
const setupName = s => s.mode === 'm' ? mountDef(s.mount).name : vehicleDef(s.veh).name + (s.mode === 'vm' ? ` con ${mountDef(s.mount).name.toLowerCase()}` : '');
// Paquetes que hay que tener cargados para dibujar ese equipamiento.
function packsOf(s) { const p = [racer(s.racer).pack]; if (s.mode !== 'm') { const m = formOf(s).model; p.push(m[0] === 'w' ? 'versiones' : m[0] === 'z' ? 'modernos' : VEHICLES.indexOf(vehicleDef(s.veh)) >= 14 ? 'vehiculos' : ''); } if (s.mode !== 'v') p.push(mountDef(s.mount).skins[s.skin][0].match(/^._[a-z]+/)[0]); return [...p, ...Cos.packs(s.look)].filter(Boolean); }
const loadSetups = list => Promise.all([...new Set(list.flatMap(packsOf))].map(p => WOW.load(p)));

// Coloca, escala y recorta el vehículo, y separa las ruedas para que giren.
const garage = {};
function vehicle(d) {
  if (garage[d.id]) return garage[d.id];
  const src = WOW.geometry(d.model), mats = WOW.materials(d.model, d.skin), P = src.attributes.position, I = src.index.array, n = P.count, c = Math.cos(d.turn || 0), s = Math.sin(d.turn || 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), N = src.attributes.normal, turn = (a, o) => { for (let i = 0; i < n; i++) { const x = a.getX(i), z = a.getZ(i); o[i * 3] = x * c + z * s; o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = z * c - x * s; } }; turn(P, pos); turn(N, nor);
  const box = (ids) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of ids) for (let k = 0; k < 3; k++) { const v = pos[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return { lo, hi, s: hi.map((v, k) => v - lo[k]), m: hi.map((v, k) => (v + lo[k]) / 2) }; };
  const all = box(I), [a, b] = d.cut || [0, 1], za = all.lo[2] + all.s[2] * a - 1e-3, zb = all.lo[2] + all.s[2] * b + 1e-3; let tris = [];
  for (const g of src.groups) for (let t = g.start; t < g.start + g.count; t += 3) { const v = [I[t], I[t + 1], I[t + 2]]; if (v.every(i => pos[i * 3 + 2] >= za && pos[i * 3 + 2] <= zb)) tris.push({ v, m: g.materialIndex }); }
  // Largo, centro y suelo definitivos.
  const B = box(tris.flatMap(t => t.v)), k = d.len / B.s[2]; for (let i = 0; i < n; i++) { pos[i * 3] = (pos[i * 3] - B.m[0]) * k - (d.mid || 0); pos[i * 3 + 1] = (pos[i * 3 + 1] - B.lo[1]) * k; pos[i * 3 + 2] = (pos[i * 3 + 2] - B.m[2]) * k; }
  // Quita accesorios que estorban (cuerdas, toldos): cajas [x0, x1, y0, y1, z0, z1].
  if (d.drop) tris = tris.filter(t => !d.drop.some(q => t.v.every(i => pos[i * 3] >= q[0] && pos[i * 3] <= q[1] && pos[i * 3 + 1] >= q[2] && pos[i * 3 + 1] <= q[3] && pos[i * 3 + 2] >= q[4] && pos[i * 3 + 2] <= q[5])));
  const sets = [], blades = []; let rest = tris;
  // Piezas declaradas a mano: todo triángulo dentro del cilindro gira con él.
  const take = (o, ax) => { const [x, y, z, r, w] = o, C = [x, y, z], u = (ax + 1) % 3, q = (ax + 2) % 3, inside = i => Math.abs(pos[i * 3 + ax] - C[ax]) <= w && Math.hypot(pos[i * 3 + u] - C[u], pos[i * 3 + q] - C[q]) <= r * 1.06, p = []; rest = rest.filter(t => { if (t.v.every(inside)) { p.push(t); return false; } return true; }); return { m: C, r, p, ax }; };
  if (d.wheels || d.blades) {
    for (const w of d.wheels || []) sets.push(take(w, 0)); for (const b of d.blades || []) blades.push(take(b, b[5]));
  } else {
    // Detección por forma: piezas sueltas (triángulos que comparten puntos) redondas, estrechas y cercanas al suelo.
    const root = {}, find = x => { while (root[x] !== x) x = root[x] = root[root[x]]; return x; }, key = i => `${Math.round(pos[i * 3] * 50)},${Math.round(pos[i * 3 + 1] * 50)},${Math.round(pos[i * 3 + 2] * 50)}`;
    for (const t of tris) { t.k = t.v.map(key); for (const q of t.k) root[q] ??= q; root[find(t.k[1])] = find(t.k[0]); root[find(t.k[2])] = find(t.k[0]); }
    const parts = {}; for (const t of tris) (parts[find(t.k[0])] ||= []).push(t); const wheels = [], body = [];
    for (const p of Object.values(parts)) { const q = box(p.flatMap(t => t.v)), [w, h, l] = q.s; if (p.length > 7 && h > .55 && w < h * .75 && Math.abs(h - l) < .22 * h && q.lo[1] < h * .6) wheels.push({ p, q }); else body.push({ p, q }); }
    for (const w of wheels.sort((x, y) => y.q.s[1] - x.q.s[1])) { const o = sets.find(o => Math.hypot(o.m[1] - w.q.m[1], o.m[2] - w.q.m[2]) < .25 && Math.abs(o.m[0] - w.q.m[0]) < .7); if (o) o.p.push(...w.p); else sets.push({ m: w.q.m, r: w.q.s[1] / 2, p: [...w.p] }); }
    // Bujes pequeños que comparten eje con una rueda giran con ella.
    rest = []; for (const o of body) { const w = sets.find(w => o.q.s[1] < w.r * 1.7 && o.q.s[2] < w.r * 1.7 && Math.hypot(o.q.m[1] - w.m[1], o.q.m[2] - w.m[2]) < w.r * .2 && Math.abs(o.q.m[0] - w.m[0]) < .8); (w ? w.p : rest).push(...o.p); }
    for (const w of d.plus || []) sets.push(take(w, 0));
    for (const [i, ...m] of d.twin || []) sets.push({ ...sets[i], from: sets[i].m, m });
  }
  const A = [new THREE.BufferAttribute(pos, 3), new THREE.BufferAttribute(nor, 3)], make = list => { const g = new THREE.BufferGeometry(); g.setAttribute('position', A[0]); g.setAttribute('normal', A[1]); g.setAttribute('uv', src.attributes.uv); if (src.attributes.color) g.setAttribute('color', src.attributes.color); const ix = []; list.sort((x, y) => x.m - y.m).forEach(t => { const u = g.groups.at(-1); if (u?.materialIndex === t.m) u.count += 3; else g.addGroup(ix.length, 3, t.m); ix.push(...t.v); }); g.setIndex(ix); g.userData.shared = true; return g; };
  return garage[d.id] = { mats, body: make(rest), wheels: sets.map(w => ({ m: w.m, from: w.from, r: w.r, g: make(w.p) })), blades: blades.map(w => ({ m: w.m, ax: w.ax, g: make(w.p) })) };
}

const SHAFT = new THREE.CylinderGeometry(.07, .09, 1, 6), SHAFT_MAT = new THREE.MeshLambertMaterial({ color: '#5a3c22' }); SHAFT.userData.shared = SHAFT_MAT.userData.shared = true;
// Montura animada: corre según la velocidad del kart.
function makeBeast(s) {
  const M = mountDef(s.mount), [model, skin, , y = M.y || 0] = M.skins[s.skin], a = WOW.actor(model, skin), node = new THREE.Group(); a.root.scale.setScalar(M.s); a.root.position.y = y; node.add(a.root); a.play('stand'); let gait = '';
  // Hueco hasta el morro y la cola para enganchar el carro.
  const [lo, hi] = WOW.info(model).box;
  return { node, actor: a, def: M, front: hi[2] * M.s, back: lo[2] * M.s, tall: hi[1] * M.s,
    pace(v, air) { const u = Math.abs(v), g = u < 1.5 ? 'stand' : u < 11 ? 'walk' : 'run'; a.play(g, { speed: g === 'run' ? (air ? .35 : clamp(.75 + u / 75, .8, 1.5)) : g === 'walk' ? clamp(u / 5, .7, 2) : 1 }); if (gait !== g) gait = g; } };
}

function makeKartModel(setup) {
  const s = typeof setup === 'string' ? setupFor(setup) : setup, r = racer(s.racer), root = new THREE.Group(), tilt = new THREE.Group(), body = new THREE.Group(), wheels = [], blades = []; root.add(tilt); tilt.add(body);
  const look = s.look || {}, outfit = look.a && cosDef(look.a), paint = look.p && cosDef(look.p).f, dye = m => { if (paint) m.material = finished(m.material, paint); }; let back = -1.4;
  const actor = WOW.actor(outfit ? 'a_' + outfit.r + outfit.i : r.actor || r.id), seat = new THREE.Group(), rides = !!actor.clips.mount && !r.pose, drop = rides ? [0, 0] : r.drop || [-.5, -1.2]; actor.root.scale.setScalar(outfit?.s || r.size); if (look.q) actor.mesh.material = finished(actor.mesh.material, cosDef(look.q).f); seat.add(actor.root); let beast = null;
  if (s.mode === 'm') {
    beast = makeBeast(s); dye(beast.actor.mesh); body.add(beast.node); const at = beast.actor.attach(0), M = beast.def, k = 1 / M.s;
    if (at) { seat.scale.setScalar(k); seat.position.y = drop[1] * k; at.add(seat); } else { seat.position.set(0, (M.seat || 2) + drop[1], M.seatZ || 0); body.add(seat); }
  } else {
    const d = formOf(s), V = vehicle(d), add = (g, to) => { const m = new THREE.Mesh(g, V.mats); dye(m); m.castShadow = m.receiveShadow = true; to.add(m); return m; }; add(V.body, body); back = .5 - d.len / 2;
    const part = (w, to) => { const h = new THREE.Group(); h.position.set(...w.m); const g = add(w.g, h), f = w.from; if (f) { g.position.set(f[0], -f[1], f[2]); g.rotation.y = Math.PI; } else g.position.set(-w.m[0], -w.m[1], -w.m[2]); to.add(h); return h; };
    for (const w of V.wheels) { const h = part(w, tilt); h.userData.r = w.r; wheels.push(h); }
    for (const w of V.blades) { const h = part(w, body); h.userData.ax = 'xyz'[w.ax]; blades.push(h); }
    seat.position.set(d.seat[0], d.seat[1] + drop[0], d.seat[2]); body.add(seat); if (d.lift) tilt.position.y = d.lift;
    if (s.mode === 'vm') {
      // La montura de tiro va delante, unida por dos varas.
      beast = makeBeast(s); dye(beast.actor.mesh); const z0 = d.len / 2, gap = .5, zb = z0 + gap - Math.max(beast.back, -2.2), y = beast.def.pull || Math.min(1.7, beast.tall * .42); beast.node.position.z = zb; tilt.add(beast.node);
      for (const x of [.62, -.62]) { const a = new THREE.Vector3(x, .95, z0 - .6), b = new THREE.Vector3(x, y, zb + .35), m = new THREE.Mesh(SHAFT, SHAFT_MAT), v = b.clone().sub(a); m.position.copy(a).addScaledVector(v, .5); m.scale.y = v.length(); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); m.castShadow = true; tilt.add(m); }
    }
  }
  const pose = rides ? 'mount' : r.pose || 'stand'; actor.play(pose); actor.mixer.setTime(Math.random() * 3);
  const extra = dressKart({ root, tilt, body }, look, back);
  return { look, root, tilt, body, wheels, blades, actor, seat, beast, pose, setup: s,
    // Avanza animaciones, ruedas y hélices a la velocidad v.
    run(dt, v, steer = 0, air = false) { for (const w of wheels) w.rotation.x += v * dt / w.userData.r; for (const b of blades) b.rotation[b.userData.ax] += dt * (12 + Math.abs(v) * .5); if (beast) { beast.pace(v, air); beast.actor.update(dt); if (s.mode === 'vm') beast.node.rotation.y = lerp(beast.node.rotation.y, steer * .16, 1 - Math.exp(-6 * dt)); } actor.update(dt); runDress(extra, dt, v, air); },
    dispose() { actor.mesh.skeleton.dispose(); beast?.actor.mesh.skeleton.dispose(); extra.pet?.mesh.skeleton.dispose(); } };
}
