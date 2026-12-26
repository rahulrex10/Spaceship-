"""Serve the built game locally from the web archive or a development checkout."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

here = Path(__file__).resolve().parent
root = here if (here / "index.html").exists() else here.parent / "build/web"
if not (root / "main.dart.js").exists():
    raise SystemExit("Build the game first with flutter build web --no-web-resources-cdn")
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
with ThreadingHTTPServer(("127.0.0.1", 8040), handler) as server:
    print("Open http://127.0.0.1:8040 in your browser. Press Ctrl+C to stop.", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
