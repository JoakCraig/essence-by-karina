# ESSENCE by Karina — Catálogo web

Catálogo y lista de precios de cosmética natural. Sitio estático (HTML + CSS + JS, sin dependencias ni compilación).

> Precios cargados según la lista oficial del 20/12/2026. Si el sitio usa la planilla de Google Sheets, los precios que se ven son los de la planilla; `data/productos.json` queda como respaldo.

## Ver el sitio

Hace falta un servidor local (abrir `index.html` con doble clic no permite leer el JSON):

```bash
npx serve .            # o bien:
python -m http.server 8000
```

y abrir http://localhost:8000 (o el puerto que indique `serve`).

Para publicarlo, sirve cualquier hosting estático: GitHub Pages, Netlify, Vercel, Cloudflare Pages.

## Estructura

```
index.html                       Página
css/styles.css                   Estilos (incluye versión para imprimir / PDF)
js/config.js                     Fuente de datos, WhatsApp, moneda
js/app.js                        Lógica: render, buscador, filtros, pedido con descuento
data/productos.json              Datos: negocio, promoción, categorías y productos
data/plantilla-google-sheets.csv Mismos productos, listos para importar a Sheets/Excel
adjuntos/input-2e427cc2-….jpg    Logo oficial (encabezado y pie). Se recorta en círculo por CSS (.logo-marco)
img/logo.svg                     Ícono de la pestaña: flor simplificada
img/logo-essence.svg             Versión redibujada anterior, ya no se usa
img/compartir.jpg                Imagen de vista previa al compartir el link
```

## Actualizar precios

### Opción A — editar el JSON
En `data/productos.json`, cada producto tiene:

| campo | ejemplo | notas |
|---|---|---|
| `categoria` | `"jabones"` | `id` de una categoría de la lista `categorias` |
| `nombre` | `"Jabón de Lavanda"` | |
| `descripcion` | `"Relajante y aromático."` | opcional |
| `presentacion` | `"100 g"` | opcional |
| `precio` | `2800` | número sin `$` ni puntos; `null` muestra "Consultar" |
| `disponible` | `true` | `false` muestra "Sin stock" |
| `destacado` | `false` | `true` muestra la etiqueta "Favorito" |

También se editan ahí la promoción (`promocion.porcentaje`, `promocion.minimoProductos`), la fecha de actualización, WhatsApp e Instagram.

### Opción B — Google Sheets (recomendado para Karina)
1. Crear una hoja nueva → *Archivo → Importar* → subir `data/plantilla-google-sheets.csv`.
2. *Archivo → Compartir → Publicar en la web* → elegir la hoja → formato **CSV** → Publicar.
3. Copiar el enlace y pegarlo en `SHEET_CSV_URL` dentro de `js/config.js`.

Desde ahí, cualquier cambio en la planilla se ve en el sitio (Google tarda unos minutos en refrescar el CSV publicado). Columnas: `categoria, nombre, descripcion, presentacion, precio, disponible, destacado, imagen, variante, incluye` y, opcionales, `etiqueta` y `precio_anterior`. La categoría se escribe con su nombre ("Línea Premium"); si se escribe una nueva, se crea sola. `disponible`/`destacado` aceptan `si`/`no`. Si la planilla no responde, el sitio usa `productos.json` como respaldo.

### Opción C — Excel
Guardar como **CSV UTF-8** con las mismas columnas, subirlo como `data/productos.csv` y poner `SHEET_CSV_URL: "data/productos.csv"`.

## Presentaciones (tamaños y variantes)
Un mismo producto puede tener varios tamaños (125 ml / 250 ml) y/o variantes (aromas, colores…). En la web se ve **una sola tarjeta** con botones para elegir, y el precio y el botón "Agregar" cambian según lo elegido.

**En la planilla:** una fila por cada presentación, con **el mismo nombre y la misma categoría**. La descripción y la foto alcanza con ponerlas en la primera fila.

| categoria | nombre | presentacion | precio | disponible | variante |
|---|---|---|---|---|---|
| Aguas Florales | Agua de Rosas | 125 ml | 4500 | si | |
| Aguas Florales | Agua de Rosas | 250 ml | 7800 | si | |
| Aromatizante | Difusor de Varillas | 100 ml | 7500 | si | Lavanda |
| Aromatizante | Difusor de Varillas | 250 ml | 12900 | no | Eucalipto |

- La columna `variante` es opcional (también se acepta `aroma`). Si no existe o está vacía, solo se elige el tamaño.
- Una presentación con `disponible = no` aparece tachada y no se puede agregar al carrito; las demás sí.
- Cada fila puede tener su propia foto (por ejemplo, una por aroma).

**En `productos.json`:** o un elemento por presentación con el mismo `nombre`, o un solo producto con una lista `"variantes"` (ver "Agua de Rosas" en el archivo).

## Kits (combos)
Un kit es un producto más de la planilla, con su propio precio, al que se le completa la columna **`incluye`** con lo que trae. En la web se ve con la etiqueta "Kit", la lista de lo que incluye y, si se puede calcular, cuánto se ahorra frente a comprar todo por separado. En el pedido de WhatsApp aparece con su contenido debajo.

| categoria | nombre | descripcion | precio | disponible | incluye |
|---|---|---|---|---|---|
| Kits | Kit Rutina Facial | Limpieza y cuidado en 3 pasos. | 15000 | si | Gel Limpiador Facial + Tónico Facial + Crema Facial Aloe Vera |
| Kits | Kit Relax | Para un momento de calma. | 11500 | si | Jabón de Lavanda + 2 x Bruma Ambiental Lavanda |

- Los productos se separan con `+` (también sirven `;`, `,` o un salto de línea dentro de la celda con Ctrl+Enter).
- Para varias unidades de lo mismo: `2 x Jabón de Lavanda`.
- El texto se muestra tal cual se escribe, así que puede incluir cosas que no están en el catálogo ("Bolsita de regalo").
- **Ahorro:** si cada cosa del kit está escrita igual que el nombre del producto en la planilla (y con el tamaño cuando el producto tiene varios, ej: `Agua de Rosas 125 ml`), la web suma los precios y muestra "Por separado $X · Ahorrás $Y". Si algo no coincide, simplemente no se muestra el ahorro.
- La categoría puede ser "Kits" o cualquier otra. Un kit también puede tener tamaños (varias filas con el mismo nombre), igual que cualquier producto.
- Para el descuento por cantidad, un kit cuenta como 1 producto.

En `productos.json`, un kit es un producto con `"incluye": ["Producto 1", "Producto 2"]`.

## Fotos de productos
Cada producto puede tener una foto (columna `imagen` en la planilla, o campo `"imagen"` en `productos.json`). Hay dos formas:

- **Archivo en la carpeta:** guardar la foto en `img/productos/` (ej: `agua-rosas.jpg`) y escribir solo el nombre del archivo en la columna `imagen`.
- **Enlace:** pegar un enlace directo a la imagen (`https://…`). También sirve el enlace de "compartir" de Google Drive si la foto está compartida como "Cualquier persona con el enlace".

**Fotos de Drive en iPhone:** el iPhone (Safari y también Chrome) suele bloquear las fotos que vienen directo de Google Drive. Por eso la acción de GitHub *Copiar fotos de Drive* guarda una copia de cada foto de la planilla en `img/productos/drive/` y la web usa esa copia. Corre sola cada 3 horas; para que una foto nueva aparezca enseguida: pestaña **Actions → Copiar fotos de Drive → Run workflow**.

Si la celda queda vacía, la tarjeta se muestra sin foto.

**Para que las fotos se vean también en el celular:**
- No pegar rutas de la PC (`C:\Users\...\foto.jpg`): solo existen en esa computadora. Basta el nombre del archivo, y el archivo tiene que estar subido a GitHub dentro de `img/productos/`.
- Nombres en minúsculas, sin espacios ni tildes (`agua-rosas.jpg`). GitHub Pages distingue mayúsculas: `Agua.JPG` y `agua.jpg` son archivos distintos. El sitio igual prueba variantes, pero conviene no depender de eso.
- Usar JPG, PNG o WEBP. Las fotos HEIC del iPhone no se ven en todos los navegadores: exportarlas como JPG.
- Si la foto está en Drive, tiene que estar compartida como "Cualquier persona con el enlace". Conviene usar fotos horizontales (4:3) y livianas (menos de 300 KB).

## Etiquetas (Nuevo, Oferta, Sin stock…)
Columna opcional **`etiqueta`** en la planilla (o `"etiqueta"` en `productos.json`). Se escribe el texto tal cual se quiere ver; varias se separan con coma.

| etiqueta | qué hace |
|---|---|
| `Nuevo` | etiqueta verde |
| `Oferta` | etiqueta rosa. Si además se completa **`precio_anterior`**, se muestra "Antes ~~$X~~" sobre el precio (y la etiqueta Oferta aparece sola aunque no se escriba) |
| `Últimas unidades` | etiqueta naranja |
| `Sin stock` / `Agotado` | igual que poner `disponible = no` |
| `Favorito` / `Destacado` | igual que poner `destacado = si` |
| cualquier otro texto | etiqueta con el color de la marca |

- Como la descripción, alcanza con escribirla en la primera fila del producto.
- Cada etiqueta en uso aparece como botón de filtro al lado de "Todo" (ej: tocar "Oferta" muestra solo las ofertas).
- Las columnas `disponible` y `destacado` siguen funcionando igual que antes.

## Sobre Karina
La sección está al final de `index.html` (buscar `id="sobre"`): el texto se edita ahí. Para poner una foto de Karina, subir `img/karina.jpg`; si no está, se muestra el logo.

## Instagram
Escribir el usuario en `INSTAGRAM` dentro de `js/config.js` (ej: `"@essencebykarina"`). Aparecen el botón del encabezado, el de la sección "Sobre Karina" y el enlace del pie. Si queda vacío, no se muestran.

## Vista previa al compartir el link
Al pegar el link en WhatsApp, Instagram o Facebook se ve `img/compartir.jpg` (1200×630) con el título y la descripción de las etiquetas `og:` de `index.html`. WhatsApp guarda la vista previa un tiempo: si se cambia la imagen, subirle el número `?v=` en esas etiquetas.

## Estadísticas de visitas (gratis)
Con [GoatCounter](https://www.goatcounter.com), sin cookies ni avisos de privacidad:
1. Crear una cuenta gratis en goatcounter.com y elegir un código (ej: `essence-karina`).
2. Escribir ese código en `GOATCOUNTER` dentro de `js/config.js`.
3. Ver las estadísticas en `https://CODIGO.goatcounter.com`.

Además de las visitas, se cuentan: `visto/…` (producto que estuvo a la vista al menos 1,5 s), `carrito/…` (agregado al carrito), `pedido/…` (enviado en un pedido), `busqueda/…` (lo que se buscó) y los toques en los botones de WhatsApp e Instagram. En el panel salen ordenados de más a menos.

## WhatsApp
El botón "Enviar pedido" abre WhatsApp (sirve igual para WhatsApp Business) con el pedido ya escrito. Se activa poniendo el número en `WHATSAPP` dentro de `js/config.js`, con código de país y sin `+` ni espacios (ej: `5493511234567`).

## Funciones
- Categorías: Aguas Florales, Cremas Hidratantes, Arcillas, Limpieza Facial, Aromatizante, Línea Premium, Cuidado Capilar, Cuidado Infantil, Desodorantes, Jabones.
- Buscador y filtro por categoría.
- Aviso de 10% de descuento por 3 o más productos.
- Armado de pedido: aplica el descuento solo y, si hay un número de WhatsApp configurado, envía el pedido con el detalle.
- Versión para imprimir (Ctrl+P → Guardar como PDF) para compartir la lista de precios.
