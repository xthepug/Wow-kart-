//! Una ciudad entera del cliente: su edificio (WMO) grupo a grupo, los adornos que lleva dentro, el agua
//! y el terreno (ADT) que la rodea. Todo queda en los ejes del juego y con el origen del propio edificio.
//! ciudad | id | <raíz .wmo> | map=Azeroth | set=0 | margen=120 | corta=<x0,z0,x1,z1> | sin=<trozo de ruta>,... | ruta=<archivo>
//! ruta: una «x z» por línea con el recorrido del circuito. Solo se queda lo que se ve desde él: los interiores
//! a menos de `dentro` metros, el exterior a menos de `lejos`, los adornos según su tamaño y el terreno hasta `margen`.
use super::*;

type V3 = [f32; 3];
fn norm_quat(q: [f32; 4]) -> [f32; 4] { let l = q.iter().map(|v| v * v).sum::<f32>().sqrt().max(1e-6); q.map(|v| v / l) }

pub fn ciudad(pk: &mut Pack, c: &mut Chain, id: &str, path: &str, opt: &HashMap<String, String>) -> Result<()> {
    let num = |k: &str, d: f32| opt.get(k).and_then(|v| v.parse().ok()).unwrap_or(d); let map = opt.get("map").map_or("Azeroth", |s| s);
    let ban: Vec<String> = opt.get("sin").map(|s| s.split(',').map(|x| x.to_lowercase()).collect()).unwrap_or_default();
    let cut: Option<Vec<f32>> = opt.get("corta").map(|s| s.split(',').filter_map(|v| v.parse().ok()).collect());
    let inside = |p: V3, m: f32| cut.as_ref().map_or(true, |r| p[0] > r[0] - m && p[2] > r[1] - m && p[0] < r[2] + m && p[2] < r[3] + m);
    let ruta: Vec<[f32; 2]> = match opt.get("ruta") { Some(f) => fs::read_to_string(f)?.lines().filter_map(|l| { let mut n = l.split_whitespace().filter_map(|v| v.parse().ok()); Some([n.next()?, n.next()?]) }).collect(), None => vec![] };
    let gap = |a: V3, b: V3| if ruta.is_empty() { 0. } else { ruta.iter().map(|r| { let d = |v: f32, a: f32, b: f32| (a.min(b) - v).max(v - a.max(b)).max(0.); d(r[0], a[0], b[0]).hypot(d(r[1], a[2], b[2])) }).fold(f32::MAX, f32::min) };
    pk.slim = !ruta.is_empty();
    let rp = path.replace('/', "\\").to_lowercase(); let bytes = c.read_file(&rp)?; let root = parse_wmo_root(&bytes)?; let stem = rp.trim_end_matches(".wmo").to_string();
    let (mut groups, mut water) = (vec![], vec![]); let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]); let mut used = std::collections::BTreeSet::new();
    for g in 0..root.group_count() {
        let Ok(gb) = c.read_file(&format!("{stem}_{g:03}.wmo")) else { continue };
        let i = &root.group_infos()[g as usize]; let (a, b) = (ax(i.bbox_min), ax(i.bbox_max));
        if let Some(r) = &cut { if a[0] > r[2] || b[0] < r[0] || a[2] > r[3] || b[2] < r[1] { continue; } }
        if let Some(only) = opt.get("fuera") { if only.split(',').any(|x| x == g.to_string()) { continue; } }
        let away = gap(a, b); if away > num("lejos", 260.) { continue; }
        for d in wmo_group_doodad_refs(&gb) { used.insert(d as usize); }
        if let Some(w) = wmo_group_liquid_mesh(&gb) {
            let (cols, n) = (w.grid[0], w.positions.len()); let mut ix = vec![];
            for (k, wet) in w.wet.iter().enumerate() { if *wet { let k = k as u32; let v = k / (cols - 1) * cols + k % (cols - 1); ix.extend([v, v + 1, v + cols, v + 1, v + cols + 1, v + cols]); } }
            if !ix.is_empty() { water.push(json!({ "n": n, "ni": ix.len(), "pos": pk.f32s(w.positions.iter().flat_map(|p| ax(*p))), "idx": pk.u32s(ix), "g": g })); }
        }
        let subs: Vec<_> = wmo_group_submeshes(&gb, &root)?; if subs.is_empty() { continue; } let inner = subs.iter().all(|s| s.interior); if inner && away > num("dentro", 12.) { continue; }
        for q in 0..3 { lo[q] = lo[q].min(a[q].min(b[q])); hi[q] = hi[q].max(a[q].max(b[q])); }
        let name = format!("{id}_{g:03}"); write_model(pk, c, &name, subs.into_iter().map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(), Look { bytes: None, clips: vec![] })?;
        groups.push(json!([name, inner as u8]));
    }
    // Adornos: los del conjunto 0 y los del que se pida.
    let mut inst: std::collections::BTreeMap<String, Vec<f32>> = Default::default();
    let sets = root.doodad_sets(); let on = |i: usize| [0, num("set", 0.) as usize].iter().any(|s| sets.get(*s).is_some_and(|s| i >= s.start as usize && i < (s.start + s.count) as usize));
    for (i, d) in root.doodads().iter().enumerate() {
        if !on(i) || !used.contains(&i) || d.model.is_empty() { continue; } let p = ax(d.position); if !inside(p, 0.) || gap(p, p) > 130. { continue; } let q = norm_quat(d.orientation);
        inst.entry(m2_path(&d.model).to_lowercase()).or_default().extend([p[0], p[1], p[2], q[1], q[2], q[0], q[3], d.scale]);
    }
    // Sitio del edificio en el mundo: el terreno y sus árboles se pasan a los ejes del edificio.
    let tiles = MapTiles::load(c, map)?; let mut place = None;
    let hint: Vec<f32> = opt.get("mundo").map(|s| s.split(',').filter_map(|v| v.parse().ok()).collect()).unwrap_or(vec![0., 0.]);
    let near = tiles.existing_in_radius(hint[0], hint[1], 3); let mut meshes = vec![];
    for t in near { let m = load_tile_mesh(c, map, t.0, t.1)?; for w in &m.wmos { if w.model.replace('/', "\\").to_lowercase() == rp { place = Some((w.position, w.rotation[1])); } } meshes.push(m); }
    let (o, ry) = place.context("no encuentro el edificio en el mapa")?; let ang = (ry - 180f32).to_radians(); let (s, k) = ang.sin_cos();
    let local = |p: V3| -> V3 { let (x, y) = (p[0] - o[0], p[1] - o[1]); ax([x * k + y * s, -x * s + y * k, p[2] - o[2]]) };
    println!("  sitio {o:?} giro {ry}, caja {lo:?} {hi:?}");
    let mg = num("margen", 120.); let near = |p: V3| p[0] > lo[0] - mg && p[0] < hi[0] + mg && p[2] > lo[2] - mg && p[2] < hi[2] + mg && inside(p, mg);
    let mut seen = std::collections::HashSet::new(); let (mut pos, mut nrm, mut uv, mut idx) = (vec![], vec![], vec![], vec![]); let px = 32usize; let mut cells: Vec<Vec<u8>> = vec![]; let mut texs: HashMap<String, (u32, u32, Vec<u8>)> = HashMap::new();
    let mut world: Vec<Value> = vec![];
    for m in &meshes {
        for d in &m.doodads { let p = local(d.position); if !near(p) || !seen.insert(d.unique_id) { continue; } let a = (d.rotation[1] - 180.).to_radians() - ang; inst.entry(m2_path(&d.model).to_lowercase()).or_default().extend([p[0], p[1], p[2], 0., (a / 2.).sin(), 0., (a / 2.).cos(), d.scale]); }
        for w in &m.wmos { let p = local(w.position); let wp = w.model.replace('/', "\\").to_lowercase(); if wp == rp || !near(p) || !seen.insert(w.unique_id) { continue; } let a = (w.rotation[1] - 180.).to_radians() - ang; world.push(json!([wp, p[0], p[1], p[2], a])); }
        for ch in &m.chunks {
            let l: Vec<V3> = ch.positions.iter().map(|p| local(*p)).collect(); if !l.iter().any(|p| near(*p)) || ch.indices.is_empty() || l.iter().map(|p| gap(*p, *p)).fold(f32::MAX, f32::min) > num("campo", 1e9) { continue; }
            // Textura horneada del trozo: capas mezcladas con su mapa alfa.
            let mut out = vec![0u8; px * px * 3];
            for (li, t) in ch.layer_textures.iter().enumerate() {
                if !texs.contains_key(t) { let r = read_texture_rgba(c, t).map(|(w, h, p)| (w, h, p.to_vec())).unwrap_or((1, 1, vec![90, 80, 60, 255])); texs.insert(t.clone(), r); } let (w, h, p) = &texs[t];
                for y in 0..px { for x in 0..px {
                    let al = if li == 0 { 1. } else { ch.alpha_map.as_ref().map_or(0., |a| a[(y * 64 / px * 64 + x * 64 / px) * 4 + li - 1] as f32 / 255.) }; if al <= 0. { continue; }
                    // Media de un bloque de la textura, para que no parpadee.
                    let (mut sum, mut n) = ([0f32; 3], 0f32); let st = (*w as usize * 8 / px).max(1); let (u0, v0) = (x * st, y * st); for dy in 0..st.min(8) { for dx in 0..st.min(8) { let i = (((v0 + dy) % *h as usize) * *w as usize + (u0 + dx) % *w as usize) * 4; for q in 0..3 { sum[q] += p[i + q] as f32; } n += 1.; } }
                    for q in 0..3 { let i = (y * px + x) * 3 + q; out[i] = (out[i] as f32 * (1. - al) + sum[q] / n * al) as u8; }
                } }
            }
            let cell = cells.len(); cells.push(out); let base = pos.len() as u32; for (i, p) in l.iter().enumerate() { pos.push(*p); let n = ch.normals.get(i).copied().unwrap_or([0., 0., 1.]); nrm.push(ax([n[0] * k + n[1] * s, -n[0] * s + n[1] * k, n[2]])); uv.push((cell, ch.uvs[i])); }
            idx.extend(ch.indices.iter().map(|i| i + base));
        }
    }
    if !cells.is_empty() {
        let w = (cells.len() as f32).sqrt().ceil() as usize; let h = cells.len().div_ceil(w); let (iw, ih) = (w * px, h * px); let mut img = vec![255u8; iw * ih * 4];
        for (n, t) in cells.iter().enumerate() { for y in 0..px { for x in 0..px { let i = ((n / w * px + y) * iw + n % w * px + x) * 4; for q in 0..3 { img[i + q] = t[(y * px + x) * 3 + q]; } } } }
        let im = pk.png(iw as u32, ih as u32, &img, false)?; pk.img.insert(format!("{id}_suelo"), im);
        let f = |n: usize, u: [f32; 2]| { let e = 0.5 / px as f32; [((n % w) as f32 + u[0].clamp(e, 1. - e)) / w as f32, ((n / w) as f32 + u[1].clamp(e, 1. - e)) / h as f32] };
        let uvs: Vec<f32> = uv.iter().flat_map(|(n, u)| f(*n, *u)).collect(); println!("  terreno: {} trozos, {} vértices", cells.len(), pos.len());
        let v = json!({ "n": pos.len(), "ni": idx.len(), "pos": pk.f32s(pos.into_iter().flatten()), "nrm": pk.f32s(nrm.into_iter().flatten()), "uv": pk.f32s(uvs), "idx": pk.u32s(idx) }); pk.city.insert("land".into(), v);
    }
    let mut places = Map::new(); let mut n = 0;
    for (p, v) in inst { if ban.iter().any(|b| p.contains(b.as_str())) { continue; } let name = format!("{id}_d{n}"); n += 1;
        let Ok(subs) = load_m2_mesh(c, &p) else { eprintln!("  adorno {p}: no se lee"); continue };
        // Lo pequeño solo se ve de cerca.
        let r = subs.iter().flat_map(|s| s.positions.iter()).map(|q| (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]).sqrt()).fold(0f32, f32::max);
        let v: Vec<f32> = v.chunks(8).filter(|o| ruta.is_empty() || gap([o[0], o[1], o[2]], [o[0], o[1], o[2]]) < 14. + r * o[7] * 14.).flatten().copied().collect(); if v.is_empty() { continue; } let r = write_model(pk, c, &name, subs.into_iter().map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(), Look { bytes: None, clips: vec![] }); if r.is_err() || !pk.models.contains_key(&name) { continue; }
        places.insert(name, json!({ "p": p, "n": v.len() / 8, "at": pk.f32s(v) })); }
    let ws = world.iter().map(|w| w[0].as_str().unwrap().to_string()).collect::<std::collections::BTreeSet<_>>(); let mut wn = HashMap::new();
    for (i, p) in ws.into_iter().enumerate() { if ban.iter().any(|b| p.contains(b.as_str())) { continue; } let name = format!("{id}_w{i}"); let Ok(s) = load_wmo(c, &p) else { continue }; write_model(pk, c, &name, s.into_iter().filter(|s| !s.interior).map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(), Look { bytes: None, clips: vec![] })?; if pk.models.contains_key(&name) { wn.insert(p, name); } }
    let world: Vec<Value> = world.into_iter().filter_map(|w| wn.get(w[0].as_str().unwrap()).map(|n| json!([n, w[1], w[2], w[3], w[4], w[0]]))).collect();
    pk.city.insert("groups".into(), json!(groups)); pk.city.insert("water".into(), json!(water)); pk.city.insert("props".into(), places.into()); pk.city.insert("world".into(), json!(world)); Ok(())
}
