// Adorno de carreras de todos los circuitos: guirnaldas de banderines, banderas a cuadros y pancartas (assets/publicidad.js). Solo se ve: no hay choques.
const PUB_READY = Promise.all(PUB.map(i => i.decode().catch(() => {})));
const pubSigns = () => {
  const checks = (g, y, w) => { for (let x = 0; x * 16 < w; x++) for (let j = 0; j < 2; j++) { g.fillStyle = (x + j) % 2 ? '#16121c' : '#f2ecdc'; g.fillRect(x * 16, y + j * 16, 16, 16); } };
  return [
    { w: 9.6, h: 3.6, tex: canvasTexture(1024, 384, (g, w, h) => { const s = g.createLinearGradient(0, 0, w, h); s.addColorStop(0, '#3a1078'); s.addColorStop(.5, '#8a2ec0'); s.addColorStop(1, '#2a1a90'); g.fillStyle = s; g.fillRect(0, 0, w, h); checks(g, 0, w); checks(g, h - 32, w); if (PUB[1].naturalWidth) g.drawImage(PUB[1], 0, 50, 2000, 560, 22, 55, 980, 274); }) },
    { w: 4.2, h: 5.6, tex: canvasTexture(384, 512, (g, w, h) => { g.fillStyle = '#f6f2ea'; g.fillRect(0, 0, w, h); if (PUB[0].naturalWidth) g.drawImage(PUB[0], 165, 365, 990, 1365, 23, 24, 338, 466); g.strokeStyle = '#4a1a90'; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14); }) },
  ];
};
function racingDecor(T) {
  const N = T.N, city = !!T.city, up = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z);
  // Triángulos de la ciudad cercanos a la calzada, repartidos en celdas: así comprobar suelo, techos y muros es inmediato.
  const C = 8, cells = new Map(), key = (a, b) => (a + 4096) * 8192 + b + 4096;
  if (city) {
    for (const q of T.p) { const a = Math.floor(q.x / C), b = Math.floor(q.z / C); for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (!cells.has(key(a + x, b + z))) cells.set(key(a + x, b + z), []); }
    const S = T.city.scale; for (const m of [...T.blocks.map(b => b.m), T.land]) { if (!m) continue; const P = m.geometry.attributes.position.array, I = m.geometry.index.array; for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a] * S.x, bx = P[b] * S.x, cx = P[c] * S.x, az = P[a + 2] * S.z, bz = P[b + 2] * S.z, cz = P[c + 2] * S.z, x1 = Math.floor(Math.max(ax, bx, cx) / C), z0 = Math.floor(Math.min(az, bz, cz) / C), z1 = Math.floor(Math.max(az, bz, cz) / C); let tri;
      for (let x = Math.floor(Math.min(ax, bx, cx) / C); x <= x1; x++) for (let z = z0; z <= z1; z++) cells.get(key(x, z))?.push(tri ||= [V(ax, P[a + 1] * S.y, az), V(bx, P[b + 1] * S.y, bz), V(cx, P[c + 1] * S.y, cz)]); } }
  }
  const ray = new THREE.Ray(), tmp = new THREE.Vector3(), hit = (from, to) => {
    const l = from.distanceTo(to), seen = new Set(); let best = l, point = null; ray.origin.copy(from); ray.direction.copy(to).sub(from).divideScalar(l);
    for (let d = 0, n = Math.ceil(l / 2); d <= n; d++) { const k = key(Math.floor((from.x + (to.x - from.x) * d / n) / C), Math.floor((from.z + (to.z - from.z) * d / n) / C)); if (seen.has(k)) continue; seen.add(k); for (const t of cells.get(k) || []) if (ray.intersectTriangle(t[0], t[1], t[2], false, tmp)) { const e = tmp.distanceTo(from); if (e < best) { best = e; point = tmp.clone(); } } }
    return point && { point };
  };
  // ¿Tapa algo (un poste o un adorno de la ciudad) la vista desde a hasta la pancarta b?
  const things = () => [...poles.map(p => p[0]), ...city ? T.props.filter(p => p.far > 100).flatMap(p => p.L) : []], hidden = (a, b, wide) => things().some(o => { const dx = b.x - a.x, dz = b.z - a.z, u = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(a.x + dx * u - o.x, a.z + dz * u - o.z) < 1 + wide * u; });
  // Un sitio junto a la calzada con suelo debajo y, en las ciudades, sin techo encima. Devuelve null si no vale.
  const site = (i, o, out, tall) => {
    i = ((Math.round(i) % N) + N) % N; const q = T.p[i]; if (T.over[i]) return null; const l = (city ? T.lim(i, o) + 1.6 : EDGE) + out, x = q.x + q.nx * l * o, z = q.z + q.nz * l * o;
    if (!city) { for (let j = 0; j < N; j += 2) if (Math.min(Math.abs(i - j), N - Math.abs(i - j)) > 14 && Math.hypot(T.p[j].x - x, T.p[j].z - z) < EDGE + 5) return null; return V(x, q.y - Math.max(0, out - 1) * .3, z); }
    const f = hit(V(x, q.y + 2.5, z), V(x, q.y - 2.5, z)); if (!f) return null; const p = f.point; return hit(V(x, p.y + .4, z), V(x, p.y + tall, z)) ? null : p;
  };
  const free = i => T.ramps.every(r => { const d = (i - r.i + N) % N; return d > 26 && d < N - 5; });
  // Reparte n adornos por la vuelta; cada uno busca el mejor sitio cerca del suyo.
  const spread = (n, shift, make) => { for (let k = 0; k < n; k++) { const c = Math.round((k + shift) / n * N); for (let j = 0; j < 30; j++) if (make((c + (j % 2 ? -1 : 1) * Math.ceil(j / 2) + N) % N, k)) break; } };
  const lap = N * T.ds, time = { value: 0 }, wave = m => { m.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += (normal * .32 + vec3(0., .07, 0.)) * sway * sin(uT * 4.5 - sway * 3.5 + position.x * .35 + position.z * .35);'); }; m.customProgramCacheKey = () => 'pancartas'; return m; };
  T.animated.push(t => { time.value = t; });
  const cloth = () => ({ pos: [], nrm: [], uv: [], col: [], sway: [], idx: [] }), vert = (c, p, n, s, col = [1, 1, 1], u = 0, v = 0) => { c.pos.push(p.x, p.y, p.z); c.nrm.push(n.x, n.y, n.z); c.uv.push(u, v); c.col.push(...col); c.sway.push(s); return c.sway.length - 1; };
  const sew = (c, mat) => { if (!c.idx.length) return; const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', c.pos, 3], ['normal', c.nrm, 3], ['uv', c.uv, 2], ['color', c.col, 3], ['sway', c.sway, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(c.idx); T.scene.add(new THREE.Mesh(g, wave(mat))); };
  const poles = [], pole = (p, h, r = 1) => poles.push([V(p.x, p.y + h / 2 - .4, p.z), 0, V(r, h + .8, r)]);
  const stamp = (geo, mat, list) => { if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach(([p, ry, s], i) => { o.position.copy(p); o.rotation.y = ry; o.scale.copy(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = true; m.computeBoundingSphere(); T.scene.add(m); };

  // Guirnaldas de lado a lado de la calzada.
  const pen = cloth(), COL = ['#e23c3c', '#f6f2ea', '#3a7ae0', '#ffc62e', '#2c2430', '#43b054', '#a050e0'].map(c => new THREE.Color(c).toArray());
  spread(clamp(Math.round(lap / 420), 2, 12), .3, i => {
    if (!free(i)) return false; const H = 9.5, a = site(i, 1, 1.6, H + 1), b = a && site(i, -1, 1.6, H + 1); if (!b) return false; const top = Math.max(a.y, b.y) + H, A = V(a.x, top, a.z), B = V(b.x, top, b.z); if (city && (hit(A, B) || hit(B, A))) return false;
    pole(a, top - a.y); pole(b, top - b.y); const L = A.distanceTo(B), n = Math.round(L / 1.25), at = u => A.clone().lerp(B, u).addScaledVector(up, -1.7 * 4 * u * (1 - u)), q = T.p[i], nr = V(q.tx, 0, q.tz);
    for (let k = 0; k < n; k++) { const p = at((k + .06) / n), r = at((k + .94) / n), c = COL[k % COL.length], m = p.clone().lerp(r, .5); m.y -= 1.35; const v = vert(pen, p, nr, 0, c); vert(pen, r, nr, 0, c); vert(pen, m, nr, 1, c); pen.idx.push(v, v + 1, v + 2);
      const e = at(k / n), f = at((k + 1) / n), w = vert(pen, e, nr, 0, [.12, .1, .1]); for (const [x, d] of [[f, 0], [f, .08], [e, .08]]) vert(pen, x.clone().addScaledVector(up, d), nr, 0, [.12, .1, .1]); pen.idx.push(w, w + 1, w + 2, w, w + 2, w + 3); } return true;
  });
  sew(pen, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));

  // Banderas a cuadros, a los dos lados.
  const flags = cloth(); spread(clamp(Math.round(lap / 210), 4, 24), .75, i => {
    let ok = false; for (const o of [1, -1]) { const p = site(i, o, 1.3, 6); if (!p) continue; ok = true; pole(p, 5.2, .7); const q = T.p[i], d = V(q.nx * o * .8 - q.tx * .6, 0, q.nz * o * .8 - q.tz * .6).normalize(), n = V(d.z, 0, -d.x), S = 8, v0 = flags.sway.length;
      for (let s = 0; s <= S; s++) for (const y of [5.1, 3.6]) vert(flags, p.clone().addScaledVector(d, s / S * 2.4).setY(p.y + y), n, s / S, undefined, s / S, y > 5 ? 1 : 0); for (let s = 0; s < S; s++) { const v = v0 + s * 2; flags.idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } } return ok;
  });
  sew(flags, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: canvasTexture(128, 80, g => { for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#1c181e' : '#f4efe4'; g.fillRect(x * 16, y * 16, 16, 16); } }) }));

  // Pancartas: alternan nombre y logo, y miran a quien llega.
  const signs = pubSigns(), lists = signs.map(() => []); spread(clamp(Math.round(lap / 460), 2, 11), .8, (i, k) => {
    const S = signs[k % 2]; for (const o of k % 4 < 2 ? [1, -1] : [-1, 1]) {
      const p = site(i, o, S.w / 2 - .6, S.h + 3.5), q = T.p[i]; if (!p || [T.at(i - 9), T.at(i - 14)].some(a => hidden(a, p, S.w / 2))) continue; const ry = Math.atan2(-q.tx * .85 - q.nx * o * .53, -q.tz * .85 - q.nz * o * .53), rx = Math.cos(ry), rz = -Math.sin(ry), y = p.y + 2.2 + S.h / 2, end = s => V(p.x + rx * S.w / 2 * s, y, p.z + rz * S.w / 2 * s);
      if (city && (hit(end(1), end(-1)) || hit(end(-1), end(1)) || [T.at(i - 10), T.at(i - 16)].some(a => [-.8, -.3, .3, .8].some(s => hit(V(a.x, a.y + 4, a.z), end(s)))))) continue;
      lists[k % 2].push([V(p.x, y, p.z), ry, V(1, 1, 1)]); for (const s of [1, -1]) { const e = end(s * .86); pole(V(e.x - Math.sin(ry) * .25, p.y - (city ? 0 : 1.4), e.z - Math.cos(ry) * .25), S.h + 2.3 + (city ? 0 : 1.4), 1.2); } return true;
    } return false;
  });
  const wood = new THREE.MeshLambertMaterial({ color: '#5a3c22' }); signs.forEach((S, k) => { if (!lists[k].length) return S.tex.dispose(); stamp(new THREE.BoxGeometry(S.w, S.h, .22), [wood, wood, wood, wood, new THREE.MeshLambertMaterial({ map: S.tex }), wood], lists[k]); });
  stamp(new THREE.CylinderGeometry(.14, .17, 1, 8), wood, poles);
  return { guirnaldas: pen.idx.length, banderas: flags.sway.length / 18, pancartas: lists.map(l => l.length), en: lists.flat().map(l => T.nearest(l[0].x, l[0].z).i) };
}
