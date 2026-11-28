// PelisJuanita para Kino. Solo películas y series.
// Token: sha256(cert:paquete::seed:minutoEpoch).minutoEpoch
// Servidores: base64(base64) -> AES-256-CBC (llave e IV fijos del sitio)

const VERSION_PLUGIN = "1.2.1";

const BASE = "https://pelisjuanita.com/tv/app";
const ORIGEN = "https://pelisjuanita.com";
const CERT = "9381e4d77c1d42a3d02472331249bed8e76a8df6af7082214ea8fcfc30aa653d";
const PKG  = "com.pelisjuanita.app";
const VK   = "TuClaveSecretaSuperSeguraParaServidores2026!#".slice(0, 32);
const KK   = "1234567890123456";
const UA   = "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Mobile Safari/537.36";
const HDR  = { "User-Agent": UA, Accept: "application/json" };
const SEED_TTL = 3600000;
const MAX_ALT  = 8;
const MAX_INTENTOS = 6;
const ESPERA_FALLO = 600000;
const MAX_PAGINAS_HOME = 6;
const MAX_POR_FILA = 100;
const SOCIAL   = "kinotvapp/kino-social";
const SHEET    = "compartir";

const BUENOS = /vimeus|vimeos|callistanise|vidhide|voe\.sx|streamtape|hglink|hanerix/i;
const MALOS  = /waaw|filemoon|bysesukior|seriesplayer|savefiles|morencius/i;

const GEN = {
  accion: "accion", "acción": "accion", comedia: "comedia", drama: "drama",
  terror: "terror", miedo: "terror", animacion: "animacion", "animación": "animacion",
  anime: "anime", documental: "documental", documentales: "documentales",
  romance: "romance", "ciencia ficcion": "ciencia-ficcion", "ciencia ficción": "ciencia-ficcion",
  thriller: "suspenso", suspenso: "suspenso", intriga: "suspenso",
  infantil: "infantil", familia: "familia", musica: "musical", "música": "musical",
  musical: "musical", deportes: "deportes", deportivo: "deportivo",
  guerra: "belica", belica: "belica", "bélica": "belica", western: "western",
  misterio: "misterio", fantasia: "fantasia", "fantasía": "fantasia",
  crimen: "crimen", policial: "crimen", aventura: "aventura", historia: "historia",
  biografia: "biografia", "biografía": "biografia", reality: "reality",
  clasicos: "clasicos", "clásicos": "clasicos", noticias: "noticias",
  entretenimiento: "entretenimiento", shonen: "shonen", isekai: "isekai",
  mecha: "mecha", escolar: "escolar"
};

let cache = { filas: null, mapa: null, detalle: null, error: null };
let lista = { ref: null, items: [], next: undefined };

function enc(v) { return encodeURIComponent(String(v)); }
function en(ctx) { return String((ctx && ctx.lang) || kino.lang || "").startsWith("en"); }
function t(es, ingles, ctx) { return en(ctx) ? ingles : es; }
function idSeguro(s) { return String(s || "").replace(/[^A-Za-z0-9._~-]/g, "-").slice(0, 110) || "x"; }
function hostDe(u) { const m = /^https?:\/\/([^\/?#]+)/i.exec(String(u || "")); return m ? m[1].toLowerCase() : ""; }

/* ---------- token ---------- */

async function seed() {
  const guardado = await kino.storage.get("seed");
  const cuando = Number(await kino.storage.get("seed_at")) || 0;
  if (guardado && Date.now() - cuando < SEED_TTL) return guardado;
  let s = "pj_sec_seed_2026_init";
  try {
    const r = await kino.fetch(BASE + "/version.php", { headers: HDR, timeoutMs: 12000 });
    if (r.ok) {
      const j = r.json();
      if (j && j.sec_seed) s = String(j.sec_seed);
    }
  } catch (e) {}
  await kino.storage.set("seed", s);
  await kino.storage.set("seed_at", String(Date.now()));
  return s;
}

async function token() {
  const s = await seed();
  const min = Math.floor(Date.now() / 60000);
  const h = await kino.crypto.hash("sha256", CERT + ":" + PKG + "::" + s + ":" + min);
  return "app_version=8&pj_token=" + enc(h + "." + min);
}

async function api(ruta, extra) {
  await kino.sleep(0);
  for (let i = 0; i < 2; i++) {
    const url = BASE + "/" + ruta + (extra ? "&" + extra : "") + "&" + (await token());
    const r = await kino.fetch(url, { headers: HDR, timeoutMs: 12000 });
    if (r.status === 403) {
      await kino.storage.set("seed", "");
      await kino.storage.set("seed_at", "0");
      continue;
    }
    if (!r.ok) throw kino.error("unavailable", ruta + " " + r.status);
    return r.json();
  }
  throw kino.error("auth_required", "token");
}

/* ---------- utilidades ---------- */

function poster(p) {
  if (!p) return undefined;
  const s = String(p).trim();
  if (!s) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  return ORIGEN + (s.charAt(0) === "/" ? s : "/" + s);
}

function generos(txt) {
  if (!txt) return undefined;
  const out = [];
  for (const g of String(txt).split(/[,/|]/)) {
    const k = GEN[g.trim().toLowerCase()];
    if (k && out.indexOf(k) < 0 && out.length < 5) out.push(k);
  }
  return out.length ? out : undefined;
}

function generoFila(cat) {
  const c = String(cat || "").toLowerCase();
  const exacto = GEN[c.trim()];
  if (exacto) return exacto;
  for (const k in GEN) {
    if (k.length > 3 && c.indexOf(k) >= 0) return GEN[k];
  }
  if (c.indexOf("serie") >= 0) return "series";
  return "peliculas";
}

function item(d) {
  const serie = String(d.tipo || "").toUpperCase() === "SERIES";
  const slug = String(d.slug || d.id || "");
  if (!slug) return null;
  const anio = String(d.fecha_estreno || d["año"] || "").slice(0, 4);
  const it = {
    id: (serie ? "s-" : "m-") + idSeguro(slug),
    ref: (serie ? "s:" : "m:") + slug,
    title: d.titulo || d.nombre || "Sin título",
    kind: serie ? "series" : "movie",
    poster: poster(d.img_frente || d.img_fondo),
    plot: d.sinopsis || undefined,
    genres: generos(d.genero),
    ids: d.TMDbId ? { tmdb: Number(d.TMDbId) || undefined } : undefined
  };
  if (anio && Number(anio) > 1880) it.year = Number(anio);
  if (d.es_adulto === 1 || d.es_adulto === "1") it.adult = true;
  return it;
}

/* ---------- servidores ---------- */

function nombreServidor(s, i) {
  const a = String((s && s.server_name) || "").trim();
  if (a && a.toLowerCase() !== "unknown") return a;
  const b = String((s && s.ServerName) || "").trim();
  if (b && b.toLowerCase() !== "unknown") return b;
  const c = String((s && (s.nombre || s.name || s.label || s.titulo)) || "").trim();
  return c || "Servidor " + (i + 1);
}

function urlServidor(s) {
  if (typeof s === "string") return s.trim();
  if (!s) return "";
  const campos = ["url", "enlace", "link", "servidor", "embed", "file", "server_url", "iframe", "stream", "player"];
  for (const k of campos) {
    const v = s[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function idiomaServidor(s) {
  return String((s && (s.idioma || s.language || s.lang)) || "").trim();
}

async function descifrarTexto(txt) {
  const limpio = String(txt).replace(/\s+/g, "");
  const intentos = [];
  try {
    const una = atob(limpio);
    if (una) intentos.push(una);
  } catch (e) {}
  intentos.push(limpio);

  let ultimo = null;
  for (const data of intentos) {
    try {
      const plano = await kino.crypto.decrypt("aes-256-cbc", {
        key: VK, iv: KK, data,
        keyEncoding: "utf8", ivEncoding: "utf8",
        inputEncoding: "base64", outputEncoding: "utf8"
      });
      let arr = null;
      try {
        const j = JSON.parse(plano);
        if (Array.isArray(j)) arr = j;
        else if (j && Array.isArray(j.servidores)) arr = j.servidores;
        else if (j) arr = [j];
      } catch (e) {
        const urls = String(plano || "").match(/https?:\/\/[^\s"'<>\\]+/g) || [];
        arr = urls.length ? urls : null;
      }
      if (arr && arr.length) return arr;
    } catch (e) {
      ultimo = e;
    }
  }
  if (ultimo) kino.log("descifrado: " + (ultimo.name || "") + " " + (ultimo.message || String(ultimo)));
  throw kino.error("unavailable", "descifrado");
}

async function decifrar(txt) {
  await kino.sleep(0);
  if (!txt) return [];
  let crudos = [];
  if (Array.isArray(txt)) {
    if (!txt.length) return [];
    if (typeof txt[0] !== "string") crudos = txt;
    else {
      for (const s of txt) {
        try { crudos.push(...(await descifrarTexto(s))); } catch (e) {}
      }
    }
  } else if (typeof txt === "string") {
    crudos = await descifrarTexto(txt);
  } else if (typeof txt === "object") {
    crudos = [txt];
  }
  const out = [];
  for (let i = 0; i < crudos.length; i++) {
    const url = urlServidor(crudos[i]);
    if (!url) continue;
    const n = { nombre: nombreServidor(crudos[i], i), url };
    const id = idiomaServidor(crudos[i]);
    if (id) n.idioma = id;
    out.push(n);
  }
  return out;
}

function esDirecto(url) {
  return /\.(m3u8|mp4|mkv|webm|m4v|mov)(\?|$)/i.test(url);
}

function esM3u8(url) {
  return /\.m3u8(\?|$)/i.test(url);
}

function esHls(url) {
  return esM3u8(url) || /\/hls\d*\//i.test(url) || /\/playlist/i.test(url) || /\/manifest/i.test(url) || /\.txt(\?|$)/i.test(url);
}

function mimeDe(url, dado) {
  if (esHls(url)) return "application/x-mpegURL";
  if (/\.mp4(\?|$)/i.test(url)) return "video/mp4";
  if (/\.mkv(\?|$)/i.test(url)) return "video/x-matroska";
  if (/\.webm(\?|$)/i.test(url)) return "video/webm";
  if (dado) return dado;
  return "video/mp4";
}

function esBasura(url) {
  return /imasdk|ads-twitter|doubleclick|google-analytics|jwpltx|googletag|pubads|prebid|\/vast|banner|pixel|analytics/i.test(url);
}

function limpiarHeaders(h) {
  if (!h) return undefined;
  const out = {};
  for (const k of ["Referer", "Origin", "User-Agent", "Cookie", "Accept", "Accept-Language"]) {
    if (typeof h[k] === "string" && h[k]) out[k] = h[k];
  }
  return Object.keys(out).length ? out : undefined;
}

// El CDN exige el Referer del reproductor real: si la captura trae Origin, ese manda.
function cabecerasDe(cap, embedUrl) {
  const h = limpiarHeaders(cap && cap.headers) || {};
  if (!h.Referer) {
    const org = h.Origin && /^https?:\/\//i.test(h.Origin) ? h.Origin.replace(/\/+$/, "") + "/" : "";
    h.Referer = org || String(embedUrl || "");
  }
  if (!h.Origin && h.Referer) {
    const m = /^(https?:\/\/[^\/?#]+)/i.exec(h.Referer);
    if (m) h.Origin = m[1];
  }
  if (!h["User-Agent"]) h["User-Agent"] = UA;
  return h;
}

// Abre el stream como lo hará el reproductor: si no contesta o no es un manifiesto, no sirve.
async function probar(s) {
  try {
    const r = await kino.fetch(s.url, { headers: s.headers || {}, timeoutMs: 4500 });
    if (!r.ok) { kino.log("verifica NO http " + r.status + " " + hostDe(s.url)); return false; }
    if (!esHls(s.url)) return true;
    const cuerpo = String(await r.text()).slice(0, 300);
    if (/#EXTM3U/.test(cuerpo)) return true;
    kino.log("verifica NO no es manifiesto " + hostDe(s.url));
    return false;
  } catch (e) {
    kino.log("verifica NO error " + String((e && e.code) || (e && e.message) || e).slice(0, 40));
    return false;
  }
}

function puntosDe(r, nombre) {
  const v = r[nombre];
  if (typeof v === "number") return v;
  return (v && Number(v.p)) || 0;
}

function falloDe(r, nombre) {
  const v = r[nombre];
  return (v && Number(v.f)) || 0;
}

async function cargarRank() {
  try {
    const s = await kino.storage.get("rank");
    return s ? JSON.parse(s) : {};
  } catch (e) {
    return {};
  }
}

async function guardarRank(r) {
  try {
    const claves_ = Object.keys(r);
    if (claves_.length > 60) {
      claves_.sort((a, b) => puntosDe(r, b) - puntosDe(r, a));
      const podado = {};
      for (const k of claves_.slice(0, 60)) podado[k] = r[k];
      r = podado;
    }
    await kino.storage.set("rank", JSON.stringify(r));
  } catch (e) {}
}

function prioridad(nombre, url) {
  const txt = String(nombre || "") + " " + String(url || "");
  let p = 0;
  if (esM3u8(url)) p += 4;
  else if (esHls(url)) p += 2;
  else if (esDirecto(url)) p += 1;
  if (BUENOS.test(txt)) p += 2;
  if (MALOS.test(txt)) p -= 3;
  return p;
}

function claveDe(s) { return s.nombre + "|" + hostDe(s.url); }

function puntajeDe(rank, s) {
  const k = claveDe(s);
  let p = prioridad(s.nombre, s.url) + puntosDe(rank, k);
  const f = falloDe(rank, k);
  if (f && Date.now() - f < ESPERA_FALLO) p -= 6;
  return p;
}

function recolectar(r, out, hondura) {
  if (!r || (hondura || 0) > 4) return;
  if (typeof r === "string") {
    if (/^https?:\/\//i.test(r)) out.push({ url: r });
    return;
  }
  if (Array.isArray(r)) {
    for (const x of r) recolectar(x, out, (hondura || 0) + 1);
    return;
  }
  if (typeof r !== "object") return;
  if (typeof r.url === "string" && r.url) {
    out.push({ url: r.url, headers: r.headers, mime: r.mime });
  }
  for (const k of ["urls", "media", "items", "requests", "streams", "sources", "data"]) {
    if (r[k]) recolectar(r[k], out, (hondura || 0) + 1);
  }
}

async function capturar(url) {
  await kino.sleep(0);
  const r = await kino.browser.capture(url, {
    captureAll: kino.browser.captureAll === true,
    timeoutMs: 7000
  });
  try { kino.log("cruda " + JSON.stringify(r).slice(0, 260)); } catch (e) {}

  const cands = [];
  recolectar(r, cands, 0);

  const vistos = {};
  const buenos = [];
  for (const c of cands) {
    if (!c.url || vistos[c.url]) continue;
    vistos[c.url] = true;
    if (esBasura(c.url)) continue;
    kino.log("cand " + String(c.url).slice(0, 150));
    buenos.push(c);
  }
  if (!buenos.length) return null;
  const pref =
    buenos.find((c) => esM3u8(c.url)) ||
    buenos.find((c) => esHls(c.url)) ||
    buenos.find((c) => esDirecto(c.url));
  return pref || buenos[0];
}

/* ---------- catálogo ---------- */

export async function home() {
  await kino.sleep(0);
  const mapa = {};
  const orden = [];
  const vistos = {};
  const inicio = Date.now();

  for (let pag = 1; pag <= MAX_PAGINAS_HOME; pag++) {
    if (Date.now() - inicio > 12000) break;
    const j = await api("home.php?q=&pagina=" + pag);
    const secs = (j && j.sections) || [];
    if (!secs.length) break;
    let nuevos = 0;
    for (const sec of secs) {
      const key = idSeguro(sec.categoria || "x");
      if (!vistos[key]) {
        vistos[key] = { title: sec.categoria || "Fila", genre: generoFila(sec.categoria) };
        orden.push(key);
        mapa[key] = [];
      }
      for (const d of sec.data || []) {
        const it = item(d);
        if (!it) continue;
        if (mapa[key].some((x) => x.id === it.id)) continue;
        mapa[key].push(it);
        nuevos++;
      }
    }
    if (!nuevos) break;
  }

  const filas = [];
  for (const key of orden) {
    const items = mapa[key].slice(0, MAX_POR_FILA);
    if (!items.length) continue;
    filas.push({
      id: "fila-" + key.slice(0, 30),
      title: vistos[key].title,
      genre: vistos[key].genre,
      ref: "f:" + key,
      items
    });
    if (filas.length >= 20) break;
  }
  return filas;
}

export async function browse(ref, cursor) {
  await kino.sleep(0);
  const key = String(ref || "").replace(/^f:/, "");
  const desde = Number(cursor) || 0;
  const inicio = Date.now();
  const items = [];
  for (let pag = 1; pag <= MAX_PAGINAS_HOME; pag++) {
    if (Date.now() - inicio > 12000) break;
    const j = await api("home.php?q=&pagina=" + pag);
    const sec = ((j && j.sections) || []).find((s) => idSeguro(s.categoria || "x") === key);
    if (!sec) continue;
    for (const d of sec.data || []) {
      const it = item(d);
      if (!it) continue;
      if (items.some((x) => x.id === it.id)) continue;
      items.push(it);
    }
    if (items.length > desde + 100) break;
  }
  const out = { items: items.slice(desde, desde + 60) };
  if (items.length > desde + 60) out.next = String(desde + 60);
  return out;
}

export async function search({ query, cursor }) {
  await kino.sleep(0);
  const q = String(query || "").trim();
  if (!q) return { items: [] };
  const pag = Number(cursor) || 1;
  const j = await api("buscar.php?q=" + enc(q) + "&pagina=" + pag);
  const items = [];
  for (const d of (j && j.datos) || []) {
    const it = item(d);
    if (!it) continue;
    items.push(it);
    if (items.length >= 100) break;
  }
  const total = Number(j && j.total_paginas) || 1;
  const out = { items };
  if (pag < total && items.length) out.next = String(pag + 1);
  return out;
}

export async function episodes(ref) {
  await kino.sleep(0);
  const slug = String(ref || "").split(":")[1];
  if (!slug) return { episodes: [] };
  const inicio = Date.now();
  const det = await api("series.php?slug=" + enc(slug));
  const d = (det && det.datos) || det || {};
  const n = Number(d.temporadas) || 1;
  const out = [];
  for (let t = 1; t <= Math.min(n, 20); t++) {
    if (Date.now() - inicio > 12000) break;
    const j = await api("series.php?slug=" + enc(slug) + "&t=" + t);
    const eps = (j && (j.episodios || (j.datos && j.datos.episodios))) || [];
    let pos = 0;
    for (const e of eps) {
      pos++;
      const num = Math.min(Math.max(Number(e.numero || e.episodio || pos) || pos, 1), 99999);
      out.push({
        season: t,
        number: num,
        ref: "s:" + slug + ":" + t + ":" + num,
        title: e.titulo || undefined
      });
      if (out.length >= 5000) return { episodes: out };
    }
  }
  return { episodes: out };
}

/* ---------- reproducción ---------- */

async function detalle(ref) {
  const p = String(ref || "").split(":");
  if (p[0] === "m" && p[1]) return api("movies.php?slug=" + enc(p[1]));
  if (p[0] === "s" && p[1]) {
    if (p[3]) return api("series.php?slug=" + enc(p[1]) + "&t=" + enc(p[2]) + "&e=" + enc(p[3]));
    return api("series.php?slug=" + enc(p[1]));
  }
  throw kino.error("not_found", "ref");
}

export async function prepare(ref) {
  await kino.sleep(0);
  const base = String(ref || "").split("#")[0];
  try { await detalle(base); } catch (e) {}
  return true;
}

export async function resolve(ref) {
  await kino.sleep(0);
  const partes = String(ref || "").split("#");
  const base = partes[0];
  const pedido = Number(partes[1]) || 0;
  kino.log("resolve v" + VERSION_PLUGIN + " pedido=" + pedido + " ref=" + base);

  const det = await detalle(base);
  const d = (det && (det.datos || det)) || {};
  const lista_ = await decifrar(d.servidores);
  kino.log("servidores " + lista_.length);
  if (!lista_.length) {
    throw kino.error("unavailable", "sin servidores", {
      userMessage: t("No hay ningún servidor disponible para este título.", "There is no server available for this title.")
    });
  }

  const rank = await cargarRank();
  const etiqueta = (s) => s.idioma ? s.nombre + " (" + s.idioma + ")" : s.nombre;

  const todas = [];
  for (let i = 0; i < lista_.length; i++) {
    todas.push({ i, label: etiqueta(lista_[i]), ref: base + "#" + i });
  }
  todas.sort((a, b) => puntajeDe(rank, lista_[b.i]) - puntajeDe(rank, lista_[a.i]));

  // El pedido va primero; el resto por puntaje. Se marcan para no repetir el índice 0.
  const orden = [];
  const usados = {};
  if (pedido > 0 && lista_[pedido]) { orden.push(pedido); usados[pedido] = 1; }
  for (const t of todas) {
    if (usados[t.i]) continue;
    if (orden.length >= MAX_INTENTOS) break;
    orden.push(t.i);
    usados[t.i] = 1;
  }

  const limite = Date.now() + 17000;
  let muerto = false;

  for (const i of orden) {
    if (muerto || Date.now() > limite) break;
    const s = lista_[i];
    if (!s || !s.url) continue;
    kino.log("intento " + i + " " + s.nombre);

    let stream = null;
    if (esDirecto(s.url)) {
      stream = { url: s.url, mime: mimeDe(s.url) };
    } else {
      try {
        const cap = await capturar(s.url);
        if (cap) {
          stream = { url: cap.url, mime: mimeDe(cap.url, cap.mime) };
          stream.headers = cabecerasDe(cap, s.url);
        }
      } catch (e) {
        const cod = String((e && (e.code || e.message)) || "");
        kino.log("fallo " + i + ": " + cod);
        if (cod.indexOf("not_allowed") >= 0) muerto = true;
      }
    }

    if (stream) {
      const abre = await probar(stream);
      if (!abre) {
        rank[claveDe(s)] = { p: Math.max(puntosDe(rank, claveDe(s)) - 1, -20), f: Date.now() };
        continue;
      }
      rank[claveDe(s)] = { p: Math.min(puntosDe(rank, claveDe(s)) + 1, 20), f: 0 };
      await guardarRank(rank);
      const alt = todas.filter((x) => x.i !== i).slice(0, MAX_ALT).map((x) => ({ label: x.label, ref: x.ref }));
      if (alt.length) stream.alternatives = alt;
      kino.log("elegido " + i + " " + String(stream.url).slice(0, 150));
      return stream;
    }

    rank[claveDe(s)] = { p: Math.max(puntosDe(rank, claveDe(s)) - 1, -20), f: Date.now() };
  }

  await guardarRank(rank);

  throw kino.error("unavailable", "sin captura", {
    userMessage: t("No se pudo abrir el video. Prueba otro servidor.", "The video would not open. Try another server.")
  });
}

/* ---------- compartir ---------- */

async function enviarCompartir(v, share, installed, ctx) {
  await kino.sleep(0);
  const texto = String(v.shareText || "").trim().slice(0, 500);
  const conTitulo = !!share && v.shareTitle !== false;
  if (!texto && !conTitulo) {
    return { toast: t("Escribe algo o adjunta el título.", "Write something or attach the title.", ctx) };
  }
  if (typeof kino.plugins !== "object") {
    return { toast: t("Actualiza Kino para compartir en Kino Social.", "Update Kino to share on Kino Social.", ctx) };
  }
  const arg = { from: "PelisJuanita" };
  if (texto) arg.text = texto;
  if (conTitulo) arg.title = { kind: share.kind === "series" ? "series" : "movie", tmdb: Number(share.tmdb) };
  try {
    await kino.plugins.call("social", "share", arg);
    return {
      ui: [{ close: SHEET }],
      state: { share: null },
      toast: t("Listo: tienes el borrador en Kino Social para revisarlo y publicarlo.",
               "Done: the draft waits in Kino Social for you to review and publish it.", ctx)
    };
  } catch (e) {
    const code = e && e.code;
    if (code === "provider_missing" && (!installed || installed[SOCIAL] !== true)) {
      return {
        ui: [{ close: SHEET }],
        go: { installPlugin: { repo: SOCIAL } },
        toast: t("Instala Kino Social para compartir.", "Install Kino Social to share.", ctx)
      };
    }
    if (code === "provider_missing") {
      return { toast: t("Kino Social está apagado o le falta configurarse: revísalo en Plugins.",
                        "Kino Social is off or needs setting up: check it in Plugins.", ctx) };
    }
    if (code === "not_declared") {
      return { toast: t("Actualiza Kino Social para compartir.", "Update Kino Social to share.", ctx) };
    }
    return { toast: t("No se pudo enviar a Kino Social. Inténtalo de nuevo.",
                      "Could not send to Kino Social. Try again.", ctx) };
  }
}

function hojaCompartir(share, ctx) {
  const hijos = [
    {
      type: "TextField", key: "shareText", multiline: true, maxLines: 6, maxLength: 500,
      labelText: t("Qué quieres contar", "What do you want to say", ctx),
      labelTextEn: "What do you want to say"
    }
  ];
  if (share) {
    hijos.push({
      type: "Switch", key: "shareTitle", value: true,
      labelText: t("Adjuntar el título", "Attach the title", ctx),
      labelTextEn: "Attach the title"
    });
  }
  hijos.push({
    type: "Text", style: "caption", color: "muted",
    text: "Llega a Kino Social como borrador: allá lo revisas y lo publicas.",
    textEn: "It reaches Kino Social as a draft: you review and post it there."
  });
  hijos.push({
    type: "ElevatedButton", key: "shareSend", icon: "send", submit: true,
    labelText: t("Enviar a Kino Social", "Send to Kino Social", ctx),
    labelTextEn: "Send to Kino Social"
  });
  return {
    type: "BottomSheet", key: SHEET,
    title: t("Compartir en Kino Social", "Share on Kino Social", ctx),
    titleEn: "Share on Kino Social",
    children: [{
      type: "Form", key: "shareForm", gap: 12,
      onSubmitted: { event: "sendShare", timeoutMs: 15000 },
      children: hijos
    }]
  };
}

/* ---------- pantalla ---------- */

function barra(titulo, ctx, opts) {
  const o = opts || {};
  const leading = o.back
    ? {
        type: "IconButton", icon: "arrow_back",
        labelText: t("Atrás", "Back", ctx), labelTextEn: "Back",
        onPressed: { event: "back" }
      }
    : {
        type: "IconButton", icon: "close",
        labelText: t("Cerrar", "Close", ctx), labelTextEn: "Close",
        onPressed: { close: true }
      };
  return {
    type: "AppBar", mergeWithKinoBar: true, dense: true,
    title: titulo, titleEn: o.titleEn, leading, actions: o.actions
  };
}

function esqueleto() {
  return { type: "Skeleton", shape: "block", height: 96 };
}

function filaTexto(txt) {
  return { type: "Text", text: txt, style: "h5", canRequestFocus: true };
}

function tarjeta(it) {
  return {
    type: "ListTile",
    leading: it.poster ? { type: "Image", url: it.poster, width: 56, aspect: "2:3", alt: it.title } : undefined,
    title: it.title + (it.year ? " (" + it.year + ")" : ""),
    subtitle: it.kind === "series" ? "Serie" : "Película",
    subtitleEn: it.kind === "series" ? "Series" : "Movie",
    onTap: { event: "detalle", arg: it.id }
  };
}

async function cargarHome() {
  cache.error = null;
  try {
    const filas = await home();
    const mapa = {};
    for (const f of filas) for (const it of f.items) mapa[it.id] = it;
    cache.filas = filas;
    cache.mapa = mapa;
  } catch (e) {
    cache.filas = null;
    cache.mapa = null;
    cache.error = (e && e.code) || "unavailable";
  }
}

async function cargarDetalle(ref, base) {
  cache.detalle = null;
  const det = await detalle(ref);
  const d = (det && (det.datos || det)) || {};
  const serie = String(ref).charAt(0) === "s";
  const info = {
    ref,
    titulo: d.titulo || d.nombre || (base && base.title) || t("Título", "Title"),
    kind: serie ? "series" : "movie",
    tmdb: Number(d.TMDbId) || (base && base.tmdb) || undefined,
    plot: d.sinopsis || undefined,
    poster: poster(d.img_frente || d.img_fondo),
    eps: []
  };
  if (serie) {
    try {
      const r = await episodes(ref);
      info.eps = (r && r.episodes) || [];
    } catch (e) {}
  }
  cache.detalle = info;
}

async function cargarLista(ref, cursor) {
  const r = await browse(ref, cursor);
  lista.ref = ref;
  lista.items = (cursor ? lista.items : []).concat((r && r.items) || []);
  lista.next = r && r.next;
}

function pantallaMain(ctx, state) {
  const kids = [];
  const filas = cache.filas;

  if (cache.error) {
    kids.push({
      type: "Text",
      text: t("No se pudo cargar el catálogo. Revisa tu conexión y vuelve a intentarlo.",
              "The catalog could not load. Check your connection and try again.", ctx),
      canRequestFocus: true
    });
    kids.push({
      type: "ElevatedButton",
      labelText: t("Reintentar", "Retry", ctx), labelTextEn: "Retry",
      onPressed: { event: "refresh" }
    });
  } else if (!filas) {
    kids.push(esqueleto(), esqueleto(), esqueleto());
  } else {
    kids.push({
      type: "Text",
      text: t("Películas y series en español. Toca un título para abrirlo.",
              "Movies and series in Spanish. Tap a title to open it.", ctx),
      canRequestFocus: true
    });
    for (const f of filas.slice(0, 10)) {
      kids.push(filaTexto(f.title));
      for (const it of f.items.slice(0, 12)) kids.push(tarjeta(it));
      if (f.items.length > 12) {
        kids.push({
          type: "TextButton",
          labelText: t("Ver más", "See more", ctx), labelTextEn: "See more",
          onPressed: { event: "verMas", arg: f.ref }
        });
      }
    }
  }

  return {
    type: "Scaffold",
    appBar: barra("PelisJuanita", ctx, {
      actions: [{
        type: "IconButton", key: "shareBar", icon: "share",
        labelText: t("Compartir", "Share", ctx), labelTextEn: "Share",
        onPressed: { event: "openShare", arg: "" }
      }]
    }),
    body: {
      type: "SingleChildScrollView",
      children: [{ type: "Column", padding: 16, gap: 12, children: kids }, hojaCompartir(state.share || null, ctx)]
    }
  };
}

function pantallaLista(ctx) {
  const kids = [];
  if (!lista.items.length) kids.push(esqueleto(), esqueleto());
  for (const it of lista.items) kids.push(tarjeta(it));
  if (lista.next) {
    kids.push({
      type: "ElevatedButton",
      labelText: t("Cargar más", "Load more", ctx), labelTextEn: "Load more",
      onPressed: { event: "masLista" }
    });
  }
  return {
    type: "Scaffold",
    appBar: barra(t("Lista", "List", ctx), ctx, { back: true }),
    body: { type: "SingleChildScrollView", children: [{ type: "Column", padding: 16, gap: 12, children: kids }] }
  };
}

function pantallaDetalle(ctx, state) {
  const info = cache.detalle;
  if (!info) {
    return {
      type: "Scaffold",
      appBar: barra(t("Detalle", "Detail", ctx), ctx, { back: true }),
      body: { type: "SingleChildScrollView", children: [esqueleto(), esqueleto()] }
    };
  }

  const kids = [];
  if (info.poster) kids.push({ type: "Image", url: info.poster, width: 140, aspect: "2:3", alt: info.titulo });
  kids.push({ type: "Text", text: info.titulo, style: "h3", canRequestFocus: true });
  kids.push({
    type: "Text",
    text: info.kind === "series" ? t("Serie", "Series", ctx) : t("Película", "Movie", ctx),
    canRequestFocus: true
  });
  if (info.plot) kids.push({ type: "Text", text: info.plot, canRequestFocus: true });
  kids.push({
    type: "ElevatedButton",
    labelText: t("Reproducir", "Play", ctx), labelTextEn: "Play", icon: "play",
    onPressed: { go: { play: { ref: info.ref, kind: info.kind, id: idSeguro(info.ref), title: info.titulo } } }
  });
  if (info.tmdb) {
    kids.push({
      type: "TextButton", icon: "share",
      labelText: t("Compartir", "Share", ctx), labelTextEn: "Share",
      onPressed: { event: "openShare", arg: "title" }
    });
  }

  if (info.eps.length) {
    kids.push(filaTexto(t("Capítulos", "Episodes", ctx)));
    for (const e of info.eps.slice(0, 150)) {
      kids.push({
        type: "ListTile",
        title: e.title || t("Capítulo ", "Episode ", ctx) + e.number,
        subtitle: t("Temporada ", "Season ", ctx) + e.season + " · " + t("Episodio ", "Episode ", ctx) + e.number,
        onTap: { go: { play: { ref: e.ref, kind: "episode", id: idSeguro(e.ref), title: e.title || info.titulo } } }
      });
    }
  }

  return {
    type: "Scaffold",
    appBar: barra(info.titulo, ctx, { back: true }),
    body: {
      type: "SingleChildScrollView",
      children: [{ type: "Column", padding: 16, gap: 12, children: kids }, hojaCompartir(state.share || null, ctx)]
    }
  };
}

export async function screen(ctx) {
  await kino.sleep(0);
  const c = ctx || {};
  const state = c.state || {};
  const ruta = (c.route && c.route.name) || "main";
  if (ruta === "detalle") return pantallaDetalle(c, state);
  if (ruta === "lista") return pantallaLista(c);
  return pantallaMain(c, state);
}

export async function screenEvent(ev) {
  await kino.sleep(0);
  const e = ev || {};
  const name = e.name;
  const arg = e.arg;
  const state = e.state || {};
  const installed = e.installed || {};
  const ruta = (e.route && e.route.name) || "main";

  if (name === "open") {
    if (ruta === "detalle") {
      const args = (e.route && e.route.args) || {};
      const ref = typeof args.ref === "string" ? args.ref : null;
      if (ref) {
        try { await cargarDetalle(ref, { title: args.title, tmdb: args.tmdb }); } catch (x) { cache.detalle = null; }
      }
    } else if (ruta === "lista") {
      const args = (e.route && e.route.args) || {};
      if (args.ref && !lista.items.length) {
        try { await cargarLista(String(args.ref), ""); } catch (x) {}
      }
    } else if (!cache.filas) {
      await cargarHome();
    }
    return { state: { listo: true } };
  }

  if (name === "refresh") {
    if (ruta === "detalle" && cache.detalle) {
      try { await cargarDetalle(cache.detalle.ref, cache.detalle); }
      catch (x) { return { toast: t("No se pudo cargar el título.", "The title could not load.", e) }; }
      return { state: { listo: true } };
    }
    if (ruta === "lista" && lista.ref) {
      try { await cargarLista(lista.ref, ""); }
      catch (x) { return { toast: t("No se pudo cargar la lista.", "Could not load the list.", e) }; }
      return { state: { listo: true } };
    }
    await cargarHome();
    return { state: { listo: true } };
  }

  if (name === "verMas" && arg) {
    lista = { ref: String(arg), items: [], next: undefined };
    try { await cargarLista(String(arg), ""); }
    catch (x) { return { toast: t("No se pudo abrir la lista.", "Could not open the list.", e) }; }
    return { route: { push: "lista", params: { ref: String(arg) } } };
  }

  if (name === "masLista" && lista.ref && lista.next) {
    try { await cargarLista(lista.ref, lista.next); }
    catch (x) { return { toast: t("No se pudo cargar más.", "Could not load more.", e) }; }
    return { state: { listo: true } };
  }

  if (name === "detalle" && arg) {
    const it = cache.mapa && cache.mapa[String(arg)];
    if (!it) return { toast: t("Ese título ya no está en la lista.", "That title is no longer in the list.", e) };
    try {
      await cargarDetalle(it.ref, it);
    } catch (x) {
      return { toast: t("No se pudo cargar el título.", "The title could not load.", e) };
    }
    return { route: { push: "detalle", params: { ref: it.ref } } };
  }

  if (name === "back") return { route: { pop: true } };

  if (name === "openShare") {
    const info = cache.detalle;
    const share = arg === "title" && info && info.tmdb
      ? { kind: info.kind, tmdb: info.tmdb, name: info.titulo }
      : null;
    const texto = share
      ? (en(e) ? 'I\'m watching "' + share.name + '"' : "Estoy viendo «" + share.name + "»")
      : "";
    return {
      state: { share, inputs: { shareText: texto, shareTitle: !!share } },
      ui: [{ open: SHEET }]
    };
  }

  if (name === "sendShare") {
    const v = Object.assign({}, state.inputs || {}, (e.value && typeof e.value === "object") ? e.value : {});
    return enviarCompartir(v, state.share || null, installed, e);
  }

  return null;
}