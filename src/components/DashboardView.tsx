import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  Search,
  Upload,
  FileText,
  Trash2,
  Moon,
  Sun,
  LogOut,
  X,
  Clock,
  Cloud,
  FolderOpen,
  ArrowUpRight,
  Users,
  Lock,
  WifiOff,
  RefreshCw,
  HardDrive,
  Download,
  FolderSync,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { serializeBlocksToFountain } from '../lib/fountainUtils';
import { parseFdxToBlocks } from '../lib/storyIntelligence';
import {
  cacheScriptList,
  createLocalOfflineScript,
  downloadLocalLibraryBackupJson,
  ensureOfflineSampleScript,
  exportLibraryToPickedFolder,
  getCachedScriptList,
  getLocalFolderServerPath,
  importLibraryBackupJson,
  importLibraryFromPickedFolder,
  isBrowserDirectoryPickerSupported,
  isLocalFolderServerActive,
  isLocalOfflineScriptId,
  isNetworkOfflineError,
  isStandaloneLocalMode,
  removeCachedScript,
  syncPendingScriptsToServer,
  type CachedScriptRecord,
} from '../lib/offlineCache';
import STUDIO_BANNER_IMAGE from '../assets/images/home_studio_binder_banner_1795894965485.jpg';
import type { AuthUser, ScriptSummary, UserKnowledgeDriveFolder } from '../types';

interface DashboardViewProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleTheme: () => void;
  onOpenScript: (scriptId: string) => void;
  onNavigate: (view: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation') => void;
  onLogout: () => void;
}

export function DashboardView({
  user,
  darkMode,
  onToggleTheme,
  onOpenScript,
  onNavigate,
  onLogout,
}: DashboardViewProps) {
  const [scripts, setScripts] = useState<Array<ScriptSummary & { pendingSync?: boolean; isLocalOnly?: boolean }>>([]);
  const [linkedFolders, setLinkedFolders] = useState<UserKnowledgeDriveFolder[]>([]);
  const [totalKbDocs, setTotalKbDocs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newLogline, setNewLogline] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bannerBroken, setBannerBroken] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [servingFromCache, setServingFromCache] = useState(false);
  const [syncingCache, setSyncingCache] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const standaloneLocal = isStandaloneLocalMode();
  const localFolderActive = isLocalFolderServerActive();
  const localFolderPath = getLocalFolderServerPath();
  const canPickFolder = isBrowserDirectoryPickerSupported();
  const freeTrialExpired = !standaloneLocal && Boolean(user.freeTrialExpired);
  const showFreeTrialStrip =
    !standaloneLocal &&
    !freeTrialExpired &&
    user.planTier === 'free' &&
    !user.isOwner &&
    user.role !== 'admin' &&
    typeof user.freeTrialDaysRemaining === 'number';

  const flashSyncMessage = (message: string) => {
    setSyncMessage(message);
    window.setTimeout(() => setSyncMessage(null), 4500);
  };

  const loadHomeData = async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    setError(null);

    if (standaloneLocal) {
      const localList = await ensureOfflineSampleScript(user);
      setScripts(localList);
      setLinkedFolders([]);
      setTotalKbDocs(0);
      setServingFromCache(true);
      setLoading(false);
      return;
    }

    // 1. Hydrate immediately from IndexedDB so cached scripts are instantly available
    const cachedList = await getCachedScriptList();
    if (cachedList.length > 0) {
      setScripts(cachedList);
      if (!options?.silent) setLoading(false);
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setServingFromCache(true);
      setLoading(false);
      return;
    }

    try {
      // 2. Flush any pending offline changes before fetching the latest server list
      const syncResult = await syncPendingScriptsToServer();
      if (syncResult.synced > 0) {
        flashSyncMessage(
          `${syncResult.synced} ${syncResult.synced === 1 ? 'roteiro sincronizado' : 'roteiros sincronizados'} com a nuvem.`
        );
      }

      const [scriptsRes, kbRes] = await Promise.all([
        apiFetch<{ scripts: ScriptSummary[] }>('/api/scripts'),
        apiFetch<{
          linkedFolders?: UserKnowledgeDriveFolder[];
          documents?: Array<{ id: string }>;
        }>('/api/knowledge/documents').catch(() => ({
          linkedFolders: [],
          documents: [],
        })),
      ]);

      const merged = await cacheScriptList(scriptsRes.scripts || []);
      setScripts(merged);
      setLinkedFolders(kbRes.linkedFolders || []);
      setTotalKbDocs((kbRes.documents || []).length);
      setServingFromCache(false);
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        setServingFromCache(true);
        if (cachedList.length === 0) {
          setScripts([]);
        }
      } else {
        setError(err?.message || 'Erro ao carregar seus roteiros.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHomeData();
  }, [standaloneLocal]);

  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      if (!standaloneLocal) {
        void loadHomeData({ silent: true });
      }
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      setServingFromCache(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [standaloneLocal]);

  const handleManualSync = async () => {
    if (standaloneLocal || !browserOnline || syncingCache) return;
    setSyncingCache(true);
    try {
      const result = await syncPendingScriptsToServer();
      await loadHomeData({ silent: true });
      if (result.synced > 0) {
        flashSyncMessage(
          `${result.synced} ${result.synced === 1 ? 'roteiro sincronizado' : 'roteiros sincronizados'} com sucesso.`
        );
      } else {
        flashSyncMessage('Todos os roteiros já estão sincronizados.');
      }
    } finally {
      setSyncingCache(false);
    }
  };

  const handleExportToFolder = async () => {
    setError(null);
    try {
      const res = await exportLibraryToPickedFolder();
      flashSyncMessage(
        `${res.count} ${res.count === 1 ? 'roteiro salvo' : 'roteiros salvos'} na pasta "${res.folderName}".`
      );
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Não foi possível salvar na pasta selecionada.');
      }
    }
  };

  const handleImportFromFolder = async () => {
    setError(null);
    try {
      const res = await importLibraryFromPickedFolder(user);
      await loadHomeData({ silent: true });
      flashSyncMessage(
        `${res.importedCount} ${res.importedCount === 1 ? 'roteiro carregado' : 'roteiros carregados'} da pasta "${res.folderName}".`
      );
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError(err?.message || 'Não foi possível ler a pasta selecionada.');
      }
    }
  };

  const handleDownloadBackupJson = async () => {
    setError(null);
    try {
      const count = await downloadLocalLibraryBackupJson();
      flashSyncMessage(
        `Backup local baixado (${count} ${count === 1 ? 'roteiro' : 'roteiros'}).`
      );
    } catch (err: any) {
      setError(err?.message || 'Não foi possível gerar o backup JSON.');
    }
  };

  const handleRestoreBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);
    try {
      const raw = await file.text();
      const res = await importLibraryBackupJson(raw, user);
      await loadHomeData({ silent: true });
      flashSyncMessage(
        `${res.importedCount} ${res.importedCount === 1 ? 'roteiro restaurado' : 'roteiros restaurados'} do backup.`
      );
    } catch {
      setError('Arquivo de backup inválido. Selecione um arquivo .json exportado pelo Via_texto.');
    }
  };

  const handleCreateScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    setError(null);
    const trimmedTitle = newTitle.trim();
    const trimmedLogline = newLogline.trim();
    try {
      if (standaloneLocal || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const localRecord = await createLocalOfflineScript(user, trimmedTitle, trimmedLogline);
        setScripts((prev) => [localRecord, ...prev]);
        setShowCreateModal(false);
        setNewTitle('');
        setNewLogline('');
        onOpenScript(localRecord.id);
        return;
      }

      const res = await apiFetch<{ script: ScriptSummary }>('/api/scripts', {
        method: 'POST',
        body: { title: trimmedTitle, logline: trimmedLogline },
      });
      await cacheScriptList([res.script, ...scripts]);
      setShowCreateModal(false);
      setNewTitle('');
      setNewLogline('');
      onOpenScript(res.script.id);
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        const localRecord = await createLocalOfflineScript(user, trimmedTitle, trimmedLogline);
        setScripts((prev) => [localRecord, ...prev]);
        setServingFromCache(true);
        setShowCreateModal(false);
        setNewTitle('');
        setNewLogline('');
        onOpenScript(localRecord.id);
      } else {
        setError(err?.message || 'Não foi possível criar o roteiro.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleImportFountainFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    let extractedTitle = file.name.replace(/\.(fountain|fdx|txt)$/i, '').trim() || 'Roteiro Importado';
    let contentFountain = '';
    try {
      const text = await file.text();
      const isFdx = file.name.toLowerCase().endsWith('.fdx');
      contentFountain = text;

      if (isFdx) {
        const parsed = parseFdxToBlocks(text);
        if (parsed.title && parsed.title.toLowerCase() !== 'untitled') {
          extractedTitle = parsed.title;
        }
        contentFountain = serializeBlocksToFountain(parsed.blocks);
      } else {
        const titleMatch = text.match(/^(?:Título|Title)\s*:\s*(.+)$/im);
        if (
          titleMatch &&
          titleMatch[1].trim() &&
          titleMatch[1].trim().toLowerCase() !== 'untitled'
        ) {
          extractedTitle = titleMatch[1].trim();
        }
      }

      if (standaloneLocal || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const localRecord = await createLocalOfflineScript(
          user,
          extractedTitle,
          `Importado de ${file.name}`,
          contentFountain
        );
        setScripts((prev) => [localRecord, ...prev]);
        onOpenScript(localRecord.id);
        return;
      }

      const res = await apiFetch<{ script: ScriptSummary }>('/api/scripts', {
        method: 'POST',
        body: {
          title: extractedTitle,
          logline: `Importado de ${file.name}`,
          contentFountain,
        },
      });
      onOpenScript(res.script.id);
    } catch (err: any) {
      if (isNetworkOfflineError(err) && contentFountain) {
        const localRecord = await createLocalOfflineScript(
          user,
          extractedTitle,
          `Importado de ${file.name}`,
          contentFountain
        );
        setScripts((prev) => [localRecord, ...prev]);
        setServingFromCache(true);
        onOpenScript(localRecord.id);
      } else {
        setError(err?.message || 'Erro ao importar o arquivo de roteiro.');
      }
    }
  };

  const handleDelete = async (id: string) => {
    try {
      if (!standaloneLocal && !isLocalOfflineScriptId(id)) {
        await apiFetch(`/api/scripts/${id}`, { method: 'DELETE' });
      }
      await removeCachedScript(id);
      setScripts((prev) => prev.filter((s) => s.id !== id));
      setConfirmDeleteId(null);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível excluir o roteiro.');
    }
  };

  const pendingSyncCount = scripts.filter((s) => (s as CachedScriptRecord).pendingSync).length;

  const filtered = scripts.filter(
    (s) =>
      s.title.toLowerCase().includes(search.toLowerCase()) ||
      s.logline.toLowerCase().includes(search.toLowerCase())
  );

  const featuredScript = !search && filtered.length > 0 ? filtered[0] : null;
  const remainingScripts = featuredScript ? filtered.slice(1) : filtered;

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
            className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Roteiros
          </button>
          {!standaloneLocal && (
            <button
              type="button"
              onClick={() => onNavigate('knowledge')}
              className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Base de Conhecimento
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('pricing')}
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Planos
          </button>
          {!standaloneLocal && user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Painel Admin
            </button>
          )}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => (freeTrialExpired ? onNavigate('pricing') : setShowCreateModal(true))}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {freeTrialExpired ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{freeTrialExpired ? 'Assinar para Criar' : 'Novo Roteiro'}</span>
          </button>
        </div>
      </header>

      {/* Workspace sub-bar */}
      <div className="max-w-6xl w-full mx-auto px-6 lg:px-14 pt-10 pb-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-7 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
              {standaloneLocal ? 'Acervo Local Offline' : 'Acervo Editorial'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
              Sala de Roteiros
            </h1>
            <p className="text-xs sm:text-sm text-[#78746A] dark:text-[#847F75]">
              {user.name} ·{' '}
              {standaloneLocal
                ? localFolderActive
                  ? 'Pasta Local em Disco'
                  : 'Modo Local Offline'
                : user.role === 'admin'
                ? 'Administrador'
                : 'Roteirista'}{' '}
              · <span className="tabular-nums">{scripts.length}</span>{' '}
              {scripts.length === 1 ? 'projeto' : 'projetos'}
              {!standaloneLocal && (
                <>
                  {' '}· <span className="tabular-nums">{linkedFolders.length}</span>{' '}
                  {linkedFolders.length === 1 ? 'pasta Drive' : 'pastas Drive'}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#78746A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar roteiro..."
                className="pl-9 pr-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] w-56 focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".fountain,.fdx,.txt"
              onChange={handleImportFountainFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() =>
                freeTrialExpired ? onNavigate('pricing') : fileInputRef.current?.click()
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Importar .fountain / .fdx</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
              title="Alternar tema Claro/Escuro"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Claro' : 'Escuro'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-red-500/60 hover:text-red-700 dark:hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer"
              title="Sair da conta"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hidden backup restore input */}
      <input
        ref={backupInputRef}
        type="file"
        accept=".json"
        onChange={handleRestoreBackupJson}
        className="hidden"
      />

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-14 py-7 space-y-10">
        {freeTrialExpired && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-xs">
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-950 dark:text-amber-200">
                  Seu período gratuito de 30 dias no Via_texto encerrou.
                </p>
                <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  Seus roteiros já criados permanecem acessíveis para leitura e exportação. Para
                  criar novos projetos, continuar editando e usar o Mentor IA, escolha um plano
                  mensal a partir de R$ 25,00/mês.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ver Planos Mensais</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showFreeTrialStrip && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] text-xs">
            <div className="flex items-center gap-2.5 text-[#54514A] dark:text-[#B0ABA1]">
              <Clock className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862] shrink-0" />
              <span>
                <strong className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                  Versão gratuita (30 dias):
                </strong>{' '}
                restam{' '}
                <strong className="font-mono tabular-nums text-[#141413] dark:text-[#F2EFE9]">
                  {user.freeTrialDaysRemaining}{' '}
                  {user.freeTrialDaysRemaining === 1 ? 'dia' : 'dias'}
                </strong>{' '}
                do seu período de teste
                {user.freeTrialEndsAt
                  ? ` (até ${new Date(user.freeTrialEndsAt).toLocaleDateString('pt-BR')})`
                  : ''}
                .
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pricing')}
              className="inline-flex items-center gap-1 text-[#9A6B2F] dark:text-[#D4A862] font-medium hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Escolher plano mensal</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(standaloneLocal || !browserOnline || servingFromCache || pendingSyncCount > 0 || syncMessage) && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] text-xs">
            <div className="flex items-center gap-2.5 text-[#54514A] dark:text-[#B0ABA1]">
              {syncMessage ? (
                <>
                  <HardDrive className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    {syncMessage}
                  </span>
                </>
              ) : standaloneLocal ? (
                <>
                  <FolderSync className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862] shrink-0" />
                  <span>
                    <strong className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                      {localFolderActive
                        ? 'Pasta local conectada (100% offline)'
                        : 'Modo local offline ativo (IndexedDB)'}
                    </strong>{' '}
                    ·{' '}
                    {localFolderActive
                      ? `Todos os roteiros são gravados automaticamente em ${localFolderPath || './roteiros'}.`
                      : 'Roteiros salvos automaticamente no dispositivo, sem necessidade de internet.'}
                  </span>
                </>
              ) : !browserOnline || servingFromCache ? (
                <>
                  <WifiOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    <strong className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                      Modo offline ativo (IndexedDB)
                    </strong>{' '}
                    · Seus roteiros em cache continuam disponíveis para leitura, criação e edição contínua.
                  </span>
                </>
              ) : (
                <>
                  <HardDrive className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862] shrink-0" />
                  <span>
                    <strong className="font-medium text-[#141413] dark:text-[#F2EFE9] tabular-nums">
                      {pendingSyncCount}{' '}
                      {pendingSyncCount === 1 ? 'roteiro pendente' : 'roteiros pendentes'}
                    </strong>{' '}
                    no cache local aguardando envio ao servidor.
                  </span>
                </>
              )}
            </div>

            {!standaloneLocal && browserOnline && pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={handleManualSync}
                disabled={syncingCache}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] text-[#141413] dark:text-[#F2EFE9] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingCache ? 'animate-spin' : ''}`} />
                <span>{syncingCache ? 'Sincronizando...' : 'Sincronizar agora'}</span>
              </button>
            )}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Featured Editorial Row: Latest Script + Google Drive Reference Folders */}
        {!loading && (featuredScript || linkedFolders.length > 0) && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
            {featuredScript && (
              <article className="lg:col-span-7 relative overflow-hidden rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] flex flex-col justify-between">
                <div className="relative h-48 overflow-hidden bg-[#E8E2D6] dark:bg-[#18181D]">
                  {!bannerBroken ? (
                    <img
                      src={STUDIO_BANNER_IMAGE}
                      alt="Estante de pastas de roteiro encadernadas em linho no estúdio"
                      referrerPolicy="no-referrer"
                      onError={() => setBannerBroken(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                  <div className="absolute bottom-5 left-7 right-7 text-white">
                    <p className="text-xs font-medium text-[#D4A862]">
                      Projeto em destaque
                    </p>
                    <h2 className="font-display text-3xl font-semibold tracking-tight mt-0.5">
                      {featuredScript.title}
                    </h2>
                  </div>
                </div>

                <div className="p-7 flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                      {featuredScript.author_name} ·{' '}
                      <span className="tabular-nums">{featuredScript.scene_count}</span> cenas ·{' '}
                      <span className="tabular-nums">{featuredScript.page_count}</span> pág. ·{' '}
                      Atualizado em{' '}
                      <span className="tabular-nums">
                        {new Date(featuredScript.updated_at).toLocaleDateString('pt-BR')}
                      </span>
                      {!standaloneLocal && featuredScript.pendingSync && (
                        <>
                          {' '}·{' '}
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            Salvo localmente (pendente de envio)
                          </span>
                        </>
                      )}
                    </p>
                    <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed line-clamp-2">
                      {featuredScript.logline ||
                        'Sem sinopse cadastrada. Abra o roteiro para continuar escrevendo.'}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-4 border-t border-[#ECE8DE] dark:border-[#24242B]">
                    <button
                      type="button"
                      onClick={() => onOpenScript(featuredScript.id)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors cursor-pointer"
                    >
                      <span>Continuar escrevendo</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>

                    {featuredScript.permission === 'owner' && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(featuredScript.id)}
                        className="p-1.5 rounded-md text-[#78746A] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        aria-label={`Excluir ${featuredScript.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )}

            {/* Right Card: Local Folder Storage (offline mode) OR Google Drive Folders (cloud mode) */}
            {standaloneLocal ? (
              <aside
                className={`${
                  featuredScript ? 'lg:col-span-5' : 'lg:col-span-12'
                } rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-7 flex flex-col justify-between gap-5`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                      <h2 className="font-display text-xl font-semibold">
                        Pasta Local & Backup
                      </h2>
                    </div>
                    <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                      {scripts.length} {scripts.length === 1 ? 'roteiro' : 'roteiros'}
                    </span>
                  </div>

                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    {localFolderActive
                      ? 'Executando diretamente da sua pasta local. Cada alteração é salva automaticamente em arquivos .fountain na subpasta roteiros.'
                      : 'Seus roteiros ficam salvos automaticamente no navegador (IndexedDB). Você também pode gravar ou restaurar uma pasta local no computador.'}
                  </p>

                  {localFolderActive && localFolderPath && (
                    <div className="rounded-md border border-[#ECE8DE] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#0E0E11] px-3.5 py-2.5 text-[11px] font-mono text-[#54514A] dark:text-[#B0ABA1] break-all">
                      {localFolderPath}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[#ECE8DE] dark:border-[#24242B] space-y-2.5">
                  {canPickFolder && !localFolderActive && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleExportToFolder}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FolderSync className="w-3.5 h-3.5" />
                        <span>Salvar na Pasta</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleImportFromFolder}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Abrir Pasta</span>
                      </button>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadBackupJson}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Backup .json</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => backupInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Restaurar .json</span>
                    </button>
                  </div>
                </div>
              </aside>
            ) : (
              <aside
                className={`${
                  featuredScript ? 'lg:col-span-5' : 'lg:col-span-12'
                } rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-7 flex flex-col justify-between gap-5`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FolderOpen className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                      <h2 className="font-display text-xl font-semibold">
                        Pastas do Google Drive
                      </h2>
                    </div>
                    <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                      {totalKbDocs} {totalKbDocs === 1 ? 'documento' : 'documentos'}
                    </span>
                  </div>

                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Conecte pastas pessoais ou colaborativas do Drive para alimentar sua Base de
                    Conhecimento e a mentoria dramatúrgica.
                  </p>

                  {linkedFolders.length === 0 ? (
                    <div className="rounded-md border border-dashed border-[#CDC6B6] dark:border-[#32323C] p-4 text-xs text-[#78746A] dark:text-[#847F75] leading-relaxed">
                      Nenhuma pasta vinculada ainda. Conecte sua pasta pessoal ou da sala de roteiro
                      no Google Drive.
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#ECE8DE] dark:divide-[#24242B]">
                      {linkedFolders.slice(0, 3).map((folder) => (
                        <li
                          key={folder.id}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium truncate text-[#141413] dark:text-[#F2EFE9]">
                              {folder.folder_name}
                            </p>
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] flex items-center gap-1.5 mt-0.5">
                              {folder.visibility === 'shared' ? (
                                <Users className="w-3 h-3 shrink-0" />
                              ) : (
                                <Lock className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                {folder.visibility === 'shared' ? 'Compartilhada' : 'Pessoal'} ·{' '}
                                <span className="tabular-nums">{folder.doc_count}</span> docs
                              </span>
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="pt-4 border-t border-[#ECE8DE] dark:border-[#24242B]">
                  <button
                    type="button"
                    onClick={() => onNavigate('knowledge')}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer"
                  >
                    <span>Gerenciar pastas e Base de Conhecimento</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </aside>
            )}
          </section>
        )}

        {/* Scripts Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-12 text-center space-y-4">
            <FileText className="w-7 h-7 mx-auto text-[#78746A]" />
            <div className="space-y-1">
              <h2 className="font-display text-2xl font-semibold">
                {search ? 'Nenhum roteiro corresponde à busca' : 'Sua estante ainda está vazia'}
              </h2>
              <p className="text-sm text-[#78746A] dark:text-[#847F75]">
                {search
                  ? 'Tente outro termo ou limpe o filtro.'
                  : 'Crie um novo roteiro ou importe um arquivo .fountain ou .fdx existente.'}
              </p>
            </div>
            {!search && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Primeiro Roteiro</span>
              </button>
            )}
          </div>
        ) : remainingScripts.length > 0 ? (
          <section className="space-y-4">
            {featuredScript && (
              <h2 className="text-xs font-medium text-[#78746A] dark:text-[#847F75]">
                Outros projetos na estante
              </h2>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {remainingScripts.map((script) => (
                <article
                  key={script.id}
                  className="group relative flex flex-col justify-between rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors"
                >
                  <div
                    onClick={() => onOpenScript(script.id)}
                    className="cursor-pointer space-y-2.5 flex-1"
                  >
                    <h3 className="font-display text-2xl font-semibold leading-snug group-hover:text-[#9A6B2F] dark:group-hover:text-[#D4A862] transition-colors">
                      {script.title}
                    </h3>
                    <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                      {script.author_name}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">{script.scene_count}</span> cenas
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">{script.page_count}</span> pág.
                    </p>
                    <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1] line-clamp-3 leading-relaxed pt-1">
                      {script.logline ||
                        'Sem sinopse cadastrada. Clique para continuar escrevendo.'}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#ECE8DE] dark:border-[#24242B] flex items-center justify-between gap-2 text-xs text-[#78746A] dark:text-[#847F75]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span className="tabular-nums">
                          {new Date(script.updated_at).toLocaleDateString('pt-BR')}
                        </span>
                      </span>
                      {script.pendingSync ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 shrink-0">
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>Cache local</span>
                        </span>
                      ) : script.drive_synced_at ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 shrink-0">
                          <Cloud className="w-3.5 h-3.5" />
                          <span>Drive</span>
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenScript(script.id)}
                        className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                      >
                        Abrir
                      </button>
                      {script.permission === 'owner' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(script.id);
                          }}
                          className="p-1.5 rounded-md text-[#78746A] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                          aria-label={`Excluir ${script.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </main>

      {/* Create Script Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-7 shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-2xl font-semibold">Novo Roteiro</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-md text-[#78746A] hover:bg-[#F5F2EB] dark:hover:bg-[#1F1F26] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateScript} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Título do projeto
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ex.: O Som das Pedras"
                  className="w-full px-3.5 py-2.5 text-sm rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Logline / Sinopse curta (opcional)
                </label>
                <textarea
                  rows={3}
                  value={newLogline}
                  onChange={(e) => setNewLogline(e.target.value)}
                  placeholder="Uma frase que resume o conflito central da história..."
                  className="w-full px-3.5 py-2.5 text-sm rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] resize-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:bg-[#F5F2EB] dark:hover:bg-[#1E1E24] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-60 cursor-pointer"
                >
                  {creating ? 'Criando...' : 'Criar e Abrir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 shadow-xl space-y-4">
            <h2 className="font-display text-xl font-semibold">Excluir roteiro?</h2>
            <p className="text-sm text-[#54514A] dark:text-[#B0ABA1]">
              Esta ação remove permanentemente o roteiro, seus comentários e o histórico de versões.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDeleteId)}
                className="px-4 py-2 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white cursor-pointer"
              >
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
