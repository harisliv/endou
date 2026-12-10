# Serves the lab over http://localhost:8799 and appends every POST /report body to a JSONL file.
# Usage: python3 server.py <lab dir> <out.jsonl>
import http.server, json, sys, time
ROOT, OUT = sys.argv[1], sys.argv[2]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0)); body = self.rfile.read(n)
        with open(OUT, 'a') as f: f.write(json.dumps({'t': time.time(), **json.loads(body)}) + '\n')
        self.send_response(204); self.end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('0.0.0.0', 8799), H).serve_forever()
