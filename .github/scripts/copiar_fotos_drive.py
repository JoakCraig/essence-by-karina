"""Copia al sitio las fotos de Google Drive que aparecen en la planilla.

En iPhone/iPad, Google Drive suele no entregar las fotos a otras páginas (bloqueo de cookies
de terceros), así que el sitio usa primero estas copias: img/productos/drive/<id>.jpg.
Se ejecuta desde la acción "Copiar fotos de Drive" (.github/workflows/fotos-drive.yml).
"""
import io
import json
import re
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

RAIZ = Path(__file__).resolve().parents[2]
DESTINO = RAIZ / "img" / "productos" / "drive"
PATRON_DRIVE = re.compile(
    r"drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:[^\s\"',]*&)?id=|thumbnail\?(?:[^\s\"',]*&)?id=)([\w-]+)"
)
ANCHO_MAX = 1000
AGENTE = {"User-Agent": "Mozilla/5.0 (compatible; copiar-fotos-drive)"}


def leer(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENTE), timeout=60) as r:
        return r.read(), r.headers.get("Content-Type", "")


def textos_fuente():
    """Contenido de la planilla publicada (si hay) y de data/productos.json."""
    config = (RAIZ / "js" / "config.js").read_text(encoding="utf-8")
    m = re.search(r'SHEET_CSV_URL:\s*"([^"]*)"', config)
    if m and m.group(1).startswith("http"):
        try:
            yield leer(m.group(1))[0].decode("utf-8", "replace")
        except Exception as e:  # la planilla puede no responder un rato
            print(f"No se pudo leer la planilla: {e}")
    json_path = RAIZ / "data" / "productos.json"
    if json_path.exists():
        yield json.dumps(json.loads(json_path.read_text(encoding="utf-8")))


def descargar(id_):
    for url in (
        f"https://lh3.googleusercontent.com/d/{id_}=w{ANCHO_MAX}",
        f"https://drive.google.com/thumbnail?id={id_}&sz=w{ANCHO_MAX}",
        f"https://drive.google.com/uc?export=download&id={id_}",
    ):
        try:
            datos, tipo = leer(url)
            img = Image.open(io.BytesIO(datos))
            img.load()
            return img
        except Exception as e:
            muestra = ""
            if "datos" in locals():
                muestra = f" [{tipo}] {datos[:200]!r}"
                del datos
            print(f"  {url}: {e}{muestra}")
    return None


def a_jpeg(img):
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        fondo = Image.new("RGB", img.size, "white")
        fondo.paste(img, mask=img.split()[-1])
        img = fondo
    img = img.convert("RGB")
    if img.width > ANCHO_MAX:
        img = img.resize((ANCHO_MAX, round(img.height * ANCHO_MAX / img.width)), Image.LANCZOS)
    salida = io.BytesIO()
    img.save(salida, "JPEG", quality=82, optimize=True, progressive=True)
    return salida.getvalue()


def main():
    ids = []
    for texto in textos_fuente():
        for id_ in PATRON_DRIVE.findall(texto):
            if id_ not in ids:
                ids.append(id_)
    print(f"Fotos de Drive encontradas: {len(ids)}")
    DESTINO.mkdir(parents=True, exist_ok=True)
    fallos = 0
    for id_ in ids:
        img = descargar(id_)
        if img is None:
            fallos += 1
            print(f"✗ {id_}: no se pudo descargar (¿está compartida como 'Cualquier persona con el enlace'?)")
            continue
        archivo = DESTINO / f"{id_}.jpg"
        nuevo = a_jpeg(img)
        if not archivo.exists() or archivo.read_bytes() != nuevo:
            archivo.write_bytes(nuevo)
            print(f"✓ {id_}: actualizada")
        else:
            print(f"= {id_}: sin cambios")
    # No se borran fotos viejas: si una celda cambia de foto, la anterior queda sin uso pero no molesta.
    return 1 if ids and fallos == len(ids) else 0


if __name__ == "__main__":
    sys.exit(main())
