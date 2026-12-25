// Carga los paquetes exportados del cliente de WoW (assets/*.js) y crea modelos de Three.js.
const WOW = {
  packs: {}, models: {}, images: {},
  // Cada assets/<nombre>.js llama aquí con su índice y su bloque binario en base64.
  pack(name, meta, b64) { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); this.packs[name] = { ...meta, buf: b.buffer, textures: [], geos: {}, wait: [] }; },
  // Inserta el <script> del paquete y espera a que todas sus imágenes estén decodificadas.
  async load(name) {
    if (this.packs[name]?.ready) return this.packs[name].ready;
    if (!this.packs[name]) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = `assets/${name}.js`; s.onload = ok; s.onerror = () => ko(new Error(`Falta assets/${name}.js`)); document.head.append(s); });
    const p = this.packs[name]; return p.ready = (async () => {
      const img = ([o, n]) => createImageBitmap(new Blob([new Uint8Array(p.buf, o, n)], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      p.textures = await Promise.all(p.tex.map(async t => this.texture(await img(t), t[4], t[5])));
      for (const [k, v] of Object.entries(p.img)) this.images[k] = await img(v);
      for (const k of Object.keys(p.models)) this.models[k] = p;
    })();
  },
  texture(bmp, wx = true, wy = true) {
    const t = new THREE.Texture(bmp); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = wx ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.wrapT = wy ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
  },
  tile(name) { return this.tiles[name] ||= this.texture(this.images[name]); }, tiles: {},
  icon(name) { return this.icons[name] ||= (() => { const b = this.images[name], c = document.createElement('canvas'); if (!b) return ''; c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); return c.toDataURL(); })(); }, icons: {},
  material(p, m, tinted, skinned) {
    const key = JSON.stringify([m, tinted]), C = p.mats ||= {}; if (C[key]) return C[key];
    const o = { map: p.textures[m.t] || null, side: m.d ? THREE.DoubleSide : THREE.FrontSide, vertexColors: tinted };
    if (m.b === 'a') o.alphaTest = .5; if ('b+m'.includes(m.b)) { o.transparent = true; o.depthWrite = false; } if (m.b === '+') o.blending = THREE.AdditiveBlending; if (m.b === 'm') o.blending = THREE.MultiplyBlending;
    const M = m.e || m.b === '+' ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o); if (m.b === '+') M.fog = false; M.userData.shared = true; return C[key] = M;
  },
  geometry(id) {
    const p = this.models[id], m = p.models[id]; if (p.geos[id]) return p.geos[id];
    const g = new THREE.BufferGeometry(), A = (n, o, k, T = Float32Array) => g.setAttribute(n, new THREE.BufferAttribute(new T(p.buf, o, m.n * k), k));
    A('position', m.pos, 3); A('uv', m.uv, 2); if (!m.slim) { A('normal', m.nrm, 3); if (m.col !== undefined) A('color', m.col, 3); }
    // Las ciudades guardan normales y colores en bytes e índices cortos.
    else { g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(p.buf, m.nrm, m.n * 4), 4, true)); if (m.col !== undefined) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(p.buf, m.col, m.n * 4), 4, true)); } if (m.ji !== undefined) { A('skinIndex', m.ji, 4, Uint16Array); A('skinWeight', m.jw, 4); }
    g.setIndex(new THREE.BufferAttribute(new (m.slim && m.n < 65536 ? Uint16Array : Uint32Array)(p.buf, m.idx, m.ni), 1)); for (const [s, n, k] of m.groups) g.addGroup(s, n, k); g.userData.shared = true; return p.geos[id] = g;
  },
  // skin: 0 es el color de serie; los demás cambian solo las texturas.
  materials(id, skin = 0) { const p = this.models[id], m = p.models[id], k = skin && m.skins?.[skin - 1]; return m.mats.map(x => this.material(p, k && k[x.t] !== undefined ? { ...x, t: k[x.t] } : x, m.col !== undefined)); },
  info(id) { return this.models[id].models[id]; },
  mesh(id) { const m = new THREE.Mesh(this.geometry(id), this.materials(id)); m.castShadow = m.receiveShadow = true; return m; },
  clips(id) {
    const p = this.models[id], m = p.models[id]; if (m.made) return m.made; m.made = {};
    for (const [n, c] of Object.entries(m.clips)) m.made[n] = new THREE.AnimationClip(n, c.d, c.tr.map(([b, ch, k, t, v]) => {
      const T = new Float32Array(p.buf, t, k).slice(), V = new Float32Array(p.buf, v, k * (ch === 1 ? 4 : 3)).slice();
      if (ch === 0) { const q = m.bones[b], w = q[0] < 0 ? [0, 0, 0] : m.bones[q[0]].slice(1, 4); for (let i = 0; i < k; i++) for (let j = 0; j < 3; j++) V[i * 3 + j] += q[1 + j] - w[j]; }
      return new (ch === 1 ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`b${b}.${['position', 'quaternion', 'scale'][ch]}`, T, V);
    }));
    // Huesos del torso hacia arriba, para mezclar gestos sin mover las piernas.
    const up = m.bones.map(b => b[4] === 4); m.bones.forEach((b, i) => { if (b[0] >= 0 && up[b[0]]) up[i] = true; }); m.upper = up;
    return m.made;
  },
  // Modelo animado: { root, play(nombre, {loop, upper}), mixer }
  actor(id, skin = 0) {
    const m = this.info(id), clips = this.clips(id), bones = m.bones.map(([, x, y, z], i) => { const b = new THREE.Bone(); b.name = 'b' + i; b.position.set(x, y, z); return b; });
    const root = new THREE.Group(); m.bones.forEach(([pa, x, y, z], i) => { if (pa >= 0) { const q = m.bones[pa]; bones[i].position.set(x - q[1], y - q[2], z - q[3]); bones[pa].add(bones[i]); } else root.add(bones[i]); });
    const inv = m.bones.map(([, x, y, z]) => new THREE.Matrix4().makeTranslation(-x, -y, -z)), mesh = new THREE.SkinnedMesh(this.geometry(id), this.materials(id, skin)); mesh.castShadow = true; mesh.frustumCulled = false; root.add(mesh); mesh.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
    const mixer = new THREE.AnimationMixer(root), acts = {}; let base = null, top = null;
    const act = (n, upper) => acts[n + upper] ||= mixer.clipAction(upper ? new THREE.AnimationClip(n + 'U', clips[n].duration, clips[n].tracks.filter(t => m.upper[+t.name.slice(1).split('.')[0]])) : clips[n]);
    return { root, mesh, bones, mixer, clips,
      play(n, { fade = .25, speed = 1 } = {}) { if (!clips[n]) return; const a = act(n, false); a.timeScale = speed; if (a === base) return; a.reset().play(); if (base) a.crossFadeFrom(base, fade); base = a; },
      // Gesto encima de la pose base; al terminar vuelve solo.
      gesture(n, { loop = false, speed = 1 } = {}) { if (!clips[n]) return; top?.fadeOut(.15); const a = top = act(n, true); a.reset(); a.timeScale = speed; a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.weight = 1; a.setEffectiveWeight(12); a.fadeIn(.12).play(); if (!loop) this.until = mixer.time + clips[n].duration / speed - .2; },
      attach(slot) { const a = m.at[slot]; if (!a) return null; const o = new THREE.Group(), b = m.bones[a[0]]; o.position.set(a[1] - b[1], a[2] - b[2], a[3] - b[3]); bones[a[0]].add(o); return o; },
      update(dt) { mixer.update(dt); if (this.until && mixer.time > this.until) { top?.fadeOut(.2); this.until = 0; } } };
  },
};
