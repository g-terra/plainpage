"""Serve app/ without browser caching, so a tablet always gets the newest version. Usage: serve.py PORT [HOST]"""
import functools, http.server, os, sys
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app')
http.server.ThreadingHTTPServer((sys.argv[2] if len(sys.argv) > 2 else '127.0.0.1', int(sys.argv[1])), functools.partial(H, directory=root)).serve_forever()
