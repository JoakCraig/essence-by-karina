(() => {
  "use strict";

  const CFG = window.ESSENCE_CONFIG || {};
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

  const state = {
    data: null,
    filtro: "",
    categoria: "todas",
    carrito: cargarCarrito(), // { [productoId]: cantidad }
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
        const r = await fetch(CFG.SHEET_CSV_URL, { cache: "no-cache" });
        if (!r.ok) throw new Error(r.status);
        data.productos = filasAProductos(parseCSV(await r.text()), data.categorias);
      } catch (e) {
        console.warn("No se pudo leer la planilla; se usa productos.json", e);
      }
    }
    return data;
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
          id: f.id || slug(`${cat}-${f.nombre}-${f.presentacion || ""}`),
          categoria: cat,
          nombre: f.nombre,
          descripcion: f.descripcion || "",
          presentacion: f.presentacion || "",
          precio: aNumero(f.precio),
          disponible: siNo(f.disponible, true),
          destacado: siNo(f.destacado, false),
          imagen: f.imagen || f.foto || "",
        };
      });
  }

  /** "jabon.jpg" → img/productos/jabon.jpg; un enlace completo (https://…) se usa tal cual. */
  const urlImagen = (v) => {
    v = String(v || "").trim();
    if (!v) return "";
    if (/^(https?:)?\/\//i.test(v) || v.includes("/")) return driveDirecto(v);
    return (CFG.CARPETA_IMAGENES || "img/productos/") + v;
  };
  // Enlace de "compartir" de Google Drive → enlace directo a la imagen.
  const driveDirecto = (u) => {
    const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?.*id=)([\w-]+)/);
    return m ? `https://lh3.googleusercontent.com/d/${m[1]}=w600` : u;
  };

  /* ---------- Render ---------- */

  function renderNegocio() {
    const { negocio, promocion } = state.data;
    if (negocio.lema) $("#lema").textContent = negocio.lema;
    if (negocio.actualizado) {
      const d = new Date(negocio.actualizado + "T12:00:00");
      $("#actualizado").textContent = "Precios actualizados al " + d.toLocaleDateString(CFG.LOCALE || "es-AR", { day: "numeric", month: "long", year: "numeric" });
    }
    if (negocio.instagram) {
      const a = $("#link-instagram");
      a.href = `https://instagram.com/${negocio.instagram.replace(/^@/, "")}`;
      a.textContent = "@" + negocio.instagram.replace(/^@/, "");
      a.hidden = false;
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
      cats.map((c) => `<button class="chip ${state.categoria === c.id ? "activo" : ""}" data-cat="${esc(c.id)}">${esc(c.nombre)}</button>`).join("");
  }

  function categoriasConProductos() {
    const usadas = new Set(state.data.productos.map((p) => p.categoria));
    return state.data.categorias.filter((c) => usadas.has(c.id));
  }

  function renderCatalogo() {
    const q = normalizar(state.filtro).trim();
    const cats = categoriasConProductos().filter((c) => state.categoria === "todas" || c.id === state.categoria);
    let total = 0;

    const html = cats
      .map((c, idx) => {
        const prods = state.data.productos.filter(
          (p) => p.categoria === c.id && (!q || normalizar(`${p.nombre} ${p.descripcion} ${c.nombre}`).includes(q))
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
  }

  function tarjeta(p) {
    const cant = state.carrito[p.id] || 0;
    const puedePedir = p.disponible && typeof p.precio === "number";
    return `
      <li class="producto ${p.disponible ? "" : "agotado"} ${p.destacado ? "destacado" : ""}">
        ${p.destacado ? `<span class="badge">Favorito</span>` : ""}
        ${!p.disponible ? `<span class="badge badge-gris">Sin stock</span>` : ""}
        ${p.imagen ? `<img class="producto-img" src="${esc(urlImagen(p.imagen))}" alt="${esc(p.nombre)}" loading="lazy" onerror="this.remove()" />` : ""}
        <div class="producto-info">
          <h3>${esc(p.nombre)}</h3>
          ${p.descripcion ? `<p class="desc">${esc(p.descripcion)}</p>` : ""}
          ${p.presentacion ? `<span class="presentacion">${esc(p.presentacion)}</span>` : ""}
        </div>
        <div class="producto-pie">
          <span class="precio">${precio(p.precio)}</span>
          ${
            puedePedir
              ? cant
                ? `<div class="cantidad" data-id="${esc(p.id)}">
                     <button data-acc="menos" aria-label="Quitar uno">−</button>
                     <span>${cant}</span>
                     <button data-acc="mas" aria-label="Agregar uno">+</button>
                   </div>`
                : `<button class="btn-agregar" data-id="${esc(p.id)}" data-acc="mas" aria-label="Agregar ${esc(p.nombre)}">Agregar</button>`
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
    $("#carrito-contador").textContent = t.unidades;
    $("#btn-carrito").classList.toggle("visible", t.unidades > 0);

    $("#carrito-items").innerHTML = t.items.length
      ? t.items
          .map(
            ({ p, cant }) => `
        <li>
          <div>
            <strong>${esc(p.nombre)}</strong>
            <small>${esc(p.presentacion)} · ${precio(p.precio)}</small>
          </div>
          <div class="cantidad" data-id="${esc(p.id)}">
            <button data-acc="menos" aria-label="Quitar uno">−</button>
            <span>${cant}</span>
            <button data-acc="mas" aria-label="Agregar uno">+</button>
          </div>
        </li>`
          )
          .join("")
      : `<li class="vacio">Todavía no agregaste productos.</li>`;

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
      const lineas = t.items.map(({ p, cant }) => `• ${cant} x ${p.nombre}${p.presentacion ? ` (${p.presentacion})` : ""} — ${precio(p.precio * cant)}`);
      const msg = [
        "¡Hola Karina! Quiero hacer este pedido:",
        "",
        ...lineas,
        "",
        `Subtotal: ${precio(t.subtotal)}`,
        t.aplica ? `Descuento ${promo.porcentaje}%: −${precio(t.descuento)}` : null,
        `Total: ${precio(t.total)}`,
      ].filter((x) => x !== null).join("\n");
      window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
    };
  }

  function abrirCarrito(abrir) {
    document.body.classList.toggle("carrito-abierto", abrir);
    $("#carrito").setAttribute("aria-hidden", String(!abrir));
  }

  /* ---------- Eventos ---------- */

  function eventos() {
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

    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-acc]");
      if (!b) return;
      const id = b.dataset.id || b.closest("[data-id]")?.dataset.id;
      if (id) cambiarCantidad(id, b.dataset.acc === "mas" ? 1 : -1);
    });

    $("#btn-carrito").addEventListener("click", () => abrirCarrito(true));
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
    renderNegocio();
    renderNav();
    renderCatalogo();
    renderCarrito();
    eventos();
    $("#anio").textContent = new Date().getFullYear();
  }

  iniciar();
})();
