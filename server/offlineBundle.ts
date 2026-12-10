import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { buildPublicPlansData } from './businessModel.ts';

interface ZipEntryInput {
  zipPath: string;
  data: Buffer;
  executable: boolean;
  mtime: Date;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Pure-Node PKZIP writer using built-in zlib (Deflate) with Unix executable
 * permissions preserved for macOS/Linux launchers and UTF-8 filenames enabled.
 */
function createZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.zipPath, 'utf8');
    const uncompressed = entry.data;
    const compressed = zlib.deflateRawSync(uncompressed, { level: 6 });
    const useDeflate = compressed.length < uncompressed.length;
    const payload = useDeflate ? compressed : uncompressed;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(uncompressed);
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime);

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8); // Compression method
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    localChunks.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    const unixMode = entry.executable ? 0o100755 : 0o100644;
    centralHeader.writeUInt32LE(0x02014b50, 0); // Central file header signature
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // Version made by: Unix (3), ZIP 2.0
    centralHeader.writeUInt16LE(20, 6); // Version needed to extract
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // Extra field length
    centralHeader.writeUInt16LE(0, 32); // File comment length
    centralHeader.writeUInt16LE(0, 34); // Disk number start
    centralHeader.writeUInt16LE(0, 36); // Internal file attributes
    centralHeader.writeUInt32LE((unixMode << 16) >>> 0, 38); // External file attributes
    centralHeader.writeUInt32LE(offset, 42); // Relative offset of local header

    centralChunks.push(centralHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralChunks.reduce((sum, b) => sum + b.length, 0);

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // Number of this disk
  eocd.writeUInt16LE(0, 6); // Disk where central directory starts
  eocd.writeUInt16LE(entries.length, 8); // Entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // Total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20); // Comment length

  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

const SKIP_DIRS = new Set(['roteiros', 'node_modules', '.git', 'src']);
const SKIP_REL_DIRS = new Set(['assets/aistudio']);
const EXECUTABLE_FILES = new Set([
  'iniciar-mac-linux.sh',
  'apresentacao-mac-linux.sh',
  'iniciar-viatexto.mjs',
]);

function collectDistFiles(distDir: string, currentDir: string, out: ZipEntryInput[]): void {
  const dirEntries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const dirent of dirEntries) {
    if (dirent.name.startsWith('.')) continue;
    if (dirent.isSymbolicLink()) continue;

    const fullPath = path.resolve(currentDir, dirent.name);
    if (!fullPath.startsWith(distDir + path.sep)) continue;

    if (dirent.isDirectory()) {
      const relDir = path.relative(distDir, fullPath).split(path.sep).join('/');
      if ((currentDir === distDir && SKIP_DIRS.has(dirent.name)) || SKIP_REL_DIRS.has(relDir)) {
        continue;
      }
      collectDistFiles(distDir, fullPath, out);
    } else if (dirent.isFile()) {
      const rel = path.relative(distDir, fullPath).split(path.sep).join('/');
      const stat = fs.statSync(fullPath);
      out.push({
        zipPath: `Via_texto_Offline/${rel}`,
        data: fs.readFileSync(fullPath),
        executable: EXECUTABLE_FILES.has(dirent.name),
        mtime: stat.mtime,
      });
    }
  }
}

let inFlightBuild: Promise<void> | null = null;
let cachedZip: { key: string; buffer: Buffer } | null = null;

async function ensureDistBuilt(distDir: string): Promise<void> {
  const indexFile = path.join(distDir, 'index.html');
  const launcherFile = path.join(distDir, 'iniciar-viatexto.mjs');

  if (fs.existsSync(indexFile) && fs.existsSync(launcherFile)) {
    return;
  }

  if (!inFlightBuild) {
    inFlightBuild = (async () => {
      const { build } = await import('vite');
      await build({
        root: process.cwd(),
        logLevel: 'warn',
      });
    })().finally(() => {
      inFlightBuild = null;
    });
  }

  await inFlightBuild;
}

/**
 * Builds (if needed) and returns a cached ZIP buffer containing the ready-to-run
 * Via_texto_Offline portable folder (dist/ static app + zero-dependency launchers).
 */
export async function getOfflineFolderZipBuffer(): Promise<Buffer> {
  const distDir = path.resolve(process.cwd(), 'dist');
  const offlineDir = path.resolve(process.cwd(), 'offline');
  await ensureDistBuilt(distDir);

  // Sync latest offline USB launchers from /offline into dist/ if available
  if (fs.existsSync(offlineDir) && fs.existsSync(distDir)) {
    fs.cpSync(offlineDir, distDir, { recursive: true, force: true });
  }

  const indexFile = path.join(distDir, 'index.html');
  const launcherFile = path.join(distDir, 'iniciar-viatexto.mjs');
  if (!fs.existsSync(indexFile) || !fs.existsSync(launcherFile)) {
    throw new Error('Não foi possível preparar os arquivos da pasta offline.');
  }

  const plansPayload = JSON.stringify(buildPublicPlansData(), null, 2);
  const offlineMtimes = fs.existsSync(offlineDir)
    ? fs
        .readdirSync(offlineDir)
        .sort()
        .map((name) => {
          const p = path.join(offlineDir, name);
          return fs.existsSync(p) ? `${name}:${fs.statSync(p).mtimeMs}` : '';
        })
        .join('|')
    : '';
  const cacheKey = `${fs.statSync(indexFile).mtimeMs}:${offlineMtimes}:${plansPayload.length}`;
  if (cachedZip && cachedZip.key === cacheKey) {
    return cachedZip.buffer;
  }

  const entries: ZipEntryInput[] = [];
  collectDistFiles(distDir, distDir, entries);

  // Always embed fresh offline plans catalog JSON for /planos without internet
  const existingPlansIdx = entries.findIndex(
    (e) => e.zipPath === 'Via_texto_Offline/plans-catalog.json'
  );
  const plansEntry: ZipEntryInput = {
    zipPath: 'Via_texto_Offline/plans-catalog.json',
    data: Buffer.from(plansPayload, 'utf8'),
    executable: false,
    mtime: new Date(),
  };
  if (existingPlansIdx >= 0) {
    entries[existingPlansIdx] = plansEntry;
  } else {
    entries.push(plansEntry);
  }

  entries.sort((a, b) => a.zipPath.localeCompare(b.zipPath));

  const buffer = createZipBuffer(entries);
  cachedZip = { key: cacheKey, buffer };
  return buffer;
}
