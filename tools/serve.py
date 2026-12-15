"""Loopback-only preview. Never serve the server, private files, Git or test fixtures."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
TYPES = {".js":"text/javascript", ".css":"text/css", ".webp":"image/webp",
         ".svg":"image/svg+xml", ".png":"image/png", ".txt":"text/plain", ".woff2":"font/woff2"}
APP_ID = hashlib.sha256((ROOT/"assets/lab/app.js").read_bytes()).hexdigest()

class Preview(BaseHTTPRequestHandler):
    def log_message(self, *args):
        # OAuth codes and other URL parameters must not be printed.
        pass

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if self.headers.get("Host") not in ("127.0.0.1:%d" % self.server.server_port,
                                             "localhost:%d" % self.server.server_port):
            return self.send_error(403)
        try:
            path = unquote(urlsplit(self.path).path).lstrip("/") or "index.html"
            target = (ROOT/path).resolve()
            if any(piece.startswith(".") for piece in Path(path).parts) or target != ROOT/path:
                return self.send_error(404)
            if path == "assets/lab/config.local.json":
                mime = "application/json"
                data = target.read_bytes() if target.is_file() else b"{}"
            else:
                mime = {"index.html":"text/html", "LICENSE":"text/plain", "favicon.svg":"image/svg+xml"}.get(path)
                if path.startswith("assets/"):
                    mime = TYPES.get(target.suffix.lower())
                if not mime or not target.is_file():
                    return self.send_error(404)
                data = target.read_bytes()
        except (OSError, ValueError, RuntimeError):
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mime + ("; charset=utf-8" if mime.startswith("text/") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-GML-Preview", APP_ID)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port",type=int,default=4178)
    parser.add_argument("--open",action="store_true")
    args = parser.parse_args()
    url = "http://127.0.0.1:%d/" % args.port
    try:
        server = ThreadingHTTPServer(("127.0.0.1",args.port),Preview)
    except OSError:
        if args.open:
            try:
                with urlopen(url,timeout=2) as response:
                    if response.headers.get("X-GML-Preview")==APP_ID:
                        webbrowser.open(url)
                        raise SystemExit
            except OSError:
                pass
        raise SystemExit("This port is busy. Stop the other preview before launching this version.")
    print("Gesture Music Lab    "+url+"    Press Control-C to stop.",flush=True)
    if args.open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
