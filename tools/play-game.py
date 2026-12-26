"""Serve the built third-person game (game/dist) on 0.0.0.0:8040."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

root = Path(__file__).resolve().parent.parent / "game" / "dist"
if not (root / "index.html").exists():
    raise SystemExit("Build first: npm run build:game")
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
with ThreadingHTTPServer(("0.0.0.0", 8040), handler) as server:
    print("Orbital Frontier 3D (Shattered Orbit) at http://0.0.0.0:8040", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
