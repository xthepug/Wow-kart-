//! Lee `manifest.txt` y escribe un `<salida>/<pack>.js` por paquete: JSON con el índice más un bloque
//! binario en base64, para que el juego funcione abriendo index.html sin servidor.
//! Uso: wow-kart-export <Data de WoW> <manifest.txt> <carpeta de salida> [paquete...]
//! Uso: wow-kart-export <Data de WoW> lista  (nombres de todos los archivos del cliente)
use anyhow::{Context, Result};
use benilla_formats::*;
use serde_json::{json, Map, Value};
use std::{collections::HashMap, fs, path::Path};
mod ciudad;

#[derive(Default)]
struct Pack { bin: Vec<u8>, models: Map<String, Value>, tex: Vec<Value>, tex_ix: HashMap<String, i64>, img: Map<String, Value>, city: Map<String, Value>, snd: Map<String, Value>, slim: bool }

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
        if alpha { d.write_to(&mut out, image::ImageFormat::Png)? } else if self.slim { d.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 86))? } else { image::DynamicImage::ImageRgb8(d.to_rgb8()).write_to(&mut out, image::ImageFormat::Png)? }
        let b = out.into_inner(); let o = self.put(&b); Ok(json!([o, b.len(), w, h]))
    }
    // Vector de -1 a 1 en tres bytes (más uno de relleno) y color de 0 a 1 en otros tantos.
    fn i8s(&mut self, v: Vec<[f32; 3]>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(|n| [n[0], n[1], n[2], 0.].map(|x| (x.clamp(-1., 1.) * 127.).round() as i8 as u8)).collect(); self.put(&b) }
    fn u8s(&mut self, v: Vec<[f32; 3]>) -> usize { let b: Vec<u8> = v.into_iter().flat_map(|n| [n[0], n[1], n[2], 1.].map(|x| (x.clamp(0., 1.) * 255.).round() as u8)).collect(); self.put(&b) }
    fn texture(&mut self, c: &mut Chain, path: &str, alpha: bool, wrap: (bool, bool)) -> i64 {
        let key = format!("{}|{alpha}|{wrap:?}", path.to_lowercase()); if let Some(i) = self.tex_ix.get(&key) { return *i; }
        let r = read_texture_rgba(c, path).and_then(|(w, h, px)| self.png(w, h, &px, alpha));
        let i = match r { Ok(mut v) => { v.as_array_mut().unwrap().extend([json!(wrap.0), json!(wrap.1)]); self.tex.push(v); self.tex.len() as i64 - 1 } Err(e) => { eprintln!("  textura {path}: {e}"); -1 } };
        self.tex_ix.insert(key, i); i
    }
}

// WoW mira a +X con +Z arriba; el juego mira a +Z con +Y arriba.
fn ax(p: [f32; 3]) -> [f32; 3] { [p[1], p[2], p[0]] }

// alts: textura del mismo trozo en cada color alternativo (opción skins=).
struct Extra { sub: RenderSubmesh, tex: Option<String>, alts: Vec<Option<String>> }

struct Look<'a> { bytes: Option<&'a [u8]>, clips: Vec<(String, u16)> }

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
    if let Some(bytes) = look.bytes {
        o["ji"] = json!(pk.u16s(ji.into_iter().flatten())); o["jw"] = json!(pk.f32s(jw.into_iter().flatten()));
        let sk = parse_m2_skeleton(bytes)?;
        o["bones"] = sk.bones.iter().map(|b| { let p = ax(b.pivot); json!([b.parent, p[0], p[1], p[2], b.key_bone]) }).collect();
        o["at"] = parse_m2_attachments(bytes)?.iter().map(|a| { let p = ax(a.position); (a.id.to_string(), json!([a.bone, p[0], p[1], p[2]])) }).collect::<Map<_, _>>().into();
        let anims = parse_m2_animations(bytes); let mut clips = Map::new();
        for (name, aid) in &look.clips {
            let Some(a) = anims.iter().find(|a| a.anim_id == *aid) else { continue };
            let mut tr = vec![];
            for b in &a.bones {
                if !b.translation.is_empty() { let t = pk.f32s(b.translation.iter().map(|k| k.0)); let v = pk.f32s(b.translation.iter().flat_map(|k| ax(k.1))); tr.push(json!([b.bone, 0, b.translation.len(), t, v])); }
                if !b.rotation.is_empty() { let t = pk.f32s(b.rotation.iter().map(|k| k.0)); let v = pk.f32s(b.rotation.iter().flat_map(|k| { let q = k.1; [q[1], q[2], q[0], q[3]] })); tr.push(json!([b.bone, 1, b.rotation.len(), t, v])); }
                if !b.scale.is_empty() { let t = pk.f32s(b.scale.iter().map(|k| k.0)); let v = pk.f32s(b.scale.iter().flat_map(|k| ax(k.1))); tr.push(json!([b.bone, 2, b.scale.len(), t, v])); }
            }
            clips.insert(name.clone(), json!({ "d": a.duration, "l": a.looping, "tr": tr }));
        }
        o["clips"] = clips.into();
    }
    println!("  {id}: {n} vértices, caja {lo:.1?} {hi:.1?}{}", if look.bytes.is_some() { format!(", clips {:?}", o["clips"].as_object().unwrap().keys().collect::<Vec<_>>()) } else { String::new() });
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
    write_model(pk, c, id, out, Look { bytes: Some(&bytes), clips })
}

fn b64(b: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; let mut s = String::with_capacity(b.len() * 4 / 3 + 4);
    for c in b.chunks(3) { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32; for k in 0..4 { s.push(if k <= c.len() { T[(n >> (18 - 6 * k) & 63) as usize] as char } else { '=' }) } } s
}

fn line(pk: &mut Pack, c: &mut Chain, db: &Db, out: &Path, l: &str) -> Result<()> {
    let f: Vec<&str> = l.split('|').map(str::trim).collect();
    let opt: HashMap<String, String> = f.iter().skip(3).filter_map(|x| x.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect();
    let clips = opt.get("clips").map(|s| s.split(',').filter_map(|x| x.split_once(':')).map(|(n, i)| (n.to_string(), i.parse().unwrap())).collect::<Vec<_>>()).unwrap_or_default();
    match f[0] {
        "display" => display(pk, c, db, f[1], f[2].parse()?, &opt, clips)?,
        "m2" => { let p = m2_path(f[2]); let skins: Vec<Option<String>> = opt.get("skin").map(|s| s.split(',').map(|x| Some(x.to_string())).collect()).unwrap_or_default(); let subs = load_m2_mesh_skinned(c, &p, &skins)?; let bytes = c.read_file(&p)?;
            let mut v: Vec<_> = subs.into_iter().map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(); if let Some(t) = opt.get("tex") { for e in &mut v { if e.sub.texture.is_none() { e.tex = Some(t.clone()); } } }
            write_model(pk, c, f[1], v, Look { bytes: (!clips.is_empty()).then_some(&bytes[..]), clips })? }
        "wmo" => { let s = load_wmo(c, f[2])?; write_model(pk, c, f[1], s.into_iter().filter(|s| !s.interior).map(|sub| Extra { sub, tex: None, alts: vec![] }).collect(), Look { bytes: None, clips: vec![] })? }
        "tex" | "icon" => { let (w, h, px) = read_texture_rgba(c, f[2])?; let v = pk.png(w, h, &px, f[0] == "tex" && opt.contains_key("alpha"))?; pk.img.insert(f[1].into(), v); }
        // Bucles de sonido dentro del paquete: [inicio, bytes] de cada .wav.
        "bucle" => { let b = c.read_file(f[2])?; let o = pk.put(&b); pk.snd.insert(f[1].into(), json!([o, b.len()])); }
        "copy" => { let b = c.read_file(f[2])?; let p = out.join(f[1]); fs::create_dir_all(p.parent().unwrap())?; fs::write(p, b)?; }
        "ciudad" => { let opt = f.iter().skip(3).filter_map(|x| x.split_once('=')).map(|(a, b)| (a.into(), b.into())).collect(); ciudad::ciudad(pk, c, f[1], f[2], &opt)? }
        k => anyhow::bail!("orden desconocida {k}"),
    } Ok(())
}

fn main() -> Result<()> {
    let a: Vec<String> = std::env::args().collect(); let mut c = open_chain(Path::new(&a[1]))?;
    if a[2] == "lista" { for e in c.list()? { println!("{} {}", e.size, e.name); } return Ok(()); }
    let out = Path::new(&a[3]); fs::create_dir_all(out)?;
    let db = Db { creatures: load_creature_catalog(&mut c)?, items: load_item_display_catalog(&mut c)?, sections: CharSections::load(&mut c)?, geosets: CharacterGeosets::load(&mut c)? };
    let text = fs::read_to_string(&a[2])?;
    for block in text.split("\n# ").skip(1) {
        let (name, body) = block.split_once('\n').unwrap_or((block, "")); let name = name.trim(); if a.len() > 4 && !a[4..].iter().any(|x| x == name) { continue; }
        println!("{name}"); let mut pk = Pack::default();
        for l in body.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with(';')) { if let Err(e) = line(&mut pk, &mut c, &db, out, l) { eprintln!("  ERROR {l}: {e:#}"); } }
        if pk.bin.is_empty() { continue; }
        let mut j = json!({ "models": pk.models, "tex": pk.tex, "img": pk.img }); if !pk.city.is_empty() { j["city"] = pk.city.into(); } if !pk.snd.is_empty() { j["snd"] = pk.snd.into(); } let s = format!("WOW.pack({name:?},{j},\"{}\");\n", b64(&pk.bin)); println!("  -> {:.1} MB", s.len() as f64 / 1e6); fs::write(out.join(format!("{name}.js")), s)?;
    } Ok(())
}
