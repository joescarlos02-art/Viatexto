import {
  browserPopupRedirectResolver,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { auth, driveAuth } from './firebase';
import { ApiError } from './api';

const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
// Always show account picker + explicit consent so Google requests both drive.file and drive.readonly
provider.setCustomParameters({
  prompt: 'consent select_account',
  include_granted_scopes: 'true',
});

export type GoogleDriveAuthErrorCode =
  | 'DRIVE_SCOPE_INSUFFICIENT'
  | 'DRIVE_UNAUTHORIZED'
  | 'DRIVE_POPUP_BLOCKED';

export class GoogleDriveAuthError extends Error {
  code: GoogleDriveAuthErrorCode;
  constructor(code: GoogleDriveAuthErrorCode, message: string) {
    super(message);
    this.name = 'GoogleDriveAuthError';
    this.code = code;
  }
}

export function isDrivePopupBlockedError(err: unknown): boolean {
  if (err instanceof GoogleDriveAuthError && err.code === 'DRIVE_POPUP_BLOCKED') {
    return true;
  }
  const errObj = err as { code?: unknown; message?: unknown } | null;
  if (errObj && String(errObj.code || '') === 'auth/popup-blocked') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return /bloqueou a janela|popup[- ]blocked/i.test(msg);
}

export function isDriveReauthError(err: unknown): boolean {
  if (err instanceof GoogleDriveAuthError) {
    return err.code === 'DRIVE_UNAUTHORIZED' || err.code === 'DRIVE_SCOPE_INSUFFICIENT';
  }
  if (err instanceof ApiError) {
    const dataObj = err.data as { code?: unknown } | null | undefined;
    const apiCode = typeof dataObj?.code === 'string' ? dataObj.code : '';
    if (apiCode === 'DRIVE_REAUTH_REQUIRED' || apiCode === 'DRIVE_SCOPE_INSUFFICIENT') {
      return true;
    }
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return /reautorizar|insufficient|permiss[aã]o de leitura|sess[aã]o do google drive expirou|autoriza[cç][aã]o.*expirou|conecte sua conta google drive primeiro/i.test(
    msg
  );
}

function isInsufficientScopeBody(bodyText: string): boolean {
  return /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes|insufficientPermissions/i.test(
    bodyText
  );
}

function clearCachedDriveToken() {
  cachedAccessToken = null;
  cachedGoogleUser = null;
  notifyDriveStatus();
}

// Strict in-memory access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let cachedGoogleUser: User | null = null;
let isSigningIn = false;
const statusListeners = new Set<(connected: boolean, user: User | null) => void>();

function notifyDriveStatus() {
  const connected = Boolean(cachedAccessToken && cachedGoogleUser);
  for (const cb of statusListeners) {
    cb(connected, connected ? cachedGoogleUser : null);
  }
}

export function initGoogleDriveAuth(
  onStatusChange: (connected: boolean, user: User | null) => void
): () => void {
  statusListeners.add(onStatusChange);
  if (cachedAccessToken && cachedGoogleUser) {
    onStatusChange(true, cachedGoogleUser);
  } else {
    onStatusChange(false, null);
  }

  // Clear the in-memory Drive token whenever the primary Via_texto user signs out
  const unsubPrimary = onAuthStateChanged(auth, (primaryUser) => {
    if (!primaryUser && !isSigningIn && (cachedAccessToken || cachedGoogleUser)) {
      clearCachedDriveToken();
      void driveAuth.signOut().catch(() => {});
    }
  });

  // Also observe the isolated Drive Auth instance
  const unsubDrive = onAuthStateChanged(driveAuth, (driveUser) => {
    if (driveUser && cachedAccessToken) {
      cachedGoogleUser = driveUser;
      onStatusChange(true, driveUser);
    } else if (!driveUser && !isSigningIn && (cachedAccessToken || cachedGoogleUser)) {
      cachedAccessToken = null;
      cachedGoogleUser = null;
      onStatusChange(false, null);
    }
  });

  return () => {
    statusListeners.delete(onStatusChange);
    unsubPrimary();
    unsubDrive();
  };
}

export async function connectGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(driveAuth, provider, browserPopupRedirectResolver);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new GoogleDriveAuthError(
        'DRIVE_UNAUTHORIZED',
        'Não foi possível obter a autorização de acesso ao Google Drive.'
      );
    }
    cachedAccessToken = credential.accessToken;
    cachedGoogleUser = result.user;
    notifyDriveStatus();
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const errObj = err as { code?: unknown } | null;
    const code = String(errObj?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        'Conexão cancelada antes de concluir. Se o Google exibir "O Google não verificou este app", clique em "Avançado" e depois em "Acessar" para liberar sua própria conta.'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new GoogleDriveAuthError(
        'DRIVE_POPUP_BLOCKED',
        'O navegador bloqueou a janela automática do Google. Clique no botão abaixo para reautorizar e concluir a indexação.'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Este domínio ainda não está autorizado no Firebase Authentication. Verifique os domínios autorizados no projeto.'
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getGoogleDriveToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleDriveUser(): User | null {
  return cachedGoogleUser;
}

export async function disconnectGoogleDrive(): Promise<void> {
  // Only revoke the isolated in-memory Drive session; never log the user out of Via_texto
  clearCachedDriveToken();
  await driveAuth.signOut().catch(() => {});
}

/**
 * Uploads or updates a screenplay backup file directly in the user's Google Drive.
 * Callers MUST display an explicit user confirmation dialog before invoking this function.
 */
export async function backupScriptToGoogleDrive(params: {
  title: string;
  fountainContent: string;
  existingFileId?: string | null;
}): Promise<{ fileId: string; name: string; webViewLink?: string }> {
  const token = cachedAccessToken;
  if (!token) {
    throw new GoogleDriveAuthError(
      'DRIVE_UNAUTHORIZED',
      'Conecte sua conta Google antes de realizar o backup no Google Drive.'
    );
  }

  const safeTitle = params.title.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'roteiro';
  const fileName = `${safeTitle} - Via_texto.fountain`;
  const boundary = 'via_texto_drive_boundary_938471';

  const metadata = {
    name: fileName,
    mimeType: 'text/plain',
    description: `Backup de roteiro Via_texto atualizado em ${new Date().toLocaleString('pt-BR')}`,
  };

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.fountainContent,
    `--${boundary}--`,
  ].join('\r\n');

  const isUpdate = Boolean(params.existingFileId);
  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
        params.existingFileId!
      )}?uploadType=multipart&fields=id,name,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';

  const res = await fetch(endpoint, {
    method: isUpdate ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (res.status === 401) {
    clearCachedDriveToken();
    throw new GoogleDriveAuthError(
      'DRIVE_UNAUTHORIZED',
      'Sua autorização com o Google Drive expirou. Clique em "Sign in with Google" para reconectar.'
    );
  }

  if (res.status === 403) {
    const errText = await res.text();
    if (isInsufficientScopeBody(errText)) {
      clearCachedDriveToken();
      throw new GoogleDriveAuthError(
        'DRIVE_SCOPE_INSUFFICIENT',
        'A permissão para salvar arquivos no Google Drive não foi concedida. Clique em "Sign in with Google" e marque todas as permissões do Google Drive.'
      );
    }
    throw new Error('O Google Drive recusou o salvamento do backup. Verifique o espaço disponível e suas permissões.');
  }

  // If previously stored file was deleted by user on Drive, recreate cleanly
  if (res.status === 404 && isUpdate) {
    return backupScriptToGoogleDrive({
      title: params.title,
      fountainContent: params.fountainContent,
      existingFileId: null,
    });
  }

  if (!res.ok) {
    throw new Error(`Falha ao salvar no Google Drive (código ${res.status}). Tente novamente.`);
  }

  const data = (await res.json()) as { id: string; name: string; webViewLink?: string };
  return {
    fileId: data.id,
    name: data.name,
    webViewLink: data.webViewLink,
  };
}

export interface DriveFolderItem {
  id: string;
  name: string;
  driveMode: 'personal' | 'collaborative';
  modifiedTime?: string;
}

/**
 * Lists folders from the user's personal Google Drive ("Meu Drive") or collaborative
 * shared folders / Shared Drives using the user's in-memory OAuth access token.
 */
export async function listUserGoogleDriveFolders(
  mode: 'personal' | 'collaborative',
  search = ''
): Promise<DriveFolderItem[]> {
  const token = cachedAccessToken;
  if (!token) {
    throw new GoogleDriveAuthError(
      'DRIVE_UNAUTHORIZED',
      'Conecte sua conta Google Drive para navegar pelas suas pastas.'
    );
  }

  const safeSearch = search.trim().replace(/'/g, "\\'");
  const nameFilter = safeSearch ? ` and name contains '${safeSearch}'` : '';

  const results: DriveFolderItem[] = [];
  const seenIds = new Set<string>();

  if (mode === 'collaborative') {
    // Also fetch Google Shared Drives (Drives Compartilhados) if available
    try {
      const drivesRes = await fetch(
        `https://www.googleapis.com/drive/v3/drives?pageSize=25&fields=drives(id,name)`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (drivesRes.ok) {
        const drivesData = (await drivesRes.json()) as {
          drives?: Array<{ id: string; name: string }>;
        };
        for (const drv of drivesData.drives || []) {
          if (safeSearch && !drv.name.toLowerCase().includes(safeSearch.toLowerCase())) continue;
          if (!seenIds.has(drv.id)) {
            seenIds.add(drv.id);
            results.push({
              id: drv.id,
              name: `${drv.name} (Drive Compartilhado)`,
              driveMode: 'collaborative',
            });
          }
        }
      }
    } catch {
      // Shared Drives API may not apply to consumer accounts; ignore gracefully
    }
  }

  const q =
    mode === 'personal'
      ? `mimeType = 'application/vnd.google-apps.folder' and trashed = false and 'me' in owners${nameFilter}`
      : `mimeType = 'application/vnd.google-apps.folder' and trashed = false and sharedWithMe = true${nameFilter}`;

  const qs = new URLSearchParams({
    q,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 401) {
    clearCachedDriveToken();
    throw new GoogleDriveAuthError(
      'DRIVE_UNAUTHORIZED',
      'Sua sessão do Google Drive expirou. Clique em "Reautorizar Google Drive" para reconectar.'
    );
  }
  if (res.status === 403) {
    const errText = await res.text();
    if (isInsufficientScopeBody(errText)) {
      clearCachedDriveToken();
      throw new GoogleDriveAuthError(
        'DRIVE_SCOPE_INSUFFICIENT',
        'A permissão de leitura de pastas do Google Drive não foi marcada na sua conexão anterior. Clique em "Reautorizar Google Drive" e marque a permissão de leitura do Google Drive na janela do Google.'
      );
    }
    throw new Error(
      'Não foi possível acessar a listagem de pastas no Google Drive (403). Verifique se a API do Google Drive está ativa para sua conta.'
    );
  }
  if (!res.ok) {
    throw new Error(`Não foi possível listar pastas do Google Drive (código ${res.status}). Tente novamente.`);
  }

  const data = (await res.json()) as {
    files?: Array<{ id: string; name: string; modifiedTime?: string }>;
  };

  for (const f of data.files || []) {
    if (!seenIds.has(f.id)) {
      seenIds.add(f.id);
      results.push({
        id: f.id,
        name: f.name,
        driveMode: mode,
        modifiedTime: f.modifiedTime,
      });
    }
  }

  return results;
}
