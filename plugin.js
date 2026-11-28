const MAX_PAGINAS_HOME = 6;
const MAX_POR_FILA = 100;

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