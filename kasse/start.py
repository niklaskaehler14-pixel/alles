#!/usr/bin/env python3
"""Startet den Markt-Simulator: lokaler Webserver + Browser öffnet sich automatisch."""
import http.server, socketserver, os, webbrowser, threading, functools

ROOT = os.path.dirname(os.path.abspath(__file__))
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
for port in range(8000, 8020):
    try:
        httpd = socketserver.TCPServer(("127.0.0.1", port), handler)
        break
    except OSError:
        continue
url = f"http://localhost:{port}/index.html"
print(f"Markt-Simulator läuft auf {url}  (Beenden: Strg+C)")
threading.Timer(1.0, lambda: webbrowser.open(url)).start()
try:
    httpd.serve_forever()
except KeyboardInterrupt:
    pass
