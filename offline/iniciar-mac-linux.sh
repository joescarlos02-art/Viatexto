#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

# Encerra qualquer instância offline anterior do Via_texto antes de iniciar a versão atual
pkill -f "iniciar-viatexto.mjs" 2>/dev/null || true
pkill -f "ViaTextoHandler" 2>/dev/null || true

START_MODE="${1:-studio}"
if [ "$START_MODE" = "--apresentacao" ]; then
  START_PATH="/apresentacao?mode=offline"
else
  START_PATH="/?mode=offline"
fi

if command -v node >/dev/null 2>&1; then
  echo "Iniciando a versão mais recente do Via_texto (100% offline)..."
  if [ "$START_MODE" = "--apresentacao" ]; then
    node "$DIR/iniciar-viatexto.mjs" --apresentacao
  else
    node "$DIR/iniciar-viatexto.mjs"
  fi
  exit 0
fi

if command -v python3 >/dev/null 2>&1; then
  echo "Node.js não encontrado — iniciando via Python 3 nativo (100% offline)..."
  python3 - "$DIR" "$START_PATH" <<'PYEOF'
import http.server, os, socketserver, sys, threading, webbrowser, urllib.parse

root = os.path.abspath(sys.argv[1])
start_path = sys.argv[2]

class ViaTextoHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=root, **kwargs)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/api/local-shutdown':
            if self.headers.get('Origin') or self.headers.get('X-ViaTexto-Takeover') != '1':
                self.send_error(403)
                return
            body = b'{"ok":true,"stopping":true}'
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return
        self.send_error(405)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == '/api/plans':
            self.path = '/plans-catalog.json'
            return super().do_GET()
        rel = parsed.path.lstrip('/')
        target = os.path.abspath(os.path.join(root, rel))
        if target != root and not target.startswith(root + os.sep):
            self.send_error(403)
            return
        if not os.path.isfile(target):
            self.path = '/index.html'
        return super().do_GET()

port = 4173
httpd = None
for p in range(4173, 4193):
    try:
        httpd = socketserver.TCPServer(('127.0.0.1', p), ViaTextoHandler)
        port = p
        break
    except OSError:
        continue

if httpd is None:
    print("Não foi possível abrir uma porta local disponível.")
    sys.exit(1)

url = f"http://127.0.0.1:{port}{start_path}"
print("")
print("==============================================================")
print("  Via_texto — Modo Offline de Pendrive (Python 3)")
print(f"  Endereço local: {url}")
print("  100% sem internet. Pressione Ctrl+C para encerrar.")
print("==============================================================")
print("")
threading.Timer(0.6, lambda: webbrowser.open(url)).start()
try:
    httpd.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    httpd.server_close()
PYEOF
  exit 0
fi

echo ""
echo "[Via_texto] Nem Node.js nem Python 3 foram encontrados neste computador."
echo "Instale o Node.js LTS (https://nodejs.org) para rodar offline desta pasta."
echo ""
read -r -p "Pressione Enter para sair..."
exit 1
