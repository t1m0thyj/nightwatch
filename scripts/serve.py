"""Serve only the dashboard and its generated assets on the loopback interface."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {
    'index.html': 'text/html; charset=utf-8',
    'assets/dashboard.js': 'text/javascript; charset=utf-8',
    'assets/dashboard.css': 'text/css; charset=utf-8',
    'assets/mark.svg': 'image/svg+xml',
    'data/snapshot.js': 'text/javascript; charset=utf-8',
    'data/status.js': 'text/javascript; charset=utf-8',
}


class DashboardHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Host', '').split(':')[0] not in {'127.0.0.1', 'localhost'}:
            self.send_error(403)
            return
        path = urlsplit(self.path).path.lstrip('/') or 'index.html'
        if path not in ASSETS:
            self.send_error(404)
            return
        try:
            body = (ROOT / path).read_bytes()
        except FileNotFoundError:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', ASSETS[path])
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 4187), DashboardHandler) as server:
        print('Nightwatch is running at http://127.0.0.1:4187/  Press Ctrl+C to stop.', flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
