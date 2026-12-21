/**
 * ESSENCE by Karina — Registro de pedidos de la web
 *
 * Este código va en la planilla "Pedidos Essence" (Extensiones → Apps Script).
 * Cada vez que una clienta toca "Enviar pedido por WhatsApp", la web manda el pedido
 * acá y se anota en dos pestañas:
 *   - Pedidos: una fila por pedido (fecha, código, resumen, total, estado).
 *   - Detalle: una fila por producto (para ver qué se vende más).
 * La pestaña Resumen calcula ventas por mes y productos más vendidos
 * contando solo los pedidos con estado "Concretado".
 *
 * Primera vez: elegir la función "configurar" arriba y tocar "Ejecutar".
 */

const ESTADOS = ["Pendiente", "Concretado", "Cancelado"];

// Mails que reciben el aviso de cada pedido nuevo, separados por coma.
// Si queda vacío, el aviso va a la cuenta dueña de la planilla.
const AVISO_EMAILS = "";

function configurar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone("America/Montevideo");

  const pedidos = hoja_(ss, "Pedidos", [
    "Fecha", "Código", "Productos", "Unidades", "Subtotal", "Descuento", "Total", "Estado", "Pagado", "Notas",
  ]);
  pedidos.setColumnWidth(3, 380);
  pedidos.getRange("A2:A").setNumberFormat("dd/mm/yyyy hh:mm");
  pedidos.getRange("E2:G").setNumberFormat("$ #,##0");
  pedidos.getRange("H2:H").setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(ESTADOS, true).build()
  );

  const detalle = hoja_(ss, "Detalle", [
    "Fecha", "Código", "Producto", "Presentación", "Cantidad", "Precio unitario", "Importe", "Estado del pedido",
  ]);
  detalle.setColumnWidth(3, 260);
  detalle.getRange("A2:A").setNumberFormat("dd/mm/yyyy hh:mm");
  detalle.getRange("F2:G").setNumberFormat("$ #,##0");

  // Las fórmulas se escriben con la sintaxis del idioma de la planilla: en español usa ";" entre
  // argumentos y "\" entre columnas de {…}. sep_ detecta cuál corresponde.
  const resumen = ss.getSheetByName("Resumen") || ss.insertSheet("Resumen");
  resumen.clear();
  const s = sep_(resumen);
  const f = (txt) => txt.replace(/;/g, s.arg).replace(/\\/g, s.col);
  resumen.getRange("A1").setValue("Ventas por mes (pedidos concretados)").setFontWeight("bold");
  resumen.getRange("A2").setFormula(f(
    `=IFERROR(QUERY({ARRAYFORMULA(IF(Pedidos!A2:A="";;TEXT(Pedidos!A2:A;"yyyy-mm")))\\Pedidos!G2:G\\Pedidos!H2:H};` +
    `"select Col1, count(Col1), sum(Col2) where Col3 = 'Concretado' group by Col1 order by Col1 desc ` +
    `label Col1 'Mes', count(Col1) 'Pedidos', sum(Col2) 'Total vendido'";0);"Todavía no hay pedidos concretados")`
  ));
  resumen.getRange("E1").setValue("Productos más vendidos (pedidos concretados)").setFontWeight("bold");
  // Detalle!C:H → C=Producto, D=Presentación, E=Cantidad, F=Precio, G=Importe, H=Estado
  resumen.getRange("E2").setFormula(f(
    `=IFERROR(QUERY(Detalle!C2:H;"select C, sum(E), sum(G) where H = 'Concretado' group by C order by sum(E) desc ` +
    `label C 'Producto', sum(E) 'Unidades', sum(G) 'Importe'";0);"Todavía no hay pedidos concretados")`
  ));
  resumen.getRange("C2:C").setNumberFormat("$ #,##0");
  resumen.getRange("G2:G").setNumberFormat("$ #,##0");
  resumen.setColumnWidth(1, 120);
  resumen.setColumnWidth(5, 260);

  // El estado del Detalle se toma del pedido, así Karina lo marca una sola vez (en Pedidos).
  detalle.getRange("H2").setFormula(f(
    '=ARRAYFORMULA(IF(B2:B="";;IFERROR(VLOOKUP(B2:B;{Pedidos!B2:B\\Pedidos!H2:H};2;FALSE);"")))'
  ));

  const hoja1 = ss.getSheetByName("Hoja 1") || ss.getSheetByName("Sheet1");
  if (hoja1 && hoja1.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(hoja1);
  ss.setActiveSheet(pedidos);
}

/** Separadores de fórmula según el idioma de la planilla (prueba en una celda libre). */
function sep_(hoja) {
  const celda = hoja.getRange("Z1");
  celda.setFormula("=SUM(1,2)");
  SpreadsheetApp.flush();
  const ingles = celda.getValue() === 3;
  celda.clearContent();
  return ingles ? { arg: ",", col: "," } : { arg: ";", col: "\\" };
}

function hoja_(ss, nombre, encabezados) {
  const h = ss.getSheetByName(nombre) || ss.insertSheet(nombre);
  h.getRange(1, 1, 1, encabezados.length).setValues([encabezados])
    .setFontWeight("bold").setBackground("#f3e9e4");
  h.setFrozenRows(1);
  return h;
}

/** Recibe el pedido desde la web. */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const items = Array.isArray(d.items) ? d.items.slice(0, 100) : [];
    if (!items.length) return respuesta_({ ok: false, error: "sin productos" });

    const txt = (v, max) => String(v == null ? "" : v).slice(0, max || 200);
    const num = (v) => (typeof v === "number" && isFinite(v) ? v : Number(v) || 0);
    const codigo = txt(d.codigo, 20);
    const fecha = new Date();

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const pedidos = ss.getSheetByName("Pedidos");
    const detalle = ss.getSheetByName("Detalle");

    const resumen = items
      .map((it) => `${num(it.cantidad)} x ${txt(it.producto)}${it.presentacion ? ` (${txt(it.presentacion)})` : ""}`)
      .join("\n");

    const filaPedido = ultimaFila_(pedidos) + 1;
    pedidos.getRange(filaPedido, 1, 1, 9).setValues([[
      fecha, codigo, resumen, num(d.unidades), num(d.subtotal), num(d.descuento), num(d.total), "Pendiente", false,
    ]]);
    pedidos.getRange(filaPedido, 9).insertCheckboxes();

    const filas = items.map((it) => [
      fecha, codigo, txt(it.producto), txt(it.presentacion), num(it.cantidad), num(it.precio), num(it.cantidad) * num(it.precio),
    ]);
    detalle.getRange(ultimaFila_(detalle) + 1, 1, filas.length, filas[0].length).setValues(filas);

    try {
      avisarPorMail_(ss, { codigo, fecha, resumen, unidades: num(d.unidades), subtotal: num(d.subtotal), descuento: num(d.descuento), total: num(d.total) });
    } catch (errMail) {
      console.error("No se pudo mandar el aviso por mail: " + errMail);
    }

    return respuesta_({ ok: true });
  } catch (err) {
    return respuesta_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Manda un mail con el pedido nuevo. */
function avisarPorMail_(ss, p) {
  const para = AVISO_EMAILS.trim() || Session.getEffectiveUser().getEmail();
  if (!para) return;
  const plata = (n) => "$ " + Math.round(n).toLocaleString("es-UY");
  const hora = Utilities.formatDate(p.fecha, ss.getSpreadsheetTimeZone(), "dd/MM/yyyy HH:mm");
  const lineas = [
    "Llegó un pedido nuevo desde la web.",
    "",
    "Pedido N° " + p.codigo + " · " + hora,
    "",
    p.resumen,
    "",
    "Unidades: " + p.unidades,
    "Subtotal: " + plata(p.subtotal),
    p.descuento ? "Descuento: −" + plata(p.descuento) : null,
    "Total: " + plata(p.total),
    "",
    "La clienta lo manda por WhatsApp con este mismo código.",
    "Planilla: " + ss.getUrl(),
  ].filter((x) => x !== null);
  MailApp.sendEmail({
    to: para,
    subject: "Nuevo pedido " + p.codigo + " · " + plata(p.total) + " · ESSENCE by Karina",
    body: lineas.join("\n"),
    name: "ESSENCE by Karina",
  });
}

/** Para probar el aviso: elegir "probarAviso" arriba y tocar Ejecutar. Manda un mail de ejemplo. */
function probarAviso() {
  avisarPorMail_(SpreadsheetApp.getActiveSpreadsheet(), {
    codigo: "EJEMPLO", fecha: new Date(), resumen: "1 x Agua de rosas (125 ml)",
    unidades: 1, subtotal: 220, descuento: 0, total: 220,
  });
}

/**
 * Resumen semanal por mail (lunes de mañana).
 * Para activarlo: elegir "activarResumenSemanal" arriba y tocar Ejecutar (una sola vez).
 * Para verlo ya: elegir "enviarResumenSemanal" y tocar Ejecutar.
 */
function activarResumenSemanal() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "enviarResumenSemanal")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("enviarResumenSemanal")
    .timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).create();
}

function enviarResumenSemanal() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const para = AVISO_EMAILS.trim() || Session.getEffectiveUser().getEmail();
  if (!para) return;
  const zona = ss.getSpreadsheetTimeZone();
  const plata = (n) => "$ " + Math.round(n).toLocaleString("es-UY");
  const dia = (f) => Utilities.formatDate(f, zona, "dd/MM");

  const hasta = new Date();
  const desde = new Date(hasta.getTime() - 7 * 24 * 3600 * 1000);
  const inicioMes = new Date(hasta.getFullYear(), hasta.getMonth(), 1);

  const pedidos = ss.getSheetByName("Pedidos").getDataRange().getValues().slice(1)
    .filter((r) => r[1] !== "" && r[0] instanceof Date)
    .map((r) => ({ fecha: r[0], codigo: r[1], resumen: r[2], unidades: Number(r[3]) || 0, total: Number(r[6]) || 0, estado: r[7] || "Pendiente", pagado: r[8] === true }));

  const semana = pedidos.filter((p) => p.fecha >= desde);
  const sumar = (lista) => lista.reduce((a, p) => a + p.total, 0);
  const deEstado = (lista, e) => lista.filter((p) => p.estado === e);
  const concretadosSemana = deEstado(semana, "Concretado");
  const concretadosMes = deEstado(pedidos.filter((p) => p.fecha >= inicioMes), "Concretado");

  const detalle = ss.getSheetByName("Detalle").getDataRange().getValues().slice(1)
    .filter((r) => r[0] instanceof Date && r[0] >= desde && r[7] === "Concretado");
  const porProducto = {};
  detalle.forEach((r) => { porProducto[r[2]] = (porProducto[r[2]] || 0) + (Number(r[4]) || 0); });
  const top = Object.entries(porProducto).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const viejos = deEstado(pedidos, "Pendiente").filter((p) => p.fecha < new Date(hasta.getTime() - 3 * 24 * 3600 * 1000));
  const sinCobrar = deEstado(pedidos, "Concretado").filter((p) => !p.pagado);

  const l = [
    "Resumen de la semana (" + dia(desde) + " al " + dia(hasta) + ")",
    "",
    "Pedidos desde la web: " + semana.length + " (" + plata(sumar(semana)) + ")",
    "Concretados: " + concretadosSemana.length + " · " + plata(sumar(concretadosSemana)),
    "Cancelados: " + deEstado(semana, "Cancelado").length,
    "Todavía pendientes: " + deEstado(semana, "Pendiente").length,
    "",
    "En lo que va del mes: " + concretadosMes.length + " ventas concretadas · " + plata(sumar(concretadosMes)),
  ];
  if (top.length) {
    l.push("", "Lo más vendido de la semana:");
    top.forEach(([nombre, cant]) => l.push("• " + nombre + ": " + cant));
  }
  if (viejos.length) {
    l.push("", "Pendientes de hace más de 3 días (¿se concretaron?):");
    viejos.slice(0, 15).forEach((p) => l.push("• " + p.codigo + " · " + dia(p.fecha) + " · " + plata(p.total)));
  }
  if (sinCobrar.length) {
    l.push("", "Concretados sin marcar como pagados:");
    sinCobrar.slice(0, 15).forEach((p) => l.push("• " + p.codigo + " · " + dia(p.fecha) + " · " + plata(p.total)));
  }
  l.push("", "Planilla: " + ss.getUrl());

  MailApp.sendEmail({
    to: para,
    subject: "Resumen semanal · " + concretadosSemana.length + " ventas · " + plata(sumar(concretadosSemana)) + " · ESSENCE by Karina",
    body: l.join("\n"),
    name: "ESSENCE by Karina",
  });
}

/** Última fila con código de pedido (columna B), sin contar fórmulas ni casillas vacías. */
function ultimaFila_(hoja) {
  const col = hoja.getRange("B1:B" + Math.max(1, hoja.getLastRow())).getValues();
  for (let i = col.length - 1; i >= 0; i--) if (col[i][0] !== "") return i + 1;
  return 1;
}

function doGet() {
  return respuesta_({ ok: true, mensaje: "Registro de pedidos de ESSENCE by Karina funcionando." });
}

function respuesta_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
