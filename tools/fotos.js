// Fotos en carrera para la consola: await fotos(['elwynn', 'agujas'], 3) deja en pantalla varias vistas de cada circuito y devuelve ms por fotograma y triángulos.
async function fotos(ids, n = 3, w = 480) {
  closeRace(); S.screen = 'prueba'; document.getElementById('fotos')?.remove(); const box = Object.assign(document.createElement('div'), { id: 'fotos' }), fx = Sound.fx, out = []; Sound.fx = () => {};
  box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-wrap:wrap;gap:2px;align-content:flex-start;overflow:auto'; document.body.append(box);
  for (const id of ids) {
    const def = findTrack(id); await loadTrack(def); const grid = [...rivals(7, ['thrall']).map(setup => ({ setup })), { setup: setupFor('thrall'), human: 'local' }].map((e, uid) => ({ ...e, uid })); await loadSetups(grid.map(e => e.setup));
    const r = new Race(renderer, { track: id, laps: 1, level: 'normal', grid }), gl = renderer.getContext(), px = new Uint8Array(4); r.auto = true; r.state = 'race'; let ms = 0, tri = 0;
    const me = r.karts.find(k => k.human === 'local') || r.karts.at(-1);
    for (let f = 0; f < n; f++) {
      const goal = r.track.N * (f + .35) / n; for (let i = 0; i < 9000 && !(me.prog % r.track.N > goal && me.prog % r.track.N < goal + 40); i++) r.step(1 / 60);
      for (let i = 0; i < 90; i++) { r.step(1 / 60); r.camera(1 / 60); } r.place?.(1); r.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t = performance.now(); for (let i = 0; i < 20; i++) r.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms = Math.max(ms, (performance.now() - t) / 20); tri = Math.max(tri, renderer.info.render.triangles);
      r.render(); const im = new Image(); im.src = renderer.domElement.toDataURL('image/jpeg', .85); im.width = w; im.title = id; box.append(im); await im.decode();
    }
    out.push({ id, ms: +ms.toFixed(1), tri: Math.round(tri / 1000) + 'k' }); r.dispose();
  }
  Sound.fx = fx; S.screen = 'title'; return out;
}
