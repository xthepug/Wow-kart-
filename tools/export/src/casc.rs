//! Lee la instalación moderna de WoW (CASC) y sus tablas (DB2 WDC5). Solo lectura.
use anyhow::{bail, ensure, Context, Result};
use std::{cell::RefCell, collections::HashMap, fs::{self, File}, io::{Read, Seek, SeekFrom}, path::{Path, PathBuf}};

pub fn u16l(b: &[u8], o: usize) -> u16 { b.get(o..o + 2).map_or(0, |x| u16::from_le_bytes(x.try_into().unwrap())) }
pub fn u32l(b: &[u8], o: usize) -> u32 { b.get(o..o + 4).map_or(0, |x| u32::from_le_bytes(x.try_into().unwrap())) }
pub fn f32l(b: &[u8], o: usize) -> f32 { f32::from_bits(u32l(b, o)) }
fn be32(b: &[u8], o: usize) -> u32 { u32::from_be_bytes(b[o..o + 4].try_into().unwrap()) }
fn hex16(s: &str) -> Result<[u8; 16]> { let mut o = [0; 16]; ensure!(s.len() >= 32, "clave corta"); for i in 0..16 { o[i] = u8::from_str_radix(&s[i * 2..i * 2 + 2], 16)?; } Ok(o) }

pub struct Casc { data: PathBuf, idx: HashMap<[u8; 9], (u16, u32, u32)>, enc: HashMap<[u8; 16], [u8; 9]>, root: HashMap<u32, [u8; 16]>, files: RefCell<HashMap<u16, File>> }

fn blte(b: &[u8]) -> Result<Vec<u8>> {
    ensure!(b.len() > 8 && &b[..4] == b"BLTE", "sin firma BLTE"); let hs = be32(b, 4) as usize; let mut out = vec![];
    let mut chunk = |c: &[u8], size: usize| -> Result<()> { match c[0] {
        b'N' => out.extend_from_slice(&c[1..]),
        b'Z' => { flate2::read::ZlibDecoder::new(&c[1..]).read_to_end(&mut out)?; }
        // Contenido cifrado (aún sin publicar): se rellena con ceros.
        b'E' => out.resize(out.len() + size, 0),
        k => bail!("trozo BLTE {k}") } Ok(()) };
    if hs == 0 { chunk(&b[8..], 0)?; return Ok(out); }
    let n = (be32(b, 8) & 0xffffff) as usize; let step = if b[8] == 0x10 { 40 } else { 24 }; let mut p = hs;
    for i in 0..n { let h = 12 + i * step; let (c, d) = (be32(b, h) as usize, be32(b, h + 4) as usize); chunk(b.get(p..p + c).context("trozo fuera del archivo")?, d)?; p += c; }
    Ok(out)
}

impl Casc {
    pub fn open(wow: &Path) -> Result<Self> {
        let info = fs::read_to_string(wow.join(".build.info"))?; let mut l = info.lines(); let head: Vec<&str> = l.next().context(".build.info vacío")?.split('|').map(|h| h.split('!').next().unwrap()).collect();
        let col = |r: &[&str], n: &str| head.iter().position(|h| *h == n).and_then(|i| r.get(i)).map(|s| s.to_string());
        let key = l.map(|r| r.split('|').collect::<Vec<_>>()).find(|r| col(r, "Product").as_deref() == Some("wow")).and_then(|r| col(&r, "Build Key")).context("no está la versión retail")?;
        let data = wow.join("Data"); let cfg = fs::read_to_string(data.join("config").join(&key[..2]).join(&key[2..4]).join(&key))?;
        let val = |n: &str| cfg.lines().find_map(|l| l.strip_prefix(&format!("{n} = "))).map(|v| v.split(' ').map(str::to_string).collect::<Vec<_>>()).with_context(|| format!("falta {n}"));
        let mut c = Casc { data, idx: HashMap::with_capacity(2_000_000), enc: HashMap::new(), root: HashMap::new(), files: Default::default() };
        let mut names: Vec<_> = fs::read_dir(c.data.join("data"))?.filter_map(|e| Some(e.ok()?.file_name().to_string_lossy().to_lowercase())).filter(|n| n.ends_with(".idx")).collect(); names.sort();
        for k in 0..16 { let f = names.iter().rfind(|n| n.starts_with(&format!("{k:02x}"))).context("falta un índice")?; let b = fs::read(c.data.join("data").join(f))?;
            for e in b[0x28..].chunks_exact(18).take(u32l(&b, 0x20) as usize / 18) { let v = (e[9] as u64) << 32 | be32(e, 10) as u64; c.idx.entry(e[..9].try_into().unwrap()).or_insert(((v >> 30) as u16, (v & 0x3fffffff) as u32, u32l(e, 14))); } }
        let e = c.raw(&hex16(&val("encoding")?[1])?[..9])?; let page = (e[5] as usize * 256 + e[6] as usize) * 1024; let (np, spec) = (be32(&e, 9) as usize, be32(&e, 18) as usize); let q = 22 + spec + np * 32;
        c.enc.reserve(3_000_000);
        for i in 0..np { let (mut p, end) = (q + i * page, q + (i + 1) * page); while p + 22 < end && e[p] != 0 { c.enc.insert(e[p + 6..p + 22].try_into().unwrap(), e[p + 22..p + 31].try_into().unwrap()); p += 22 + 16 * e[p] as usize; } }
        let t = c.raw(&c.enc[&hex16(&val("root")?[0])?])?; ensure!(&t[..4] == b"TSFM" && u32l(&t, 8) == 2, "índice raíz desconocido"); let mut o = u32l(&t, 4) as usize; c.root.reserve(2_000_000);
        while o + 17 < t.len() {
            let (n, loc, cf) = (u32l(&t, o) as usize, u32l(&t, o + 4), u32l(&t, o + 8) | u32l(&t, o + 12) | (t[o + 16] as u32) << 17); o += 17; let k = o + 4 * n; let mut id = u32::MAX;
            // 0x80 es español y 0x2 inglés.
            for i in 0..n { id = id.wrapping_add(1).wrapping_add(u32l(&t, o + 4 * i)); if loc & 0x82 != 0 { c.root.entry(id).or_insert(t[k + 16 * i..k + 16 * i + 16].try_into().unwrap()); } }
            o = k + 16 * n + if cf & 0x10000000 == 0 { 8 * n } else { 0 };
        }
        Ok(c)
    }
    fn raw(&self, k: &[u8]) -> Result<Vec<u8>> {
        let (a, o, n) = *self.idx.get(k).context("no está instalado")?; let mut fs = self.files.borrow_mut();
        if let std::collections::hash_map::Entry::Vacant(v) = fs.entry(a) { v.insert(File::open(self.data.join("data").join(format!("data.{a:03}")))?); }
        let f = fs.get_mut(&a).unwrap(); let mut b = vec![0; n as usize - 30]; f.seek(SeekFrom::Start(o as u64 + 30))?; f.read_exact(&mut b)?; blte(&b)
    }
    pub fn has(&self, id: u32) -> bool { self.root.get(&id).and_then(|k| self.enc.get(k)).is_some_and(|e| self.idx.contains_key(e)) }
    pub fn get(&self, id: u32) -> Result<Vec<u8>> { let k = self.root.get(&id).with_context(|| format!("archivo {id} desconocido"))?; self.raw(self.enc.get(k).with_context(|| format!("archivo {id} sin contenido"))?).with_context(|| format!("archivo {id}")) }
    /// Tablas cuyo número está en el tramo, mirando solo el principio de cada archivo.
    pub fn tables(&self, a: u32, z: u32) -> Vec<(u32, u32)> {
        let mut v: Vec<_> = self.ids().into_iter().filter(|i| (a..z).contains(i)).filter_map(|i| { let e = self.idx.get(self.enc.get(&self.root[&i])?)?; Some((e.0, e.1, e.2, i)) }).collect(); v.sort(); let mut out = vec![];
        for (f, o, n, i) in v { let mut fs = self.files.borrow_mut(); let Ok(h) = File::open(self.data.join("data").join(format!("data.{f:03}"))) else { continue }; let h = fs.entry(f).or_insert(h); let mut b = vec![0; (n as usize).min(2048)]; if h.seek(SeekFrom::Start(o as u64)).is_err() || h.read_exact(&mut b).is_err() || b.len() < 60 { continue; } let b = &b[30..]; let hs = be32(b, 4) as usize; let Some(c) = b.get(hs.max(8)..) else { continue }; let mut w = [0u8; 160]; let ok = match c.first() { Some(b'N') => c.get(1..161).map(|x| w.copy_from_slice(x)).is_some(), Some(b'Z') => flate2::read::ZlibDecoder::new(&c[1..]).read_exact(&mut w).is_ok(), _ => false }; if ok && &w[..4] == b"WDC5" { out.push((i, u32l(&w, 136 + 16))); } }
        out
    }
    pub fn ids(&self) -> Vec<u32> { let mut v: Vec<_> = self.root.keys().copied().collect(); v.sort(); v }
    /// Edificios (raíces WMO) instalados: número, grupos y caja. Mira solo el principio de cada archivo, con varios hilos.
    pub fn buildings(&self) -> Vec<(u32, u32, [f32; 6])> {
        let mut v: Vec<_> = self.root.iter().filter_map(|(i, k)| { let e = self.idx.get(self.enc.get(k)?)?; Some((e.0, e.1, e.2, *i)) }).collect(); v.sort(); let dir = self.data.join("data"); let next = std::sync::atomic::AtomicUsize::new(0); let parts: Vec<_> = v.chunk_by(|a, b| a.0 == b.0).collect();
        let look = |p: &[(u16, u32, u32, u32)]| -> Vec<(u32, u32, [f32; 6])> { let Ok(mut h) = File::open(dir.join(format!("data.{:03}", p[0].0))) else { return vec![] }; let mut out = vec![];
            for (_, o, n, i) in p { if *n < 200 { continue; } let mut b = [0u8; 1500]; let m = (*n as usize).min(1500); if h.seek(SeekFrom::Start(*o as u64)).is_err() || h.read_exact(&mut b[..m]).is_err() { continue; } let b = &b[30..m]; let hs = be32(b, 4) as usize; let Some(c) = b.get(hs.max(8)..) else { continue }; let mut w = [0u8; 84];
                let ok = match c.first() { Some(b'N') => c.get(1..85).map(|x| w.copy_from_slice(x)).is_some(), Some(b'Z') => { let mut z = flate2::read::ZlibDecoder::new(&c[1..]); z.read_exact(&mut w[..4]).is_ok() && &w[..4] == b"REVM" && z.read_exact(&mut w[4..]).is_ok() } _ => false };
                if ok && &w[..4] == b"REVM" && &w[12..16] == b"DHOM" { out.push((*i, u32l(&w, 24), [0, 1, 2, 3, 4, 5].map(|k| f32l(&w, 56 + k * 4)))); } } out };
        let mut out: Vec<_> = std::thread::scope(|s| { let t: Vec<_> = (0..6).map(|_| s.spawn(|| { let mut o = vec![]; loop { let k = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); let Some(p) = parts.get(k) else { return o }; o.extend(look(p)); } })).collect(); t.into_iter().flat_map(|t| t.join().unwrap()).collect() }); out.sort_by_key(|x| x.0); out
    }
}

struct Col { off: usize, bits: usize, kind: u32, v: [u32; 3], elem: usize, pal: usize, common: HashMap<u32, u32> }
/// Tabla DB2: cada fila es (bytes del registro, inicio del registro para textos).
pub struct Db2 { cols: Vec<Col>, rows: HashMap<u32, (Vec<u8>, u32)>, pallet: Vec<u8>, pub hash: u32, text: Vec<u8>, at: HashMap<u32, (usize, usize)>, body: usize }

impl Db2 {
    pub fn parse(b: &[u8]) -> Result<Self> {
        ensure!(b.len() > 200 && &b[..4] == b"WDC5", "no es una tabla WDC5"); let h = |i: usize| u32l(b, 136 + i * 4) as usize;
        let (rsize, flags, idx) = (h(2), u16l(b, 136 + 36), u16l(b, 136 + 38) as usize); let (ncol, info, com, pal, nsec) = (h(10), h(13), h(14), h(15), h(16));
        let mut p = 136 + 17 * 4; let secs: Vec<Vec<usize>> = (0..nsec).map(|i| (0..10).map(|k| u32l(b, p + i * 40 + k * 4) as usize).collect()).collect(); p += nsec * 40;
        let fs = p; p += ncol * 4; let si = p; p += info; let pallet = b[p..p + pal].to_vec(); p += pal; let mut cp = p; p += com; let _ = p; let mut po = 0;
        let cols: Vec<Col> = (0..info / 24).map(|i| { let q = si + i * 24; let extra = u32l(b, q + 4) as usize; let kind = u32l(b, q + 8);
            let mut c = Col { off: u16l(b, q) as usize, bits: u16l(b, q + 2) as usize, kind, v: [u32l(b, q + 12), u32l(b, q + 16), u32l(b, q + 20)], elem: (32 - u16l(b, fs + i * 4) as i16 as i32).max(8) as usize, pal: po, common: HashMap::new() };
            if kind == 3 || kind == 4 { po += extra; } if kind == 2 { for k in 0..extra / 8 { c.common.insert(u32l(b, cp + k * 8), u32l(b, cp + k * 8 + 4)); } cp += extra; } c }).collect();
        let mut t = Db2 { cols, rows: HashMap::new(), pallet, hash: h(4) as u32, text: vec![], at: HashMap::new(), body: secs.iter().map(|s| s[3]).sum::<usize>() * rsize };
        for s in &secs { if flags & 1 == 0 { t.text.extend_from_slice(&b[s[2] + s[3] * rsize..s[2] + s[3] * rsize + s[4]]); } } let mut first = 0;
        for s in &secs { let base = first; first += s[3]; let (off, n, st, oend, ids, rel, nmap, ncopy) = (s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9]);
            if (s[0] != 0 || s[1] != 0) && b.get(off..off + rsize.min(64)).is_none_or(|x| x.iter().all(|v| *v == 0)) { continue; }
            if flags & 1 != 0 { continue; } // Tablas de longitud variable: aquí no hacen falta.
            let _ = (oend, nmap); let list = off + n * rsize + st; let copy = list + ids; let relo = copy + ncopy * 8; let mut fk = HashMap::new();
            if rel > 0 { for k in 0..u32l(b, relo) as usize { fk.insert(u32l(b, relo + 12 + k * 8 + 4), u32l(b, relo + 12 + k * 8)); } }
            for i in 0..n { let r = b[off + i * rsize..off + (i + 1) * rsize].to_vec(); let id = if ids > 0 { u32l(b, list + i * 4) } else { t.raw(&r, idx, 0, 0) }; t.at.insert(id, (base + i, rsize)); t.rows.insert(id, (r, fk.get(&(i as u32)).copied().unwrap_or(0))); }
            for k in 0..ncopy { let (new, old) = (u32l(b, copy + k * 8), u32l(b, copy + k * 8 + 4)); if let Some(a) = t.at.get(&old).copied() { t.at.insert(new, a); } if let Some(r) = t.rows.get(&old).cloned() { t.rows.insert(new, r); } }
        } Ok(t)
    }
    fn raw(&self, r: &[u8], c: usize, k: usize, id: u32) -> u32 {
        let Some(c) = self.cols.get(c) else { return 0 }; let bits = |o: usize, n: usize| -> u32 { let mut v = 0u64; for i in 0..8 { v |= (*r.get(o / 8 + i).unwrap_or(&0) as u64) << (8 * i); } ((v >> (o % 8)) & ((1u64 << n) - 1)) as u32 };
        match c.kind { 0 => bits(c.off + k * c.elem, c.elem.min(32)), 1 => bits(c.off, c.bits), 5 => { let v = bits(c.off, c.bits); if c.bits < 32 && v >> (c.bits - 1) & 1 != 0 { v | !0u32 << c.bits } else { v } } 2 => c.common.get(&id).copied().unwrap_or(c.v[0]),
            3 => u32l(&self.pallet, c.pal + bits(c.off, c.bits) as usize * 4), 4 => u32l(&self.pallet, c.pal + (bits(c.off, c.bits) as usize * c.v[2] as usize + k) * 4), _ => 0 }
    }
    pub fn n(&self, id: u32, c: usize, k: usize) -> u32 { if c >= self.cols.len() { return 0; } self.rows.get(&id).map_or(0, |r| self.raw(&r.0, c, k, id)) }
    pub fn text(&self, id: u32, c: usize) -> String { let v = self.n(id, c, 0) as usize; let Some((i, r)) = self.at.get(&id) else { return String::new() }; let Some(p) = (i * r + self.cols[c].off / 8 + v).checked_sub(self.body).filter(|p| v > 0 && *p < self.text.len()) else { return String::new() }; let e = self.text[p..].iter().position(|x| *x == 0).unwrap_or(0); String::from_utf8_lossy(&self.text[p..p + e]).into_owned() }
    pub fn rel(&self, id: u32) -> u32 { self.rows.get(&id).map_or(0, |r| r.1) }
    pub fn has(&self, id: u32) -> bool { self.rows.contains_key(&id) }
    pub fn ids(&self) -> impl Iterator<Item = u32> + '_ { self.rows.keys().copied() }
    pub fn row(&self, id: u32) -> String { let Some(_) = self.rows.get(&id) else { return "-".into() }; (0..self.cols.len()).map(|c| { let q = &self.cols[c]; let m = match q.kind { 0 => (q.bits / q.elem).max(1), 4 => q.v[2] as usize, _ => 1 }; let v: Vec<_> = (0..m).map(|k| { let x = self.n(id, c, k); let f = f32::from_bits(x); if x > 0xffff0000 { (x as i32).to_string() } else if x > 0x30000000 && f.abs() < 1e6 { format!("{f:.2}") } else { x.to_string() } }).collect(); format!("{c}:{}", v.join(",")) }).collect::<Vec<_>>().join(" ") + &format!(" rel:{}", self.rel(id)) }
    pub fn len(&self) -> usize { self.rows.len() }
}
