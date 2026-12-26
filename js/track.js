// Construye un circuito jugable: trazado, terreno, decorado y peligros.
class Track {
  constructor(def, scene, mirror = false, absent = []) {
    this.wide = def.wide || 1; setWidth(this.wide);
    this.def = def; this.scene = scene; this.mirror = mirror; this.absent = absent; this.zone = def.zone || def.id; this.solids = [];
    this.animated = []; this.actors = []; this.time = 0; this.R = rng(def.seed);
    this.buildPath(); this.placeFeatures(); this.buildSky(); this.buildRoad(); this.buildTerrain(); this.buildFeatures(); this.buildDecor(); this.buildCrowd(); this.party = racingDecor(this);
  }

  buildPath() {
    const sx = this.mirror ? -1 : 1;
    let v = this.def.pts.map(p => new THREE.Vector3(p[0] * sx, p[2], p[1]));
    const make = a => { const c = new THREE.CatmullRomCurve3(a, true, 'centripetal'); c.arcLengthDivisions = 1500; return c; };
    // Sin longitud declarada (circuitos de jugadores) se respeta la escala dibujada.
    const k = this.def.length ? this.def.length / make(v).getLength() : 1;
    v = v.map(p => new THREE.Vector3(p.x * k, p.y, p.z * k));
    const curve = make(v), N = Math.round(curve.getLength() / STEP), s = curve.getSpacedPoints(N); s.pop(); const ds = curve.getLength() / N;
    // Badenes: ondas añadidas entre dos fracciones de vuelta [desde, hasta, altura, longitud de onda].
    for (const [f0, f1, amp, len] of this.def.waves || []) { const a = Math.round(f0 * N), b = Math.round(f1 * N); for (let i = a; i < b; i++) s[((i % N) + N) % N].y += amp * (1 - Math.cos((i - a) * ds / len * 2 * Math.PI)) / 2 * smooth(0, 6, Math.min(i - a, b - i)); }
    this.trace(s, ds);
  }
  // Datos de cada muestra del recorrido: dirección, pendiente, curvatura y cambios de rasante.
  trace(s, ds) {
    const N = this.N = s.length; this.ds = ds;
    this.p = s.map((a, i) => {
      const b = s[(i + 1) % N], z = s[(i - 1 + N) % N], dx = b.x - z.x, dz = b.z - z.z, l = Math.hypot(dx, dz);
      return { x: a.x, y: a.y, z: a.z, tx: dx / l, tz: dz / l, nx: dz / l, nz: -dx / l, slope: (b.y - z.y) / l, a: Math.atan2(dx, dz) };
    });
    // Curvatura suavizada; positiva = gira a la izquierda.
    const raw = this.p.map((a, i) => wrapA(this.p[(i + 1) % N].a - this.p[(i - 1 + N) % N].a) / (2 * this.ds));
    this.curv = raw.map((_, i) => { let t = 0; for (let j = -4; j <= 4; j++) t += raw[(i + j + N) % N]; return t / 9; });
    // Cambio de rasante: cuánto baja la pendiente en los próximos 15 m. En las crestas los karts despegan.
    this.crest = this.p.map((a, i) => { let m = 0; for (const j of [2, 4]) m = Math.max(m, (this.p[(i - 1 + N) % N].slope - this.p[(i + j) % N].slope) / ((j + 1) * this.ds)); return m; });
    // Puentes: muestras que pasan por encima de otro tramo del mismo circuito.
    const R = (EDGE + 12) ** 2; this.over = this.p.map((a, i) => { for (const l of [0, EDGE, -EDGE]) { const x = a.x + a.nx * l, z = a.z + a.nz * l; for (let j = 0; j < N; j += 2) { const b = this.p[j]; if (a.y - b.y > 6 && (b.x - x) ** 2 + (b.z - z) ** 2 < R && Math.min(Math.abs(i - j), N - Math.abs(i - j)) > 25) return true; } } return false; }); this.crosses = this.over.some(Boolean);
  }

  at(i) { return this.p[((Math.floor(i) % this.N) + this.N) % this.N]; }
  // Hasta dónde se puede ir a cada lado y altura del suelo en ese punto.
  lim() { return EDGE - 1.6; }
  fit(prog, lat, m = 0) { const a = Math.min(HALF, this.lim(prog, 1)) - m, b = m - Math.min(HALF, this.lim(prog, -1)); return a < b ? (a + b) / 2 : clamp(lat, b, a); }
  high(i) { return this.at(i).y; }
  offroad(lat) { return Math.abs(lat) > HALF + .5; }
  // Cofres por fila (más en las calles anchas) y sitio de cada uno.
  get per() { return this.wide > 1 ? 7 : 5; }
  slot(i, j) { const n = this.per - 1, mid = (Math.min(HALF, this.lim(i, 1)) - Math.min(HALF, this.lim(i, -1))) / 2 * (this.wide > 1); return this.fit(i, mid + (j - n / 2) * Math.min(4 * this.wide, (this.lim(i, 1) + this.lim(i, -1) - 3) / n), 1.5); }
  // Punto a una distancia fraccionaria y desplazamiento lateral.
  point(prog, lat = 0) {
    const a = this.at(prog), b = this.at(prog + 1), f = prog - Math.floor(prog);
    return { x: lerp(a.x + a.nx * lat, b.x + b.nx * lat, f), y: lerp(this.high(Math.floor(prog), lat), this.high(Math.floor(prog) + 1, lat), f), z: lerp(a.z + a.nz * lat, b.z + b.nz * lat, f), a: a.a, tx: a.tx, tz: a.tz };
  }
  // Busca sólo cerca del índice previo: evita atajos entre tramos vecinos.
  locate(x, z, idx) {
    let best = idx, bd = 1e9;
    for (let j = -12; j <= 12; j++) { const i = (idx + j + this.N) % this.N, q = this.p[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    const q = this.p[best], dx = x - q.x, dz = z - q.z, f = clamp((dx * q.tx + dz * q.tz) / this.ds, -1, 1), o = this.at(best + Math.sign(f));
    const lat = dx * q.nx + dz * q.nz, prog = best + f; let y = lerp(this.high(best, lat), this.high(best + Math.sign(f), lat), Math.abs(f)), ramp = null;
    for (const r of this.ramps) { const u = (prog - r.i) / 3; if (u >= 0 && u < 1 && Math.abs(lat - r.lat) < 6) { y += u * 2.4; ramp = r; } }
    return { i: best, prog, lat, y, q, ramp };
  }
  // Coloca un punto peligroso (ver js/obstacles.js) en la pista.
  put(p, prog, lat) { lat = this.fit(prog, lat); const q = this.point(prog, lat); p.x = q.x; p.y = q.y; p.z = q.z; p.lat = lat; p.i = ((Math.floor(prog) % this.N) + this.N) % this.N; }
  // Tumba una figura plana siguiendo la pendiente de la calzada.
  flat(m, p, dy) { const q = this.at(p.i); m.rotation.set(-Math.PI / 2 - Math.atan(q.slope), q.a, 0, 'YXZ'); m.position.set(p.x, p.y + dy, p.z); }
  puff(x, y, z, color, size, up = 2) { if (this.fx && Math.random() < .5 && (!this.eye || (x - this.eye.x) ** 2 + (z - this.eye.z) ** 2 < 14000)) { const r = () => (Math.random() - .5) * 3; this.fx.emit(x + r(), y, z + r(), r(), up * (.6 + Math.random() * .6), r(), color, size, .6); } }
  nearest(x, z) {
    let bd = 1e9, bi = 0; for (let i = 0; i < this.N; i += 2) { const q = this.p[i], d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return { d: Math.sqrt(bd), i: bi };
  }

  placeFeatures() {
    const used = [], snap = (f, reach = 28) => {
      const c = Math.round(f * this.N); let best = c, score = 1e9;
      for (let j = -reach; j <= reach; j++) {
        const i = (c + j + this.N) % this.N; let k = 0; for (let q = -2; q < 9; q++) k = Math.max(k, Math.abs(this.curv[(i + q + this.N) % this.N]));
        const near = used.some(u => Math.abs(u - i) < 15) || i < 12 || i > this.N - 25, s = k * 100 + Math.abs(j) * .012 + (near ? 50 : 0);
        if (s < score) { score = s; best = i; }
      }
      used.push(best); return best;
    };
    // Un elemento es una fracción de vuelta o [fracción, lateral]. En los circuitos de jugadores (exact) se queda justo donde se puso.
    const R = this.R, d = this.def, at = (f, reach) => { const v = Array.isArray(f) ? f[0] : f; return d.exact ? ((Math.round(v * this.N) % this.N) + this.N) % this.N : snap(v, reach); }, side = (f, l) => Array.isArray(f) && f.length > 1 ? f[1] * (this.mirror ? -1 : 1) : l;
    this.ramps = d.ramps.map(f => ({ i: at(f), lat: side(f, (R() - .5) * 6) }));
    this.boosts = d.boosts.map((f, n) => ({ i: at(f), lat: side(f, (n % 2 ? 1 : -1) * (3 + R() * 3)) }));
    this.itemRows = d.items.map(f => at(f, d.city ? 12 : 28)); // En las ciudades hay muchas filas: se mueven poco para quedar repartidas.
    this.hazards = (d.hazards || []).map((f, n) => ({ kind: 'bestia', i: at(f), w: .8 + n * .2, ph: n * 2 }));
    (d.obst || []).forEach(([kind, f, lat], n) => { if (OBSTACLES[kind] && (d.foe || !OBSTACLES[kind].city)) this.hazards.push({ kind, i: at(f), w: .8 + (n % 3) * .2, ph: n * 1.7 + 1, ...(lat === undefined ? {} : { lat: this.mirror ? -lat : lat }) }); });
  }

  buildSky() {
    const d = this.def, s = this.scene, C = c => ({ value: new THREE.Color(c) }); s.fog = new THREE.Fog(...d.fog);
    const dir = this.sunDir = new THREE.Vector3(...d.sun[2]).normalize(), noise = this.noise = `
      float hh(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,r=0.; for(int i=0;i<5;i++){ r+=a*vn(p); p=p*2.03+7.1; a*=.5; } return r; }`;
    const U = { a: C(d.sky[0]), b: C(d.sky[1]), c: C(d.sky[2]), k: C(d.cloud), sun: { value: dir }, t: { value: 0 } }; this.animated.push(t => { U.t.value = t; });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 a,b,c,k,sun; uniform float t; ${noise}
        void main(){ vec3 d=normalize(v); float y=max(d.y,0.); vec3 col=mix(b,a,smoothstep(0.,.55,y)); float s=max(dot(d,sun),0.);
          vec2 g=d.xz/(d.y+.16)*1.1; float n=fbm(g+t*.006), m=fbm(g*2.3+n*1.6-t*.004), q=smoothstep(.42,.72,n*.65+m*.45)*smoothstep(-.02,.14,d.y);
          vec3 cl=mix(k*.5+a*.2,k*1.05,smoothstep(.35,.75,m)); cl+=c*pow(s,6.)*.35; col=mix(col,cl,q*.85); col+=c*(smoothstep(.9975,.9988,s)*(1.-q*.7)+pow(s,22.)*.4+pow(s,5.)*.12); col=mix(col,b,smoothstep(.1,-.02,d.y));
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }` })); this.sky.renderOrder = -1; s.add(this.sky);
    s.add(new THREE.HemisphereLight(...d.hemi)); const L = this.sun = new THREE.DirectionalLight(d.sun[0], d.sun[1]); L.castShadow = true; L.shadow.mapSize.set(2048, 2048);
    Object.assign(L.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 420 }); L.shadow.bias = -.0006; L.shadow.normalBias = .06; s.add(L, L.target);
    if (d.lava || d.water) {
      const col = d.lava ? 'float q=fbm(p*.05+t*.03),r=fbm(p*.11-t*.02+q*2.); float h=smoothstep(.36,.62,r*.6+q*.45); vec3 col=mix(vec3(1.,.36,.05)+vec3(0.,.35,.1)*smoothstep(.3,.1,h),vec3(.05,.015,.01),h);' : 'float q=fbm(p*.045+t*.05),r=fbm(p*.13-t*.06+q); vec3 col=mix(vec3(.004,.09,.13),vec3(.02,.33,.36),r); col+=vec3(.75,.8,.68)*smoothstep(.62,.7,r*.7+q*.35)*.55;';
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.ShaderMaterial({ uniforms: { t: U.t, F: C(d.fog[0]), n: { value: d.fog[1] }, f: { value: d.fog[2] } }, vertexShader: 'varying vec3 w; void main(){ vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }', fragmentShader: `varying vec3 w; uniform float t,n,f; uniform vec3 F; ${noise} void main(){ vec2 p=w.xz; ${col} gl_FragColor=vec4(mix(col,F,smoothstep(n,f,distance(w,cameraPosition))),1.);
        #include <colorspace_fragment>
        }` })); m.rotation.x = -Math.PI / 2; m.position.y = -3; s.add(m);
    }
    // Nieve, ceniza o esporas alrededor de la cámara.
    if (d.weather) {
      const w = d.weather, R = rng(9), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: w.n * 3 }, () => R() * 90), 3));
      const u = { t: U.t, k: C(w.color), v: { value: new THREE.Vector3(w.vx, -w.vy, w.vx * .4) }, z: { value: w.size } }, m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: 'uniform float t,z; uniform vec3 v; varying float a; void main(){ vec3 p=mod(position+v*t+vec3(sin(t+position.x),0.,cos(t+position.z))-cameraPosition,90.)-45.+cameraPosition; vec4 q=viewMatrix*vec4(p,1.); a=smoothstep(45.,20.,-q.z); gl_PointSize=z*620./max(1.,-q.z); gl_Position=projectionMatrix*q; }', fragmentShader: 'uniform vec3 k; varying float a; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(k,a*(1.-d*2.)); }' })); m.frustumCulled = false; s.add(m);
    }
  }

  // Mezcla las texturas de suelo de la zona: hierba, tierra, camino y roca.
  soil(road) {
    const id = this.zone, m = new THREE.MeshLambertMaterial({ map: WOW.tile('g_' + id) }), noise = this.noise;
    m.onBeforeCompile = s => {
      s.uniforms.tD = { value: WOW.tile('d_' + id) }; s.uniforms.tK = { value: WOW.tile('k_' + id) }; s.uniforms.tR = { value: WOW.tile('r_' + id) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mixer; varying vec3 vM; varying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=mixer; vP=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tD,tK,tR; varying vec3 vM; varying vec3 vP; ${noise}`).replace('#include <map_fragment>', `
        vec2 w=vP.xz/9.; float n=vn(vP.xz*.35), big=fbm(vP.xz*.02); vec3 g=texture2D(map,w).rgb, d=texture2D(tD,w).rgb;
        ${road ? `float a=abs(vM.x)+(n-.5)*2.6; vec3 c=mix(d,g,smoothstep(${(EDGE - 2).toFixed(1)},${(EDGE + 3).toFixed(1)},a)); vec3 r=texture2D(tR,vec2(vM.x/6.,vM.y)).rgb; c=mix(r*(.92+.16*n),c*mix(.72,1.,smoothstep(${HALF - .2},${HALF + 2.5},a)),smoothstep(${HALF - .7},${HALF + .5},a));`
        : 'vec3 c=mix(g,d,clamp(vM.x+smoothstep(.52,.66,big)*.8,0.,1.)); c=mix(c,texture2D(tK,vec2(vP.x+vP.z,vP.y*1.4)/14.).rgb,vM.y); c=mix(c,vec3(.9,.25,.05),vM.z);'}
        diffuseColor.rgb*=c*(.8+.4*big);`);
    }; m.customProgramCacheKey = () => 'soil' + road + HALF; return m;
  }

  buildRoad() {
    const N = this.N, prof = [[EDGE + 9, -2.4], [EDGE + 1, 0], [HALF, 0], [0, .02], [-HALF, 0], [-EDGE - 1, 0], [-EDGE - 9, -2.4]], W = prof.length, pos = [], mix = [], uv = [], idx = [], reps = Math.round(N * this.ds / 6);
    for (let i = 0; i <= N; i++) { const q = this.p[i % N], br = this.over[i % N]; for (const [l0, dy] of prof) { const l = br && Math.abs(l0) > EDGE + 2 ? Math.sign(l0) * (EDGE + 1.3) : l0; pos.push(q.x + q.nx * l, q.y + dy, q.z + q.nz * l); mix.push(l, i * reps / N, 0); uv.push(0, 0); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('mixer', new THREE.Float32BufferAttribute(mix, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.soil(true)); m.receiveShadow = true; this.scene.add(m);
    this.buildBridges();
    // Valla de la zona, orientada y estirada de poste a poste.
    const f = this.def.fence, list = []; for (let i = 0; i + f.step <= N; i += f.step) for (const s of [1, -1]) { const e = EDGE + .5, a = this.point(i, e * s), b = this.point(i + f.step, e * s), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), z = f.axis === 'z'; list.push({ x: z ? (a.x + b.x) / 2 : a.x, z: z ? (a.z + b.z) / 2 : a.z, y: (z ? (a.y + b.y) / 2 : a.y) - .1, ry: Math.atan2(dx, dz) - (z ? 0 : Math.PI / 2), rx: z ? -Math.atan2(b.y - a.y, l) : 0, rz: z ? 0 : Math.atan2(b.y - a.y, l), sx: z ? f.sy : l / f.len, sy: f.sy, sz: z ? l / f.len * 1.03 : f.sy }); }
    this.instances(f.id, list);
  }

  // Tablero y pilares de los tramos elevados sobre otro tramo.
  buildBridges() {
    if (!this.crosses) return; const N = this.N, pos = [], uv = [], idx = [], E = EDGE + 1.35, mat = new THREE.MeshLambertMaterial({ map: WOW.tile('r_' + this.zone), side: THREE.DoubleSide }); let v = 0;
    for (let i = 0; i < N; i++) {
      if (!this.over[i] && !this.over[(i + 1) % N]) continue; const a = this.p[i], b = this.p[(i + 1) % N], c = [[E, .5], [E, -2.6], [-E, -2.6], [-E, .5]];
      for (const q of [a, b]) c.forEach(([l, h], n) => { pos.push(q.x + q.nx * l, q.y + h, q.z + q.nz * l); uv.push((q === a ? 0 : this.ds) / 8, [0, .4, 4.6, 5][n]); }); for (let n = 0; n < 3; n++) idx.push(v + n, v + n + 1, v + n + 4, v + n + 1, v + n + 5, v + n + 4); v += 8;
      if (i % 5 === 0) for (const s of [1, -1]) { const x = a.x + a.nx * (E - 2) * s, z = a.z + a.nz * (E - 2) * s, low = this.p.reduce((m, q, j) => { if (a.y - q.y < 6 || Math.min(Math.abs(i - j), N - Math.abs(i - j)) < 25) return m; const d = (q.x - x) ** 2 + (q.z - z) ** 2; return d < m.d ? { d, y: q.y } : m; }, { d: 1e9, y: 0 }); if (low.d < (EDGE + 3.5) ** 2) continue; const h = a.y - low.y + 3, m = box(3, h, 3, mat); m.position.set(x, a.y - 2 - h / 2, z); m.rotation.y = a.a; this.scene.add(m); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }

  hills(x, z) {
    const d = this.def; let h = (7 * (Math.sin(x * .013 + 1) + Math.cos(z * .017)) + 3.5 * Math.sin(x * .041 + z * .037) + 1.2 * Math.sin(x * .11 - z * .09)) * d.hills;
    if (d.mesas) { h = h + 3 + 14 * Math.sin(x * .021 - z * .012); h = h > 6 ? 6 + Math.floor((h - 6) / 9) * 13 + smooth(5, 9, (h - 6) % 9) * 13 : h - 6; }
    if (d.water) h = h * .8 - 5; return h;
  }
  groundAt(x, z) {
    // Lejos del tramo más cercano la altura mezcla todos los tramos, para que no salgan escalones entre dos a distinta altura.
    let bd = 1e12, bi = 0, W = 0, Y = 0; for (let i = 0; i < this.N; i += 2) { const q = this.p[i], d = (q.x - x) ** 2 + (q.z - z) ** 2, w = 1 / (d * d + 1); W += w; Y += w * q.y; if (d < bd) { bd = d; bi = i; } }
    const y = this.p[bi].y, d = Math.sqrt(bd);
    // Bajo un puente manda el tramo inferior.
    if (this.crosses) { let ld = (EDGE + 13) ** 2, li = -1; for (let i = 0; i < this.N; i += 2) { const q = this.p[i]; if (y - q.y < 6 || Math.min(Math.abs(i - bi), this.N - Math.abs(i - bi)) < 25) continue; const e = (q.x - x) ** 2 + (q.z - z) ** 2; if (e < ld) { ld = e; li = i; } } if (li >= 0) return { y: this.p[li].y - 2.6, d, i: li }; }
    return { y: lerp(lerp(y, Y / W, smooth(EDGE + 5, EDGE + 32, d)) - 2.6, 4 + this.hills(x, z), smooth(EDGE + 8, EDGE + (this.def.mesas ? 44 : 62), d)), d, i: bi };
  }

  buildTerrain() {
    const xs = this.p.map(q => q.x), zs = this.p.map(q => q.z), M = 280, n = 200, x0 = Math.min(...xs) - M, x1 = Math.max(...xs) + M, z0 = Math.min(...zs) - M, z1 = Math.max(...zs) + M;
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, n, n); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.groundAt(p.getX(i), p.getZ(i)).y); g.computeVertexNormals();
    const N = g.attributes.normal, mix = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i); mix[i * 3] = this.def.water ? smooth(1.5, -2, y) : 0; mix[i * 3 + 1] = smooth(.88, .7, N.getY(i)); mix[i * 3 + 2] = this.def.lava ? smooth(1, -3, y) * .6 : 0; }
    g.setAttribute('mixer', new THREE.BufferAttribute(mix, 3)); const m = new THREE.Mesh(g, this.soil(false)); m.receiveShadow = true; this.scene.add(m); this.bounds = [x0, x1, z0, z1];
  }

  // Las listas largas se reparten por zonas del circuito: así solo se dibujan las que caen a la vista.
  instances(id, list, shadow = true) {
    if (!list.length || !WOW.models[id]) return;
    if (list.length > 24) { const G = new Map(); for (const t of list) { const k = Math.floor(t.x / 170) + ',' + Math.floor(t.z / 170); G.has(k) ? G.get(k).push(t) : G.set(k, [t]); } for (const g of G.values()) for (let i = 0; i < g.length; i += 400) this.batch(id, g.slice(i, i + 400), shadow); } else this.batch(id, list, shadow);
  }
  batch(id, list, shadow) {
    const m = new THREE.InstancedMesh(WOW.geometry(id), WOW.materials(id), list.length), o = new THREE.Object3D();
    list.forEach((t, i) => { o.position.set(t.x, t.y, t.z); o.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0, 'YXZ'); o.scale.set(t.sx || t.s, t.sy || t.s, t.sz || t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); this.scene.add(m);
  }

  buildFeatures() {
    const tex = boostTexture(), pm = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }); this.animated.push(t => { tex.offset.y = -t * 1.3; });
    const quad = (i, lat, half, len, lift, rise) => {
      const pos = [], uv = [], idx = [], n = len * 2; for (let j = 0; j <= n; j++) for (const s of [1, -1]) { const c = this.point(i + j / 2, lat + s * half); pos.push(c.x, c.y + lift + rise * j / n, c.z); uv.push(s > 0 ? 0 : 1, j / n * 1.5); }
      for (let j = 0; j < n; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    for (const b of this.boosts) this.scene.add(new THREE.Mesh(quad(b.i, b.lat, 3, 3, .1, 0), pm));
    const side = new THREE.MeshLambertMaterial({ map: WOW.tile('k_' + this.zone), side: THREE.DoubleSide });
    for (const r of this.ramps) {
      this.scene.add(new THREE.Mesh(quad(r.i, r.lat, 5.6, 3, .12, 2.4), pm)); const pos = [], uv = [], tri = (...v) => v.forEach(([q, h, u]) => { pos.push(q.x, q.y + h, q.z); uv.push(u, h / 3); });
      const L0 = this.point(r.i, r.lat + 5.6), R0 = this.point(r.i, r.lat - 5.6), L1 = this.point(r.i + 3, r.lat + 5.6), R1 = this.point(r.i + 3, r.lat - 5.6);
      tri([L0, -.2, 0], [L1, -.2, 3], [L1, 2.45, 3]); tri([R0, -.2, 0], [R1, -.2, 3], [R1, 2.45, 3]); tri([L1, -.2, 0], [R1, -.2, 4], [R1, 2.45, 4]); tri([L1, -.2, 0], [R1, 2.45, 4], [L1, 2.45, 0]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); this.scene.add(new THREE.Mesh(g, side));
      this.instances('barrel', [L1, R1].map((q, i) => ({ x: q.x, y: q.y, z: q.z, s: 2.6, ry: i })));
    }
    // Cofres con objetos
    this.boxes = []; for (const i of this.itemRows) for (let k = 0; k < this.per; k++) { const c = this.point(i, this.slot(i, k)), m = new THREE.Group(), b = WOW.mesh('chest'); b.scale.setScalar(2.5); b.position.y = -1; m.add(b, halo('#ffd060', 5)); m.position.set(c.x, c.y + 1.9, c.z); this.scene.add(m); this.boxes.push({ m, x: c.x, z: c.z, i, off: 0 }); }
    this.animated.push(t => { for (const b of this.boxes) { b.m.visible = b.off <= 0 && (!this.eye || (b.x - this.eye.x) ** 2 + (b.z - this.eye.z) ** 2 < 90000); b.m.rotation.y = t * 1.6 + b.i; } });
    for (const h of this.hazards) { OBSTACLES[h.kind].make(this, h); h.tick?.(0); }
    this.animated.push(t => { for (const h of this.hazards) h.tick?.(t); });
  }

  spots(n, near, far, s0, s1, radius) {
    const [x0, x1, z0, z1] = this.bounds; return Array.from({ length: n }, () => { for (let k = 0; k < 40; k++) {
      const c = this.p[Math.floor(this.R() * this.N)], A = this.R() * 6.283, D = EDGE + this.R() * far, x = far < 160 ? c.x + Math.cos(A) * D : lerp(x0, x1, this.R()), z = far < 160 ? c.z + Math.sin(A) * D : lerp(z0, z1, this.R()), s = lerp(s0, s1, this.R()), g = this.groundAt(x, z);
      if (g.d < EDGE + near + s * radius || g.y < -1.5 || this.taken?.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + s * radius) ** 2)) continue; return { x, y: g.y - .25, z, s, ry: this.R() * 6.283 };
    } return null; }).filter(Boolean);
  }
  bySort(ids, list) { ids.forEach((id, i) => this.instances(id, list.filter((_, j) => j % ids.length === i), !/grass|flow|fern1|plant/.test(id))); }

  buildDecor() {
    const d = this.def; this.taken = [];
    // Puertas que cruzan la calzada [modelo, fracción, ancho, alto, fondo]: se aparta el sitio que ocupan a los lados.
    for (const [id, f, sx] of d.gates || []) { const q = this.at(f * this.N), w = WOW.info(id).box[1][0] * sx; for (let l = EDGE + 6; l < w; l += 14) for (const s of [1, -1]) this.taken.push({ x: q.x + q.nx * l * s, z: q.z + q.nz * l * s, r: 14 }); }
    // Edificios: si el sitio pisa otro tramo, prueba al otro lado y más lejos.
    for (const [id, f, s, dist, sc, ry = 0] of d.marks) { if (!WOW.models[id]) continue; const i = WOW.info(id), b = WOW.geometry(id); b.boundingSphere || b.computeBoundingSphere(); const q = this.at(f * this.N), r = dist * .8;
      for (const [sd, ex] of [[s, 0], [-s, 0], [s, 14], [-s, 14], [s, 30], [-s, 30]]) { const l = (EDGE + dist + ex) * sd * (this.mirror ? -1 : 1), x = q.x + q.nx * l, z = q.z + q.nz * l, g = this.groundAt(x, z); if (g.d < EDGE + dist - 3 || this.taken.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r) ** 2)) continue; this.taken.push({ x, z, r }); this.instances(id, [{ x, y: Math.max(g.y, -1) - .3, z, s: sc, ry: q.a + ry + (sd > 0 ? 0 : Math.PI) }]); break; } }
    // Calles: edificios pegados a ambos lados entre dos fracciones de vuelta [modelos, desde, hasta, separación, distancia, escala, giro, radio que ocupan].
    for (const [ids, f0, f1, step, dist, sc, ry = 0, r = dist * .72] of d.street || []) { let n = 0; const L = {}; for (let i = f0 * this.N; i < f1 * this.N; i += step) for (const s of [1, -1]) { const q = this.at(i + (s < 0 ? step / 2 : 0)), l = (EDGE + dist) * s, x = q.x + q.nx * l, z = q.z + q.nz * l, g = this.groundAt(x, z); if (g.d < EDGE + dist - 3 || this.taken.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r) ** 2)) continue; this.taken.push({ x, z, r }); const id = ids[n++ % ids.length]; (L[id] ||= []).push({ x, y: Math.min(...[[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].map(([a, b]) => this.groundAt(x + a, z + b).y)) + .6, z, s: sc, ry: q.a + ry + (s > 0 ? 0 : Math.PI) }); } for (const id in L) this.instances(id, L[id]); }
    for (const [id, f, dist, sc] of d.pairs) this.instances(id, [1, -1].map(s => { const q = this.at(f * this.N), l = (EDGE + dist + .8) * s; return { x: q.x + q.nx * l, y: q.y - .1, z: q.z + q.nz * l, s: sc, ry: q.a + Math.PI }; }).filter(() => sc));
    for (const [id, f, sx, sy, sz = 2.4] of [['flag', 0, 4.4 * (EDGE + .5) / 17.5, 2.6 * (this.wide > 1 ? 1.4 : 1)], ...d.gates || []]) { const q = this.at(f * this.N); this.instances(id, [{ x: q.x, y: q.y - .2, z: q.z, ry: q.a, sx, sy, sz }]); }
    // Costillares que se arquean sobre la pista.
    for (const [id, f, n] of d.ribs || []) this.instances(id, Array.from({ length: n * 2 }, (_, j) => { const s = j % 2 ? 1 : -1, q = this.at(f * this.N + (j >> 1) * 4), l = (EDGE + 11) * s; return { x: q.x + q.nx * l, y: q.y - 2, z: q.z + q.nz * l, s: 1.5, ry: Math.atan2(q.nx * s, q.nz * s) + Math.PI }; }));
    if (d.lamp) { const [id, s, step] = d.lamp, L = []; for (let i = step / 2; i < this.N - 4; i += step) { const o = (i / step | 0) % 2 ? 1 : -1, q = this.at(i), l = (EDGE + 1.3) * o; L.push({ x: q.x + q.nx * l, y: q.y, z: q.z + q.nz * l, s, ry: Math.atan2(-q.nz * -o, q.nx * -o) }); } this.instances(id, L); }
    this.finish(this.p[0], HALF * 2);
    for (const [ids, n, near, far, s0, s1, r] of d.scatter) this.bySort(ids, this.spots(n, near, far, s0, s1, r));
    if (d.grass) { const [ids, n, s] = d.grass; this.bySort(ids, Array.from({ length: n }, () => { const q = this.p[Math.floor(this.R() * this.N)], o = this.R() < .5 ? 1 : -1, l = o * (HALF + 2 + this.R() ** 1.4 * 34), x = q.x + q.nx * l, z = q.z + q.nz * l, a = Math.abs(l), g = this.nearest(x, z); return g.d < Math.min(a, HALF + 2) - .5 ? null : { x, z, y: a <= EDGE + 1 ? q.y - .05 : a < EDGE + 9 && g.d > a - 2 ? q.y - (a - EDGE - 1) * .3 - .1 : this.groundAt(x, z).y - .1, s: s * (.6 + this.R() * .7), ry: this.R() * 6.283 }; }).filter(Boolean)); }
  }

  // Línea de meta
  finish(q, w) {
    const tex = canvasTexture(512, 64, g => { for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#2a2526' : '#e4dac0'; g.fillRect(x * 32, y * 32, 32, 32); } }), h = new THREE.Group(), l = new THREE.Mesh(new THREE.PlaneGeometry(w, 3), new THREE.MeshLambertMaterial({ map: tex })); l.rotation.x = -Math.PI / 2; l.receiveShadow = true; h.add(l); h.position.set(q.x, q.y + .1, q.z); h.rotation.y = q.a; this.scene.add(h);
  }
  // Distancia al eje y altura a las que se pone el público.
  spot(i, o) { return { l: (EDGE + 2.6) * o, y: this.at(i).y - .4 }; }

  // Público en la salida: goblins y los campeones que hoy no corren.
  buildCrowd() {
    const ids = [...this.absent.map(id => [racer(id).actor || id, racer(id).size * 1.15]), ['gob1', 2.1], ['gob3', 2.1], ['gob4', 2.1], ['gob5', 2.1]];
    ids.forEach(([id, s], n) => { const a = WOW.actor(id), o = n % 2 ? 1 : -1, q = this.at(this.N - 3 + n * 1.6), { l, y } = this.spot(this.N - 3 + n * 1.6, o); a.root.scale.setScalar(s); a.root.position.set(q.x + q.nx * l, y, q.z + q.nz * l); a.root.rotation.y = Math.atan2(-q.nx * o, -q.nz * o); a.play(a.clips.cheer ? 'cheer' : 'stand'); a.mixer.setTime(n * .7); this.scene.add(a.root); this.actors.push(a); });
  }

  update(dt) { this.time += dt; for (const b of this.boxes) if (b.off > 0) b.off -= dt; for (const f of this.animated) f(this.time); const p = this.eye; for (const a of this.actors) if (!p || a.root.position.distanceToSquared(p) < 32000) a.update(dt); }
  follow(pos) { this.eye = pos; this.sky.position.copy(pos); this.sun.position.copy(pos).addScaledVector(this.sunDir, 200); this.sun.target.position.copy(pos); }
}
