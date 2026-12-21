(() => {
  "use strict";

  const CFG = window.ESSENCE_CONFIG || {};
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const state = {
    data: null,
    grupos: new Map(), // productos con el mismo nombre agrupados en una tarjeta (ver agruparProductos)
    seleccion: {}, // { [grupoKey]: id de la presentación elegida }
    descAbiertas: new Set(), // tarjetas con la descripción completa a la vista ("Ver más")
    filtro: "",
    categoria: "todas",
    carrito: cargarCarrito(), // { [id de presentación]: cantidad }
  };

  /* ---------- Utilidades ---------- */

  const fmt = new Intl.NumberFormat(CFG.LOCALE || "es-AR", {
    style: "currency",
    currency: CFG.MONEDA || "ARS",
    maximumFractionDigits: 0,
  });
  const precio = (n) => (typeof n === "number" && !isNaN(n) ? fmt.format(n) : "Consultar");

  const slug = (s) =>
    String(s)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

  const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /**
   * Descripción con los saltos de línea de la planilla: una línea en blanco separa párrafos
   * y un salto simple (Ctrl+Enter / Alt+Enter en la celda) pasa a la línea siguiente.
   * Si es larga, se muestra el primer párrafo y un botón "Ver más".
   */
  function descripcionHTML(g) {
    const parrafos = String(g.descripcion || "")
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    if (!parrafos.length) return "";
    const html = parrafos.map((x) => `<p>${x.split("\n").map((l) => esc(l.trim())).join("<br>")}</p>`);
    const larga = parrafos.length > 1;
    if (!larga) return `<div class="desc">${html[0]}</div>`;
    const abierta = state.descAbiertas.has(g.key);
    return `
      <div class="desc desc-larga ${abierta ? "abierta" : ""}">
        ${html[0]}
        <div class="desc-resto">${html.slice(1).join("")}</div>
        <button type="button" class="desc-toggle" data-desc="${esc(g.key)}" aria-expanded="${abierta}">${abierta ? "Ver menos" : "Ver más"}</button>
      </div>`;
  }

  const siNo = (v, porDefecto = true) => {
    if (v === undefined || v === null || v === "") return porDefecto;
    if (typeof v === "boolean") return v;
    return ["si", "sí", "true", "1", "x", "yes"].includes(normalizar(v).trim());
  };

  const aNumero = (v) => {
    if (typeof v === "number") return v;
    const limpio = String(v || "").replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
    const n = parseFloat(limpio);
    return isNaN(n) ? null : n;
  };

  /** Parser CSV mínimo con soporte de comillas (formato exportado por Google Sheets / Excel). */
  function parseCSV(texto) {
    const filas = [];
    let fila = [], campo = "", comillas = false;
    texto = texto.replace(/^﻿/, "");
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (comillas) {
        if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (c === '"') comillas = false;
        else campo += c;
      } else if (c === '"') comillas = true;
      else if (c === "," || c === ";") { fila.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && texto[i + 1] === "\n") i++;
        fila.push(campo); filas.push(fila); fila = []; campo = "";
      } else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    const [cab, ...resto] = filas.filter((f) => f.some((x) => x.trim()));
    const claves = cab.map((h) => normalizar(h).trim());
    return resto.map((f) => Object.fromEntries(claves.map((k, i) => [k, (f[i] || "").trim()])));
  }

  /* ---------- Carga de datos ---------- */

  async function cargarDatos() {
    const res = await fetch(CFG.JSON_URL || "data/productos.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("No se pudo leer productos.json");
    const data = await res.json();

    if (CFG.SHEET_CSV_URL) {
      try {
        const r = await fetch(urlCSV(CFG.SHEET_CSV_URL), { cache: "no-cache" });
        if (!r.ok) throw new Error(r.status);
        const texto = await r.text();
        if (/^\s*</.test(texto)) throw new Error("La planilla devolvió HTML: ¿está compartida como 'Cualquier persona con el enlace'?");
        data.productos = filasAProductos(parseCSV(texto), data.categorias);
      } catch (e) {
        console.warn("No se pudo leer la planilla; se usa productos.json", e);
      }
    }
    data.productos = prepararProductos(data.productos);
    return data;
  }

  /**
   * Deja la lista "plana": un elemento por cada presentación que se puede pedir.
   * En productos.json una presentación se puede cargar de dos formas:
   *  - un elemento por tamaño/variante con el mismo "nombre" (igual que en la planilla), o
   *  - un solo producto con "variantes": [{ "presentacion": "250 ml", "precio": 7800 }, …].
   * Además garantiza ids únicos y campos de texto vacíos en lugar de undefined.
   */
  function prepararProductos(lista) {
    const usados = new Map();
    return (lista || [])
      .flatMap((p) =>
        Array.isArray(p.variantes) && p.variantes.length
          ? p.variantes.map((v) => ({
              ...p,
              ...v,
              variantes: undefined,
              id: v.id || slug(`${p.id || p.nombre} ${v.variante || ""} ${v.presentacion || ""}`),
            }))
          : [p]
      )
      .map((p) => {
        const base = p.id || slug(`${p.categoria} ${p.nombre} ${p.variante || ""} ${p.presentacion || ""}`);
        const n = (usados.get(base) || 0) + 1;
        usados.set(base, n);
        return {
          ...p,
          id: n > 1 ? `${base}-${n}` : base,
          variante: String(p.variante || "").trim(),
          presentacion: String(p.presentacion || "").trim(),
          descripcion: p.descripcion || "",
          imagen: p.imagen || "",
          incluye: listaIncluye(p.incluye),
          disponible: p.disponible !== false,
          destacado: !!p.destacado,
          precioAnterior: typeof p.precioAnterior === "number" ? p.precioAnterior : aNumero(p.precioAnterior),
        };
      })
      .map(aplicarEtiquetas);
  }

  /**
   * Etiquetas de la columna "etiqueta". Se adaptan a lo que ya existía:
   *  - "Sin stock" / "Agotado" equivale a disponible = no (se muestra igual que antes).
   *  - "Favorito" / "Destacado" equivale a destacado = si.
   *  - Si hay precio_anterior mayor al precio, se agrega "Oferta" sola.
   *  - Cualquier otro texto ("Nuevo", "Oferta", "Edición limitada"…) se muestra como etiqueta
   *    y aparece un botón para filtrar por ella junto a las categorías.
   */
  function aplicarEtiquetas(p) {
    const etiquetas = [];
    let { disponible, destacado } = p;
    const lista = Array.isArray(p.etiquetas) ? p.etiquetas : String(p.etiqueta || "").split(/[,;\n]/);
    for (const raw of lista) {
      const t = String(raw).trim();
      if (!t) continue;
      const n = normalizar(t);
      if (/^(sin stock|agotad[oa]s?)$/.test(n)) disponible = false;
      else if (/^(favorit[oa]|destacad[oa])$/.test(n)) destacado = true;
      else if (!etiquetas.some((x) => normalizar(x) === n)) etiquetas.push(t.charAt(0).toUpperCase() + t.slice(1));
    }
    const enOferta = typeof p.precioAnterior === "number" && typeof p.precio === "number" && p.precioAnterior > p.precio;
    if (enOferta && !etiquetas.some((x) => normalizar(x) === "oferta")) etiquetas.push("Oferta");
    return { ...p, disponible, destacado, etiquetas, precioAnterior: enOferta ? p.precioAnterior : null };
  }

  /** Clase de color para cada etiqueta conocida; las demás usan el color general. */
  function claseEtiqueta(t) {
    const n = normalizar(t);
    if (/oferta|promo|descuento|liquida/.test(n)) return "badge-oferta";
    if (/nuev|novedad|lanzamiento/.test(n)) return "badge-nuevo";
    if (/ultim|poc[oa]s/.test(n)) return "badge-ultimas";
    return "";
  }

  /* ---------- Kits ---------- */

  /**
   * Un kit es un producto con la columna "incluye" completa (ej: "Agua de Rosas 125 ml + Jabón de Lavanda").
   * Los productos se pueden separar con "+", ";", "," o un salto de línea (Ctrl+Enter en la celda).
   * Para varias unidades: "2 x Jabón de Lavanda".
   */
  function listaIncluye(v) {
    const partes = Array.isArray(v) ? v : String(v || "").split(/\r?\n|\+|;|•|\||,(?!\d)/);
    return partes.map((x) => String(x).trim().replace(/^[-–·*]\s*/, "")).filter(Boolean);
  }

  const compacto = (s) => normalizar(s).replace(/[^a-z0-9]/g, "");

  /** "2 x Jabón de Lavanda" → { cant: 2, texto: "Jabón de Lavanda" } */
  function itemKit(texto) {
    const m = texto.match(/^(\d+)\s*[x×]\s*(.+)$/i);
    return m ? { cant: +m[1], texto: m[2].trim() } : { cant: 1, texto };
  }

  /** Busca en el catálogo el producto que nombra una línea del kit (para calcular el ahorro). */
  function productoDeItem(texto) {
    const t = normalizar(texto).replace(/\s+/g, " ").trim();
    let mejor = null;
    for (const g of state.grupos.values()) {
      if (g.esKit) continue;
      const n = normalizar(g.nombre).replace(/\s+/g, " ").trim();
      if (t.startsWith(n) && (!mejor || n.length > mejor.n.length)) mejor = { g, n };
    }
    if (!mejor) return null;
    const resto = compacto(t.slice(mejor.n.length));
    const ops = mejor.g.opciones;
    if (!resto) return ops.length === 1 ? ops[0] : null; // si hay varios tamaños y no dice cuál, no se adivina
    return ops.find((o) =>
      [o.presentacion, o.variante, o.variante + o.presentacion, o.presentacion + o.variante].map(compacto).includes(resto)
    ) || null;
  }

  /** Suma de los productos del kit comprados por separado (solo si se reconocen todos). */
  function precioPorSeparado(kit) {
    let suma = 0;
    for (const linea of kit.incluye) {
      const { cant, texto } = itemKit(linea);
      const p = productoDeItem(texto);
      if (!p || typeof p.precio !== "number") return null;
      suma += cant * p.precio;
    }
    return suma;
  }

  /**
   * Agrupa las presentaciones de un mismo producto (misma categoría y mismo nombre) en una tarjeta.
   * Ej: "Agua de Rosas 125 ml" y "Agua de Rosas 250 ml" → una tarjeta con selector de tamaño.
   */
  function agruparProductos(productos) {
    const grupos = new Map();
    for (const p of productos) {
      const key = slug(`${p.categoria} ${p.nombre}`);
      let g = grupos.get(key);
      if (!g) {
        g = { key, categoria: p.categoria, nombre: p.nombre, descripcion: "", imagen: "", destacado: false, esKit: false, etiquetas: [], opciones: [] };
        grupos.set(key, g);
      }
      g.opciones.push(p);
      if (!g.descripcion) g.descripcion = p.descripcion;
      if (!g.imagen) g.imagen = p.imagen;
      if (p.destacado) g.destacado = true;
      if (p.incluye.length) g.esKit = true;
      // Como la descripción, la etiqueta puede ir solo en la primera fila y vale para todo el producto.
      for (const t of p.etiquetas) if (!g.etiquetas.some((x) => normalizar(x) === normalizar(t))) g.etiquetas.push(t);
    }
    return grupos;
  }

  const puedePedir = (o) => !!o && o.disponible && typeof o.precio === "number";
  const etiquetaOpcion = (o) => [o.variante, o.presentacion].filter(Boolean).join(" · ");
  const valores = (g, campo) => [...new Set(g.opciones.map((o) => o[campo]).filter(Boolean))];

  function opcionSeleccionada(g) {
    const id = state.seleccion[g.key];
    return g.opciones.find((o) => o.id === id) || g.opciones.find(puedePedir) || g.opciones[0];
  }

  /** La presentación a la que lleva tocar un botón (ej: "250 ml"), manteniendo lo demás elegido si existe. */
  function buscarOpcion(g, campo, valor) {
    const actual = opcionSeleccionada(g);
    const otro = campo === "presentacion" ? "variante" : "presentacion";
    const conValor = g.opciones.filter((o) => o[campo] === valor);
    return (
      conValor.find((o) => o[otro] === actual[otro] && puedePedir(o)) ||
      conValor.find((o) => o[otro] === actual[otro]) ||
      conValor.find(puedePedir) ||
      conValor[0]
    );
  }

  /**
   * Acepta cualquier enlace de Google Sheets (el de "editar" que se copia del navegador,
   * o el de "Publicar en la web") y lo convierte en uno que devuelve CSV.
   * El de editar requiere que la hoja esté compartida como "Cualquier persona con el enlace: Lector".
   */
  function urlCSV(url) {
    const m = url.match(/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
    if (!m || m[1] === "e" || /output=csv|format=csv|tqx=out:csv/.test(url)) return url;
    const gid = (url.match(/[#&?]gid=(\d+)/) || [])[1];
    return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ""}`;
  }

  function filasAProductos(filas, categorias) {
    const porNombre = new Map(categorias.map((c) => [normalizar(c.nombre), c.id]));
    const porId = new Set(categorias.map((c) => c.id));
    return filas
      .filter((f) => f.nombre)
      .map((f) => {
        let cat = porNombre.get(normalizar(f.categoria)) || (porId.has(f.categoria) ? f.categoria : null);
        if (!cat) {
          // Categoría nueva escrita en la planilla: se agrega automáticamente.
          cat = slug(f.categoria || "otros");
          categorias.push({ id: cat, nombre: f.categoria || "Otros", descripcion: "" });
          porNombre.set(normalizar(f.categoria), cat);
          porId.add(cat);
        }
        return {
          id: f.id || slug(`${cat}-${f.nombre}-${f.variante || f.aroma || ""}-${f.presentacion || ""}`),
          categoria: cat,
          nombre: f.nombre,
          descripcion: f.descripcion || "",
          // Varias filas con el mismo nombre = varias presentaciones del mismo producto.
          presentacion: f.presentacion || f.tamano || "",
          variante: f.variante || f.aroma || "",
          precio: aNumero(f.precio),
          disponible: siNo(f.disponible, true),
          destacado: siNo(f.destacado, false),
          // Etiquetas libres ("Nuevo", "Oferta", "Últimas unidades"…). Varias se separan con coma.
          etiqueta: f.etiqueta || f.etiquetas || "",
          // Precio tachado para mostrar una oferta (opcional).
          precioAnterior: aNumero(f.precio_anterior || f.precioanterior || f.antes),
          imagen: f.imagen || f.foto || "",
          // Si "incluye" tiene algo, la fila es un kit (ver listaIncluye).
          incluye: f.incluye || f.contenido || "",
        };
      });
  }

  /**
   * Devuelve una lista de URLs candidatas para la foto de un producto, en orden de preferencia.
   * Si una falla, el navegador prueba la siguiente (ver manejador de "error" en eventos()).
   *
   * Corrige los problemas típicos que hacen que una foto se vea en la PC pero no en el celular:
   * - Rutas de Windows ("C:\Users\...\agua.jpg", "img\productos\agua.jpg", "file:///..."): en la PC
   *   apuntan al disco local, en el celular no existen. Se usa solo el nombre del archivo.
   * - Mayúsculas/minúsculas: Windows no las distingue, pero GitHub Pages sí ("Agua.JPG" ≠ "agua.jpg").
   * - Extensión distinta u omitida (.jpg/.jpeg/.png/.webp).
   * - Rutas que empiezan con "/": en GitHub Pages el sitio vive en /essence-by-karina/, no en la raíz.
   * - Enlaces http:// (bloqueados en un sitio https) y enlaces de "compartir" de Google Drive.
   * - Espacios, tildes y ñ en el nombre del archivo.
   */
  function candidatosImagen(valor) {
    let v = String(valor || "").trim().replace(/^["']+|["']+$/g, "").replace(/\\/g, "/");
    if (!v) return [];

    if (/^http:\/\//i.test(v)) v = "https://" + v.slice(7);
    if (/^(https?:)?\/\//i.test(v)) {
      const id = (v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=|thumbnail\?(?:.*&)?id=)([\w-]+)/) || [])[1];
      if (!id) return [v];
      // En iPhone/iPad (Safari y Chrome usan el mismo motor) Google Drive suele bloquear las fotos
      // porque pide cookies de terceros. Por eso primero se usa la copia que guarda en el propio
      // sitio la acción de GitHub "Copiar fotos de Drive" (img/productos/drive/<id>.jpg), y
      // Drive queda solo como respaldo mientras esa copia todavía no existe.
      const carpetaDrive = (CFG.CARPETA_IMAGENES || "img/productos/").replace(/\/?$/, "/") + "drive/";
      return [
        `${carpetaDrive}${id}.jpg`,
        `https://lh3.googleusercontent.com/d/${id}=w800`,
        `https://drive.google.com/thumbnail?id=${id}&sz=w800`,
      ];
    }

    const carpeta = (CFG.CARPETA_IMAGENES || "img/productos/").replace(/\/?$/, "/");
    const esRutaLocal = /^file:/i.test(v) || /^[a-z]:\//i.test(v);
    v = v.replace(/^(\.\/|\/)+/, "");
    // Ruta absoluta del disco o que ya incluye la carpeta de fotos → nos quedamos con el nombre.
    const ruta = esRutaLocal || v.toLowerCase().startsWith(carpeta.toLowerCase()) || !v.includes("/")
      ? carpeta + v.split("/").pop()
      : v;

    const corte = ruta.lastIndexOf("/") + 1;
    const dir = ruta.slice(0, corte);
    const archivo = ruta.slice(corte);
    const punto = archivo.lastIndexOf(".");
    const tieneExt = punto > 0 && /^(jpe?g|png|webp|gif|avif|svg)$/i.test(archivo.slice(punto + 1));
    const base = tieneExt ? archivo.slice(0, punto) : archivo;
    const ext = tieneExt ? archivo.slice(punto + 1) : "";

    const nombres = [];
    if (tieneExt) nombres.push(archivo, `${base}.${ext.toLowerCase()}`, archivo.toLowerCase(), `${base}.${ext.toUpperCase()}`);
    for (const e of ["jpg", "jpeg", "png", "webp"]) nombres.push(`${base.toLowerCase()}.${e}`);
    if (!tieneExt) nombres.push(`${base}.jpg`, `${base}.JPG`);

    const codificar = (s) => s.split("/").map((seg) => {
      try { seg = decodeURIComponent(seg); } catch { /* ya estaba sin codificar */ }
      return encodeURIComponent(seg.normalize("NFC"));
    }).join("/");

    return [...new Set(nombres)].map((n) => codificar(dir + n));
  }

  /* ---------- Render ---------- */

  function renderNegocio() {
    const { negocio, promocion } = state.data;
    if (negocio.lema) $("#lema").textContent = negocio.lema;
    if (negocio.actualizado) {
      const d = new Date(negocio.actualizado + "T12:00:00");
      $("#actualizado").textContent = "Precios actualizados al " + d.toLocaleDateString(CFG.LOCALE || "es-AR", { day: "numeric", month: "long", year: "numeric" });
    }
    // Instagram: acepta "@usuario", "usuario" o el enlace completo.
    const ig = String(CFG.INSTAGRAM || negocio.instagram || "")
      .trim()
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .replace(/[/?#].*$/, "");
    if (ig) {
      $$("[data-instagram]").forEach((a) => {
        a.href = `https://www.instagram.com/${ig}/`;
        const usuario = $("[data-instagram-usuario]", a);
        if (usuario) usuario.textContent = "@" + ig;
        a.hidden = false;
      });
    }
    const wa = (CFG.WHATSAPP || negocio.whatsapp || "").replace(/\D/g, "");
    if (wa) {
      const consulta = $("#btn-consulta");
      const msg = "¡Hola Karina! Tengo una consulta sobre los productos de ESSENCE.";
      consulta.href = `https://wa.me/${wa}?text=${encodeURIComponent(msg)}`;
      consulta.hidden = false;
    }
    if (promocion?.activa) {
      $$(".promo-texto").forEach((el) => (el.textContent = promocion.texto));
      $("#promo-porcentaje").textContent = promocion.porcentaje + "%";
      $("#promo-minimo").textContent = promocion.minimoProductos;
    } else {
      $("#promo").hidden = true;
    }
  }

  function renderNav() {
    const cats = categoriasConProductos();
    $("#nav-categorias").innerHTML =
      `<button class="chip ${state.categoria === "todas" ? "activo" : ""}" data-cat="todas">Todo</button>` +
      etiquetasUsadas()
        .map((t) => {
          const id = "etq:" + normalizar(t);
          return `<button class="chip chip-etiqueta ${claseEtiqueta(t)} ${state.categoria === id ? "activo" : ""}" data-cat="${esc(id)}">${esc(t)}</button>`;
        })
        .join("") +
      cats.map((c) => `<button class="chip ${state.categoria === c.id ? "activo" : ""}" data-cat="${esc(c.id)}">${esc(c.nombre)}</button>`).join("");
  }

  /** Etiquetas que tiene algún producto (para los botones de filtro). */
  function etiquetasUsadas() {
    const vistas = new Map();
    for (const g of state.grupos.values()) for (const t of g.etiquetas) if (!vistas.has(normalizar(t))) vistas.set(normalizar(t), t);
    return [...vistas.values()];
  }

  function categoriasConProductos() {
    const usadas = new Set(state.data.productos.map((p) => p.categoria));
    return state.data.categorias.filter((c) => usadas.has(c.id));
  }

  function renderCatalogo() {
    const q = normalizar(state.filtro).trim();
    const porEtiqueta = state.categoria.startsWith("etq:") ? state.categoria.slice(4) : null;
    const cats = categoriasConProductos().filter((c) => state.categoria === "todas" || porEtiqueta || c.id === state.categoria);
    let total = 0;

    const html = cats
      .map((c, idx) => {
        const prods = [...state.grupos.values()].filter(
          (g) =>
            g.categoria === c.id &&
            (!porEtiqueta || g.etiquetas.some((t) => normalizar(t) === porEtiqueta)) &&
            (!q || normalizar(`${g.nombre} ${g.descripcion} ${c.nombre} ${g.etiquetas.join(" ")} ${g.opciones.map((o) => `${etiquetaOpcion(o)} ${o.incluye.join(" ")}`).join(" ")}`).includes(q))
        );
        if (!prods.length) return "";
        total += prods.length;
        const num = String(state.data.categorias.indexOf(c) + 1).padStart(2, "0");
        return `
        <section class="categoria" id="cat-${esc(c.id)}" style="--i:${idx}">
          <header class="categoria-cab">
            <span class="categoria-num">${num}</span>
            <div>
              <h2>${esc(c.nombre)}</h2>
              ${c.descripcion ? `<p>${esc(c.descripcion)}</p>` : ""}
            </div>
          </header>
          <ul class="productos">${prods.map(tarjeta).join("")}</ul>
        </section>`;
      })
      .join("");

    $("#catalogo").innerHTML =
      html || `<p class="vacio">No encontramos productos para “${esc(state.filtro)}”.</p>`;
    $("#contador").textContent = `${total} producto${total === 1 ? "" : "s"}`;
    observarTarjetas();
  }

  function imagenHTML(src, alt) {
    const [primera, ...resto] = candidatosImagen(src);
    if (!primera) return "";
    return `<img class="producto-img" src="${esc(primera)}" data-alternativas="${esc(resto.join("|"))}"
      alt="${esc(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
  }

  /** Botones para elegir tamaño o variante. Solo aparece si el producto tiene 2 o más valores. */
  function selector(g, campo, titulo) {
    const vals = valores(g, campo);
    if (vals.length < 2) return "";
    const actual = opcionSeleccionada(g);
    const botones = vals
      .map((v) => {
        const o = buscarOpcion(g, campo, v);
        const activa = actual[campo] === v;
        const hay = puedePedir(o);
        return `<button type="button" class="opcion ${activa ? "activa" : ""} ${hay ? "" : "sin-stock"}"
          role="radio" aria-checked="${activa}" data-grupo="${esc(g.key)}" data-opcion="${esc(o.id)}"
          ${hay ? "" : `title="Sin stock"`}>${esc(v)}${hay ? "" : `<span class="sr"> (sin stock)</span>`}</button>`;
      })
      .join("");
    return `
      <div class="opciones">
        <span class="opciones-titulo">${titulo}</span>
        <div class="opciones-lista" role="radiogroup" aria-label="${titulo} de ${esc(g.nombre)}">${botones}</div>
      </div>`;
  }

  function tarjeta(g) {
    const sel = opcionSeleccionada(g);
    const cant = state.carrito[sel.id] || 0;
    const pedible = puedePedir(sel);
    const todoAgotado = !g.opciones.some((o) => o.disponible);
    // Tamaño/variante única: se muestra como etiqueta, sin botones.
    const etiquetas = [
      valores(g, "variante").length === 1 ? sel.variante : "",
      valores(g, "presentacion").length === 1 ? sel.presentacion : "",
    ].filter(Boolean);
    const nombreCompleto = `${g.nombre}${etiquetaOpcion(sel) ? ` (${etiquetaOpcion(sel)})` : ""}`;
    const precios = g.opciones.map((o) => o.precio).filter((n) => typeof n === "number");
    const variosPrecios = new Set(precios).size > 1;
    const separado = sel.incluye.length && typeof sel.precio === "number" ? precioPorSeparado(sel) : null;
    const ahorro = separado && separado > sel.precio ? separado - sel.precio : 0;

    return `
      <li class="producto ${g.etiquetas.length || g.destacado || !sel.disponible ? "con-badges" : ""} ${todoAgotado ? "agotado" : ""} ${g.destacado ? "destacado" : ""} ${g.esKit ? "kit" : ""}" data-grupo="${esc(g.key)}">
        <div class="badges">
          ${todoAgotado ? `<span class="badge badge-gris">Sin stock</span>` : ""}
          ${!sel.disponible && !todoAgotado ? `<span class="badge badge-gris">Sin stock en esta opción</span>` : ""}
          ${g.etiquetas.map((t) => `<span class="badge ${claseEtiqueta(t)}">${esc(t)}</span>`).join("")}
          ${g.destacado ? `<span class="badge">Favorito</span>` : ""}
        </div>
        ${imagenHTML(sel.imagen || g.imagen, g.nombre)}
        <div class="producto-info">
          ${g.esKit ? `<span class="kit-etiqueta">Kit</span>` : ""}
          <h3>${esc(g.nombre)}</h3>
          ${descripcionHTML(g)}
          ${
            sel.incluye.length
              ? `<div class="kit-contenido">
                   <span class="opciones-titulo">Incluye</span>
                   <ul>${sel.incluye.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
                 </div>`
              : ""
          }
          ${etiquetas.map((t) => `<span class="presentacion">${esc(t)}</span>`).join(" ")}
          ${selector(g, "variante", "Variante")}
          ${selector(g, "presentacion", "Tamaño")}
        </div>
        <div class="producto-pie">
          <span class="precio" aria-live="polite">
            ${variosPrecios ? `<small class="precio-de">${esc(etiquetaOpcion(sel))}</small>` : ""}
            ${ahorro ? `<small class="kit-separado">Por separado <s>${precio(separado)}</s></small>` : ""}
            ${!ahorro && sel.precioAnterior ? `<small class="precio-antes">Antes <s>${precio(sel.precioAnterior)}</s></small>` : ""}
            ${precio(sel.precio)}
            ${ahorro ? `<small class="kit-ahorro">Ahorrás ${precio(ahorro)}</small>` : ""}
          </span>
          ${
            pedible
              ? cant
                ? `<div class="cantidad" data-id="${esc(sel.id)}">
                     <button data-acc="menos" aria-label="Quitar uno de ${esc(nombreCompleto)}">−</button>
                     <span>${cant}</span>
                     <button data-acc="mas" aria-label="Agregar uno de ${esc(nombreCompleto)}">+</button>
                   </div>`
                : `<button class="btn-agregar" data-id="${esc(sel.id)}" data-acc="mas" aria-label="Agregar ${esc(nombreCompleto)}">Agregar</button>`
              : ""
          }
        </div>
      </li>`;
  }

  /* ---------- Carrito / pedido ---------- */

  function cargarCarrito() {
    try { return JSON.parse(localStorage.getItem("essence-carrito")) || {}; } catch { return {}; }
  }
  function guardarCarrito() {
    localStorage.setItem("essence-carrito", JSON.stringify(state.carrito));
  }

  function itemsCarrito() {
    const porId = new Map(state.data.productos.map((p) => [p.id, p]));
    return Object.entries(state.carrito)
      .map(([id, cant]) => ({ p: porId.get(id), cant }))
      .filter((x) => x.p && x.cant > 0 && typeof x.p.precio === "number");
  }

  function calcularTotales() {
    const items = itemsCarrito();
    const unidades = items.reduce((a, x) => a + x.cant, 0);
    const subtotal = items.reduce((a, x) => a + x.cant * x.p.precio, 0);
    const promo = state.data.promocion;
    const aplica = promo?.activa && unidades >= promo.minimoProductos;
    const descuento = aplica ? Math.round((subtotal * promo.porcentaje) / 100) : 0;
    return { items, unidades, subtotal, descuento, total: subtotal - descuento, aplica, faltan: promo?.activa ? Math.max(0, promo.minimoProductos - unidades) : 0 };
  }

  function cambiarCantidad(id, delta) {
    const n = Math.max(0, (state.carrito[id] || 0) + delta);
    if (n) state.carrito[id] = n; else delete state.carrito[id];
    guardarCarrito();
    renderCatalogo();
    renderCarrito();
  }

  function renderCarrito() {
    const t = calcularTotales();
    const promo = state.data.promocion;
    $$("[data-contador]").forEach((el) => {
      const antes = el.textContent;
      el.textContent = t.unidades > 99 ? "99+" : t.unidades;
      el.hidden = t.unidades === 0;
      if (antes !== el.textContent && t.unidades > 0) {
        el.classList.remove("salto");
        void el.offsetWidth; // reinicia la animación
        el.classList.add("salto");
      }
    });
    $$("[data-abrir-carrito]").forEach((el) =>
      el.setAttribute("aria-label", t.unidades ? `Ver carrito (${t.unidades} producto${t.unidades === 1 ? "" : "s"})` : "Ver carrito")
    );
    $("#carrito-resumen").textContent = t.unidades
      ? `${t.unidades} producto${t.unidades === 1 ? "" : "s"} · ${precio(t.total)}`
      : "Vacío";
    $("#btn-carrito").classList.toggle("con-productos", t.unidades > 0);

    $("#carrito-items").innerHTML = t.items.length
      ? t.items
          .map(
            ({ p, cant }) => `
        <li>
          <div>
            <strong>${esc(p.nombre)}</strong>
            <small>${etiquetaOpcion(p) ? `${esc(etiquetaOpcion(p))} · ` : ""}${precio(p.precio)} c/u</small>
            ${p.incluye.length ? `<small class="kit-carrito">Incluye: ${p.incluye.map(esc).join(" · ")}</small>` : ""}
          </div>
          <div class="cantidad" data-id="${esc(p.id)}">
            <button data-acc="menos" aria-label="Quitar uno">−</button>
            <span>${cant}</span>
            <button data-acc="mas" aria-label="Agregar uno">+</button>
          </div>
        </li>`
          )
          .join("")
      : `<li class="vacio">
           <svg class="vacio-icono" aria-hidden="true"><use href="#i-carrito" /></svg>
           Tu carrito está vacío.<br><small>Tocá “Agregar” en los productos que te gusten.</small>
         </li>`;

    let aviso = "";
    if (promo?.activa && t.unidades > 0) {
      aviso = t.aplica
        ? `<p class="aviso ok">¡Ya tenés tu ${promo.porcentaje}% de descuento!</p>`
        : `<p class="aviso">Sumá ${t.faltan} producto${t.faltan === 1 ? "" : "s"} más y obtené ${promo.porcentaje}% off.</p>`;
    }

    $("#carrito-totales").innerHTML = `
      ${aviso}
      <div class="fila"><span>Subtotal</span><span>${precio(t.subtotal)}</span></div>
      ${t.aplica ? `<div class="fila desc"><span>Descuento ${promo.porcentaje}%</span><span>− ${precio(t.descuento)}</span></div>` : ""}
      <div class="fila total"><span>Total</span><span>${precio(t.total)}</span></div>`;

    const wa = (CFG.WHATSAPP || state.data.negocio.whatsapp || "").replace(/\D/g, "");
    const btn = $("#btn-whatsapp");
    btn.hidden = !wa;
    btn.disabled = !t.items.length;
    btn.onclick = () => {
      const lineas = t.items.flatMap(({ p, cant }) => [
        `• ${cant} x ${p.incluye.length && !/^kit\b/i.test(p.nombre) ? "Kit " : ""}${p.nombre}${etiquetaOpcion(p) ? ` (${etiquetaOpcion(p)})` : ""} — ${precio(p.precio * cant)}`,
        ...p.incluye.map((x) => `    – ${x}`),
      ]);
      const codigo = codigoPedido();
      const msg = [
        "¡Hola Karina! Quiero hacer este pedido:",
        "",
        ...lineas,
        "",
        `Subtotal: ${precio(t.subtotal)}`,
        t.aplica ? `Descuento ${promo.porcentaje}%: −${precio(t.descuento)}` : null,
        `Total: ${precio(t.total)}`,
        "",
        `Pedido N° ${codigo}`,
      ].filter((x) => x !== null).join("\n");
      registrarPedido(codigo, t);
      contar("pedido-whatsapp", `Pedido enviado (${t.unidades} productos, ${precio(t.total)})`);
      t.items.forEach(({ p }) => contar(`pedido/${slug(p.nombre)}`, `En pedido: ${p.nombre}`));
      window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    };
  }

  /** Código corto para identificar el pedido en WhatsApp y en la planilla (ej: "K7F3QX"). */
  function codigoPedido() {
    const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O ni 1/I para que no se confundan
    const azar = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(azar, (n) => letras[n % letras.length]).join("");
  }

  /**
   * Anota el pedido en la planilla de pedidos (Apps Script, ver pedidos/LEEME.md).
   * Se manda en segundo plano: si falla, el pedido por WhatsApp sale igual.
   */
  function registrarPedido(codigo, t) {
    const url = (CFG.PEDIDOS_URL || "").trim();
    if (!url) return;
    const datos = JSON.stringify({
      codigo,
      unidades: t.unidades,
      subtotal: t.subtotal,
      descuento: t.descuento,
      total: t.total,
      items: t.items.map(({ p, cant }) => ({
        producto: `${p.incluye.length && !/^kit\b/i.test(p.nombre) ? "Kit " : ""}${p.nombre}`,
        presentacion: etiquetaOpcion(p),
        cantidad: cant,
        precio: p.precio,
      })),
    });
    // Sin cookies: si la clienta tiene sesión iniciada en Google (sobre todo con varias cuentas),
    // Apps Script la manda a elegir cuenta y el pedido no se anota.
    fetch(url, {
      method: "POST",
      mode: "no-cors",
      credentials: "omit",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: datos,
    }).catch(() => {});
  }

  function abrirCarrito(abrir) {
    document.body.classList.toggle("carrito-abierto", abrir);
    $("#carrito").setAttribute("aria-hidden", String(!abrir));
    if (abrir) ocultarToast();
  }

  let toastTimer;
  function mostrarToast(id) {
    const p = state.data.productos.find((x) => x.id === id);
    if (!p) return;
    $("#toast-texto").textContent = `Agregaste ${p.nombre}${etiquetaOpcion(p) ? ` (${etiquetaOpcion(p)})` : ""}`;
    $("#toast").classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(ocultarToast, 3500);
  }
  function ocultarToast() {
    clearTimeout(toastTimer);
    $("#toast").classList.remove("visible");
  }

  /* ---------- Estadísticas de visitas (GoatCounter, gratis) ---------- */

  /**
   * Si GOATCOUNTER está configurado en js/config.js, se cuentan las visitas a la página y además:
   *  - visto/…     un producto que estuvo a la vista al menos 1,5 segundos (una vez por visita)
   *  - carrito/…   un producto agregado al carrito
   *  - pedido/…    un producto que se envió en un pedido por WhatsApp
   *  - busqueda/…  lo que se escribió en el buscador
   *  - consulta-whatsapp, instagram, pedido-whatsapp: toques en esos botones
   * Todo se ve en el panel de GoatCounter, ordenado de más a menos.
   */
  function iniciarEstadisticas() {
    const codigo = String(CFG.GOATCOUNTER || "").trim();
    if (!codigo || /^(localhost|127\.|0\.0\.0\.0)/.test(location.hostname) || location.protocol === "file:") return;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://gc.zgo.at/count.js";
    s.dataset.goatcounter = /^https?:/.test(codigo) ? codigo : `https://${codigo}.goatcounter.com/count`;
    document.head.appendChild(s);
  }

  const pendientes = [];
  function contar(path, title) {
    if (!CFG.GOATCOUNTER) return;
    const enviar = () => window.goatcounter.count({ path, title, event: true });
    if (window.goatcounter?.count) enviar();
    else if (pendientes.push(enviar) === 1) {
      // count.js todavía no cargó: se reintenta unos segundos.
      let intentos = 0;
      const t = setInterval(() => {
        if (window.goatcounter?.count) { clearInterval(t); pendientes.splice(0).forEach((f) => f()); }
        else if (++intentos > 20) { clearInterval(t); pendientes.length = 0; }
      }, 500);
    }
  }

  const vistos = new Set();
  const timersVista = new Map();
  const observador =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entradas) => {
            for (const e of entradas) {
              const key = e.target.dataset.grupo;
              if (e.isIntersecting) {
                if (vistos.has(key) || timersVista.has(key)) continue;
                timersVista.set(key, setTimeout(() => {
                  timersVista.delete(key);
                  vistos.add(key);
                  observador.unobserve(e.target);
                  const g = state.grupos.get(key);
                  if (g) contar(`visto/${slug(g.nombre)}`, `Visto: ${g.nombre}`);
                }, 1500));
              } else {
                clearTimeout(timersVista.get(key));
                timersVista.delete(key);
              }
            }
          },
          { threshold: 0.6 }
        )
      : null;

  function observarTarjetas() {
    if (!observador || !CFG.GOATCOUNTER) return;
    observador.disconnect();
    timersVista.forEach(clearTimeout);
    timersVista.clear();
    $$("#catalogo .producto").forEach((li) => { if (!vistos.has(li.dataset.grupo)) observador.observe(li); });
  }

  /* ---------- Eventos ---------- */

  function eventos() {
    // Si una foto no carga, probar la siguiente URL candidata; si no queda ninguna, ocultarla.
    document.addEventListener(
      "error",
      (e) => {
        const img = e.target;
        if (!(img instanceof HTMLImageElement) || !img.classList.contains("producto-img")) return;
        const [siguiente, ...resto] = (img.dataset.alternativas || "").split("|").filter(Boolean);
        if (siguiente) {
          img.dataset.alternativas = resto.join("|");
          img.src = siguiente;
        } else {
          console.warn("Foto no encontrada:", img.alt, img.currentSrc || img.src);
          img.remove();
        }
      },
      true
    );

    $("#nav-categorias").addEventListener("click", (e) => {
      const b = e.target.closest("[data-cat]");
      if (!b) return;
      state.categoria = b.dataset.cat;
      renderNav();
      renderCatalogo();
      $("#catalogo").scrollIntoView({ behavior: "smooth", block: "start" });
    });

    let t;
    $("#buscar").addEventListener("input", (e) => {
      clearTimeout(t);
      t = setTimeout(() => { state.filtro = e.target.value; renderCatalogo(); }, 120);
    });
    // Qué buscan las clientas (se cuenta al terminar de escribir, no letra por letra).
    let tBusqueda;
    $("#buscar").addEventListener("input", (e) => {
      clearTimeout(tBusqueda);
      const q = normalizar(e.target.value).trim();
      if (q.length >= 3) tBusqueda = setTimeout(() => contar(`busqueda/${slug(q)}`, `Búsqueda: ${q}`), 1500);
    });

    $("#btn-consulta").addEventListener("click", () => contar("consulta-whatsapp", "Botón de consultas por WhatsApp"));
    $$("[data-instagram]").forEach((a) => a.addEventListener("click", () => contar("instagram", "Botón de Instagram")));

    // "Ver más" / "Ver menos" de las descripciones largas.
    $("#catalogo").addEventListener("click", (e) => {
      const b = e.target.closest("[data-desc]");
      if (!b) return;
      const abierta = b.parentElement.classList.toggle("abierta");
      if (abierta) state.descAbiertas.add(b.dataset.desc);
      else state.descAbiertas.delete(b.dataset.desc);
      b.setAttribute("aria-expanded", abierta);
      b.textContent = abierta ? "Ver menos" : "Ver más";
    });

    // Elegir tamaño/variante: se redibuja solo esa tarjeta y se mantiene el foco en el botón elegido.
    $("#catalogo").addEventListener("click", (e) => {
      const b = e.target.closest("[data-opcion]");
      if (!b) return;
      const g = state.grupos.get(b.dataset.grupo);
      if (!g) return;
      state.seleccion[g.key] = b.dataset.opcion;
      const li = b.closest(".producto");
      const tmp = document.createElement("ul");
      tmp.innerHTML = tarjeta(g);
      const nuevo = tmp.firstElementChild;
      li.replaceWith(nuevo);
      observarTarjetas();
      $$(".opcion", nuevo).find((x) => x.dataset.opcion === b.dataset.opcion)?.focus();
    });

    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const id = b.dataset.id || b.closest("[data-id]")?.dataset.id;
      if (!id) return;
      const suma = b.dataset.acc === "mas";
      const desdeCarrito = !!b.closest(".carrito"); // antes de re-renderizar (el botón se reemplaza)
      cambiarCantidad(id, suma ? 1 : -1);
      if (suma && !desdeCarrito) {
        mostrarToast(id);
        const p = state.data.productos.find((x) => x.id === id);
        if (p) contar(`carrito/${slug(p.nombre)}`, `Agregado al carrito: ${p.nombre}`);
      }
    });

    $$("[data-abrir-carrito]").forEach((el) => el.addEventListener("click", () => abrirCarrito(true)));
    $$("[data-cerrar-carrito]").forEach((el) => el.addEventListener("click", () => abrirCarrito(false)));
    $("#btn-vaciar").addEventListener("click", () => {
      state.carrito = {};
      guardarCarrito();
      renderCatalogo();
      renderCarrito();
    });
    document.addEventListener("keydown", (e) => e.key === "Escape" && abrirCarrito(false));
  }

  /* ---------- Inicio ---------- */

  async function iniciar() {
    try {
      state.data = await cargarDatos();
    } catch (e) {
      console.error(e);
      $("#catalogo").innerHTML = `<p class="vacio">No se pudo cargar el catálogo.<br><small>Si abriste el archivo con doble clic, servilo con un servidor local (ver README).</small></p>`;
      return;
    }
    state.grupos = agruparProductos(state.data.productos);
    iniciarEstadisticas();
    renderNegocio();
    renderNav();
    renderCatalogo();
    renderCarrito();
    eventos();
    $("#anio").textContent = new Date().getFullYear();
  }

  iniciar();
})();
