"""Inicia la aplicación completa en el equipo local, sin servidor Node."""
import argparse
import sys
import webbrowser
from pathlib import Path
from threading import Timer

import uvicorn
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from candelarialab.api.app import app  # noqa: E402

DIST = ROOT / "frontend" / "dist"
if not (DIST / "index.html").is_file():
    raise SystemExit("Falta frontend/dist. Ejecuta npm ci y npm run build en frontend.")
app.mount("/", StaticFiles(directory=DIST, html=True), name="interfaz")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    print(f"CandelariaLab 1.3  |  {url}  |  Ctrl+C para terminar")
    if not args.no_browser:
        timer = Timer(1.3, webbrowser.open, (url,))
        timer.daemon = True
        timer.start()
    uvicorn.run(app, host="127.0.0.1", port=args.port)
