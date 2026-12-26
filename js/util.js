// Constantes de la pista y utilidades compartidas.
let HALF = 11;          // semiancho de la calzada (setWidth lo cambia en los circuitos anchos)
const SHOULDER = 6;     // arcén lento antes de la valla
let EDGE = HALF + SHOULDER;
const setWidth = (w = 1) => { HALF = 11 * w; EDGE = HALF + SHOULDER; };
const STEP = 3;         // metros entre muestras

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
function wrapA(a) { return a - Math.PI * 2 * Math.round(a / (Math.PI * 2)); }
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// La textura avanza hacia arriba, así que la punta de la flecha va en la parte superior.
const boostTexture = () => canvasTexture(256, 256, g => {
  const s = g.createLinearGradient(0, 0, 256, 0); s.addColorStop(0, '#5a3c1a'); s.addColorStop(.5, '#1c1a2c'); s.addColorStop(1, '#5a3c1a'); g.fillStyle = s; g.fillRect(0, 0, 256, 256); g.fillStyle = '#c08a3c'; g.fillRect(0, 0, 14, 256); g.fillRect(242, 0, 14, 256);
  g.lineJoin = 'miter'; for (const [c, w] of [['rgba(255,170,40,.35)', 50], ['#ffb030', 30], ['#fff3b8', 12]]) { g.strokeStyle = c; g.lineWidth = w; for (const y of [-64, 64, 192]) { g.beginPath(); g.moveTo(40, y + 84); g.lineTo(128, y + 14); g.lineTo(216, y + 84); g.stroke(); } }
});
const haloTexture = canvasTexture(64, 64, g => { const s = g.createRadialGradient(32, 32, 0, 32, 32, 32); s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(.4, 'rgba(255,255,255,.35)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(0, 0, 64, 64); });
function halo(color, size) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: .75 })); s.scale.setScalar(size); s.material.userData.shared = true; return s; }
