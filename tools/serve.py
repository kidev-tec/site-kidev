#!/usr/bin/env python3
"""Servidor estático com gzip (stdlib) para CI/perf local — D1 intacto: só serve, não transforma o repo."""
import gzip, os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class GzipHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
    def do_GET(self):
        path = self.translate_path(self.path)
        if os.path.isfile(path) and path.endswith((".html", ".css", ".js", ".svg", ".json", ".txt", ".xml")):
            with open(path, "rb") as f:
                body = f.read()
            gz = gzip.compress(body, 6)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(path))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(gz)))
            self.end_headers()
            self.wfile.write(gz)
        else:
            super().do_GET()

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ThreadingHTTPServer(("127.0.0.1", port), GzipHandler).serve_forever()
