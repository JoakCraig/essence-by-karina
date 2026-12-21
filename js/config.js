/**
 * Configuración del catálogo ESSENCE by Karina.
 *
 * FUENTE DE DATOS
 * - Por defecto se lee data/productos.json.
 * - Para usar Google Sheets: importar data/plantilla-google-sheets.csv en una hoja,
 *   luego Archivo → Compartir → Publicar en la web → (hoja) → "Valores separados por comas (.csv)"
 *   y pegar el enlace en SHEET_CSV_URL. Si la hoja falla, se usa el JSON como respaldo.
 * - Excel: guardar la planilla como CSV (UTF-8) con las mismas columnas y apuntar
 *   SHEET_CSV_URL a ese archivo (ej: "data/productos.csv").
 */
window.ESSENCE_CONFIG = {
  JSON_URL: "data/productos.json",
  SHEET_CSV_URL: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRZaSLPabGK9LXWhlxF8g2VmQUeFB-5vyb6dJa2CP-4jVjAVTzQSB3IbynfYvPDokOyof0csUdT8U5_/pub?gid=1166819488&single=true&output=csv",

  // Número de WhatsApp con código de país, sin + ni espacios (ej: "5493511234567").
  // Si está vacío, se usa el de productos.json; si ambos están vacíos, se oculta el botón de pedido.
  WHATSAPP: "59899743424",

  // Registro de pedidos: enlace de la "aplicación web" de Apps Script de la planilla de pedidos
  // (ver pedidos/LEEME.md). Si está vacío, los pedidos solo van por WhatsApp, sin anotarse.
  PEDIDOS_URL: "https://script.google.com/macros/s/AKfycbyCYaTqgWVYOgh_-Tod5nHZqmNVorAZx1cowZRNUxHHbfUBwCfsZGRfZ-sX2-xyGeg/exec",

  // Carpeta donde se guardan las fotos cuando en la columna "imagen" se escribe solo el nombre del archivo.
  CARPETA_IMAGENES: "img/productos/",

  // Instagram: "@usuario", "usuario" o el enlace del perfil. Si está vacío, los botones de Instagram no aparecen.
  INSTAGRAM: "essence.bykarina",

  // Estadísticas de visitas gratis con GoatCounter (https://www.goatcounter.com):
  // crear la cuenta, elegir un código (ej: "essence-karina") y escribirlo acá.
  // El panel queda en https://CODIGO.goatcounter.com. Si está vacío, no se cuenta nada.
  GOATCOUNTER: "",

  MONEDA: "ARS",
  LOCALE: "es-AR",
};
