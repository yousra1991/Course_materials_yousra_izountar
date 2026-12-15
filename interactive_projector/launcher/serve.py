#!/usr/bin/env python3
"""Hand Board on macOS / Linux: serves the app folder on http://localhost:8765 and opens the browser.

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
URL = f"http://localhost:{PORT}/"
TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
    ".wasm": "application/wasm", ".task": "application/octet-stream", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".pdf": "application/pdf",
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
        super().do_GET()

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
