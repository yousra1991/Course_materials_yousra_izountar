#!/usr/bin/env python3
"""Hand Board on macOS / Linux: serves the app folder on http://localhost:8765 and opens the browser.
The course folder (the downloaded repository) is served under /cours/.

The browser gives the webcam only to secure pages, and http://localhost is one. The server
listens on 127.0.0.1 only. Usage: python3 launcher/serve.py [port]
"""
import functools
import http.server
import os
import socketserver
import sys
import threading
import urllib.request
import webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "app")
# the course folder (the downloaded repository: it holds interactive_projector and lectures), served under /cours/
COURSES = os.path.dirname(os.path.dirname(ROOT))
if not os.path.isdir(os.path.join(COURSES, "lectures")):
    COURSES = None
URL = f"http://localhost:{PORT}/"
TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
    ".wasm": "application/wasm", ".task": "application/octet-stream", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".pdf": "application/pdf", ".webp": "image/webp", ".woff2": "font/woff2",
    ".xml": "application/xml", ".xsl": "application/xml",
}


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def do_GET(self):
        if self.path == "/handboard-ping":
            body = b"handboard"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] == "/cours":
            self.send_response(301)
            self.send_header("Location", "/cours/")
            self.end_headers()
            return
        if self.path.startswith("/cours/") and not COURSES:
            self.send_error(404)
            return
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)  # no folder listings
        return None

    def translate_path(self, path):
        if COURSES and path.startswith("/cours/"):
            rel = super().translate_path(path[len("/cours"):])
            return os.path.join(COURSES, os.path.relpath(rel, self.directory))
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def already_running():
    try:
        with urllib.request.urlopen(URL + "handboard-ping", timeout=1) as r:
            return r.read() == b"handboard"
    except OSError:
        return False


def main():
    if already_running():
        webbrowser.open(URL)
        return
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=ROOT)) as httpd:
        print(f"Hand Board : {URL}  (Ctrl+C pour arreter)")
        threading.Timer(0.6, lambda: webbrowser.open(URL)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
