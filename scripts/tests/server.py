import http.server, sys, functools
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *a): pass
d = sys.argv[2] if len(sys.argv) > 2 else '.'
http.server.ThreadingHTTPServer(('', int(sys.argv[1])), functools.partial(H, directory=d)).serve_forever()
