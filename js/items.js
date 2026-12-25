// Objetos de carrera: icono del manifiesto con el mismo id.
const ITEMS = {
  brebaje: ['Poción de celeridad', 'Un acelerón inmediato'], trio: ['Tres pociones de celeridad', 'Tres acelerones'], orbe: ['Fuego estelar', 'Persigue al rival de delante'], zarza: ['Trampa de escarcha', 'Se queda en la pista esperando'],
  egida: ['Escudo divino', 'Absorbe el siguiente golpe'], campana: ['Nana encantada', 'Duerme a todos los que van delante'], raiz: ['Raíces enredadoras', 'Te arrastra hasta el rival y lo frena'], dagas: ['Hachas arrojadizas', 'Dos hachas en línea recta'],
  cuervo: ['Cuervo de tormenta', 'Vuela hasta el líder'], barril: ['Barril de pólvora', 'Explota donde cae'], escarcha: ['Estela de escarcha', 'Dejas hielo a tu paso'], etereo: ['Esfumarse', 'Intocable, y robas el objeto del rival'],
  martillo: ['Pisotón de guerra', 'Aturde a todos los que tengas cerca'], rayo: ['Cadena de relámpagos', 'Salta entre tres rivales'], furia: ['Ansia de sangre', 'Más velocidad y embistes'], grieta: ['Traslación', 'Saltas 50 metros adelante'], oveja: ['Polimorfia', 'Convierte en oveja al rival de delante'],
  // Añadidos después; lo que hacen está en js/powers.js.
  cohete: ['Cohete goblin', 'Tres segundos y medio de piloto automático a toda velocidad, sin que nada te pare'], invocacion: ['Ritual de invocación', 'Apareces justo detrás del rival de delante'], meteoro: ['Lluvia de fuego', 'Meteoros sobre los tres que te preceden'],
  ventisca: ['Ventisca', 'Hielo bajo las ruedas de todos los que van delante'], reloj: ['Distorsión temporal', 'El tiempo pasa más lento para los demás'], intercambio: ['Cambio de lugar', 'Intercambias tu sitio con el rival de delante'], titanes: ['Agua de los titanes', 'Acelerones sin límite durante seis segundos'],
  bomba: ['Bomba lapa', 'Se pega al rival de delante. Pasa de uno a otro al chocar'], tornado: ['Ciclón', 'Avanza serpenteando y levanta a quien pilla'], serpientes: ['Trampa de serpientes', 'Tres nidos que envenenan y frenan'], aceite: ['Mancha de aceite', 'Un charco enorme que dura mucho'],
  mina: ['Minas terrestres', 'Tres minas que explotan'], muro: ['Muro de hielo', 'Cierra media calzada detrás de ti'], totem: ['Tótem Nexo Terrestre', 'Frena a todos los que pasen cerca'], reflejo: ['Reflejo de hechizos', 'Devuelve el siguiente ataque a quien lo lanza'],
  silencio: ['Silencio de masas', 'Los de delante pierden su objeto y no pueden usar otro'], bolsa: ['Bolsa sin fondo', 'Dos objetos seguidos'], grifo: ['Silbato de grifo', 'Vuelas por encima de todo'], gigante: ['Elixir de gigantes', 'Creces, corres más y aplastas a quien tocas'],
  encoger: ['Rayo reductor', 'Encoge y frena a todos los que van delante'], guja: ['Guja rebotadora', 'Golpea al rival de delante y rebota hasta en tres'], fuego: ['Bolas de fuego', 'Tres disparos en línea recta'], estatica: ['Escudo de relámpagos', 'Descarga a quien se te acerque'],
  luz: ['Luz sagrada', 'Te cura de todo y te protege cuatro segundos'], ceguera: ['Polvo cegador', 'Nubla la vista a los que van delante'],
};
// Peso yendo primero, peso yendo último y, si lo hay, exponente: con 2 o 3 solo aparece cerca de la cola.
const ODDS = {
  brebaje: [2, 2], trio: [0, 2.4], orbe: [2, 2], zarza: [2.6, .2], egida: [2.6, .6], campana: [0, 1, 2], raiz: [.4, 1.8], dagas: [2, 1.4], cuervo: [0, 1.4], barril: [1.4, 1.6], escarcha: [2.4, .2], etereo: [1, 1.4], martillo: [1.6, 1], rayo: [.2, 1.8], furia: [0, 2.2], grieta: [.2, 2], oveja: [0, 2],
  cohete: [0, 3.4, 3], invocacion: [0, 2.2, 2], meteoro: [0, 1.8], ventisca: [0, 1, 2], reloj: [0, 1, 2], intercambio: [0, 1.6, 2], titanes: [0, 2.8, 2], bomba: [0, 1.6], tornado: [1, 1.6], serpientes: [2, .3], aceite: [2, .2], mina: [2, .4], muro: [2, .1], totem: [1.8, .3], reflejo: [2, .5],
  silencio: [0, .9, 2], bolsa: [.6, 1.4], grifo: [0, 2.2, 2], gigante: [0, 2.2, 2], encoger: [0, 1, 2], guja: [0, 1.9], fuego: [1.4, 1.6], estatica: [1.6, 1], luz: [1.6, .8], ceguera: [0, .9, 2],
};
// Los que afectan a todos los de delante no salen dos veces seguidas en la misma carrera.
const MASS = ['campana', 'ventisca', 'reloj', 'silencio', 'encoger', 'ceguera'];
// Los que casi nunca o nunca salen yendo primero, para señalarlos en la ayuda.
const COMEBACK = Object.keys(ODDS).filter(k => ODDS[k][0] < .3 && ODDS[k][1] >= .9);
