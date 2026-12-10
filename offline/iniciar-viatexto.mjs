#!/usr/bin/env node
/**
 * Via_texto — Executador Local Offline (Zero Dependências)
 *
 * Permite rodar a aplicação diretamente de qualquer pasta ou pendrive,
 * sem precisar de internet, banco em nuvem ou instalação de pacotes.
 * Todos os roteiros são salvos automaticamente como arquivos .fountain e .json
 * na subpasta "./roteiros" dentro desta mesma pasta.
 *
 * Instância única: ao iniciar esta versão, qualquer instância offline anterior
 * em execução é encerrada automaticamente para manter apenas a versão mais recente.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STATIC_DIR = __dirname;
const SCRIPTS_DIR = path.join(__dirname, 'roteiros');
const META_DIR = path.join(SCRIPTS_DIR, '.viatexto-data');
const TAKEOVER_HEADER = 'x-viatexto-takeover';
const START_PORT = Number(process.env.PORT) || 4173;
const MAX_PORT_SCAN = 20;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.fountain': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function ensureStorageDirs() {
  fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
  fs.mkdirSync(META_DIR, { recursive: true });
}

function sanitizeId(rawId) {
  return String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
}

function slugifyTitle(title) {
  const clean = String(title || 'roteiro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'roteiro';
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error('Arquivo muito grande.'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function listLocalFolderScripts() {
  ensureStorageDirs();
  const files = fs.readdirSync(META_DIR).filter((f) => f.endsWith('.json'));
  const scripts = [];
  for (const file of files) {
    try {
      const content = fs.readFileSync(path.join(META_DIR, file), 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed && parsed.id) {
        scripts.push(parsed);
      }
    } catch {
      // ignore corrupted entry
    }
  }
  scripts.sort(
    (a, b) =>
      new Date(b.updated_at || b.localSavedAt || 0).getTime() -
      new Date(a.updated_at || a.localSavedAt || 0).getTime()
  );
  return scripts;
}

function writeLocalFolderScript(record) {
  ensureStorageDirs();
  const safeId = sanitizeId(record.id);
  if (!safeId) throw new Error('ID inválido.');

  const metaPath = path.join(META_DIR, `${safeId}.json`);
  let prevFountainName = null;
  if (fs.existsSync(metaPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      prevFountainName = prev.localFountainFile || null;
    } catch {
      // ignore
    }
  }

  const fountainFilename = `${slugifyTitle(record.title)}_${safeId.slice(-6)}.fountain`;
  const fountainPath = path.join(SCRIPTS_DIR, fountainFilename);
  const header = `Título: ${record.title || 'Sem título'}\nAutor: ${record.author_name || 'Roteirista Local'}\n\n`;
  fs.writeFileSync(fountainPath, header + (record.content_fountain || ''), 'utf-8');

  if (prevFountainName && prevFountainName !== fountainFilename) {
    const oldPath = path.resolve(SCRIPTS_DIR, path.basename(prevFountainName));
    if (oldPath.startsWith(SCRIPTS_DIR + path.sep) && fs.existsSync(oldPath)) {
      try {
        fs.unlinkSync(oldPath);
      } catch {
        // ignore
      }
    }
  }

  const savedRecord = {
    ...record,
    id: safeId,
    localFountainFile: fountainFilename,
    localSavedAt: new Date().toISOString(),
    pendingSync: false,
    isLocalOnly: true,
  };
  fs.writeFileSync(metaPath, JSON.stringify(savedRecord, null, 2), 'utf-8');
  return savedRecord;
}

function deleteLocalFolderScript(rawId) {
  ensureStorageDirs();
  const safeId = sanitizeId(rawId);
  if (!safeId) return;
  const metaPath = path.join(META_DIR, `${safeId}.json`);
  if (fs.existsSync(metaPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      if (prev.localFountainFile) {
        const fp = path.resolve(SCRIPTS_DIR, path.basename(prev.localFountainFile));
        if (fp.startsWith(SCRIPTS_DIR + path.sep) && fs.existsSync(fp)) {
          fs.unlinkSync(fp);
        }
      }
    } catch {
      // ignore
    }
    fs.unlinkSync(metaPath);
  }
}

function openBrowser(url) {
  const platform = process.platform;
  if (platform === 'win32') {
    execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true }, () => {
      // ignore if headless
    });
  } else if (platform === 'darwin') {
    execFile('open', [url], () => {
      // ignore if headless
    });
  } else {
    execFile('xdg-open', [url], () => {
      // ignore if headless
    });
  }
}

function requestPortShutdown(port) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/local-shutdown',
        method: 'POST',
        headers: { [TAKEOVER_HEADER]: '1' },
        timeout: 250,
      },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => {
      resolve(false);
    });
    req.end();
  });
}

async function stopPreviousInstances() {
  const ports = Array.from({ length: MAX_PORT_SCAN }, (_, idx) => START_PORT + idx);
  const results = await Promise.all(ports.map((p) => requestPortShutdown(p)));
  const stoppedCount = results.filter(Boolean).length;
  if (stoppedCount > 0) {
    console.log(
      `[Via_texto Offline] ${stoppedCount} versão(ões) anterior(es) encerrada(s) automaticamente.`
    );
    await new Promise((r) => setTimeout(r, 300));
  }
}

const OPEN_PRESENTATION = process.argv.includes('--apresentacao');

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
  const pathname = decodeURIComponent(reqUrl.pathname);

  // Graceful single-instance takeover endpoint (loopback non-browser callers only)
  if (pathname === '/api/local-shutdown' && req.method === 'POST') {
    if (req.headers.origin || req.headers[TAKEOVER_HEADER] !== '1') {
      return sendJson(res, 403, { error: 'Operação não permitida.' });
    }
    sendJson(res, 200, { ok: true, stopping: true });
    setTimeout(() => {
      try {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        server.close(() => process.exit(0));
      } catch {
        process.exit(0);
      }
      setTimeout(() => process.exit(0), 150).unref();
    }, 30);
    return;
  }

  // Offline Plans Catalog API (for /planos presentation without internet)
  if (pathname === '/api/plans' && req.method === 'GET') {
    const plansFile = path.join(STATIC_DIR, 'plans-catalog.json');
    if (fs.existsSync(plansFile)) {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(plansFile).pipe(res);
      return;
    }
    return sendJson(res, 404, { error: 'Catálogo de planos offline não encontrado.' });
  }

  // Local Folder Offline API
  if (pathname === '/api/local-health') {
    ensureStorageDirs();
    return sendJson(res, 200, {
      ok: true,
      mode: 'local-folder',
      folderPath: SCRIPTS_DIR,
    });
  }

  if (pathname === '/api/local-folder/scripts' && req.method === 'GET') {
    try {
      const scripts = listLocalFolderScripts();
      return sendJson(res, 200, { scripts, folderPath: SCRIPTS_DIR });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Erro ao ler a pasta local.' });
    }
  }

  if (pathname === '/api/local-folder/scripts' && (req.method === 'POST' || req.method === 'PUT')) {
    try {
      const body = await readJsonBody(req);
      const saved = writeLocalFolderScript(body);
      return sendJson(res, 200, { script: saved, folderPath: SCRIPTS_DIR });
    } catch (err) {
      return sendJson(res, 400, { error: err?.message || 'Erro ao salvar roteiro na pasta.' });
    }
  }

  if (pathname.startsWith('/api/local-folder/scripts/') && req.method === 'DELETE') {
    try {
      const id = pathname.slice('/api/local-folder/scripts/'.length);
      deleteLocalFolderScript(id);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Erro ao remover roteiro da pasta.' });
    }
  }

  // Static files served safely from STATIC_DIR
  const requestedRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let targetPath = path.resolve(STATIC_DIR, requestedRel);

  // Prevent path traversal outside the app folder
  if (targetPath !== STATIC_DIR && !targetPath.startsWith(STATIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Acesso negado');
    return;
  }

  if (!fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
    targetPath = path.join(STATIC_DIR, 'index.html');
  }

  if (!fs.existsSync(targetPath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Arquivo index.html não encontrado. Execute "npm run build" antes de iniciar.');
    return;
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(targetPath).pipe(res);
});

let hasStarted = false;
let currentPort = START_PORT;
let retriesLeft = MAX_PORT_SCAN;

server.once('listening', () => {
  if (hasStarted) return;
  hasStarted = true;
  ensureStorageDirs();
  const addr = server.address();
  const boundPort = typeof addr === 'object' && addr ? addr.port : currentPort;
  const startPath = OPEN_PRESENTATION ? '/apresentacao?mode=offline' : '/?mode=offline';
  const url = `http://127.0.0.1:${boundPort}${startPath}`;
  console.log('');
  console.log('==============================================================');
  console.log(
    OPEN_PRESENTATION
      ? '  Via_texto — Modo Apresentação Offline (Pendrive)'
      : '  Via_texto — Modo Pasta Local / Pendrive Offline'
  );
  console.log(`  Endereço local: ${url}`);
  console.log(`  Pasta dos roteiros: ${SCRIPTS_DIR}`);
  console.log('  100% sem internet. Mantenha esta janela aberta durante o uso.');
  console.log('  Pressione Ctrl+C para encerrar.');
  console.log('==============================================================');
  console.log('');
  if (process.env.NO_OPEN !== '1') {
    openBrowser(url);
  }
});

server.on('error', (err) => {
  if (!hasStarted && err.code === 'EADDRINUSE' && retriesLeft > 0) {
    retriesLeft -= 1;
    currentPort += 1;
    server.listen(currentPort, '127.0.0.1');
    return;
  }
  console.error('[Via_texto Offline] Erro ao iniciar servidor local:', err.message);
  process.exit(1);
});

async function start() {
  await stopPreviousInstances();
  server.listen(currentPort, '127.0.0.1');
}

start();
