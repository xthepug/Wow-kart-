//! Modelos del cliente actual: M2 por trozos (MD21), esqueletos .skel, animaciones .anim y apariencias DB2.
use crate::casc::{f32l, u16l, u32l, Casc, Db2};
use anyhow::{ensure, Context, Result};
use benilla_formats::{M2Attachment, ModelBlend, RenderSubmesh};
use std::collections::{HashMap, HashSet};

/// Claves de un canal: segundos y valor (los giros usan cuatro componentes; el resto, tres).
pub type Keys = Vec<(f32, [f32; 4])>;
pub struct Bone { pub parent: i16, pub pivot: [f32; 3], pub key: i16 }
pub struct Clip { pub id: u16, pub duration: f32, pub tracks: Vec<(usize, u8, Keys)> }
#[derive(Default)] pub struct Rig { pub bones: Vec<Bone>, pub at: Vec<M2Attachment>, pub clips: Vec<Clip> }
/// Un trozo del modelo con el tipo de textura que pide y, si la trae puesta, su archivo.
pub struct Part { pub sub: RenderSubmesh, pub kind: u32, pub tex: u32 }
pub struct Model { pub parts: Vec<Part>, pub rig: Rig }

fn chunks(b: &[u8]) -> HashMap<[u8; 4], &[u8]> { let mut m = HashMap::new(); let mut p = 0; while p + 8 <= b.len() { let n = u32l(b, p + 4) as usize; if let Some(d) = b.get(p + 8..p + 8 + n) { m.insert(b[p..p + 4].try_into().unwrap(), d); } p += 8 + n; } m }
fn arr(b: &[u8], o: usize) -> (usize, usize) { (u32l(b, o) as usize, u32l(b, o + 4) as usize) }
fn v3(b: &[u8], o: usize) -> [f32; 3] { [f32l(b, o), f32l(b, o + 4), f32l(b, o + 8)] }

struct Seq { id: u16, sub: u16, ms: u32, flags: u32, alias: usize }
fn seqs(b: &[u8], o: usize) -> Vec<Seq> { let (n, p) = arr(b, o); (0..n).map(|i| { let q = p + i * 64; Seq { id: u16l(b, q), sub: u16l(b, q + 2), ms: u32l(b, q + 4), flags: u32l(b, q + 12), alias: u16l(b, q + 62) as usize } }).collect() }

/// Quita las claves que salen solas al interpolar sus vecinas.
fn thin(k: Keys, rot: bool) -> Keys {
    if k.len() < 3 { return k; } let eps = if rot { 0.0012 } else { 0.0015 }; let mut out = vec![k[0]]; let mut a = 0;
    for i in 2..k.len() { let (p, q) = (k[a], k[i]); let ok = (a + 1..i).all(|j| { let t = (k[j].0 - p.0) / (q.0 - p.0).max(1e-6); let s = if rot && (0..4).map(|c| p.1[c] * q.1[c]).sum::<f32>() < 0. { -1. } else { 1. }; let mut v = [0.; 4]; for c in 0..4 { v[c] = p.1[c] + (q.1[c] * s - p.1[c]) * t; } if rot { let l = v.iter().map(|x| x * x).sum::<f32>().sqrt().max(1e-6); v = v.map(|x| x / l); } let d = if (0..4).map(|c| v[c] * k[j].1[c]).sum::<f32>() < 0. && rot { -1. } else { 1. }; (0..4).all(|c| (v[c] * d - k[j].1[c]).abs() < eps) }) && i - a < 40; if !ok { out.push(k[i - 1]); a = i - 1; } }
    out.push(*k.last().unwrap()); out
}

/// `head`: trozo con las cabeceras; `ext`: datos de la animación si van en archivo aparte.
fn track(head: &[u8], o: usize, seq: usize, ext: Option<&[u8]>, rot: bool, ms: u32) -> Keys {
    let global = u16l(head, o + 2) != 0xffff; let ((nt, pt), (nv, pv)) = (arr(head, o + 4), arr(head, o + 12)); let s = if global { 0 } else { seq }; if s >= nt || s >= nv { return vec![]; }
    let ((n, t), (m, v)) = (arr(head, pt + s * 8), arr(head, pv + s * 8)); let d = if global { head } else { ext.unwrap_or(head) }; let w = if rot { 8 } else { 12 }; if n == 0 || t + n * 4 > d.len() || v + m * w > d.len() { return vec![]; }
    let mut out: Keys = (0..n.min(m)).map(|i| { let q = v + i * w; let x = if rot { [0, 2, 4, 6].map(|k| { let c = u16l(d, q + k) as i16 as i32; (if c < 0 { c + 32768 } else { c - 32767 }) as f32 / 32767. }) } else { let a = v3(d, q); [a[0], a[1], a[2], 0.] }; (u32l(d, t + i * 4) as f32 / 1000., x) }).collect();
    if global { out.truncate(1); } out.retain(|k| k.0 <= ms as f32 / 1000. + 0.05); out.dedup_by(|a, b| a.0 <= b.0); thin(out, rot)
}

fn rig(c: &Casc, md: &[u8], ch: &HashMap<[u8; 4], &[u8]>, want: &[u16]) -> Result<Rig> {
    // Los modelos de jugador guardan huesos y secuencias en un .skel, a veces con otro .skel padre.
    let mut skels = vec![]; if let Some(s) = ch.get(b"SKID") { let mut id = u32l(s, 0); while id != 0 && skels.len() < 4 { let b = c.get(id)?; id = chunks(&b).get(b"SKPD").map_or(0, |p| u32l(p, 8)); skels.push(b); } }
    let sk: Vec<_> = skels.iter().map(|b| chunks(b)).collect(); let pick = |k: &[u8; 4]| sk.iter().filter_map(|m| m.get(k).copied()).find(|b| u32l(b, 0) > 0);
    let ske = !sk.is_empty(); let (bb, bo) = if ske { (pick(b"SKB1").context("sin huesos")?, 0) } else { (md, 0x2c) }; let (sb, so) = if ske { (sk.iter().filter_map(|m| m.get(b"SKS1").copied()).find(|b| u32l(b, 8) > 0).unwrap_or(&[]), 8) } else { (md, 0x1c) };
    let (ab, ao) = if ske { (pick(b"SKA1").unwrap_or(&[]), 0) } else { (md, 0xf0) }; let files = sk.iter().chain([ch]).filter_map(|m| m.get(b"AFID").copied()).find(|b| !b.is_empty()).unwrap_or(&[]);
    let (n, p) = arr(bb, bo); let bones = (0..n).map(|i| { let q = p + i * 88; Bone { parent: u16l(bb, q + 8) as i16, pivot: v3(bb, q + 0x4c), key: u32l(bb, q) as i16 } }).collect();
    let (na, pa) = arr(ab, ao); let at = (0..na).map(|i| { let q = pa + i * 40; M2Attachment { id: u32l(ab, q) as u16, bone: u16l(ab, q + 4), position: v3(ab, q + 8) } }).collect();
    let all = if sb.is_empty() { vec![] } else { seqs(sb, so) }; if std::env::var("VER").is_ok() { let mut v: Vec<_> = all.iter().map(|s| s.id).collect(); v.sort(); v.dedup(); eprintln!("  animaciones {v:?}"); } let mut clips = vec![];
    // Un esqueleto hijo trae solo sus animaciones propias: las demás se buscan en el padre, con los huesos del padre.
    let up: Vec<_> = sk.iter().filter(|m| m.contains_key(b"SKB1")).map(|m| (m.get(b"SKS1").map_or(vec![], |b| seqs(b, 8)), m[b"SKB1"], m.get(b"AFID").copied().unwrap_or(&[]))).collect();
    for id in want {
        let (all, bb, files, n, p) = match up.iter().find(|u| !all.iter().any(|s| s.id == *id) && u.0.iter().any(|s| s.id == *id)) { Some(u) => { let (m, q) = arr(u.1, 0); (&u.0, u.1, u.2, m.min(n), q) } None => (&all, bb, files, n, p) };
        let Some(mut i) = all.iter().position(|s| s.id == *id && s.sub == 0).or_else(|| all.iter().position(|s| s.id == *id)) else { continue }; let ms = all[i].ms; for _ in 0..8 { if all[i].flags & 0x40 != 0 && all[i].alias < all.len() && all[i].alias != i { i = all[i].alias } else { break } }
        let s = &all[i]; let mut data = None;
        if s.flags & 0x20 == 0 { if let Some(f) = files.chunks_exact(8).find(|f| u16l(f, 0) == s.id && u16l(f, 2) == s.sub).map(|f| u32l(f, 4)).filter(|f| *f != 0) { let b = c.get(f)?; let m = chunks(&b); data = Some(if &b[..4] == b"AFM2" { let k = if ske { b"AFSB" } else { b"AFM2" }; m.get(k).or(m.get(b"AFM2")).map(|x| x.to_vec()).unwrap_or_default() } else { b.clone() }); } }
        let mut tracks = vec![]; for b in 0..n { let q = p + b * 88; for (k, o) in [(0u8, 0x10), (1, 0x24), (2, 0x38)] { let t = track(bb, q + o, i, data.as_deref(), k == 1, ms); let rest = [[0., 0., 0., 0.], [0., 0., 0., 1.], [1., 1., 1., 0.]][k as usize];
            if t.iter().any(|x| (0..4).any(|c| (x.1[c] - rest[c]).abs() > 1e-4)) { tracks.push((b, k, t)); } } }
        if tracks.is_empty() { eprintln!("    animación {id}: vacía"); }
        clips.push(Clip { id: *id, duration: ms.max(1) as f32 / 1000., tracks });
    }
    Ok(Rig { bones, at, clips })
}

pub fn load(c: &Casc, id: u32, want: &[u16]) -> Result<Model> {
    let file = c.get(id)?; let ch = chunks(&file); let md = *ch.get(b"MD21").context("no es un M2 moderno")?; let tx = ch.get(b"TXID").copied().unwrap_or(&[]);
    let sf = *ch.get(b"SFID").context("sin .skin")?; let sk = c.get(u32l(sf, 0))?; ensure!(&sk[..4] == b"SKIN", "skin desconocido");
    let (nv, pv) = arr(md, 0x3c); let ((nx, px), (ni, pi), (_, pp), (ns, ps), (nb, pb)) = (arr(&sk, 4), arr(&sk, 12), arr(&sk, 20), arr(&sk, 28), arr(&sk, 36)); let wide = nv > 65536;
    let (_, combos) = arr(md, 0x78); let (_, texc) = arr(md, 0x80); let (nuv, uvc) = arr(md, 0x88); let (_, mats) = arr(md, 0x70); let (_, texs) = arr(md, 0x50); let (nw, wc) = arr(md, 0x90); let (nwt, wts) = arr(md, 0x58); let (ncol, cols) = arr(md, 0x48);
    if std::env::var("VER").is_ok() { eprintln!("  {id}: v{nv} skin verts {nx} idx {ni} subs {ns} batches {nb} huesos max {} tam {}", u32l(&sk, 44), sk.len()); }
    let first = |o: usize| -> Option<(Vec<u8>, usize)> { let (nt, pt) = arr(md, o + 12); (nt > 0).then(|| arr(md, pt)).filter(|(n, p)| *n > 0 && p + 2 <= md.len()).map(|(_, p)| (md[p..(p + 12).min(md.len())].to_vec(), p)) };
    let mut parts = vec![];
    for b in 0..nb { let q = pb + b * 24; let (sec, colr, mat, layer, tcombo, uv, wcombo) = (u16l(&sk, q + 4) as usize, u16l(&sk, q + 8), u16l(&sk, q + 10) as usize, u16l(&sk, q + 12), u16l(&sk, q + 16) as usize, u16l(&sk, q + 18) as usize, u16l(&sk, q + 20) as usize); if sec >= ns { continue; }
        let s = ps + sec * 48; let (geo, level, vs, nvs, is, nis, bc) = (u16l(&sk, s), u16l(&sk, s + 2) as usize, u16l(&sk, s + 4) as usize, u16l(&sk, s + 6) as usize, u16l(&sk, s + 8) as usize, u16l(&sk, s + 10) as usize, u16l(&sk, s + 14) as usize);
        let is = is + (level << 16); let (fl, bl) = (u16l(md, mats + mat * 4), u16l(md, mats + mat * 4 + 2)); let ti = u16l(md, texc + tcombo * 2) as usize; let (kind, tfl) = (u32l(md, texs + ti * 16), u32l(md, texs + ti * 16 + 4)); let tex = if kind == 0 { u32l(tx, ti * 4) } else { 0 };
        let env = uv < nuv && u16l(md, uvc + uv * 2) == 0xffff;
        if wcombo < nw { let w = u16l(md, wc + wcombo * 2) as usize; if w < nwt { if let Some((v, _)) = first(wts + w * 20) { if (u16l(&v, 0) as i16) < 700 { continue; } } } }
        let mut tint = [1f32; 4]; if (colr as usize) < ncol { let o = cols + colr as usize * 40; if let Some((v, _)) = first(o) { for k in 0..3 { tint[k] = f32l(&v, k * 4).clamp(0., 1.); } } if let Some((v, _)) = first(o + 20) { if (u16l(&v, 0) as i16) < 700 { continue; } } }
        // Primer vértice real del tramo: con más de 65.536 vértices la lista corta da la vuelta.
        let mut map: HashMap<usize, u32> = HashMap::new(); let mut order = vec![]; let mut idx = vec![];
        for k in 0..nis { let r = u16l(&sk, pi + (is + k) * 2) as usize; let r = if wide { let base = vs + (level_of(&sk, ps, sec, nx) << 16); let lo = base & 0xffff; (base & !0xffff) + r + if r < lo { 65536 } else { 0 } } else { r }; idx.push(*map.entry(r).or_insert_with(|| { order.push(r); order.len() as u32 - 1 })); }
        let _ = nvs; let g = |r: usize| if wide { r } else { u16l(&sk, px + r * 2) as usize };
        let (mut pos, mut nor, mut uvs, mut ji, mut jw) = (vec![], vec![], vec![], vec![], vec![]);
        for r in &order { let o = pv + g(*r) * 48; pos.push(v3(md, o)); nor.push(v3(md, o + 20)); uvs.push([f32l(md, o + 32), f32l(md, o + 36)]); let w = [0, 1, 2, 3].map(|k| *md.get(o + 12 + k).unwrap_or(&0) as f32 / 255.); let t = w.iter().sum::<f32>().max(1e-3); jw.push(w.map(|x| x / t)); ji.push([0, 1, 2, 3].map(|k| if w[k] == 0. { 0 } else { u16l(md, combos + (bc + *sk.get(pp + r * 4 + k).unwrap_or(&0) as usize) * 2) })); }
        let blend = match bl { 0 => ModelBlend::Opaque, 1 => ModelBlend::AlphaTest, 5 => ModelBlend::Mod, 6 => ModelBlend::Mod2x, _ => ModelBlend::Blend };
        if layer > 0 && matches!(bl, 0 | 1) { continue; }
        let n = pos.len();
        parts.push(Part { kind, tex, sub: RenderSubmesh { positions: pos, normals: nor, uvs, indices: idx, texture: None, skin_slot: None, geoset_id: geo, char_slot: None, blend, wrap_x: tfl & 1 != 0, wrap_y: tfl & 2 != 0, two_sided: fl & 4 != 0, joints: ji, weights: jw, vertex_colors: if tint != [1.; 4] { vec![tint; n] } else { vec![] }, interior: false, emissive: fl & 1 != 0, icon_slot: false, sidn: None, window: false, additive: matches!(bl, 3 | 4 | 7), no_depth_write: fl & 0x10 != 0, no_depth_test: fl & 8 != 0, fog_policy: Default::default(), billboard: None, welded_billboard: false, alpha_anim: None, uv_anim: None, uv_seq: None, uv_rot_seq: None, uv_scale_seq: None, rgb_anim: None, rgb_seq: None, wmo_batch: None, section: Some(sec as u16), env_map: env } });
    }
    Ok(Model { parts, rig: rig(c, md, &ch, want)? })
}
/// Vueltas completas de 65.536 que lleva la numeración de vértices al llegar a este tramo.
fn level_of(sk: &[u8], ps: usize, sec: usize, _: usize) -> usize { let mut t = 0; for i in 0..sec { t += (u16l(sk, ps + i * 48 + 6)) as usize; } let v = u16l(sk, ps + sec * 48 + 4) as usize; (t + 32768).saturating_sub(v) >> 16 }

/// Apariencias (CreatureDisplayInfo) y lo que hace falta para vestir a un personaje.
pub struct Looks { cdi: Db2, cmd: Db2, extra: Db2, item: Db2, npc: HashMap<u32, Vec<(u32, u32)>>, opts: HashMap<u32, Vec<u32>>, elem: HashMap<u32, Vec<[u32; 4]>>, geo: Db2, mat: Db2, mfd: HashMap<u32, Vec<u32>>, tfd: HashMap<u32, Vec<u32>>, cmfd: Db2 }
pub struct Outfit { pub geosets: HashSet<u16>, pub body: u32, pub hair: HashMap<u32, u32>, pub cape: u32, pub gear: Vec<(u16, u32, u32)> }

impl Looks {
    pub fn open(c: &Casc) -> Result<Self> {
        let t = |id: u32| c.get(id).and_then(|b| Db2::parse(&b)).with_context(|| format!("tabla {id}"));
        let by = |t: &Db2| { let mut m: HashMap<u32, Vec<u32>> = HashMap::new(); let mut v: Vec<_> = t.ids().collect(); v.sort(); for i in v { m.entry(t.rel(i)).or_default().push(i); } m };
        let n = t(1340661)?; let mut npc: HashMap<u32, Vec<(u32, u32)>> = HashMap::new(); for i in n.ids() { npc.entry(n.rel(i)).or_default().push((n.n(i, 1, 0), n.n(i, 0, 0))); }
        let e = t(3512765)?; let mut elem: HashMap<u32, Vec<[u32; 4]>> = HashMap::new(); for i in e.ids() { elem.entry(e.n(i, 0, 0)).or_default().push([1, 2, 3, 4].map(|k| e.n(i, k, 0))); }
        let mut opts: HashMap<u32, Vec<u32>> = HashMap::new(); if let Ok(o) = t(OPTIONS) { for i in o.ids() { opts.entry(o.rel(i)).or_default().push(o.n(i, 1, 0)); } }
        Ok(Looks { cdi: t(1108759)?, cmd: t(1365368)?, extra: t(1264997)?, item: t(1266429)?, npc, opts, elem, geo: t(3456171)?, mat: t(3459652)?, mfd: by(&t(1337833)?), tfd: by(&t(982459)?), cmfd: t(1349053)? })
    }
    pub fn model(&self, d: u32) -> u32 { self.cmd.n(self.cdi.n(d, 1, 0), 2, 0) }
    pub fn skins(&self, d: u32) -> [u32; 4] { [0, 1, 2, 3].map(|k| self.cdi.n(d, 27, k)) }
    pub fn geodata(&self, d: u32) -> u32 { self.cdi.n(d, 24, 0) }
    pub fn files(&self) -> Vec<u32> { let ms: HashSet<u32> = self.cdi.ids().map(|i| self.cdi.n(i, 1, 0)).collect(); let mut v: Vec<u32> = ms.into_iter().map(|m| self.cmd.n(m, 2, 0)).filter(|f| *f != 0).collect(); v.sort(); v.dedup(); v }
    /// Todas las apariencias que usan un modelo, una por juego de texturas.
    pub fn using(&self, file: u32) -> Vec<(u32, [u32; 4])> { let ms: HashSet<u32> = self.cmd.ids().filter(|i| self.cmd.n(*i, 2, 0) == file).collect(); let mut v: Vec<_> = self.cdi.ids().filter(|i| ms.contains(&self.cdi.n(*i, 1, 0))).collect(); v.sort(); let mut seen = HashSet::new(); v.into_iter().map(|i| (i, self.skins(i))).filter(|x| seen.insert(x.1)).collect() }
    /// Apariencias de PNJ de una raza y sexo con casco, hombreras y pecho: (apariencia, objetos).
    pub fn dressed(&self, race: u32, sex: u32) -> Vec<(u32, u32, Vec<(u32, u32)>)> { let mut v: Vec<_> = self.cdi.ids().filter_map(|d| { let x = self.cdi.n(d, 7, 0); if x == 0 || self.extra.n(x, 1, 0) != race || self.extra.n(x, 2, 0) != sex { return None; } let mut e = self.npc.get(&x)?.clone(); e.sort(); let robe = e.iter().any(|(s, i)| (*s == 3 || *s == 5) && self.item.n(*i, 13, 2) > 0); (robe && e.iter().any(|q| q.0 == 1) && e.iter().any(|q| q.0 == 0)).then_some((d, x, e)) }).collect(); v.sort(); v }
    fn texture(&self, res: u32) -> u32 { self.tfd.get(&res).and_then(|v| v.first()).copied().unwrap_or(0) }
    fn piece(&self, res: u32, race: u32, sex: u32, side: u32) -> u32 { let Some(v) = self.mfd.get(&res) else { return 0 }; let score = |i: &u32| { if !self.cmfd.has(*i) { return 1; } let (g, r, p) = (self.cmfd.n(*i, 0, 0), self.cmfd.n(*i, 2, 0), self.cmfd.n(*i, 3, 0)); if r != race && r != 0 || g != sex && g < 2 || (p as i32) >= 0 && p != side { 0 } else { 2 + (r == race) as i32 + (g == sex) as i32 } }; v.iter().max_by_key(|i| score(i)).copied().filter(|i| score(i) > 0 || v.len() == 1).unwrap_or(0) }
    pub fn outfit(&self, d: u32) -> Option<Outfit> {
        let x = self.cdi.n(d, 7, 0); if x == 0 || !self.extra.has(x) { return None; } let (race, sex) = (self.extra.n(x, 1, 0), self.extra.n(x, 2, 0)); let (sd, hd) = (self.extra.n(x, 5, 0), self.extra.n(x, 6, 0));
        let mut g: HashMap<u16, u16> = (1..60).map(|k| (k, 1)).collect(); g.insert(7, 2); g.insert(0, 1); let mut hair = HashMap::new(); let ch = self.opts.get(&x).cloned().unwrap_or_default();
        for c in &ch { for e in self.elem.get(c).into_iter().flatten() { if e[0] != 0 && !ch.contains(&e[0]) { continue; } if e[1] != 0 { g.insert(self.geo.n(e[1], 0, 0) as u16, self.geo.n(e[1], 1, 0) as u16); } if e[3] != 0 { let k = self.mat.n(e[3], 0, 0); hair.insert(match k { 10 => 6, 2 => 8, 25 => 19, 38 => 20, k => 1000 + k }, self.texture(self.mat.n(e[3], 1, 0))); } } }
        let mut gear = vec![]; let mut cape = 0; let eq: HashMap<u32, u32> = self.npc.get(&x).into_iter().flatten().copied().collect(); if std::env::var("VER").is_ok() { eprintln!("  extra {x} raza {race} sexo {sex} opciones {ch:?} equipo {eq:?} pelo {hair:?}"); }
        let gg = |s: u32, k: usize| eq.get(&s).map_or(0, |i| self.item.n(*i, 13, k) as u16);
        if eq.contains_key(&3) || eq.contains_key(&2) { let s = if gg(3, 0) > 0 { 3 } else { 2 }; g.insert(8, 1 + gg(s, 0)); g.insert(10, 1 + gg(3, 1)); g.insert(22, 1 + gg(3, 3)); if gg(3, 2) > 0 { g.insert(13, 1 + gg(3, 2)); } }
        if eq.contains_key(&5) { g.insert(11, 1 + gg(5, 0)); g.insert(9, 1 + gg(5, 1)); if gg(5, 2) > 0 { g.insert(13, 1 + gg(5, 2)); } }
        if eq.contains_key(&6) { g.insert(5, 1 + gg(6, 0)); g.insert(20, if gg(6, 1) == 0 { 2 } else { gg(6, 1) }); } if eq.contains_key(&8) { g.insert(4, 1 + gg(8, 0)); g.insert(23, 1 + gg(8, 1)); } if eq.contains_key(&4) { g.insert(18, 1 + gg(4, 0)); } if eq.contains_key(&9) { g.insert(12, 2); }
        if let Some(i) = eq.get(&10) { g.insert(15, 1 + gg(10, 0)); cape = self.texture(self.item.n(*i, 11, 0)); }
        if g[&13] == 2 { for k in [5, 9, 11, 12] { g.insert(k, 1); } }
        let mut put = |slot: u16, item: u32, k: usize, side: u32| { let (m, t) = (self.item.n(item, 10, k), self.item.n(item, 11, k)); if m != 0 { let f = self.piece(m, race, sex, side); if f != 0 { gear.push((slot, f, self.texture(t))); } } };
        if let Some(i) = eq.get(&0) { put(11, *i, 0, u32::MAX); g.insert(27, 1 + gg(0, 0)); } if let Some(i) = eq.get(&1) { put(6, *i, 0, 0); put(5, *i, 1, 1); g.insert(26, 1 + gg(1, 0)); }
        let mut geosets: HashSet<u16> = g.into_iter().map(|(a, b)| a * 100 + b).collect(); geosets.insert(0);
        Some(Outfit { geosets, body: self.texture(if hd != 0 { hd } else { sd }), hair, cape, gear })
    }
}
/// ChrCustomizationOption elegida por cada PNJ (CreatureDisplayInfoOption).
const OPTIONS: u32 = 3692043;
/// Nombre, vértices y números de animación de un M2, para buscar candidatos.
pub fn peek(c: &Casc, id: u32) -> Result<(String, usize, Vec<u16>)> {
    let f = c.get(id)?; let ch = chunks(&f); let md = *ch.get(b"MD21").context("no es M2")?; let (n, p) = arr(md, 8); let mut v: Vec<u16> = seqs(md, 0x1c).iter().map(|s| s.id).collect();
    if let Some(s) = ch.get(b"SKID") { let (mut id, mut k) = (u32l(s, 0), 0); v.clear(); while id != 0 && k < 4 { let b = c.get(id)?; let q = chunks(&b); if let Some(x) = q.get(b"SKS1") { v.extend(seqs(x, 8).iter().map(|s| s.id)); } id = q.get(b"SKPD").map_or(0, |p| u32l(p, 8)); k += 1; } } v.sort(); v.dedup();
    Ok((String::from_utf8_lossy(md.get(p..p + n).unwrap_or(&[])).trim_end_matches('\0').into(), u32l(md, 0x3c) as usize, v))
}
/// Texturas puestas de serie en un M2.
pub fn textures(c: &Casc, id: u32) -> Vec<u32> { c.get(id).map(|f| chunks(&f).get(b"TXID").map_or(vec![], |t| t.chunks_exact(4).map(|x| u32l(x, 0)).collect())).unwrap_or_default() }

/// Nombres de los grupos de un edificio y archivos de sus adornos.
pub fn building_info(c: &Casc, id: u32) -> Result<(Vec<String>, Vec<u32>)> { let f = c.get(id)?; let ch = chunks(&f); let get = |k: &[u8; 4]| ch.get(k).copied().unwrap_or(&[]);
    Ok((get(b"NGOM").split(|b| *b == 0).filter(|s| s.len() > 2).map(|s| String::from_utf8_lossy(s).into()).collect(), get(b"IDOM").chunks_exact(4).map(|x| u32l(x, 0)).filter(|x| *x != 0).collect())) }
/// Exterior de un edificio (WMO por trozos): un tramo por material. `lod` elige un nivel más simple; `inside` conserva también los interiores.
/// Devuelve además los adornos de serie: archivo, posición, giro y escala.
pub fn building(c: &Casc, id: u32, lod: usize, inside: bool, only: &[usize]) -> Result<(Vec<Part>, Vec<(u32, [f32; 3], [f32; 4], f32)>)> {
    let f = c.get(id)?; let ch = chunks(&f); let get = |k: &[u8; 4]| ch.get(k).copied().unwrap_or(&[]); let hd = get(b"DHOM"); ensure!(hd.len() >= 60, "no es un edificio"); let ng = u32l(hd, 4) as usize; let (mt, gf, gi) = (get(b"TMOM"), get(b"DIFG"), get(b"IGOM"));
    let mut by: Vec<(usize, RenderSubmesh)> = vec![]; let mut used = HashSet::new();
    for g in 0..ng {
        if !only.is_empty() && !only.contains(&g) { continue; } let info = u32l(gi, g * 32); let inner = info & 0x2000 != 0 && info & 0x48 == 0; if inner && !inside { continue; }
        let at = |l: usize| u32l(gf, (l * ng + g) * 4); let Some(file) = (0..=lod).rev().map(at).find(|x| *x != 0 && c.has(*x)) else { continue }; let Ok(b) = c.get(file) else { continue }; let Some(p) = chunks(&b).get(b"PGOM").copied() else { continue }; if p.len() < 68 { continue; }
        // Un trozo puede repetirse: vale el primero (las segundas coordenadas de textura son para mezclas).
        let mut sub: HashMap<[u8; 4], &[u8]> = HashMap::new(); let mut q = 68; while q + 8 <= p.len() { let n = u32l(p, q + 4) as usize; if let Some(d) = p.get(q + 8..q + 8 + n) { sub.entry(p[q..q + 4].try_into().unwrap()).or_insert(d); } q += 8 + n; }
        let s = |k: &[u8; 4]| sub.get(k).copied().unwrap_or(&[]); let (vt, nr, tv, ba, wide) = (s(b"TVOM"), s(b"RNOM"), s(b"VTOM"), s(b"ABOM"), s(b"XVOM")); let ix = s(b"IVOM"); let index = |k: usize| if wide.is_empty() { u16l(ix, k * 2) as usize } else { u32l(wide, k * 4) as usize };
        if vt.is_empty() || tv.is_empty() { continue; } for d in s(b"RDOM").chunks_exact(2) { used.insert(u16l(d, 0) as usize); }
        for e in ba.chunks_exact(24) { let m = if e[22] & 2 != 0 { u16l(e, 10) as usize } else { e[23] as usize }; let (st, n) = (u32l(e, 12) as usize, u16l(e, 16) as usize); let fl = u32l(mt, m * 64); let bl = u32l(mt, m * 64 + 8);
            let k = by.iter().position(|x| x.0 == m).unwrap_or_else(|| { by.push((m, RenderSubmesh { positions: vec![], normals: vec![], uvs: vec![], indices: vec![], texture: None, skin_slot: None, geoset_id: 0, char_slot: None, blend: match bl { 0 => ModelBlend::Opaque, 1 => ModelBlend::AlphaTest, _ => ModelBlend::Blend }, wrap_x: fl & 0x40 == 0, wrap_y: fl & 0x80 == 0, two_sided: fl & 4 != 0, joints: vec![], weights: vec![], vertex_colors: vec![], interior: inner, emissive: fl & 1 != 0, icon_slot: false, sidn: None, window: false, additive: bl > 2, no_depth_write: false, no_depth_test: false, fog_policy: Default::default(), billboard: None, welded_billboard: false, alpha_anim: None, uv_anim: None, uv_seq: None, uv_rot_seq: None, uv_scale_seq: None, rgb_anim: None, rgb_seq: None, wmo_batch: None, section: None, env_map: false })); by.len() - 1 });
            let o = &mut by[k].1; let mut map: HashMap<usize, u32> = HashMap::new(); for t in st..st + n { let v = index(t); let i = *map.entry(v).or_insert_with(|| { o.positions.push(v3(vt, v * 12)); o.normals.push(v3(nr, v * 12)); o.uvs.push([f32l(tv, v * 8), f32l(tv, v * 8 + 4)]); o.positions.len() as u32 - 1 }); o.indices.push(i); } }
    }
    let files = get(b"IDOM"); let set = get(b"SDOM"); let (a, n) = (u32l(set, 20) as usize, u32l(set, 24) as usize); let mut props = vec![];
    for (i, d) in get(b"DDOM").chunks_exact(40).enumerate() { if i < a || i >= a + n || !used.contains(&i) { continue; } let k = (u32l(d, 0) & 0xffffff) as usize; props.push((u32l(files, k * 4), v3(d, 4), [f32l(d, 16), f32l(d, 20), f32l(d, 24), f32l(d, 28)], f32l(d, 32))); }
    Ok((by.into_iter().map(|(m, sub)| Part { sub, kind: 0, tex: u32l(mt, m * 64 + 12) }).collect(), props))
}

/// Texturas de suelo de un mapa (por su WDT) y en cuántos trozos aparece cada una.
pub fn grounds(c: &Casc, wdt: u32, step: usize) -> Result<Vec<(u32, usize)>> {
    let f = c.get(wdt)?; let ch = chunks(&f); let maid = ch.get(b"DIAM").context("sin lista de trozos")?; let mut n: HashMap<u32, usize> = HashMap::new();
    for t in maid.chunks_exact(32).filter(|t| u32l(t, 12) != 0).step_by(step) { let Ok(b) = c.get(u32l(t, 12)) else { continue }; if let Some(d) = chunks(&b).get(b"DIDM") { for x in d.chunks_exact(4) { *n.entry(u32l(x, 0)).or_default() += 1; } } }
    let mut v: Vec<_> = n.into_iter().filter(|x| x.0 != 0).collect(); v.sort_by_key(|x| std::cmp::Reverse(x.1)); Ok(v)
}

/// Trozos de un edificio: número, nombre y caja [x0 y0 z0 x1 y1 z1].
pub fn building_groups(c: &Casc, id: u32) -> Result<Vec<(usize, String, [f32; 6], u32)>> {
    let f = c.get(id)?; let ch = chunks(&f); let get = |k: &[u8; 4]| ch.get(k).copied().unwrap_or(&[]); let names = get(b"NGOM");
    Ok(get(b"IGOM").chunks_exact(32).enumerate().map(|(i, g)| { let o = u32l(g, 28) as usize; let n = names.get(o..).map(|s| String::from_utf8_lossy(&s[..s.iter().position(|b| *b == 0).unwrap_or(s.len())]).to_string()).unwrap_or_default(); (i, n, std::array::from_fn(|k| f32l(g, 4 + k * 4)), u32l(g, 0)) }).collect())
}
