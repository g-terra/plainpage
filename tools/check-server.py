"""Serve check/ and app/ on the local network; print each check report, exit after one from a tablet."""
import http.server, json, os, sys, threading
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        rel = os.path.relpath(super().translate_path(path), os.getcwd())
        for d in ('check', 'app'):
            p = os.path.join(ROOT, d, rel)
            if os.path.exists(p): return os.path.normpath(p)
        return os.path.join(ROOT, 'check', 'missing')
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        if self.path != '/report' or n > 20000: return self.send_error(404)
        r = json.loads(self.rfile.read(n)); print(json.dumps(r, indent=1), flush=True)
        self.send_response(204); self.end_headers()
        if 'Macintosh' not in r.get('browser', ''): threading.Timer(1, self.server.shutdown).start()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('0.0.0.0', 5181), H).serve_forever()
