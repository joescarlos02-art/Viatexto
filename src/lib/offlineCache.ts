import { apiFetch, ApiError } from './api';
import type {
  AuthUser,
  ScriptComment,
  ScriptDetail,
  ScriptSnapshot,
  ScriptSummary,
} from '../types';

const DB_NAME = 'via-texto-offline-cache';
const DB_VERSION = 1;
const STORE_SCRIPTS = 'scripts';
const STORE_META = 'meta';
const LOCAL_MODE_STORAGE_KEY = 'via_texto_standalone_offline_v1';

export const LOCAL_OFFLINE_USER: AuthUser = {
  id: 'local-offline-user',
  name: 'Roteirista Local',
  email: 'offline@pasta-local',
  role: 'writer',
  avatarColor: '#9A6B2F',
  mfaEnabled: false,
  mfaVerified: false,
};

let localFolderServerActive = false;
let localFolderServerPath: string | null = null;
let localFolderDetectionDone = false;

export function isLocalFolderServerActive(): boolean {
  return localFolderServerActive;
}

export function getLocalFolderServerPath(): string | null {
  return localFolderServerPath;
}

export function isStandaloneLocalMode(): boolean {
  if (localFolderServerActive) return true;
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'file:') return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'offline') return true;
    return window.localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setStandaloneLocalMode(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(LOCAL_MODE_STORAGE_KEY, 'true');
    } else {
      window.localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Checks whether the app is being served by the zero-dependency local folder
 * launcher (iniciar-viatexto.mjs). Returns true + local scripts folder path.
 */
export async function detectLocalFolderServer(): Promise<{
  active: boolean;
  folderPath: string | null;
}> {
  if (localFolderDetectionDone) {
    return { active: localFolderServerActive, folderPath: localFolderServerPath };
  }
  localFolderDetectionDone = true;

  if (typeof window === 'undefined' || window.location.protocol === 'file:') {
    return { active: false, folderPath: null };
  }

  const host = window.location.hostname;
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocalHost) {
    return { active: false, folderPath: null };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 900);
    const res = await fetch('/api/local-health', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timer);

    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (data?.mode === 'local-folder') {
          localFolderServerActive = true;
          localFolderServerPath = typeof data.folderPath === 'string' ? data.folderPath : null;
          return { active: true, folderPath: localFolderServerPath };
        }
      }
    }
  } catch {
    // Running in normal web/cloud server mode
  }

  return { active: false, folderPath: null };
}

async function mirrorScriptToLocalFolderDisk(record: CachedScriptRecord): Promise<void> {
  if (!localFolderServerActive) return;
  try {
    await fetch('/api/local-folder/scripts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record),
    });
  } catch {
    // IndexedDB copy remains safely persisted
  }
}

async function deleteScriptFromLocalFolderDisk(scriptId: string): Promise<void> {
  if (!localFolderServerActive) return;
  try {
    await fetch(`/api/local-folder/scripts/${encodeURIComponent(scriptId)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
}

export async function hydrateFromLocalFolderServer(): Promise<CachedScriptRecord[]> {
  if (!localFolderServerActive) {
    return getCachedScriptList();
  }
  try {
    const res = await fetch('/api/local-folder/scripts', { cache: 'no-store' });
    if (!res.ok) return getCachedScriptList();
    const data = await res.json();
    const diskScripts: CachedScriptRecord[] = Array.isArray(data?.scripts) ? data.scripts : [];

    // Merge disk scripts and IndexedDB scripts, keeping the newest version of each
    const idbScripts = await getCachedScriptList();
    const mergedMap = new Map<string, CachedScriptRecord>();

    for (const s of idbScripts) {
      mergedMap.set(s.id, s);
    }
    for (const ds of diskScripts) {
      const existing = mergedMap.get(ds.id);
      if (
        !existing ||
        new Date(ds.updated_at || ds.localSavedAt || 0).getTime() >=
          new Date(existing.updated_at || existing.localSavedAt || 0).getTime()
      ) {
        mergedMap.set(ds.id, { ...ds, pendingSync: false, isLocalOnly: true });
      }
    }

    const mergedList = Array.from(mergedMap.values()).sort(
      (a, b) =>
        new Date(b.updated_at || b.localSavedAt).getTime() -
        new Date(a.updated_at || a.localSavedAt).getTime()
    );

    const db = await openCacheDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
          const store = tx.objectStore(STORE_SCRIPTS);
          for (const rec of mergedList) {
            store.put(rec);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    // Write back any IDB-only scripts to disk so the folder is always complete
    const diskIds = new Set(diskScripts.map((s) => s.id));
    for (const rec of mergedList) {
      if (!diskIds.has(rec.id)) {
        void mirrorScriptToLocalFolderDisk(rec);
      }
    }

    return mergedList;
  } catch {
    return getCachedScriptList();
  }
}

export interface CachedScriptRecord extends ScriptDetail {
  localSavedAt: string;
  baseUpdatedAt?: string;
  pendingSync: boolean;
  isLocalOnly?: boolean;
  comments?: ScriptComment[];
  snapshots?: ScriptSnapshot[];
}

export interface OfflineCacheStats {
  cachedCount: number;
  pendingCount: number;
  lastSavedAt: string | null;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SCRIPTS)) {
          const store = db.createObjectStore(STORE_SCRIPTS, { keyPath: 'id' });
          store.createIndex('updated_at', 'updated_at', { unique: false });
          store.createIndex('pendingSync', 'pendingSync', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return openCacheDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(storeName, mode);
          const store = tx.objectStore(storeName);
          const req = executor(store);
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

export function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof TypeError) {
    return true;
  }
  const msg = String((err as any)?.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  );
}

export function isLocalOfflineScriptId(scriptId: string): boolean {
  return scriptId.startsWith('local-');
}

// ============================================================================
// META STORE (User profile & per-script Offline-First preference)
// ============================================================================

export async function cacheUserProfile(user: AuthUser): Promise<void> {
  await runTx(STORE_META, 'readwrite', (store) =>
    store.put({ key: 'userProfile', value: user, updatedAt: new Date().toISOString() })
  );
}

export async function getCachedUserProfile(): Promise<AuthUser | null> {
  const row = await runTx<{ key: string; value: AuthUser }>(STORE_META, 'readonly', (store) =>
    store.get('userProfile')
  );
  return row?.value ?? null;
}

export async function clearCachedUserProfile(): Promise<void> {
  await runTx(STORE_META, 'readwrite', (store) => store.delete('userProfile'));
}

export async function setScriptOfflinePreference(
  scriptId: string,
  enabled: boolean
): Promise<void> {
  await runTx(STORE_META, 'readwrite', (store) =>
    store.put({
      key: `offlinePref:${scriptId}`,
      value: enabled,
      updatedAt: new Date().toISOString(),
    })
  );
}

export async function getScriptOfflinePreference(scriptId: string): Promise<boolean> {
  const row = await runTx<{ key: string; value: boolean }>(STORE_META, 'readonly', (store) =>
    store.get(`offlinePref:${scriptId}`)
  );
  return typeof row?.value === 'boolean' ? row.value : true;
}

// ============================================================================
// SCRIPTS STORE (Full offline read/write cache & autosave mirror)
// ============================================================================

export async function getCachedScriptDetail(scriptId: string): Promise<CachedScriptRecord | null> {
  return runTx<CachedScriptRecord>(STORE_SCRIPTS, 'readonly', (store) => store.get(scriptId));
}

export async function getCachedScriptList(): Promise<CachedScriptRecord[]> {
  const rows = await runTx<CachedScriptRecord[]>(STORE_SCRIPTS, 'readonly', (store) =>
    store.getAll()
  );
  if (!rows) return [];
  return [...rows].sort(
    (a, b) => new Date(b.updated_at || b.localSavedAt).getTime() - new Date(a.updated_at || a.localSavedAt).getTime()
  );
}

/**
 * Merges fresh server script summaries into IndexedDB while preserving cached
 * Fountain content, comments, snapshots, and any unsynced local edits.
 */
export async function cacheScriptList(serverScripts: ScriptSummary[]): Promise<CachedScriptRecord[]> {
  const db = await openCacheDb();
  const existingList = await getCachedScriptList();
  const existingMap = new Map<string, CachedScriptRecord>();
  for (const item of existingList) {
    existingMap.set(item.id, item);
  }

  const now = new Date().toISOString();
  const serverIds = new Set<string>();
  const merged: CachedScriptRecord[] = [];

  for (const summary of serverScripts) {
    serverIds.add(summary.id);
    const prev = existingMap.get(summary.id);
    if (prev && prev.pendingSync) {
      // Keep locally modified title/logline/content/metrics until flushed
      merged.push({
        ...prev,
        drive_file_id: summary.drive_file_id ?? prev.drive_file_id,
        drive_synced_at: summary.drive_synced_at ?? prev.drive_synced_at,
        permission: summary.permission,
      });
    } else {
      merged.push({
        ...summary,
        content_fountain: prev?.content_fountain ?? '',
        has_yjs_state: prev?.has_yjs_state ?? false,
        share_edit_token: prev?.share_edit_token ?? null,
        share_view_token: prev?.share_view_token ?? '',
        comments: prev?.comments,
        snapshots: prev?.snapshots,
        localSavedAt: prev?.localSavedAt ?? now,
        pendingSync: false,
        isLocalOnly: false,
      });
    }
  }

  // Keep any offline-created scripts that haven't synced to the server yet
  for (const prev of existingList) {
    if (!serverIds.has(prev.id) && (prev.isLocalOnly || prev.pendingSync)) {
      merged.push(prev);
    }
  }

  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_SCRIPTS, 'readwrite');
        const store = tx.objectStore(STORE_SCRIPTS);

        // Remove server-deleted scripts that have no pending local edits
        for (const prev of existingList) {
          if (!serverIds.has(prev.id) && !prev.isLocalOnly && !prev.pendingSync) {
            store.delete(prev.id);
          }
        }
        for (const record of merged) {
          store.put(record);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return merged.sort(
    (a, b) => new Date(b.updated_at || b.localSavedAt).getTime() - new Date(a.updated_at || a.localSavedAt).getTime()
  );
}

export async function cacheScriptDetail(
  detail: ScriptDetail,
  extras?: {
    comments?: ScriptComment[];
    snapshots?: ScriptSnapshot[];
    pendingSync?: boolean;
  }
): Promise<CachedScriptRecord> {
  const prev = await getCachedScriptDetail(detail.id);
  const now = new Date().toISOString();

  const record: CachedScriptRecord = {
    ...detail,
    baseUpdatedAt: detail.updated_at || prev?.baseUpdatedAt,
    comments: extras?.comments ?? prev?.comments ?? [],
    snapshots: extras?.snapshots ?? prev?.snapshots ?? [],
    localSavedAt: now,
    pendingSync: extras?.pendingSync ?? false,
    isLocalOnly: isLocalOfflineScriptId(detail.id),
  };

  await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(record));
  return record;
}

export async function saveLocalScriptAutosave(
  scriptId: string,
  patch: {
    title?: string;
    logline?: string;
    content_fountain?: string;
    scene_count?: number;
    page_count?: number;
    baseUpdatedAt?: string;
    pendingSync?: boolean;
    comments?: ScriptComment[];
    snapshots?: ScriptSnapshot[];
    fallbackDetail?: ScriptDetail;
  }
): Promise<CachedScriptRecord | null> {
  const existing = await getCachedScriptDetail(scriptId);
  const base = existing || patch.fallbackDetail;
  if (!base) return null;

  const now = new Date().toISOString();
  const updated: CachedScriptRecord = {
    ...base,
    title: patch.title !== undefined ? patch.title : base.title,
    logline: patch.logline !== undefined ? patch.logline : base.logline,
    content_fountain:
      patch.content_fountain !== undefined ? patch.content_fountain : base.content_fountain,
    scene_count: patch.scene_count !== undefined ? patch.scene_count : base.scene_count,
    page_count: patch.page_count !== undefined ? patch.page_count : base.page_count,
    baseUpdatedAt:
      patch.baseUpdatedAt !== undefined
        ? patch.baseUpdatedAt
        : existing?.baseUpdatedAt ?? base.updated_at,
    comments: patch.comments !== undefined ? patch.comments : existing?.comments ?? [],
    snapshots: patch.snapshots !== undefined ? patch.snapshots : existing?.snapshots ?? [],
    updated_at: now,
    localSavedAt: now,
    pendingSync:
      localFolderServerActive
        ? false
        : patch.pendingSync !== undefined
        ? patch.pendingSync
        : true,
    isLocalOnly: existing?.isLocalOnly ?? isLocalOfflineScriptId(scriptId),
  };

  await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(updated));
  await mirrorScriptToLocalFolderDisk(updated);
  return updated;
}

export async function createLocalOfflineScript(
  user: AuthUser,
  title: string,
  logline: string,
  contentFountain?: string
): Promise<CachedScriptRecord> {
  const now = new Date().toISOString();
  const randomSuffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const id = `local-${randomSuffix}`;

  const initialContent =
    contentFountain?.trim() ||
    `INT. LOCAÇÃO - DIA\n\nDescreva a ação inicial da cena aqui.\n\nPERSONAGEM\n(breve rubrica)\nPrimeira fala do roteiro.`;

  const lines = initialContent.split(/\r?\n/);
  const sceneCount = Math.max(
    1,
    lines.filter((l) =>
      /^(INT\.|EXT\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.|\.\s*[^.])/i.test(l.trim())
    ).length
  );
  const pageCount = Math.max(1, Math.ceil(lines.filter((l) => l.trim()).length / 42));

  const record: CachedScriptRecord = {
    id,
    title: title.trim(),
    logline: logline.trim(),
    author_id: user.id,
    author_name: user.name,
    content_fountain: initialContent,
    has_yjs_state: false,
    scene_count: sceneCount,
    page_count: pageCount,
    share_edit_token: null,
    share_view_token: '',
    drive_file_id: null,
    drive_synced_at: null,
    permission: 'owner',
    created_at: now,
    updated_at: now,
    localSavedAt: now,
    pendingSync: !localFolderServerActive,
    isLocalOnly: true,
    comments: [],
    snapshots: [],
  };

  await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(record));
  await mirrorScriptToLocalFolderDisk(record);
  return record;
}

export async function removeCachedScript(scriptId: string): Promise<void> {
  await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.delete(scriptId));
  await deleteScriptFromLocalFolderDisk(scriptId);
}

const LOCAL_SAMPLE_FOUNTAIN = `INT. ATELIÊ DE ESCRITA - DIA #1#

Luz natural entra pelas janelas altas e ilumina uma mesa de madeira coberta de cartões de cena e um caderno aberto.

CLARA (34), roteirista, observa o mural de escaleta com uma xícara de café na mão. Ela arranca um cartão amarelo e o reposiciona no centro.

CLARA
(para si mesma)
Sem internet, sem distrações. Só a história.

EXT. PÁTIO INTERNO - TARDE #2#

O vento balança as folhas das árvores. Clara caminha pelo pátio relendo as páginas impressas enquanto faz anotações à margem.

INT. SALA DE MONTAGEM - NOITE #3#

A tela do monitor brilha na penumbra. As cenas se encaixam em sequência no sumário enquanto Clara ajusta o corte final do primeiro ato.`;

export async function ensureOfflineSampleScript(user: AuthUser): Promise<CachedScriptRecord[]> {
  const existing = localFolderServerActive
    ? await hydrateFromLocalFolderServer()
    : await getCachedScriptList();
  if (existing.length > 0) return existing;

  const sample = await createLocalOfflineScript(
    user,
    'Primeiro Roteiro Offline',
    'Exemplo inicial pronto para edição local no Via_texto sem conexão com a internet.',
    LOCAL_SAMPLE_FOUNTAIN
  );
  return [sample];
}

// ============================================================================
// BROWSER LOCAL FOLDER EXPORT / IMPORT (File System Access API + JSON Backup)
// ============================================================================

export function isBrowserDirectoryPickerSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';
}

function slugifyFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'roteiro'
  );
}

export async function exportLibraryToPickedFolder(): Promise<{
  count: number;
  folderName: string;
}> {
  const picker = (window as any).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Seu navegador não permite acesso direto a pastas. Use a opção de Backup (.json).');
  }

  const dirHandle = await picker({ mode: 'readwrite' });
  const scripts = await getCachedScriptList();

  for (const script of scripts) {
    const fileName = `${slugifyFilename(script.title)}_${script.id.slice(-6)}.fountain`;
    const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    const header = `Título: ${script.title}\nAutor: ${script.author_name}\n\n`;
    await writable.write(header + (script.content_fountain || ''));
    await writable.close();
  }

  const manifestHandle = await dirHandle.getFileHandle('viatexto-biblioteca.json', { create: true });
  const manifestWritable = await manifestHandle.createWritable();
  await manifestWritable.write(
    JSON.stringify(
      {
        app: 'Via_texto',
        exportedAt: new Date().toISOString(),
        scripts,
      },
      null,
      2
    )
  );
  await manifestWritable.close();

  return { count: scripts.length, folderName: dirHandle.name || 'Pasta selecionada' };
}

export async function importLibraryFromPickedFolder(user: AuthUser): Promise<{
  importedCount: number;
  folderName: string;
}> {
  const picker = (window as any).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Seu navegador não permite abrir pastas diretamente. Importe um arquivo .fountain ou .json.');
  }

  const dirHandle = await picker({ mode: 'read' });
  let importedCount = 0;

  // Prefer full JSON manifest if present
  try {
    const manifestHandle = await dirHandle.getFileHandle('viatexto-biblioteca.json');
    const file = await manifestHandle.getFile();
    const raw = await file.text();
    const res = await importLibraryBackupJson(raw, user);
    return { importedCount: res.importedCount, folderName: dirHandle.name || 'Pasta selecionada' };
  } catch {
    // Fall back to reading all .fountain / .txt files in the folder
  }

  for await (const [, entry] of dirHandle.entries()) {
    if (entry.kind !== 'file') continue;
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.fountain') && !lower.endsWith('.txt')) continue;
    const file = await entry.getFile();
    const text = await file.text();
    if (!text.trim()) continue;

    const titleMatch = text.match(/^(?:Título|Title)\s*:\s*(.+)$/im);
    const title =
      titleMatch?.[1]?.trim() || entry.name.replace(/\.(fountain|txt)$/i, '').trim() || 'Roteiro Local';
    await createLocalOfflineScript(user, title, `Importado da pasta ${dirHandle.name}`, text);
    importedCount += 1;
  }

  return { importedCount, folderName: dirHandle.name || 'Pasta selecionada' };
}

export async function downloadLocalLibraryBackupJson(): Promise<number> {
  const scripts = await getCachedScriptList();
  const payload = JSON.stringify(
    {
      app: 'Via_texto',
      exportedAt: new Date().toISOString(),
      scripts,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `via-texto-backup-offline-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return scripts.length;
}

export async function downloadOfflineFolderBundle(): Promise<void> {
  const res = await fetch('/api/offline-bundle', {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) {
    let message = 'Não foi possível baixar a pasta offline (.zip).';
    try {
      const data = await res.json();
      if (typeof data?.error === 'string' && data.error.trim()) {
        message = data.error;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Via_texto_Pendrive_Offline.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function importLibraryBackupJson(
  rawJson: string,
  user: AuthUser
): Promise<{ importedCount: number }> {
  const parsed = JSON.parse(rawJson);
  const list: any[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.scripts)
    ? parsed.scripts
    : [];

  let importedCount = 0;
  for (const item of list) {
    if (!item || typeof item.title !== 'string') continue;
    const now = new Date().toISOString();
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const record: CachedScriptRecord = {
      id,
      title: item.title,
      logline: typeof item.logline === 'string' ? item.logline : '',
      author_id: item.author_id || user.id,
      author_name: item.author_name || user.name,
      content_fountain: typeof item.content_fountain === 'string' ? item.content_fountain : '',
      has_yjs_state: false,
      scene_count: Number(item.scene_count) || 1,
      page_count: Number(item.page_count) || 1,
      share_edit_token: null,
      share_view_token: '',
      drive_file_id: null,
      drive_synced_at: null,
      permission: 'owner',
      created_at: item.created_at || now,
      updated_at: item.updated_at || now,
      localSavedAt: now,
      pendingSync: !localFolderServerActive,
      isLocalOnly: isLocalOfflineScriptId(id) || localFolderServerActive,
      comments: Array.isArray(item.comments) ? item.comments : [],
      snapshots: Array.isArray(item.snapshots) ? item.snapshots : [],
    };

    await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(record));
    await mirrorScriptToLocalFolderDisk(record);
    importedCount += 1;
  }

  return { importedCount };
}

export async function getOfflineCacheStats(): Promise<OfflineCacheStats> {
  const list = await getCachedScriptList();
  let pendingCount = 0;
  let lastSavedAt: string | null = null;

  for (const item of list) {
    if (item.pendingSync) pendingCount += 1;
    if (item.localSavedAt && (!lastSavedAt || item.localSavedAt > lastSavedAt)) {
      lastSavedAt = item.localSavedAt;
    }
  }

  return {
    cachedCount: list.length,
    pendingCount,
    lastSavedAt,
  };
}

// ============================================================================
// AUTOMATIC RECONNECT SYNCHRONIZATION ENGINE
// ============================================================================

let activeSyncPromise: Promise<{
  synced: number;
  failed: number;
  conflicts: number;
  promotedMap: Record<string, string>;
}> | null = null;

export async function syncPendingScriptsToServer(options?: {
  shareTokensByScriptId?: Record<string, string | null | undefined>;
  onScriptPromoted?: (oldLocalId: string, newServerId: string) => void;
}): Promise<{
  synced: number;
  failed: number;
  conflicts: number;
  promotedMap: Record<string, string>;
}> {
  if (isStandaloneLocalMode() || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { synced: 0, failed: 0, conflicts: 0, promotedMap: {} };
  }

  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const all = await getCachedScriptList();
    const pending = all.filter((item) => item.pendingSync);
    if (pending.length === 0) {
      return { synced: 0, failed: 0, conflicts: 0, promotedMap: {} };
    }

    let synced = 0;
    let failed = 0;
    let conflicts = 0;
    const promotedMap: Record<string, string> = {};

    for (const item of pending) {
      try {
        if (item.isLocalOnly || isLocalOfflineScriptId(item.id)) {
          const created = await apiFetch<{ script: ScriptSummary }>('/api/scripts', {
            method: 'POST',
            body: {
              title: item.title,
              logline: item.logline,
              contentFountain: item.content_fountain,
            },
          });

          const newId = created.script.id;
          promotedMap[item.id] = newId;

          const promotedRecord: CachedScriptRecord = {
            ...item,
            ...created.script,
            id: newId,
            content_fountain: item.content_fountain,
            baseUpdatedAt: created.script.updated_at,
            pendingSync: false,
            isLocalOnly: false,
            localSavedAt: new Date().toISOString(),
          };

          await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(promotedRecord));
          await removeCachedScript(item.id);
          options?.onScriptPromoted?.(item.id, newId);
          synced += 1;
        } else {
          const shareToken = options?.shareTokensByScriptId?.[item.id];
          const suffix = shareToken ? `?share=${encodeURIComponent(shareToken)}` : '';
          const res = await apiFetch<{
            ok: boolean;
            scene_count: number;
            page_count: number;
            updated_at: string;
          }>(`/api/scripts/${item.id}${suffix}`, {
            method: 'PATCH',
            body: {
              title: item.title,
              logline: item.logline,
              contentFountain: item.content_fountain,
              baseUpdatedAt: item.baseUpdatedAt,
            },
          });

          const cleanRecord: CachedScriptRecord = {
            ...item,
            scene_count: res.scene_count ?? item.scene_count,
            page_count: res.page_count ?? item.page_count,
            updated_at: res.updated_at ?? item.updated_at,
            baseUpdatedAt: res.updated_at ?? item.baseUpdatedAt,
            pendingSync: false,
            localSavedAt: new Date().toISOString(),
          };
          await runTx(STORE_SCRIPTS, 'readwrite', (store) => store.put(cleanRecord));
          synced += 1;
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          // Server has a newer version — avoid overwriting REST mirror and let Yjs CRDT merge safely
          const serverUpdatedAt =
            typeof err.data?.serverScript?.updated_at === 'string'
              ? err.data.serverScript.updated_at
              : item.baseUpdatedAt;
          await runTx(STORE_SCRIPTS, 'readwrite', (store) =>
            store.put({
              ...item,
              baseUpdatedAt: serverUpdatedAt,
              pendingSync: false,
            })
          );
          conflicts += 1;
        } else if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {
          // Non-retryable permission/deleted conflict — mark synced so it doesn't loop forever
          await runTx(STORE_SCRIPTS, 'readwrite', (store) =>
            store.put({ ...item, pendingSync: false })
          );
        } else {
          failed += 1;
        }
      }
    }

    if (synced > 0) {
      await runTx(STORE_META, 'readwrite', (store) =>
        store.put({ key: 'lastGlobalSyncAt', value: new Date().toISOString() })
      );
    }

    return { synced, failed, conflicts, promotedMap };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
