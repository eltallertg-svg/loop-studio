"""Servidor local de desarrollo: sirve app/ sin caché para que cada cambio se vea al recargar."""
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 5180
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
handler = functools.partial(NoCache, directory=root)
http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
