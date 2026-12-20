import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Upload,
  Search,
  Send,
  FileText,
  Trash2,
  Loader2,
  BookOpen,
  MessageSquare,
  Moon,
  Sun,
  Cloud,
  FolderOpen,
  Users,
  Lock,
  RefreshCw,
  Plus,
  X,
  Link2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import {
  initGoogleDriveAuth,
  connectGoogleDrive,
  disconnectGoogleDrive,
  getGoogleDriveToken,
  isDrivePopupBlockedError,
  isDriveReauthError,
  listUserGoogleDriveFolders,
  type DriveFolderItem,
} from '../lib/googleDrive';
import type {
  AuthUser,
  KnowledgeDocument,
  KnowledgeDriveStatus,
  UserKnowledgeDriveFolder,
  SemanticHit,
} from '../types';

interface KnowledgeHubViewProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (view: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation') => void;
}

interface KbChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  matchedCount?: number;
}

export function KnowledgeHubView({
  user,
  darkMode,
  onToggleTheme,
  onNavigate,
}: KnowledgeHubViewProps) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [linkedFolders, setLinkedFolders] = useState<UserKnowledgeDriveFolder[]>([]);
  const [driveStatus, setDriveStatus] = useState<KnowledgeDriveStatus | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(true);

  // Upload state
  const [uploadVisibility, setUploadVisibility] = useState<'private' | 'shared'>('private');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Per-user Google Drive OAuth & Folder Linking state
  const [driveConnected, setDriveConnected] = useState(Boolean(getGoogleDriveToken()));
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [syncingFolderId, setSyncingFolderId] = useState<string | null>(null);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);

  // Drive Folder Picker Modal state
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [pickerTab, setPickerTab] = useState<'personal' | 'collaborative' | 'manual'>('personal');
  const [folderSearch, setFolderSearch] = useState('');
  const [driveFoldersList, setDriveFoldersList] = useState<DriveFolderItem[]>([]);
  const [loadingFoldersList, setLoadingFoldersList] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<DriveFolderItem | null>(null);
  const [manualFolderInput, setManualFolderInput] = useState('');
  const [manualFolderName, setManualFolderName] = useState('');
  const [manualDriveMode, setManualDriveMode] = useState<'personal' | 'collaborative'>('personal');
  const [linkVisibility, setLinkVisibility] = useState<'private' | 'shared'>('private');
  const [linkingAndSyncing, setLinkingAndSyncing] = useState(false);
  const [syncStage, setSyncStage] = useState<'idle' | 'reauthorizing' | 'linking' | 'indexing'>(
    'idle'
  );
  const [pendingModalSync, setPendingModalSync] = useState<{
    id: string;
    folderName: string;
  } | null>(null);
  const [pendingCardSync, setPendingCardSync] = useState<UserKnowledgeDriveFolder | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [driveNeedsReauth, setDriveNeedsReauth] = useState(false);

  // Active tab: conversational Q&A vs direct semantic search
  const [activeTool, setActiveTool] = useState<'chat' | 'search'>('chat');

  // Semantic Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<SemanticHit[]>([]);

  // Conversational AI Q&A state
  const [messages, setMessages] = useState<KbChatItem[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Olá! Monte sua própria base enviando manuais em PDF/DOCX ou vinculando uma pasta do seu Google Drive pessoal ou colaborativo. Eu busco os trechos mais relevantes para orientar seu roteiro.',
    },
  ]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const res = await apiFetch<{
        documents: KnowledgeDocument[];
        linkedFolders: UserKnowledgeDriveFolder[];
        status: KnowledgeDriveStatus;
      }>('/api/knowledge/documents');
      setDocuments(res.documents || []);
      setLinkedFolders(res.linkedFolders || []);
      setDriveStatus(res.status);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível carregar a Base de Conhecimento.');
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    return initGoogleDriveAuth((connected, googleUser) => {
      setDriveConnected(connected);
      setDriveEmail(googleUser?.email || null);
    });
  }, []);

  const loadDriveFoldersBrowser = useCallback(
    async (mode: 'personal' | 'collaborative', query = '') => {
      if (!getGoogleDriveToken()) return;
      setLoadingFoldersList(true);
      setModalError(null);
      setDriveNeedsReauth(false);
      try {
        const items = await listUserGoogleDriveFolders(mode, query);
        setDriveFoldersList(items);
      } catch (err: any) {
        const needsReauth = isDriveReauthError(err);
        setDriveNeedsReauth(needsReauth);
        setModalError(err?.message || 'Não foi possível listar pastas do seu Google Drive.');
        if (needsReauth || !getGoogleDriveToken()) {
          setDriveConnected(false);
          setDriveEmail(null);
          setDriveFoldersList([]);
          setSelectedFolder(null);
        }
      } finally {
        setLoadingFoldersList(false);
      }
    },
    []
  );

  useEffect(() => {
    if (showDriveModal && driveConnected && pickerTab !== 'manual') {
      loadDriveFoldersBrowser(pickerTab, folderSearch);
    }
  }, [showDriveModal, driveConnected, pickerTab, loadDriveFoldersBrowser]);

  const handleConnectGoogleDrive = async () => {
    setModalError(null);
    setDriveNeedsReauth(false);
    setError(null);
    setDriveBusy(true);
    try {
      const res = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(res.user.email);
      setPendingCardSync(null);
      if (showDriveModal && pickerTab !== 'manual') {
        await loadDriveFoldersBrowser(pickerTab, folderSearch);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível conectar sua conta Google Drive.';
      if (showDriveModal) {
        setModalError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setDriveBusy(false);
    }
  };

  const handleSwitchGoogleDriveAccount = async () => {
    setModalError(null);
    setDriveNeedsReauth(false);
    setPendingModalSync(null);
    setDriveBusy(true);
    try {
      const res = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(res.user.email);
      setSelectedFolder(null);
      if (pickerTab !== 'manual') {
        await loadDriveFoldersBrowser(pickerTab, folderSearch);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível trocar a conta do Google Drive.';
      setModalError(msg);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    await disconnectGoogleDrive();
    setDriveConnected(false);
    setDriveEmail(null);
    setDriveNeedsReauth(false);
    setPendingModalSync(null);
    setPendingCardSync(null);
    setDriveFoldersList([]);
    setSelectedFolder(null);
  };

  const requestFolderSync = async (folderLinkId: string, googleAccessToken: string) => {
    return apiFetch<{
      summary: { scanned: number; indexed: number; skipped: number; errors: string[] };
    }>(`/api/knowledge/drive-folders/${folderLinkId}/sync`, {
      method: 'POST',
      body: { googleAccessToken },
    });
  };

  const syncFolderWithAutoReauth = async (
    folderLinkId: string,
    initialToken: string,
    onReauthStart?: () => void
  ) => {
    try {
      return await requestFolderSync(folderLinkId, initialToken);
    } catch (firstErr: unknown) {
      if (!isDriveReauthError(firstErr)) {
        throw firstErr;
      }
      // Automatically re-authorize Google Drive once and conclude indexing
      onReauthStart?.();
      const reauth = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(reauth.user.email);
      return await requestFolderSync(folderLinkId, reauth.accessToken);
    }
  };

  const handleSyncLinkedFolder = async (folder: UserKnowledgeDriveFolder) => {
    setError(null);
    setNotice(null);
    setPendingCardSync(null);

    let token = getGoogleDriveToken();
    if (!token) {
      try {
        setDriveBusy(true);
        const res = await connectGoogleDrive();
        setDriveConnected(true);
        setDriveEmail(res.user.email);
        token = res.accessToken;
      } catch (err: unknown) {
        if (isDrivePopupBlockedError(err) || isDriveReauthError(err)) {
          setPendingCardSync(folder);
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Conecte sua conta Google Drive para sincronizar esta pasta.'
        );
        return;
      } finally {
        setDriveBusy(false);
      }
    }

    setSyncingFolderId(folder.id);
    try {
      const res = await syncFolderWithAutoReauth(folder.id, token);
      const s = res.summary;
      setPendingCardSync(null);
      setNotice(
        `Pasta "${folder.folder_name}" sincronizada: ${s.scanned} arquivos analisados, ${s.indexed} indexados/atualizados e ${s.skipped} já estavam em dia.`
      );
      await loadDocuments();
    } catch (err: unknown) {
      if (isDriveReauthError(err) || isDrivePopupBlockedError(err)) {
        await disconnectGoogleDrive();
        setDriveConnected(false);
        setDriveEmail(null);
        setPendingCardSync(folder);
      }
      setError(err instanceof Error ? err.message : 'Erro ao sincronizar pasta do Google Drive.');
    } finally {
      setSyncingFolderId(null);
    }
  };

  const handleResumePendingModalSync = async () => {
    if (!pendingModalSync) {
      await handleConnectGoogleDrive();
      return;
    }

    const target = pendingModalSync;
    setModalError(null);
    setDriveNeedsReauth(false);
    setLinkingAndSyncing(true);
    setSyncStage('reauthorizing');
    try {
      const authRes = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(authRes.user.email);

      setSyncStage('indexing');
      const syncRes = await requestFolderSync(target.id, authRes.accessToken);
      const s = syncRes.summary;
      setPendingModalSync(null);
      setNotice(
        `Pasta "${target.folderName}" vinculada e indexada (${s.indexed} novos documentos, ${s.skipped} inalterados).`
      );
      setShowDriveModal(false);
      setSelectedFolder(null);
      setManualFolderInput('');
      setManualFolderName('');
      await loadDocuments();
    } catch (err: unknown) {
      if (isDriveReauthError(err) || isDrivePopupBlockedError(err)) {
        setDriveNeedsReauth(true);
      }
      setModalError(
        err instanceof Error ? err.message : 'Não foi possível concluir a indexação da pasta.'
      );
    } finally {
      setLinkingAndSyncing(false);
      setSyncStage('idle');
    }
  };

  const handleLinkAndSyncFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setDriveNeedsReauth(false);
    setPendingModalSync(null);
    setError(null);

    let folderIdOrUrl = '';
    let folderName = '';
    let driveMode: 'personal' | 'collaborative' = 'personal';

    if (pickerTab === 'manual') {
      folderIdOrUrl = manualFolderInput.trim();
      folderName = manualFolderName.trim();
      driveMode = manualDriveMode;
      if (!folderIdOrUrl) {
        setModalError('Cole o link ou ID da pasta do Google Drive.');
        return;
      }
    } else {
      if (!selectedFolder) {
        setModalError('Selecione uma pasta da lista acima ou use a aba "Link / ID".');
        return;
      }
      folderIdOrUrl = selectedFolder.id;
      folderName = selectedFolder.name;
      driveMode = selectedFolder.driveMode;
    }

    setLinkingAndSyncing(true);
    let linkedFolder: UserKnowledgeDriveFolder | null = null;

    try {
      let token = getGoogleDriveToken();
      if (!token) {
        setSyncStage('reauthorizing');
        const authRes = await connectGoogleDrive();
        setDriveConnected(true);
        setDriveEmail(authRes.user.email);
        token = authRes.accessToken;
      }

      setSyncStage('linking');
      const linkRes = await apiFetch<{ folder: UserKnowledgeDriveFolder }>(
        '/api/knowledge/drive-folders',
        {
          method: 'POST',
          body: {
            folderIdOrUrl,
            folderName: folderName || undefined,
            driveMode,
            visibility: linkVisibility,
          },
        }
      );
      linkedFolder = linkRes.folder;

      setSyncStage('indexing');
      const syncRes = await syncFolderWithAutoReauth(linkRes.folder.id, token, () => {
        setSyncStage('reauthorizing');
      });

      const s = syncRes.summary;
      setPendingModalSync(null);
      setNotice(
        `Pasta "${linkRes.folder.folder_name}" vinculada e indexada (${s.indexed} novos documentos, ${s.skipped} inalterados).`
      );
      setShowDriveModal(false);
      setSelectedFolder(null);
      setManualFolderInput('');
      setManualFolderName('');
      await loadDocuments();
    } catch (err: unknown) {
      const needsReauth = isDriveReauthError(err) || isDrivePopupBlockedError(err);
      if (needsReauth) {
        setDriveNeedsReauth(true);
        if (linkedFolder) {
          setPendingModalSync({ id: linkedFolder.id, folderName: linkedFolder.folder_name });
        }
        if (isDriveReauthError(err)) {
          await disconnectGoogleDrive();
          setDriveConnected(false);
          setDriveEmail(null);
        }
      }
      setModalError(
        err instanceof Error ? err.message : 'Não foi possível vincular e indexar a pasta.'
      );
    } finally {
      setLinkingAndSyncing(false);
      setSyncStage('idle');
    }
  };

  const handleUnlinkFolder = async (folderId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/knowledge/drive-folders/${folderId}?removeDocs=true`, {
        method: 'DELETE',
      });
      setConfirmUnlinkId(null);
      setNotice('Pasta desvinculada da sua base de conhecimento (nenhum arquivo foi alterado no Google Drive).');
      await loadDocuments();
    } catch (err: any) {
      setError(err?.message || 'Erro ao desvincular pasta.');
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setError(null);
    setNotice(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('visibility', uploadVisibility);
      const res = await apiFetch<{
        title: string;
        chunkCount: number;
        embeddedChunks: number;
      }>('/api/knowledge/upload', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      setNotice(
        `Manual "${res.title}" indexado com sucesso (${res.chunkCount} fragmentos · ${
          uploadVisibility === 'shared' ? 'visível para a equipe' : 'base pessoal'
        }).`
      );
      await loadDocuments();
    } catch (err: any) {
      setError(err?.message || 'Falha ao enviar e indexar o documento.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/knowledge/documents/${docId}`, { method: 'DELETE' });
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (err: any) {
      setError(err?.message || 'Erro ao remover documento.');
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setError(null);
    try {
      const res = await apiFetch<{ hits: SemanticHit[] }>('/api/knowledge/search', {
        method: 'POST',
        body: { query: searchQuery.trim() },
      });
      setHits(res.hits || []);
    } catch (err: any) {
      setError(err?.message || 'Erro ao executar busca na base.');
    } finally {
      setSearching(false);
    }
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || asking) return;

    const userMsg: KbChatItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setQuestion('');
    setAsking(true);
    setError(null);

    try {
      const res = await apiFetch<{
        answer: string;
        matchedCount?: number;
        matchedExcerpts?: Array<{ score: number }>;
      }>('/api/knowledge/ask', {
        method: 'POST',
        body: {
          question: trimmed,
          history: nextHistory
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, content: m.content })),
        },
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          matchedCount: typeof res.matchedCount === 'number' ? res.matchedCount : res.matchedExcerpts?.length || 0,
        },
      ]);
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar a IA da Base de Conhecimento.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone Architectural Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 lg:px-14 py-[18.5px] border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#F5F2EB]/92 dark:bg-[#0B0B0D]/92 backdrop-blur-md">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          aria-label="Via_texto — Início"
          className="inline-flex items-center shrink-0 cursor-pointer"
        >
          <BrandLogo className="h-12 sm:h-14 w-auto object-contain" />
        </button>

        <nav className="flex items-center gap-7 text-[12pt] font-medium">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Roteiros
          </button>
          <button
            type="button"
            onClick={() => onNavigate('knowledge')}
            className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Pesquisa
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Planos
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Painel Admin
            </button>
          )}
        </nav>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{darkMode ? 'Claro' : 'Escuro'}</span>
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-14 py-9 space-y-8">
        {/* Heading + Upload & Personal/Collaborative Drive Action Bar */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="space-y-1.5">
            <p className="text-xs font-medium tracking-wide text-[#9A6B2F] dark:text-[#D4A862]">
              Acervo Dramatúrgico &amp; Referências
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
              Pesquisa
            </h1>
            <p className="text-xs sm:text-sm text-[#78746A] dark:text-[#847F75]">
              <span className="tabular-nums">{documents.length}</span> manuais indexados
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">{driveStatus?.totalChunks ?? 0}</span> fragmentos vetoriais
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="tabular-nums">{linkedFolders.length}</span>{' '}
              {linkedFolders.length === 1 ? 'pasta Drive vinculada' : 'pastas Drive vinculadas'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-0.5 p-1 rounded-md bg-[#EAE5DA] dark:bg-[#191920] text-xs">
              <button
                type="button"
                onClick={() => setUploadVisibility('private')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  uploadVisibility === 'private'
                    ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                    : 'text-[#78746A] dark:text-[#847F75]'
                }`}
                title="Uploads ficam visíveis apenas na sua conta"
              >
                <Lock className="w-3 h-3" />
                <span>Pessoal</span>
              </button>
              <button
                type="button"
                onClick={() => setUploadVisibility('shared')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  uploadVisibility === 'shared'
                    ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                    : 'text-[#78746A] dark:text-[#847F75]'
                }`}
                title="Uploads enriquecem também a base colaborativa da equipe"
              >
                <Users className="w-3 h-3" />
                <span>Equipe</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => handleFileUpload(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>{uploading ? 'Indexando...' : 'Enviar PDF / DOCX'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setShowDriveModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span>Vincular Google Drive</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-200">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            {pendingCardSync && (
              <button
                type="button"
                disabled={driveBusy || syncingFolderId === pendingCardSync.id}
                onClick={() => handleSyncLinkedFolder(pendingCardSync)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    driveBusy || syncingFolderId === pendingCardSync.id ? 'animate-spin' : ''
                  }`}
                />
                <span>Reautorizar e concluir sincronização</span>
              </button>
            )}
          </div>
        )}

        {/* 2-Column Interactive Grid: Left Conversational AI / Search, Right Drive Folders + Documents */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 7 columns: Conversational AI & Search */}
          <section className="lg:col-span-7 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden flex flex-col min-h-[560px]">
            <div className="px-5 py-3.5 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between gap-4">
              <div className="flex items-center gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20]">
                <button
                  type="button"
                  onClick={() => setActiveTool('chat')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    activeTool === 'chat'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>IA Conversacional</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTool('search')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                    activeTool === 'search'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75]'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Busca na Base</span>
                </button>
              </div>
              <span className="text-xs text-[#78746A] dark:text-[#847F75]">
                Proteção autoral ativa
              </span>
            </div>

            {activeTool === 'chat' ? (
              <>
                <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[440px] studio-scroll">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${
                        m.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[88%] rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          m.role === 'user'
                            ? 'bg-[#141413] dark:bg-[#F2EFE9] text-[#F5F2EB] dark:text-[#111110]'
                            : 'bg-[#FAF8F4] dark:bg-[#19191F] text-[#141413] dark:text-[#EDE9E0] border border-[#ECE8DE] dark:border-[#24242B]'
                        }`}
                      >
                        {m.content}
                      </div>
                      {m.role === 'assistant' && typeof m.matchedCount === 'number' && (
                        <span className="mt-1 text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                          {m.matchedCount > 0
                            ? `${m.matchedCount} fundamentos técnicos consultados na sua base`
                            : 'Resposta baseada em conhecimento geral de dramaturgia'}
                        </span>
                      )}
                    </div>
                  ))}
                  {asking && (
                    <div className="inline-flex items-center gap-2 text-xs text-[#78746A] dark:text-[#847F75]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Consultando sua base e formulando resposta...</span>
                    </div>
                  )}
                </div>

                <form
                  onSubmit={handleAskAi}
                  className="p-4 border-t border-[#DFD9CC] dark:border-[#24242B] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Pergunte sobre estrutura de atos, subtexto, escaleta, diálogos..."
                    className="flex-1 px-3.5 py-2.5 text-sm rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                  />
                  <button
                    type="submit"
                    disabled={asking || !question.trim()}
                    className="inline-flex items-center justify-center p-2.5 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer"
                    aria-label="Enviar pergunta"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : (
              <div className="p-5 flex-1 flex flex-col gap-4">
                <form onSubmit={handleSemanticSearch} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ex.: como estruturar o ponto de virada do primeiro ato"
                    className="flex-1 px-3.5 py-2 text-sm rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                  />
                  <button
                    type="submit"
                    disabled={searching || !searchQuery.trim()}
                    className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {searching ? 'Buscando...' : 'Buscar'}
                  </button>
                </form>

                <div className="flex-1 overflow-y-auto max-h-[380px] space-y-3 studio-scroll">
                  {hits.length === 0 ? (
                    <div className="py-12 text-center text-sm text-[#78746A] dark:text-[#847F75]">
                      Digite um conceito técnico para localizar os trechos mais relevantes na sua base pessoal e colaborativa.
                    </div>
                  ) : (
                    hits.map((hit, idx) => (
                      <div
                        key={hit.chunkId}
                        className="p-4 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#111115] space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs text-[#78746A] dark:text-[#847F75]">
                          <span>Trecho Técnico #{idx + 1} · {hit.fileType.toUpperCase()}</span>
                          <span className="font-mono tabular-nums text-[#9A6B2F] dark:text-[#D4A862]">
                            {Math.round(hit.score * 100)}% afinidade
                          </span>
                        </div>
                        <p className="text-sm text-[#141413] dark:text-[#EDE9E0] leading-relaxed">
                          {hit.excerpt}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Right 5 columns: Linked Personal/Collaborative Drive Folders + Indexed Manuals */}
          <div className="lg:col-span-5 space-y-6">
            {/* Linked Google Drive Folders Panel */}
            <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FolderOpen className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862] shrink-0" />
                  <h2 className="font-display text-lg font-semibold truncate">
                    Pastas do Google Drive
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setShowDriveModal(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Vincular pasta</span>
                </button>
              </div>

              {driveConnected && driveEmail && (
                <div className="px-5 py-2.5 bg-[#FAF8F4] dark:bg-[#101014] border-b border-[#ECE8DE] dark:border-[#202027] flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#54514A] dark:text-[#B0ABA1] truncate">
                    Drive conectado: <strong className="text-[#141413] dark:text-[#F2EFE9]">{driveEmail}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={handleDisconnectGoogleDrive}
                    className="text-[#78746A] hover:text-red-600 cursor-pointer shrink-0"
                  >
                    Desconectar
                  </button>
                </div>
              )}

              {linkedFolders.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Cada roteirista pode vincular pastas do seu <strong>Drive Pessoal</strong> ou{' '}
                    <strong>Drive Colaborativo</strong> para indexar automaticamente PDFs, DOCX e Google Docs.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setShowDriveModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer"
                  >
                    <Cloud className="w-3.5 h-3.5 text-[#9A6B2F] dark:text-[#D4A862]" />
                    <span>Conectar pasta do Google Drive</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                  {linkedFolders.map((folder) => {
                    const isOwner = folder.user_id === user.id || user.role === 'admin';
                    const isSyncing = syncingFolderId === folder.id;
                    return (
                      <div key={folder.id} className="px-5 py-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs font-semibold truncate">{folder.folder_name}</p>
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                              {folder.drive_mode === 'collaborative' ? 'Drive Colaborativo' : 'Drive Pessoal'}
                              <span className="mx-1" aria-hidden="true">·</span>
                              {folder.visibility === 'shared' ? 'Base da Equipe' : 'Só minha conta'}
                              <span className="mx-1" aria-hidden="true">·</span>
                              {folder.doc_count} {folder.doc_count === 1 ? 'item' : 'itens'}
                            </p>
                            {folder.last_summary && (
                              <p className="text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                                {folder.last_summary}
                                {folder.last_synced_at
                                  ? ` · ${new Date(folder.last_synced_at).toLocaleDateString('pt-BR')}`
                                  : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isSyncing || driveBusy}
                              onClick={() => handleSyncLinkedFolder(folder)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] disabled:opacity-50 cursor-pointer"
                              title="Varrer subpastas e indexar arquivos novos ou modificados"
                            >
                              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                              <span>{isSyncing ? 'Indexando...' : 'Sincronizar'}</span>
                            </button>
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => setConfirmUnlinkId(folder.id)}
                                className="p-1.5 rounded-md text-[#78746A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                title="Desvincular pasta"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmUnlinkId === folder.id && (
                          <div className="p-2.5 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] space-y-2">
                            <p className="text-amber-900 dark:text-amber-200">
                              Desvincular "{folder.folder_name}" e remover os fragmentos indexados no Via_texto? (Seus arquivos no Google Drive permanecem intactos.)
                            </p>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setConfirmUnlinkId(null)}
                                className="px-2.5 py-1 rounded border border-[#CDC6B6] dark:border-[#32323C] bg-white dark:bg-[#131316] cursor-pointer"
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUnlinkFolder(folder.id)}
                                className="px-2.5 py-1 rounded bg-red-600 text-white font-medium cursor-pointer"
                              >
                                Confirmar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Indexed Manuals Inventory */}
            <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                  <h2 className="font-display text-lg font-semibold">Documentos Indexados</h2>
                </div>
                <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                  {documents.length} itens
                </span>
              </div>

              {loadingDocs ? (
                <div className="p-6 text-sm text-[#78746A] dark:text-[#847F75]">Carregando acervo...</div>
              ) : documents.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <FileText className="w-7 h-7 mx-auto text-[#78746A]" />
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                    Nenhum manual indexado ainda. Envie arquivos PDF/DOCX ou vincule uma pasta do Google Drive acima.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027] max-h-[340px] overflow-y-auto studio-scroll">
                  {documents.map((doc) => {
                    const canDelete = doc.owner_user_id === user.id || user.role === 'admin';
                    return (
                      <div
                        key={doc.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-medium truncate">
                            {doc.source === 'gdrive' ? 'Documento Google Drive' : doc.internal_title}
                          </p>
                          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                            {doc.file_type.toUpperCase()} · {doc.chunk_count} trechos ·{' '}
                            {doc.visibility === 'private' ? 'Pessoal' : 'Equipe'} ·{' '}
                            {new Date(doc.indexed_at).toLocaleDateString('pt-BR')}
                          </p>
                        </div>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc.id)}
                            className="p-1.5 rounded-md text-[#78746A] hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                            title="Remover da base"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* ====================================================================
          PERSONAL / COLLABORATIVE GOOGLE DRIVE FOLDER LINKER MODAL
          ==================================================================== */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h2 className="font-display text-xl font-semibold">
                  Vincular Pasta do Google Drive
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowDriveModal(false)}
                className="p-1.5 rounded-md text-[#78746A] hover:bg-[#F5F2EB] dark:hover:bg-[#1F1F26] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="p-3.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 space-y-2.5">
                <p className="leading-relaxed">{modalError}</p>
                {(driveNeedsReauth || pendingModalSync) && (
                  <button
                    type="button"
                    disabled={driveBusy || linkingAndSyncing}
                    onClick={handleResumePendingModalSync}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] font-medium disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${driveBusy || linkingAndSyncing ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {driveBusy || linkingAndSyncing
                        ? 'Reautorizando...'
                        : pendingModalSync
                        ? 'Reautorizar e concluir indexação'
                        : 'Reautorizar Google Drive'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {!driveConnected ? (
              <div className="space-y-4">
                <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                  Conecte sua conta Google para escolher uma pasta do seu{' '}
                  <strong>Google Drive pessoal</strong> ou uma{' '}
                  <strong>pasta compartilhada / colaborativa</strong>. O Via_texto faz apenas leitura
                  de arquivos PDF, DOCX e Google Docs dentro da pasta escolhida para montar sua Base de Conhecimento.
                </p>

                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={handleConnectGoogleDrive}
                  className="gsi-material-button w-full"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {driveBusy ? 'Conectando...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <p className="text-[11px] text-[#78746A] dark:text-[#847F75] leading-relaxed">
                  Dica: enquanto o projeto no Google Cloud estiver em modo de teste, se aparecer{' '}
                  <strong>&ldquo;O Google não verificou este app&rdquo;</strong>, clique em{' '}
                  <strong>Avançado</strong> e depois em <strong>Acessar</strong>, marcando a permissão do Google Drive.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLinkAndSyncFolder} className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs text-[#78746A] dark:text-[#847F75]">
                  <div className="min-w-0">
                    <span className="block truncate">
                      Conta conectada:{' '}
                      <strong className="text-[#141413] dark:text-[#F2EFE9]">{driveEmail}</strong>
                    </span>
                    {driveEmail && driveEmail.toLowerCase() !== user.email.toLowerCase() && (
                      <span className="block text-[11px] text-[#9A6B2F] dark:text-[#D4A862]">
                        Conta Drive independente da sessão Via_texto ({user.email})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={driveBusy || linkingAndSyncing}
                    onClick={handleSwitchGoogleDriveAccount}
                    className="shrink-0 hover:text-[#141413] dark:hover:text-[#F2EFE9] disabled:opacity-50 cursor-pointer"
                  >
                    {driveBusy ? 'Trocando...' : 'Trocar conta'}
                  </button>
                </div>

                {/* Folder Source Switcher: Personal | Collaborative | Manual Link */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab('personal');
                      setSelectedFolder(null);
                    }}
                    className={`py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      pickerTab === 'personal'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    Meu Drive
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPickerTab('collaborative');
                      setSelectedFolder(null);
                    }}
                    className={`py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      pickerTab === 'collaborative'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    Colaborativo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerTab('manual')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                      pickerTab === 'manual'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Link / ID</span>
                  </button>
                </div>

                {pickerTab !== 'manual' ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={folderSearch}
                        onChange={(e) => setFolderSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            loadDriveFoldersBrowser(pickerTab, folderSearch);
                          }
                        }}
                        placeholder={
                          pickerTab === 'personal'
                            ? 'Filtrar pastas do seu Meu Drive...'
                            : 'Filtrar pastas compartilhadas ou Drives da equipe...'
                        }
                        className="flex-1 px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                      />
                      <button
                        type="button"
                        onClick={() => loadDriveFoldersBrowser(pickerTab, folderSearch)}
                        className="px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#32323C] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer"
                      >
                        Buscar
                      </button>
                    </div>

                    <div className="max-h-52 overflow-y-auto rounded-md border border-[#DFD9CC] dark:border-[#26262D] divide-y divide-[#ECE8DE] dark:divide-[#202027] studio-scroll">
                      {loadingFoldersList ? (
                        <div className="p-6 text-center text-xs text-[#78746A] inline-flex items-center justify-center gap-2 w-full">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Carregando pastas do Google Drive...</span>
                        </div>
                      ) : driveFoldersList.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#78746A]">
                          Nenhuma pasta encontrada aqui. Você também pode colar o link direto na aba "Link / ID".
                        </div>
                      ) : (
                        driveFoldersList.map((f) => {
                          const isSelected = selectedFolder?.id === f.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setSelectedFolder(f)}
                              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 text-xs transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#9A6B2F]/12 dark:bg-[#D4A862]/15 text-[#9A6B2F] dark:text-[#D4A862] font-medium'
                                  : 'hover:bg-[#FAF8F4] dark:hover:bg-[#18181D]'
                              }`}
                            >
                              <span className="inline-flex items-center gap-2 min-w-0">
                                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{f.name}</span>
                              </span>
                              {f.modifiedTime && (
                                <span className="text-[10px] text-[#78746A] tabular-nums shrink-0">
                                  {new Date(f.modifiedTime).toLocaleDateString('pt-BR')}
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        Link ou ID da pasta do Google Drive
                      </label>
                      <input
                        type="text"
                        value={manualFolderInput}
                        onChange={(e) => setManualFolderInput(e.target.value)}
                        placeholder="https://drive.google.com/drive/folders/1AbCdEf... ou ID"
                        className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          Nome da pasta (opcional)
                        </label>
                        <input
                          type="text"
                          value={manualFolderName}
                          onChange={(e) => setManualFolderName(e.target.value)}
                          placeholder="Ex.: Referências Dramaturgia"
                          className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Origem</label>
                        <select
                          value={manualDriveMode}
                          onChange={(e) =>
                            setManualDriveMode(e.target.value as 'personal' | 'collaborative')
                          }
                          className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10]"
                        >
                          <option value="personal">Drive Pessoal</option>
                          <option value="collaborative">Drive Colaborativo / Compartilhado</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Visibility Scope Selection */}
                <div className="p-3.5 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#0F0F13] space-y-2">
                  <p className="text-xs font-medium">Quem pode usar esta base no Mentor IA?</p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setLinkVisibility('private')}
                      className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                        linkVisibility === 'private'
                          ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/15 text-[#141413] dark:text-[#F2EFE9]'
                          : 'border-[#CDC6B6] dark:border-[#32323C]'
                      }`}
                    >
                      <p className="font-semibold">Somente minha conta</p>
                      <p className="text-[11px] opacity-80">Sua biblioteca particular</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkVisibility('shared')}
                      className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                        linkVisibility === 'shared'
                          ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/15 text-[#141413] dark:text-[#F2EFE9]'
                          : 'border-[#CDC6B6] dark:border-[#32323C]'
                      }`}
                    >
                      <p className="font-semibold">Colaborativa (Equipe)</p>
                      <p className="text-[11px] opacity-80">Disponível para os roteiristas</p>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowDriveModal(false)}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#32323C] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={linkingAndSyncing || driveBusy}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-60 cursor-pointer"
                  >
                    {linkingAndSyncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {syncStage === 'reauthorizing'
                        ? 'Renovando autorização...'
                        : syncStage === 'linking'
                        ? 'Vinculando pasta...'
                        : linkingAndSyncing
                        ? 'Indexando documentos...'
                        : 'Vincular e Indexar Agora'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
