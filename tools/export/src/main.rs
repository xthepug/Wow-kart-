//! Lee `manifest.txt` y escribe un `<salida>/<pack>.js` por paquete: JSON con el índice más un bloque
//! binario en base64, para que el juego funcione abriendo index.html sin servidor.
//! Uso: wow-kart-export <Data de WoW> <manifest.txt> <carpeta de salida> [paquete...]
//! Uso: wow-kart-export <Data de WoW> lista  (nombres de todos los archivos del cliente)
use anyhow::{Context, Result};
use benilla_formats::*;
use serde_json::{json, Map, Value};
use std::{collections::HashMap, fs, path::Path};
mod casc;
mod ciudad;
mod moderno;

#[derive(Default)]
struct Pack { bin: Vec<u8>, models: Map<String, Value>, tex: Vec<Value>, tex_ix: HashMap<String, i64>, img: Map<String, Value>, city: Map<String, Value>, snd: Map<String, Value>, slim: bool, jpeg: bool, cap: u32 }

impl Pack {
    fn put(&mut self, b: &[u8]) -> usize { while self.bin.len() % 4 != 0 { self.bin.push(0) } let o = self.bin.len(); self.bin.extend_from_slice(b); o }
    fn f32s(&mut self, v: impl IntoIterator<Item = f32>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(f32::to_le_bytes).collect(); self.put(&b) }
    fn u32s(&mut self, v: impl IntoIterator<Item = u32>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(u32::to_le_bytes).collect(); self.put(&b) }
    fn u16s(&mut self, v: impl IntoIterator<Item = u16>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(u16::to_le_bytes).collect(); self.put(&b) }
    fn png(&mut self, w: u32, h: u32, px: &[u8], alpha: bool) -> Result<Value> {
        let mut out = std::io::Cursor::new(Vec::new());
        let img = image::RgbaImage::from_raw(w, h, px.to_vec()).context("tamaño de imagen")?;
        let d = image::DynamicImage::ImageRgba8(img);
        // En las ciudades las texturas opacas van en JPEG: pesan la décima parte.
        if alpha { d.write_to(&mut out, image::ImageFormat::Png)? } else if self.slim || self.jpeg { d.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 86))? } else { image::DynamicImage::ImageRgb8(d.to_rgb8()).write_to(&mut out, image::ImageFormat::Png)? }
        let b = out.into_inner(); let o = self.put(&b); Ok(json!([o, b.len(), w, h]))
    }
    // Vector de -1 a 1 en tres bytes (más uno de relleno) y color de 0 a 1 en otros tantos.
    fn i8s(&mut self, v: Vec<[f32; 3]>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(|n| [n[0], n[1], n[2], 0.].map(|x| (x.clamp(-1., 1.) * 127.).round() as i8 as u8)).collect(); self.put(&b) }
    fn u8s(&mut self, v: Vec<[f32; 3]>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(|n| [n[0], n[1], n[2], 1.].map(|x| (x.clamp(0., 1.) * 255.).round() as u8)).collect(); self.put(&b) }
    fn texture(&mut self, c: &mut Chain, path: &str, alpha: bool, wrap: (bool, bool)) -> i64 {
        let key = format!("{}|{alpha}|{wrap:?}", path.to_lowercase()); if let Some(i) = self.tex_ix.get(&key) { return *i; }
        let r = match path.strip_prefix("fdid:") { Some(f) => modern_texture(f.parse().unwrap(), self.cap), None => read_texture_rgba(c, path) }.and_then(|(w, h, px)| self.png(w, h, &px, alpha));
        let i = match r { Ok(mut v) => { v.as_array_mut().unwrap().extend([json!(wrap.0), json!(wrap.1)]); self.tex.push(v); self.tex.len() as i64 - 1 } Err(e) => { eprintln!("  textura {path}: {e}"); -1 } };
        self.tex_ix.insert(key, i); i
    }
}

// WoW mira a +X con +Z arriba; el juego mira a +Z con +Y arriba.
fn ax(p: [f32; 3]) -> [f32; 3] { [p[1], p[2], p[0]] }

// alts: textura del mismo trozo en cada color alternativo (opción skins=).
struct Extra { sub: RenderSubmesh, tex: Option<String>, alts: Vec<Option<String>> }

// Cliente moderno: solo se abre si el manifiesto pide algo de él (carpeta en WOW_RETAIL).
struct Retail { c: casc::Casc, looks: moderno::Looks }
fn retail() -> &'static Retail {
    thread_local! { static R: &'static Retail = { let d = std::env::var("WOW_RETAIL").expect("indica en WOW_RETAIL la carpeta de World of Warcraft"); let c = casc::Casc::open(Path::new(&d)).expect("instalación moderna"); let looks = moderno::Looks::open(&c).expect("tablas modernas"); Box::leak(Box::new(Retail { c, looks })) }; }
    R.with(|r| *r)
}
// Textura del cliente moderno reducida a `cap` puntos de lado con los niveles que ya trae.
fn modern_texture(id: u32, cap: u32) -> Result<(u32, u32, Vec<u8>)> { let d = benilla_blp::decode(&retail().c.get(id)?).map_err(|e| anyhow::anyhow!("{e}"))?; let k = d.mips.iter().position(|m| m.width.max(m.height) <= cap).unwrap_or(d.mips.len() - 1); let m = d.mips.into_iter().nth(k).context("sin niveles")?; Ok((m.width, m.height, m.rgba)) }

struct Look { rig: Option<moderno::Rig>, names: Vec<(String, u16)> }
impl Look {
    fn old(bytes: Option<&[u8]>, clips: Vec<(String, u16)>) -> Result<Self> {
        let Some(b) = bytes else { return Ok(Look { rig: None, names: vec![] }) }; let mut r = moderno::Rig { bones: parse_m2_skeleton(b)?.bones.iter().map(|b| moderno::Bone { parent: b.parent, pivot: b.pivot, key: b.key_bone }).collect(), at: parse_m2_attachments(b)?, clips: vec![] }; let four = |v: [f32; 3]| [v[0], v[1], v[2], 0.]; let anims = parse_m2_animations(b);
        for (_, id) in &clips { let Some(a) = anims.iter().find(|a| a.anim_id == *id) else { continue }; let mut tracks = vec![]; for t in &a.bones { let n = t.bone as usize; if !t.translation.is_empty() { tracks.push((n, 0, t.translation.iter().map(|k| (k.0, four(k.1))).collect())) } if !t.rotation.is_empty() { tracks.push((n, 1, t.rotation.iter().map(|k| (k.0, k.1)).collect())) } if !t.scale.is_empty() { tracks.push((n, 2, t.scale.iter().map(|k| (k.0, four(k.1))).collect())) } } r.clips.push(moderno::Clip { id: *id, duration: a.duration, tracks }); }
        Ok(Look { rig: Some(r), names: clips })
    }
}

fn write_model(pk: &mut Pack, c: &mut Chain, id: &str, subs: Vec<Extra>, look: Look) -> Result<()> {
    let (mut pos, mut nrm, mut uv, mut col, mut ji, mut jw) = (vec![], vec![], vec![], vec![], vec![], vec![]);
    let mut by: Vec<(Value, Vec<u32>)> = vec![]; let mut skins: Vec<Map<String, Value>> = vec![]; let (mut flip, mut keep) = (0i64, 0i64);
    let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
    for Extra { sub: s, tex, alts } in subs {
        if s.env_map || s.no_depth_test || matches!(s.blend, ModelBlend::Mod2x) || s.billboard.is_some() { continue; }
        if let Some(a) = &s.alpha_anim { if a.sample(Some(0), 0.1, 0.1) < 0.02 { continue; } }
        let cut = !matches!(s.blend, ModelBlend::Opaque);
        let t = tex.or(s.texture.clone()).map_or(-1, |p| pk.texture(c, &p, cut, (s.wrap_x, s.wrap_y)));
        for (k, a) in alts.into_iter().enumerate() { if skins.len() <= k { skins.push(Map::new()); } if let Some(p) = a { let v = pk.texture(c, &p, cut, (s.wrap_x, s.wrap_y)); if v >= 0 { skins[k].insert(t.to_string(), json!(v)); } } }
        let b = if s.additive { "+" } else { match s.blend { ModelBlend::Opaque => "o", ModelBlend::AlphaTest => "a", ModelBlend::Blend => "b", _ => "m" } };
        let m = json!({ "t": t, "b": b, "d": s.two_sided, "e": s.emissive });
        let base = pos.len() as u32;
        for k in 0..s.positions.len() {
            let p = ax(s.positions[k]); for q in 0..3 { lo[q] = lo[q].min(p[q]); hi[q] = hi[q].max(p[q]); }
            pos.push(p); nrm.push(ax(s.normals.get(k).copied().unwrap_or([0., 0., 1.]))); uv.push(s.uvs[k]);
            let v = s.vertex_colors.get(k).copied().unwrap_or([1.; 4]); col.push([v[0], v[1], v[2]]);
            ji.push(s.joints.get(k).copied().unwrap_or([0; 4])); jw.push(s.weights.get(k).copied().unwrap_or([1., 0., 0., 0.]));
        }
        for t in s.indices.chunks_exact(3) {
            let [a, b, d] = [t[0], t[1], t[2]].map(|i| pos[(base + i) as usize]);
            let (u, v) = ([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]);
            let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; let g = nrm[(base + t[0]) as usize];
            if n[0] * g[0] + n[1] * g[1] + n[2] * g[2] < 0. { flip += 1 } else { keep += 1 }
        }
        let ix = s.indices.iter().map(|i| i + base);
        match by.iter_mut().find(|x| x.0 == m) { Some(x) => x.1.extend(ix), None => by.push((m, ix.collect())) }
    }
    if pos.is_empty() { eprintln!("  {id}: sin geometría"); return Ok(()); }
    let (mut idx, mut groups, mut mats) = (vec![], vec![], vec![]);
    for (m, ix) in by { groups.push(json!([idx.len(), ix.len(), mats.len()])); mats.push(m); for t in ix.chunks_exact(3) { if flip > keep { idx.extend([t[0], t[2], t[1]]) } else { idx.extend_from_slice(t) } } }
    let n = pos.len(); let tinted = col.iter().any(|c| c.iter().any(|v| *v < 0.995));
    let mut o = json!({ "n": n, "ni": idx.len(), "groups": groups, "mats": mats, "box": [lo, hi],
        "pos": pk.f32s(pos.into_iter().flatten()), "nrm": if pk.slim { pk.i8s(nrm) } else { pk.f32s(nrm.into_iter().flatten()) }, "uv": pk.f32s(uv.into_iter().flatten()), "idx": if pk.slim && n < 65536 { pk.u16s(idx.into_iter().map(|i| i as u16)) } else { pk.u32s(idx) } });
    if pk.slim { o["slim"] = json!(1); }
    if !skins.is_empty() { o["skins"] = json!(skins); }
    if tinted { o["col"] = json!(if pk.slim { pk.u8s(col) } else { pk.f32s(col.into_iter().flatten()) }); }
    if let Some(rig) = &look.rig {
        o["ji"] = json!(pk.u16s(ji.into_iter().flatten())); o["jw"] = json!(pk.f32s(jw.into_iter().flatten()));
        o["bones"] = rig.bones.iter().map(|b| { let p = ax(b.pivot); json!([b.parent, p[0], p[1], p[2], b.key]) }).collect();
        o["at"] = rig.at.iter().map(|a| { let p = ax(a.position); (a.id.to_string(), json!([a.bone, p[0], p[1], p[2]])) }).collect::<Map<_, _>>().into();
        let mut clips = Map::new();
        for (name, aid) in &look.names {
            let Some(a) = rig.clips.iter().find(|a| a.id == *aid) else { continue }; let mut tr = vec![];
            for (b, k, keys) in &a.tracks { let t = pk.f32s(keys.iter().map(|k| k.0)); let v = if *k == 1 { pk.f32s(keys.iter().flat_map(|k| { let q = k.1; [q[1], q[2], q[0], q[3]] })) } else { pk.f32s(keys.iter().flat_map(|k| ax([k.1[0], k.1[1], k.1[2]]))) }; tr.push(json!([b, k, keys.len(), t, v])); }
            clips.insert(name.clone(), json!({ "d": a.duration, "tr": tr }));
        }
        o["clips"] = clips.into();
    }
    println!("  {id}: {n} vértices, caja {lo:.1?} {hi:.1?}{}", if look.rig.is_some() { format!(", clips {:?}", o["clips"].as_object().unwrap().keys().collect::<Vec<_>>()) } else { String::new() });
    pk.models.insert(id.into(), o); Ok(())
}

fn m2_path(p: &str) -> String { let l = p.replace('/', "\\"); let s = l.to_lowercase(); if s.ends_with(".mdx") || s.ends_with(".mdl") { format!("{}.m2", &l[..l.len() - 4]) } else { l } }
fn stem(p: &str) -> String { let l = p.to_lowercase(); for e in [".m2", ".mdx", ".mdl"] { if let Some(s) = l.strip_suffix(e) { return s.into(); } } l }

struct Db { creatures: CreatureCatalog, items: ItemDisplayCatalog, sections: CharSections, geosets: CharacterGeosets }

const RACE: [&str; 10] = ["", "Hu", "Or", "Dw", "Ni", "Sc", "Ta", "Gn", "Tr", "Go"];

// Suelda un objeto rígido (casco, hombrera, arma) al hueso del punto de anclaje.
fn weld(c: &mut Chain, out: &mut Vec<Extra>, at: &[M2Attachment], slot: u16, model: &str, tex: Option<String>, scale: f32) {
    let Some(a) = at.iter().find(|a| a.id == slot) else { return };
    match load_m2_mesh(c, model) {
        Ok(subs) => for mut s in subs {
            for p in &mut s.positions { for q in 0..3 { p[q] = p[q] * scale + a.position[q]; } }
            s.joints = vec![[a.bone, 0, 0, 0]; s.positions.len()]; s.weights = vec![[1., 0., 0., 0.]; s.positions.len()];
            let t = if s.texture.is_none() { tex.clone() } else { None }; out.push(Extra { sub: s, tex: t, alts: vec![] });
        },
        Err(e) => eprintln!("  objeto {model}: {e}"),
    }
}

fn display(pk: &mut Pack, c: &mut Chain, db: &Db, id: &str, disp: u32, opt: &HashMap<String, String>, clips: Vec<(String, u16)>) -> Result<()> {
    let m = db.creatures.model(disp).with_context(|| format!("display {disp}"))?;
    let path = m2_path(opt.get("model").unwrap_or(&m.model_path)); let bytes = c.read_file(&path)?; let at = parse_m2_attachments(&bytes)?; let mut out = vec![];
    if let Some(a) = &m.npc_appearance {
        let eq: Vec<_> = a.equipment.iter().map(|i| db.items.get(*i)).collect();
        let mut slots = [None; 8]; for k in 0..8 { slots[k] = eq[k + 2].map(|d| d.geoset_groups); }
        let body = [eq[2], eq[3], eq[4], eq[5], eq[6], eq[7], eq[8], eq[9]];
        let vis = db.geosets.visible_geosets(a.race, a.sex, a.hair_style, a.facial_hair, &EquipGeosets { bodyslots: slots, helm_vis: eq[0].and_then(|h| h.worn_helm_vis()), forearm_dressed: forearm_dressed(&body), ..Default::default() });
        let bake = a.bake_name.as_ref().map(|b| format!("Textures\\BakedNpcTextures\\{b}"));
        let hair = db.sections.hair_mesh_texture(a.race, a.sex, a.hair_style, a.hair_color).map(str::to_string);
        let fur = db.sections.skin_extra_texture(a.race, a.sex, a.skin).map(str::to_string);
        for s in load_m2_mesh(c, &path)? {
            if !vis.contains(&s.geoset_id) { continue; }
            let tex = match s.char_slot { Some(CharSkinSlot::Body) => bake.clone(), Some(CharSkinSlot::Hair) => hair.clone(), Some(CharSkinSlot::SkinExtra) => fur.clone(), Some(CharSkinSlot::Object) => continue, None => None };
            out.push(Extra { sub: s, tex, alts: vec![] });
        }
        if let Some(h) = eq[0] { if let Some(mm) = &h.model[0] { let t = h.model_texture[0].as_ref().map(|t| format!("Item\\ObjectComponents\\Head\\{t}.blp")); weld(c, &mut out, &at, 11, &format!("Item\\ObjectComponents\\Head\\{}_{}{}.m2", stem(mm), RACE[a.race as usize], if a.sex == 0 { "M" } else { "F" }), t, 1.); } }
        if let Some(h) = eq[1] { for (k, slot) in [(0, 6), (1, 5)] { if let Some(mm) = &h.model[k] { let t = h.model_texture[k].as_ref().map(|t| format!("Item\\ObjectComponents\\Shoulder\\{t}.blp")); weld(c, &mut out, &at, slot, &format!("Item\\ObjectComponents\\Shoulder\\{}.m2", stem(mm)), t, 1.); } } }
    } else { 
        // skins=<display>,<display>... añade colores que comparten geometría.
        for s in load_m2_mesh_skinned(c, &path, &m.textures)? { out.push(Extra { sub: s, tex: None, alts: vec![] }); }
        if let Some(l) = opt.get("skins") { for d in l.split(',') { let v = db.creatures.model(d.parse()?).with_context(|| format!("display {d}"))?; for (e, s) in out.iter_mut().zip(load_m2_mesh_skinned(c, &path, &v.textures)?) { e.alts.push(s.texture); } } }
     }
    // item=<anclaje>:<modelo>:<textura>
    for (k, v) in opt { if k.starts_with("item") { let p: Vec<_> = v.split(':').collect(); let dir = "Item\\ObjectComponents\\Weapon\\"; weld(c, &mut out, &at, p[0].parse()?, &format!("{dir}{}.m2", p[1]), p.get(2).map(|t| format!("{dir}{t}.blp")), 1.); } }
    write_model(pk, c, id, out, Look::old(Some(&bytes), clips)?)
}

// Ajustes de un modelo del cliente moderno para ocupar el sitio de otro: k=<escala>, centro=1 (planta centrada en el origen; suelo=<altura> dice cuál es el suelo),
// valla=1 (tramo tumbado a lo largo del eje x, empezando en el origen).
fn adjust(v: &mut Vec<Extra>, opt: &HashMap<String, String>) {
    let k: f32 = opt.get("k").and_then(|x| x.parse().ok()).unwrap_or(1.); let (fence, mid) = (opt.contains_key("valla"), opt.contains_key("centro")); if k == 1. && !fence && !mid { return; }
    let span = |v: &Vec<Extra>, q: usize| v.iter().flat_map(|e| &e.sub.positions).fold((f32::MAX, f32::MIN), |a, p| (a.0.min(p[q]), a.1.max(p[q])));
    if fence { let (a, b) = (span(v, 0), span(v, 1)); if a.1 - a.0 > b.1 - b.0 { for e in v.iter_mut() { for p in e.sub.positions.iter_mut().chain(e.sub.normals.iter_mut()) { *p = [-p[1], p[0], p[2]]; } } } }
    let (a, b, c) = (span(v, 0), span(v, 1), span(v, 2)); let off = if fence { [(a.0 + a.1) / 2., b.0, c.0] } else if mid { [(a.0 + a.1) / 2., (b.0 + b.1) / 2., opt.get("suelo").and_then(|x| x.parse().ok()).unwrap_or(0.)] } else { [0.; 3] };
    for e in v { for p in &mut e.sub.positions { for q in 0..3 { p[q] = (p[q] - off[q]) * k; } } }
}

// mod | <id> | <apariencia> : igual que display, pero con el cliente moderno. Opciones: file=<m2> (sin apariencia), tex=<a,b,c>,
// skins=<apariencia o a+b+c>,... item<n>=<anclaje>:<m2>:<textura>:<escala>, geo=<grupo+variante>,... sin=<geoset>,... cap=<lado de textura>.
fn modern(pk: &mut Pack, c: &mut Chain, id: &str, disp: u32, opt: &HashMap<String, String>) -> Result<()> {
    let r = retail(); let nums = |s: &str, q: char| s.split(q).filter_map(|x| x.parse::<u32>().ok()).collect::<Vec<_>>(); pk.jpeg = true; pk.cap = opt.get("cap").and_then(|x| x.parse().ok()).unwrap_or(512);
    let file = opt.get("file").and_then(|x| x.parse().ok()).unwrap_or_else(|| r.looks.model(disp)); let alt: Vec<(String, Vec<u16>)> = opt.get("clips").map(|s| s.split(',').filter_map(|x| x.split_once(':')).map(|(n, i)| (n.to_string(), i.split('/').filter_map(|v| v.parse().ok()).collect())).collect()).unwrap_or_default(); let want: Vec<u16> = alt.iter().flat_map(|a| a.1.clone()).collect(); let mut m = moderno::load(&r.c, file, &want).with_context(|| format!("modelo {file}"))?;
    let names: Vec<_> = alt.into_iter().filter_map(|(n, ids)| ids.into_iter().find(|i| m.rig.clips.iter().any(|c| c.id == *i)).map(|i| (n, i))).collect();
    let base = opt.get("tex").map(|s| nums(s, ',')).unwrap_or_else(|| r.looks.skins(disp).to_vec()); let fit = r.looks.outfit(disp); let ver = std::env::var("VER").is_ok(); let mut out = vec![];
    let alts: Vec<Vec<u32>> = opt.get("skins").map(|s| s.split(',').map(|x| if x.contains('+') { nums(x, '+') } else { r.looks.skins(x.parse().unwrap_or(0)).to_vec() }).collect()).unwrap_or_default();
    let mut geo = fit.as_ref().map(|f| f.geosets.clone()); if let Some(g) = &mut geo { for x in opt.get("geo").map(|s| nums(s, ',')).unwrap_or_default() { g.retain(|k| *k as u32 / 100 != x / 100 || *k == 0); g.insert(x as u16); } } let hide = opt.get("sin").map(|s| nums(s, ',')).unwrap_or_default();
    if ver { let mut k: Vec<_> = m.parts.iter().map(|p| (p.sub.geoset_id, p.kind, p.tex, p.sub.indices.len() / 3)).collect(); k.sort(); k.dedup(); eprintln!("  trozos {k:?}\n  visibles {geo:?}"); }
    if let Some(t) = opt.get("texs") { for x in t.split(',') { let v = nums(x, '='); let v = if v.len() == 2 { v } else { nums(x, ':') }; if v.len() == 2 { for p in &mut m.parts { if p.kind == v[0] { p.tex = v[1]; } } } } }
    for p in m.parts { let g = p.sub.geoset_id; if hide.contains(&(g as u32)) { continue; } if let Some(v) = &geo { if !v.contains(&g) { continue; } }
        let slot = |s: &[u32]| (11..=13).contains(&p.kind).then(|| s.get(p.kind as usize - 11).copied().unwrap_or(0)).unwrap_or(0);
        let t = if p.tex != 0 { p.tex } else { match (&fit, p.kind) { (Some(f), 1) => f.body, (Some(f), 2) => f.cape, (Some(f), k) => f.hair.get(&k).copied().unwrap_or(0), _ => slot(&base) } };
        if t == 0 { if ver { eprintln!("  sin textura: geoset {g} tipo {}", p.kind); } continue; } let name = |t: u32| (t != 0).then(|| format!("fdid:{t}"));
        out.push(Extra { sub: p.sub, tex: name(t), alts: alts.iter().map(|a| if p.tex == 0 { name(slot(a)) } else { None }).collect() }); }
    let mut gear: Vec<(u16, u32, u32, f32)> = fit.map(|f| f.gear.into_iter().map(|g| (g.0, g.1, g.2, 1.)).collect()).unwrap_or_default(); if opt.contains_key("sincasco") { gear.retain(|g| g.0 != 11); }
    for (k, v) in opt { if k.starts_with("item") { let p: Vec<_> = v.split(':').collect(); gear.push((p[0].parse()?, p[1].parse()?, p.get(2).and_then(|x| x.parse().ok()).unwrap_or(0), p.get(3).and_then(|x| x.parse().ok()).unwrap_or(1.))); } }
    for (slot, file, tex, scale) in gear { let Some(a) = m.rig.at.iter().find(|a| a.id == slot) else { continue }; let g = match moderno::load(&r.c, file, &[]) { Ok(g) => g, Err(e) => { eprintln!("  objeto {file}: {e:#}"); continue } };
        for p in g.parts { let mut s = p.sub; for v in &mut s.positions { for q in 0..3 { v[q] = v[q] * scale + a.position[q]; } } s.joints = vec![[a.bone, 0, 0, 0]; s.positions.len()]; s.weights = vec![[1., 0., 0., 0.]; s.positions.len()]; let t = if p.tex != 0 { p.tex } else { tex }; if t != 0 { out.push(Extra { sub: s, tex: Some(format!("fdid:{t}")), alts: vec![] }); } } }
    let stat = names.is_empty(); if stat { adjust(&mut out, opt); } write_model(pk, c, id, out, Look { rig: (!stat).then_some(m.rig), names })
}

fn b64(b: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; let mut s = String::with_capacity(b.len() * 4 / 3 + 4);
    for c in b.chunks(3) { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32; for k in 0..4 { s.push(if k <= c.len() { T[(n >> (18 - 6 * k) & 63) as usize] as char } else { '=' }) } } s
}

fn line(pk: &mut Pack, c: &mut Chain, db: &Db, out: &Path, l: &str) -> Result<()> {
    let f: Vec<&str> = l.split('|').map(str::trim).collect();
    let opt: HashMap<String, String> = f.iter().skip(3).filter_map(|x| x.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect();
    let clips = opt.get("clips").map(|s| s.split(',').filter_map(|x| x.split_once(':')).map(|(n, i)| (n.to_string(), i.split('/').next().unwrap().parse().unwrap())).collect::<Vec<_>>()).unwrap_or_default();
    match f[0] {
        "mod" => modern(pk, c, f[1], f[2].parse()?, &opt)?,
        // modwmo | <id> | <archivo> : exterior de un edificio del cliente moderno. Opciones: lod=<nivel>, cap=<lado de textura>, dentro=1, adornos=<tamaño mínimo>.
        "modwmo" => { let r = retail(); pk.jpeg = true; pk.cap = opt.get("cap").and_then(|x| x.parse().ok()).unwrap_or(256); let (parts, props) = moderno::building(&r.c, f[2].parse()?, opt.get("lod").and_then(|x| x.parse().ok()).unwrap_or(0), opt.contains_key("dentro"), &opt.get("trozos").map(|x| x.split(',').filter_map(|n| n.trim().parse().ok()).collect::<Vec<_>>()).unwrap_or_default()).with_context(|| format!("edificio {}", f[2]))?;
            let mut v: Vec<_> = parts.into_iter().filter(|p| p.tex != 0).map(|p| Extra { sub: p.sub, tex: Some(format!("fdid:{}", p.tex)), alts: vec![] }).collect();
            if let Some(min) = opt.get("adornos").and_then(|x| x.parse::<f32>().ok()) { let mut seen: HashMap<u32, Option<(moderno::Model, f32)>> = HashMap::new(); for (file, at, q, k) in props { let Some((m, size)) = seen.entry(file).or_insert_with(|| moderno::load(&r.c, file, &[]).ok().map(|m| { let s = m.parts.iter().flat_map(|p| &p.sub.positions).flat_map(|p| p.iter()).fold(0f32, |a, x| a.max(x.abs())); (m, s) })) else { continue }; if *size * k < min { continue; }
                let turn = |v: [f32; 3]| { let u = [q[0], q[1], q[2]]; let x = |a: [f32; 3], b: [f32; 3]| [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; let t = x(u, v).map(|n| n * 2.); let w = x(u, t); [0, 1, 2].map(|i| v[i] + q[3] * t[i] + w[i]) };
                for p in &m.parts { if p.tex == 0 { continue; } let mut s = p.sub.clone(); for a in &mut s.positions { let b = turn(*a); for i in 0..3 { a[i] = b[i] * k + at[i]; } } for n in &mut s.normals { *n = turn(*n); } s.joints.clear(); s.weights.clear(); v.push(Extra { sub: s, tex: Some(format!("fdid:{}", p.tex)), alts: vec![] }); } } }
            adjust(&mut v, &opt); write_model(pk, c, f[1], v, Look { rig: None, names: vec![] })? }
        // modtex | <id> | <archivo> : textura del cliente moderno para el suelo. Opción cap=<lado>.
        "modtex" => { pk.jpeg = true; let (w, h, px) = modern_texture(f[2].parse()?, opt.get("cap").and_then(|x| x.parse().ok()).unwrap_or(512))?; let v = pk.png(w, h, &px, false)?; pk.img.insert(f[1].into(), v); }
        "display" => display(pk, c, db, f[1], f[2].parse()?, &opt, clips)?,
        "m2" => { let p = m2_path(f[2]); let skins: Vec<Option<String>> = opt.get("skin").map(|s| s.split(',').map(|x| Some(x.to_string())).collect()).unwrap_or_default(); let subs = load_m2_mesh_skinned(c, &p, &skins)?; let bytes = c.read_file(&p)?;
            let mut v: Vec<_> = subs.into_iter().map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(); if let Some(t) = opt.get("tex") { for e in &mut v { if e.sub.texture.is_none() { e.tex = Some(t.clone()); } } }
            write_model(pk, c, f[1], v, Look::old((!clips.is_empty()).then_some(&bytes[..]), clips)?)? }
        "wmo" => { let s = load_wmo(c, f[2])?; write_model(pk, c, f[1], s.into_iter().filter(|s| !s.interior).map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(), Look { rig: None, names: vec![] })? }
        "tex" | "icon" => { let (w, h, px) = read_texture_rgba(c, f[2])?; let v = pk.png(w, h, &px, f[0] == "tex" && opt.contains_key("alpha"))?; pk.img.insert(f[1].into(), v); }
        // Bucles de sonido dentro del paquete: [inicio, bytes] de cada .wav.
        "bucle" => { let b = c.read_file(f[2])?; let o = pk.put(&b); pk.snd.insert(f[1].into(), json!([o, b.len()])); }
        "copy" => { let b = c.read_file(f[2])?; let p = out.join(f[1]); fs::create_dir_all(p.parent().unwrap())?; fs::write(p, b)?; }
        "ciudad" => { let opt = f.iter().skip(3).filter_map(|x| x.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect(); ciudad::ciudad(pk, c, f[1], f[2], &opt)? }
        k => anyhow::bail!("orden desconocida {k}"),
    } Ok(())
}

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().collect();
    // Consulta de tablas modernas: wow-kart-export <carpeta de WoW> db2 <archivo> [fila...]
    // Modelos que llevan puesta una textura: wow-kart-export <Data> textura <archivo> <desde> <hasta>
    if a.get(2).is_some_and(|x| x == "textura") { let r = retail(); let (t, x, y): (u32, u32, u32) = (a[3].parse()?, a[4].parse()?, a[5].parse()?); for f in r.looks.files() { if f < x || f >= y { continue; } if moderno::textures(&r.c, f).contains(&t) { let (n, v, s) = moderno::peek(&r.c, f)?; println!("{f} {n} {v} {:?} {s:?}", r.looks.using(f).iter().map(|d| d.0).collect::<Vec<_>>()); } } return Ok(()); }
    // Modelos con animación de montura: wow-kart-export <Data> monturas <desde> <hasta>
    if a.get(2).is_some_and(|x| x == "monturas") { let r = retail(); let (x, y): (u32, u32) = (a[3].parse()?, a[4].parse()?); for f in r.looks.files() { if f < x || f >= y { continue; } if let Ok((n, v, s)) = moderno::peek(&r.c, f) { let ok = if std::env::var("HEROES").is_ok() { v > 9000 && s.contains(&91) && s.contains(&68) } else { s.contains(&94) && s.contains(&5) && v > 2500 && v < 45000 }; if ok { println!("{f}\t{n}\t{v}\t{}", r.looks.using(f).iter().map(|(d, _)| d.to_string()).collect::<Vec<_>>().join(",")); } } } return Ok(()); }
    // Apariencias que usan cada modelo: wow-kart-export <Data> usa <m2>... (con WOW_RETAIL)
    if a.get(2).is_some_and(|x| x == "trajes") { for (d, x, e) in retail().looks.dressed(a[3].parse()?, a[4].parse()?) { println!("{d}\t{x}\t{e:?}"); } return Ok(()); }
    if a.get(2).is_some_and(|x| x == "usa") { for f in &a[3..] { println!("{f}: {}", retail().looks.using(f.parse()?).iter().map(|(d, t)| format!("{d}={}", t.iter().filter(|x| **x != 0).map(|x| x.to_string()).collect::<Vec<_>>().join("+"))).collect::<Vec<_>>().join(" ")); } return Ok(()); }
    if a.get(2).is_some_and(|x| x == "viejos") { let mut c = open_chain(Path::new(&a[1]))?; let mut b = String::new(); for l in fs::read_to_string(&a[3])?.lines() { if let Some(x) = l.strip_prefix("# ") { b = x.into(); } let f: Vec<_> = l.split('|').map(str::trim).collect(); if f[0] == "m2" { let p = m2_path(f[2]); if let Ok(d) = c.read_file(&p) { println!("{b}\t{}\t{}\t{}", f[1], stem(p.rsplit('\\').next().unwrap()), casc::u32l(&d, 0x44)); } } } return Ok(()); }
    // Edificios modernos instalados: wow-kart-export <WoW> edificios
    if a.get(2).is_some_and(|x| x == "edificios") { let c = casc::Casc::open(Path::new(&a[1]))?; for (i, g, b) in c.buildings() { println!("{i}\t{g}\t{:.0}\t{:.0}\t{:.0}", b[3] - b[0], b[4] - b[1], b[5] - b[2]); } return Ok(()); }
    // Trozos de un edificio, para elegirlos con trozos= en una línea modwmo: wow-kart-export <WoW> trozos <wmo>
    if a.get(2).is_some_and(|x| x == "trozos") { let c = casc::Casc::open(Path::new(&a[1]))?; for (i, n, b, f) in moderno::building_groups(&c, a[3].parse()?)? { println!("{i}\t{n}\t{:.0} {:.0} {:.0}\t{:.0}x{:.0}x{:.0}\t{f:x}", (b[0] + b[3]) / 2., (b[1] + b[4]) / 2., b[2], b[3] - b[0], b[4] - b[1], b[5] - b[2]); } return Ok(()); }
    // Texturas de suelo que usa un mapa moderno, de más a menos usada: wow-kart-export <WoW> suelos <wdt> [cada cuántos trozos]
    if a.get(2).is_some_and(|x| x == "suelos") { let c = casc::Casc::open(Path::new(&a[1]))?; let step: usize = a.get(4).and_then(|x| x.parse().ok()).unwrap_or(3); for (t, n) in moderno::grounds(&c, a[3].parse()?, step)? { println!("{t}\t{n}"); } return Ok(()); }
    // Nombres de sus grupos y adornos: wow-kart-export <WoW> edificio <archivo con números>
    if a.get(2).is_some_and(|x| x == "edificio") { let c = casc::Casc::open(Path::new(&a[1]))?; for i in fs::read_to_string(&a[3])?.lines().filter_map(|l| l.split_whitespace().next()?.parse().ok()) { if let Ok((n, d)) = moderno::building_info(&c, i) { println!("{i}\t{}\t{}", n.into_iter().take(12).collect::<Vec<_>>().join(";"), d.into_iter().take(14).map(|x| x.to_string()).collect::<Vec<_>>().join(",")); } } return Ok(()); }
    if a.get(2).is_some_and(|x| x == "tablas") { let c = casc::Casc::open(Path::new(&a[1]))?; for (i, h) in c.tables(a[3].parse()?, a[4].parse()?) { println!("{i} {h:08x}"); } return Ok(()); }
    if a.get(2).is_some_and(|x| x == "busca") { let c = casc::Casc::open(Path::new(&a[1]))?; let (r, v): (u32, u32) = (a[3].parse()?, a[4].parse()?); for f in &a[5..] { let Ok(t) = c.get(f.parse()?).and_then(|b| casc::Db2::parse(&b)) else { continue }; for i in t.ids() { if (v == 0 && t.rel(i) == r) || (0..8).any(|k| t.n(i, k, 0) == v) && (t.rel(i) == r || (0..8).any(|k| t.n(i, k, 0) == r)) { println!("{f} filas {} {i}: {}", t.len(), t.row(i)); } } } return Ok(()); }
    if a.get(2).is_some_and(|x| x == "db2") { let c = casc::Casc::open(Path::new(&a[1]))?; for q in &a[3..] { let mut p = q.split(':'); let f: u32 = p.next().unwrap().parse()?; let t = match c.get(f).and_then(|b| casc::Db2::parse(&b)) { Ok(t) => t, Err(e) => { println!("{f}: {e:#}"); continue } }; println!("tabla {f} hash {:08x} filas {}", t.hash, t.len()); let ids: Vec<u32> = p.next().map(|s| s.split(',').filter_map(|x| x.parse().ok()).collect()).unwrap_or_else(|| { let mut v: Vec<_> = t.ids().collect(); v.sort(); v.truncate(if std::env::var("TODO").is_ok() { usize::MAX } else { 3 }); v }); for i in ids { println!("  {i}: {} {}", t.row(i), (0..4).map(|c| t.text(i, c)).filter(|s| s.len() > 1 && s.len() < 90).collect::<Vec<_>>().join(" | ")); } } return Ok(()); } let mut c = open_chain(Path::new(&a[1]))?;
    if a[2] == "lista" { for e in c.list()? { println!("{} {}", e.size, e.name); } return Ok(()); }
    let out = Path::new(&a[3]); fs::create_dir_all(out)?;
    let db = Db { creatures: load_creature_catalog(&mut c)?, items: load_item_display_catalog(&mut c)?, sections: CharSections::load(&mut c)?, geosets: CharacterGeosets::load(&mut c)? };
    let text = fs::read_to_string(&a[2])?;
    for block in text.split("\n# ").skip(1) {
        let (name, body) = block.split_once('\n').unwrap_or((block, "")); let name = name.trim(); if a.len() > 4 && !a[4..].iter().any(|x| x == name) { continue; }
        println!("{name}"); let mut pk = Pack { cap: 1024, ..Pack::default() };
        for l in body.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with(';')) { if let Err(e) = line(&mut pk, &mut c, &db, out, l) { eprintln!("  ERROR {l}: {e:#}"); } }
        if pk.bin.is_empty() { continue; }
        let mut j = json!({ "models": pk.models, "tex": pk.tex, "img": pk.img }); if !pk.city.is_empty() { j["city"] = pk.city.into(); } if !pk.snd.is_empty() { j["snd"] = pk.snd.into(); } let s = format!("WOW.pack({name:?},{j},\"{}\");\n", b64(&pk.bin)); println!("  -> {:.1} MB", s.len() as f64 / 1e6); fs::write(out.join(format!("{name}.js")), s)?;
    } Ok(())
}
