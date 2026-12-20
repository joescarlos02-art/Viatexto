import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Placeholder from '@tiptap/extension-placeholder';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  ArrowLeft,
  Share2,
  Download,
  Cloud,
  Wifi,
  WifiOff,
  RefreshCw,
  Moon,
  Sun,
  Send,
  Sparkles,
  MessageSquare,
  History,
  List,
  Users,
  Search,
  Copy,
  Check,
  X,
  RotateCcw,
  FileCode2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  CheckCircle2,
  Circle,
  Trash2,
  Loader2,
  FileText,
  Undo2,
  Redo2,
  Eye,
  LayoutGrid,
  BarChart3,
  Clock,
  MapPin,
  AlignLeft,
  Settings,
  Type,
  HardDrive,
  Maximize2,
  Minimize2,
  Columns3,
  Rows2,
  PanelBottomOpen,
  PanelBottomClose,
  ChevronDown,
  Upload,
} from 'lucide-react';
import {
  PanelSplitter,
  DEFAULT_DOCK_LAYOUT,
  WORKSPACE_PRESETS,
  loadSavedDockLayout,
  saveDockLayout,
  type WorkspaceDockLayout,
  type WorkspacePresetId,
} from './PanelSplitter';
import { ApiError, apiFetch, getAuthToken } from '../lib/api';
import { ScreenplayBlock, BLOCK_TYPE_META } from '../lib/screenplayExtension';
import {
  parseFountainToBlocks,
  blocksToTipTapDoc,
  extractBlocksFromEditor,
  serializeBlocksToFountain,
  analyzeScreenplayStructure,
  searchScreenplayBlocks,
  getActiveSceneContext,
} from '../lib/fountainUtils';
import {
  exportScreenplayToPdf,
  exportScreenplayToDocx,
  exportScreenplayToFountain,
  exportScreenplayToFdx,
} from '../lib/exporters';
import {
  buildStoryIntelligence,
  formatDurationSeconds,
  parseFdxToBlocks,
  type SceneBreakdownCard,
} from '../lib/storyIntelligence';
import { SceneCardsView, StoryIntelligenceView } from './StoryViews';
import {
  initGoogleDriveAuth,
  connectGoogleDrive,
  backupScriptToGoogleDrive,
  disconnectGoogleDrive,
  getGoogleDriveToken,
} from '../lib/googleDrive';
import {
  cacheScriptDetail,
  getCachedScriptDetail,
  getScriptOfflinePreference,
  hydrateFromLocalFolderServer,
  isLocalFolderServerActive,
  isLocalOfflineScriptId,
  isNetworkOfflineError,
  isStandaloneLocalMode,
  removeCachedScript,
  saveLocalScriptAutosave,
  setScriptOfflinePreference,
  syncPendingScriptsToServer,
} from '../lib/offlineCache';
import type {
  AuthUser,
  ScriptDetail,
  ScriptComment,
  ScriptSnapshot,
  ScreenplayBlockType,
  SceneItem,
  CharacterItem,
  CollaboratorPresence,
  MentorMessage,
  ToastNotice,
} from '../types';

interface EditorWorkspaceProps {
  scriptId: string;
  shareToken?: string | null;
  user: AuthUser | null;
  darkMode: boolean;
  onToggleTheme: () => void;
  onScriptIdPromoted?: (newScriptId: string) => void;
  onBack: () => void;
}

const ELEMENT_ORDER: ScreenplayBlockType[] = [
  'sceneHeading',
  'action',
  'character',
  'parenthetical',
  'dialogue',
  'transition',
];

export function EditorWorkspace({
  scriptId,
  shareToken,
  user,
  darkMode,
  onToggleTheme,
  onScriptIdPromoted,
  onBack,
}: EditorWorkspaceProps) {
  const [script, setScript] = useState<ScriptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [loglineInput, setLoglineInput] = useState('');
  const [savingProjectSettings, setSavingProjectSettings] = useState(false);

  // Project General Settings (Setagem Geral do Projeto)
  const [fontScale, setFontScale] = useState<'12pt' | '11pt'>('12pt');
  const showPageGuides = false;

  const [offlineFirstEnabled, setOfflineFirstEnabled] = useState(true);
  const [lastLocalSavedAt, setLastLocalSavedAt] = useState<string | null>(null);
  const [pendingLocalSync, setPendingLocalSync] = useState(false);
  const [syncingLocalCache, setSyncingLocalCache] = useState(false);
  const [loadedFromCache, setLoadedFromCache] = useState(false);

  // Adobe-style resizable docked panel layout (persisted locally)
  const [dockLayout, setDockLayout] = useState<WorkspaceDockLayout>(() => loadSavedDockLayout());
  const [focusedPanel, setFocusedPanel] = useState<
    'left' | 'center' | 'bottom' | 'right-top' | 'right-bottom'
  >('center');
  const [maximizedPanel, setMaximizedPanel] = useState<
    null | 'left' | 'center' | 'bottom' | 'right'
  >(null);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);

  const leftOpen = dockLayout.leftOpen;
  const rightOpen = dockLayout.rightOpen;
  const bottomOpen = dockLayout.bottomOpen;
  const rightSplit = dockLayout.rightSplit;

  const setLeftOpen = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDockLayout((prev) => ({
      ...prev,
      leftOpen: typeof updater === 'function' ? updater(prev.leftOpen) : updater,
    }));
  }, []);

  const setRightOpen = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDockLayout((prev) => ({
      ...prev,
      rightOpen: typeof updater === 'function' ? updater(prev.rightOpen) : updater,
    }));
  }, []);

  const setBottomOpen = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDockLayout((prev) => ({
      ...prev,
      bottomOpen: typeof updater === 'function' ? updater(prev.bottomOpen) : updater,
    }));
  }, []);

  const setRightSplit = useCallback((updater: boolean | ((prev: boolean) => boolean)) => {
    setDockLayout((prev) => ({
      ...prev,
      rightSplit: typeof updater === 'function' ? updater(prev.rightSplit) : updater,
    }));
  }, []);

  const [lightPaperInDark, setLightPaperInDark] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<
    'script' | 'cards' | 'intelligence' | 'settings'
  >('script');
  const [leftTab, setLeftTab] = useState<'scenes' | 'characters' | 'search'>('scenes');
  const [rightTab, setRightTab] = useState<'mentor' | 'comments' | 'versions'>('mentor');
  const [rightBottomTab, setRightBottomTab] = useState<'comments' | 'versions'>('comments');

  // Table of Contents (Sumário) controls
  const [tocGroupBy, setTocGroupBy] = useState<'sequence' | 'locations'>('sequence');
  const [tocSettingFilter, setTocSettingFilter] = useState<'ALL' | 'INT.' | 'EXT.' | 'DAY' | 'NIGHT'>('ALL');
  const [tocDetailed, setTocDetailed] = useState(true);

  // Editor state & live outline
  const [activeBlockType, setActiveBlockType] = useState<ScreenplayBlockType>('action');
  const [scenes, setScenes] = useState<SceneItem[]>([]);
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [estimatedPages, setEstimatedPages] = useState(1);
  const [wordCount, setWordCount] = useState(0);
  const [docRevision, setDocRevision] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeScene, setActiveScene] = useState({
    sceneId: 'scene-1',
    sceneHeading: 'Cena Inicial',
    sceneText: '',
  });
  const [cursorBlockInfo, setCursorBlockInfo] = useState<{
    blockType: ScreenplayBlockType;
    text: string;
    from: number;
    to: number;
  }>({ blockType: 'action', text: '', from: 0, to: 0 });

  // Collaboration & Offline-First sync state
  const [wsConnected, setWsConnected] = useState(false);
  const [wsSynced, setWsSynced] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [collaborators, setCollaborators] = useState<CollaboratorPresence[]>([]);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Comments & Snapshots
  const [comments, setComments] = useState<ScriptComment[]>([]);
  const [commentFilter, setCommentFilter] = useState<'scene' | 'all'>('all');
  const [newCommentText, setNewCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [snapshots, setSnapshots] = useState<ScriptSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [previewSnapshot, setPreviewSnapshot] = useState<ScriptSnapshot | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  // Mentor IA state
  const [mentorMessages, setMentorMessages] = useState<MentorMessage[]>([
    {
      id: 'mentor-intro',
      role: 'assistant',
      content:
        'Estou acompanhando seu roteiro. Posicione o cursor em qualquer cena e clique em "Analisar Cena Atual" ou me envie uma pergunta sobre estrutura, conflito, ritmo ou subtexto.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [mentorInput, setMentorInput] = useState('');
  const [mentorLoading, setMentorLoading] = useState(false);

  // Modals & Menus
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'edit' | 'view' | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);


  // Google Drive 1P OAuth Backup state
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const userEditedRef = useRef(false);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  const scriptRef = useRef<ScriptDetail | null>(null);
  const serverUpdatedAtRef = useRef<string | null>(null);
  const offlineFirstEnabledRef = useRef(true);
  const localSaveTimerRef = useRef<number | null>(null);
  const saveMirrorTimerRef = useRef<number | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);
  const workspaceContainerRef = useRef<HTMLDivElement | null>(null);
  const rightColumnRef = useRef<HTMLDivElement | null>(null);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastNotice['tone'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Persist Adobe dock layout whenever dimensions or visibility change
  useEffect(() => {
    saveDockLayout(dockLayout);
  }, [dockLayout]);

  const applyWorkspacePreset = useCallback(
    (presetId: WorkspacePresetId) => {
      const preset = WORKSPACE_PRESETS[presetId];
      if (!preset) return;
      setMaximizedPanel(null);
      setDockLayout({ ...preset.layout });
      setShowWorkspaceMenu(false);
      pushToast('Espaço de trabalho aplicado', preset.label, 'info');
    },
    [pushToast]
  );

  const resetAllPanelSizes = useCallback(() => {
    setMaximizedPanel(null);
    setDockLayout((prev) => ({
      ...prev,
      leftWidth: DEFAULT_DOCK_LAYOUT.leftWidth,
      rightWidth: DEFAULT_DOCK_LAYOUT.rightWidth,
      bottomHeight: DEFAULT_DOCK_LAYOUT.bottomHeight,
      rightTopRatio: DEFAULT_DOCK_LAYOUT.rightTopRatio,
    }));
    setShowWorkspaceMenu(false);
    pushToast('Painéis redefinidos', 'Dimensões padrão restauradas.', 'info');
  }, [pushToast]);

  const handleResizeLeft = useCallback((deltaPx: number) => {
    setDockLayout((prev) => {
      const totalWidth = workspaceContainerRef.current?.clientWidth || window.innerWidth;
      const rightReserved = prev.rightOpen ? prev.rightWidth : 0;
      const maxLeft = Math.max(220, Math.min(520, totalWidth - rightReserved - 360));
      const next = Math.min(maxLeft, Math.max(210, prev.leftWidth + deltaPx));
      return next === prev.leftWidth ? prev : { ...prev, leftWidth: next };
    });
  }, []);

  const handleResizeRight = useCallback((deltaPx: number) => {
    setDockLayout((prev) => {
      const totalWidth = workspaceContainerRef.current?.clientWidth || window.innerWidth;
      const leftReserved = prev.leftOpen ? prev.leftWidth : 0;
      const maxRight = Math.max(270, Math.min(620, totalWidth - leftReserved - 360));
      const next = Math.min(maxRight, Math.max(260, prev.rightWidth - deltaPx));
      return next === prev.rightWidth ? prev : { ...prev, rightWidth: next };
    });
  }, []);

  const handleResizeBottom = useCallback((deltaPx: number) => {
    setDockLayout((prev) => {
      const totalHeight = workspaceContainerRef.current?.clientHeight || window.innerHeight - 56;
      const maxBottom = Math.max(130, Math.min(380, totalHeight - 240));
      const next = Math.min(maxBottom, Math.max(112, prev.bottomHeight - deltaPx));
      return next === prev.bottomHeight ? prev : { ...prev, bottomHeight: next };
    });
  }, []);

  const handleResizeRightSplit = useCallback((deltaPx: number) => {
    const colHeight = rightColumnRef.current?.clientHeight || 640;
    if (colHeight <= 0) return;
    setDockLayout((prev) => {
      const nextRatio = Math.min(0.75, Math.max(0.25, prev.rightTopRatio + deltaPx / colHeight));
      return { ...prev, rightTopRatio: nextRatio };
    });
  }, []);

  const displayName = user?.name || 'Convidado';
  const displayColor = user?.avatarColor || '#9A6B2F';
  const isReadOnly = script?.permission === 'view';

  const queryShareSuffix = shareToken ? `?share=${encodeURIComponent(shareToken)}` : '';

  // Close export & workspace dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(e.target as Node)) {
        setShowWorkspaceMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  scriptRef.current = script;
  offlineFirstEnabledRef.current = offlineFirstEnabled;

  // Load persisted Offline-First preference for this script
  useEffect(() => {
    let active = true;
    getScriptOfflinePreference(scriptId).then((enabled) => {
      if (active) setOfflineFirstEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, [scriptId]);

  const handleToggleOfflineFirst = (enabled: boolean) => {
    setOfflineFirstEnabled(enabled);
    void setScriptOfflinePreference(scriptId, enabled);
    pushToast(
      enabled ? 'Cache local IndexedDB ativado' : 'Cache local pausado',
      enabled
        ? 'As alterações voltam a ser salvas automaticamente no navegador.'
        : 'O salvamento automático no IndexedDB foi pausado para este projeto.',
      'info'
    );
  };

  const standaloneLocal = isStandaloneLocalMode();
  const localFolderActive = isLocalFolderServerActive();
  const isOfflineOnly = standaloneLocal || isLocalOfflineScriptId(scriptId);

  // Load script metadata, comments, and snapshots (with full IndexedDB + local folder fallback)
  const loadScriptAndSideData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    let cached = await getCachedScriptDetail(scriptId);
    if (!cached && localFolderActive) {
      await hydrateFromLocalFolderServer();
      cached = await getCachedScriptDetail(scriptId);
    }
    if (cached) {
      setLastLocalSavedAt(cached.localSavedAt);
      setPendingLocalSync(Boolean(cached.pendingSync));
    }

    const loadFromIndexedDbFallback = (notifyOffline: boolean) => {
      if (!cached) {
        setLoadError(
          'Sem conexão com a internet e este roteiro ainda não foi salvo no cache local do navegador.'
        );
        return;
      }
      setScript(cached);
      setTitleInput(cached.title);
      setLoglineInput(cached.logline || '');
      setComments(cached.comments || []);
      setSnapshots(cached.snapshots || []);
      setLoadedFromCache(true);
      if (notifyOffline) {
        pushToast(
          'Modo offline ativo (IndexedDB)',
          'Roteiro carregado do cache local do navegador. Você pode continuar editando normalmente.',
          'info'
        );
      }
    };

    if (isOfflineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      loadFromIndexedDbFallback(false);
      setLoading(false);
      return;
    }

    try {
      const [scriptRes, commentsRes, snapRes] = await Promise.all([
        apiFetch<{ script: ScriptDetail }>(`/api/scripts/${scriptId}${queryShareSuffix}`),
        apiFetch<{ comments: ScriptComment[] }>(
          `/api/scripts/${scriptId}/comments${queryShareSuffix}`
        ),
        apiFetch<{ snapshots: ScriptSnapshot[] }>(
          `/api/scripts/${scriptId}/snapshots${queryShareSuffix}`
        ),
      ]);

      // If IndexedDB holds unsynced local edits, preserve them and trigger background sync
      if (cached && cached.pendingSync && scriptRes.script.permission !== 'view') {
        const mergedDetail: ScriptDetail = {
          ...scriptRes.script,
          title: cached.title || scriptRes.script.title,
          logline: cached.logline ?? scriptRes.script.logline,
          content_fountain: cached.content_fountain || scriptRes.script.content_fountain,
          scene_count: cached.scene_count ?? scriptRes.script.scene_count,
          page_count: cached.page_count ?? scriptRes.script.page_count,
        };
        setScript(mergedDetail);
        setTitleInput(mergedDetail.title);
        setLoglineInput(mergedDetail.logline || '');
        setComments(commentsRes.comments || cached.comments || []);
        setSnapshots(snapRes.snapshots || cached.snapshots || []);
        setPendingLocalSync(true);
        setLoadedFromCache(false);
        serverUpdatedAtRef.current = cached.baseUpdatedAt || scriptRes.script.updated_at || null;
      } else {
        setScript(scriptRes.script);
        setTitleInput(scriptRes.script.title);
        setLoglineInput(scriptRes.script.logline || '');
        setComments(commentsRes.comments || []);
        setSnapshots(snapRes.snapshots || []);
        setLoadedFromCache(false);
        serverUpdatedAtRef.current = scriptRes.script.updated_at || null;

        if (offlineFirstEnabledRef.current) {
          const saved = await cacheScriptDetail(scriptRes.script, {
            comments: commentsRes.comments || [],
            snapshots: snapRes.snapshots || [],
            pendingSync: false,
          });
          setLastLocalSavedAt(saved.localSavedAt);
          setPendingLocalSync(false);
        }
      }
    } catch (err: any) {
      if (isNetworkOfflineError(err) && cached) {
        loadFromIndexedDbFallback(true);
      } else {
        setLoadError(err?.message || 'Não foi possível abrir este roteiro.');
      }
    } finally {
      setLoading(false);
    }
  }, [scriptId, queryShareSuffix, pushToast]);

  useEffect(() => {
    loadScriptAndSideData();
  }, [loadScriptAndSideData]);

  // Create Yjs Doc + IndexedDB offline persistence + WebSocket provider per script
  const collabResources = useMemo(() => {
    const ydoc = new Y.Doc();
    const idb = new IndexeddbPersistence(`via-texto-script-${scriptId}`, ydoc);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsBase = `${protocol}//${window.location.host}/ws/yjs`;
    const params: Record<string, string> = { name: displayName };
    const token = getAuthToken();
    if (token) params.token = token;
    if (shareToken) params.share = shareToken;

    const shouldConnectWs =
      !isOfflineOnly &&
      typeof window !== 'undefined' &&
      window.location.protocol !== 'file:';

    const provider = new WebsocketProvider(wsBase, scriptId, ydoc, {
      connect: shouldConnectWs,
      params,
    });

    return { ydoc, idb, provider };
  }, [scriptId, shareToken, displayName, isOfflineOnly]);

  // Flush pending local IndexedDB edits to PostgreSQL whenever connection returns or user requests sync
  const flushLocalCacheToServer = useCallback(
    async (options?: { manual?: boolean }) => {
      if (isReadOnly || syncingLocalCache || standaloneLocal) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (options?.manual) {
          pushToast(
            'Sem conexão',
            'Suas alterações continuam salvas localmente no IndexedDB e serão enviadas ao reconectar.',
            'warning'
          );
        }
        return;
      }

      setSyncingLocalCache(true);
      try {
        // Ensure latest in-editor text is captured in IndexedDB before flushing
        const activeEd = editorRef.current;
        const currentScript = scriptRef.current;
        if (activeEd && !activeEd.isDestroyed && currentScript && hydratedRef.current) {
          const blocks = extractBlocksFromEditor(activeEd);
          const fountain = serializeBlocksToFountain(blocks);
          const structure = analyzeScreenplayStructure(activeEd);
          if (fountain.trim() || userEditedRef.current) {
            const saved = await saveLocalScriptAutosave(scriptId, {
              title: titleInput.trim() || currentScript.title,
              logline: loglineInput.trim(),
              content_fountain: fountain,
              scene_count: structure.scenes.length,
              page_count: structure.estimatedPages,
              pendingSync: true,
              fallbackDetail: currentScript,
            });
            if (saved) setLastLocalSavedAt(saved.localSavedAt);
          }
        }

        const result = await syncPendingScriptsToServer({
          shareTokensByScriptId: { [scriptId]: shareToken },
          onScriptPromoted: (oldId, newId) => {
            if (oldId === scriptId) {
              onScriptIdPromoted?.(newId);
            }
          },
        });

        if (result.conflicts > 0) {
          setPendingLocalSync(false);
          setLoadedFromCache(false);
          if (!isLocalOfflineScriptId(scriptId)) {
            collabResources.provider.connect();
          }
          pushToast(
            'Mesclagem segura ativa',
            'Havia edições mais recentes online. O texto do servidor foi preservado enquanto o CRDT mescla as duas versões.',
            'warning'
          );
        } else if (result.failed === 0) {
          setPendingLocalSync(false);
          setLoadedFromCache(false);
          if (!isLocalOfflineScriptId(scriptId)) {
            collabResources.provider.connect();
          }
          if (options?.manual || result.synced > 0) {
            pushToast(
              'Sincronização concluída',
              'Alterações salvas no cache local (IndexedDB) foram sincronizadas com o servidor.',
              'success'
            );
          }
        } else if (options?.manual) {
          pushToast(
            'Sincronização parcial',
            'Não foi possível enviar todas as alterações agora. Elas permanecem salvas localmente.',
            'warning'
          );
        }
      } finally {
        setSyncingLocalCache(false);
      }
    },
    [
      isReadOnly,
      syncingLocalCache,
      scriptId,
      shareToken,
      titleInput,
      loglineInput,
      collabResources,
      onScriptIdPromoted,
      pushToast,
    ]
  );

  // Track browser network status & auto-sync pending IndexedDB cache on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      if (!isOfflineOnly) {
        collabResources.provider.connect();
        void flushLocalCacheToServer({ manual: false });
      }
    };
    const handleOffline = () => {
      setBrowserOnline(false);
      if (!standaloneLocal) {
        pushToast(
          'Conexão perdida — modo offline ativo',
          'Continue escrevendo normalmente. Suas alterações estão sendo salvas automaticamente no IndexedDB.',
          'info'
        );
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isOfflineOnly, standaloneLocal, collabResources, flushLocalCacheToServer, pushToast]);

  // If script opened online with pending offline edits in IndexedDB, flush them automatically once hydrated
  useEffect(() => {
    if (!standaloneLocal && browserOnline && pendingLocalSync && !loading && script && !isReadOnly) {
      const t = window.setTimeout(() => {
        void flushLocalCacheToServer({ manual: false });
      }, 900);
      return () => window.clearTimeout(t);
    }
  }, [standaloneLocal, browserOnline, pendingLocalSync, loading, script, isReadOnly, flushLocalCacheToServer]);

  // Init Google Drive Firebase Auth listener
  useEffect(() => {
    return initGoogleDriveAuth((connected, googleUser) => {
      setDriveConnected(connected);
      setDriveEmail(googleUser?.email || null);
    });
  }, []);

  useEffect(() => {
    const { ydoc, idb, provider } = collabResources;
    hydratedRef.current = false;
    userEditedRef.current = false;

    const handleStatus = (ev: { status: string }) => {
      setWsConnected(ev.status === 'connected');
      if (ev.status !== 'connected') {
        setWsSynced(false);
      }
    };

    const handleSync = (synced: boolean) => {
      setWsSynced(synced);
    };

    const updateCollaborators = () => {
      const list: CollaboratorPresence[] = [];
      provider.awareness.getStates().forEach((state: any, clientId: number) => {
        if (state?.user?.name) {
          list.push({
            clientId,
            name: state.user.name,
            color: state.user.color || '#9A6B2F',
          });
        }
      });
      setCollaborators(list);
    };

    provider.on('status', handleStatus);
    provider.on('sync', handleSync);
    provider.awareness.on('change', updateCollaborators);
    updateCollaborators();

    return () => {
      provider.off('status', handleStatus);
      provider.off('sync', handleSync);
      provider.awareness.off('change', updateCollaborators);
      provider.destroy();
      idb.destroy();
      ydoc.destroy();
    };
  }, [collabResources]);

  // Live room notifications WebSocket (/ws/events/:scriptId)
  useEffect(() => {
    if (
      !script ||
      isOfflineOnly ||
      !browserOnline ||
      window.location.protocol === 'file:'
    ) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams();
    const token = getAuthToken();
    if (token) qs.set('token', token);
    if (shareToken) qs.set('share', shareToken);
    qs.set('name', displayName);

    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/events/${scriptId}?${qs.toString()}`);

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        if (data.type === 'member:joined' && data.actorName !== displayName) {
          pushToast('Colaborador conectado', data.message, 'info');
        } else if (data.type === 'comment:created') {
          if (data.payload?.comment) {
            setComments((prev) => {
              if (prev.some((c) => c.id === data.payload.comment.id)) return prev;
              return [data.payload.comment, ...prev];
            });
          }
          if (data.actorName !== displayName) {
            pushToast('Novo comentário', data.message, 'info');
          }
        } else if (data.type === 'comment:resolved') {
          apiFetch<{ comments: ScriptComment[] }>(
            `/api/scripts/${scriptId}/comments${queryShareSuffix}`
          )
            .then((r) => setComments(r.comments || []))
            .catch(() => {});
        } else if (data.type === 'snapshot:created') {
          apiFetch<{ snapshots: ScriptSnapshot[] }>(
            `/api/scripts/${scriptId}/snapshots${queryShareSuffix}`
          )
            .then((r) => setSnapshots(r.snapshots || []))
            .catch(() => {});
          if (data.actorName !== displayName) {
            pushToast('Versão salva', data.message, 'success');
          }
        } else if (data.type === 'snapshot:restored') {
          pushToast('Versão restaurada', data.message, 'warning');
          loadScriptAndSideData();
        }
      } catch {
        // ignore malformed event
      }
    };

    return () => {
      ws.close();
    };
  }, [script?.id, scriptId, shareToken, displayName, queryShareSuffix, pushToast, loadScriptAndSideData]);

  // TipTap Editor configured with Yjs Collaboration + CollaborationCursor + Custom ScreenplayBlock
  const editor = useEditor(
    {
      editable: !isReadOnly,
      extensions: [
        StarterKit.configure({
          history: false,
          paragraph: false,
          heading: false,
          bulletList: false,
          orderedList: false,
          listItem: false,
          blockquote: false,
          codeBlock: false,
          horizontalRule: false,
        }),
        ScreenplayBlock,
        Placeholder.configure({
          placeholder: ({ node }) => {
            const bt = (node.attrs?.blockType as ScreenplayBlockType) || 'action';
            return BLOCK_TYPE_META[bt]?.placeholder || 'Escreva aqui...';
          },
        }),
        Collaboration.configure({
          document: collabResources.ydoc,
        }),
        CollaborationCursor.configure({
          provider: collabResources.provider,
          user: {
            name: displayName,
            color: displayColor,
          },
        }),
      ],
      editorProps: {
        handlePaste: (view, event) => {
          if (isReadOnly) return false;
          const html = event.clipboardData?.getData('text/html') || '';
          const plain = event.clipboardData?.getData('text/plain') || '';
          if (html.includes('data-script-type') || !plain.includes('\n')) {
            return false;
          }
          const lines = plain.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim());
          const looksLikeScreenplay = lines.some((l) =>
            /^(INT\.?|EXT\.?|INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|\.\s*[^.])/i.test(l.trim())
          );
          if (!looksLikeScreenplay) return false;

          event.preventDefault();
          const blocks = parseFountainToBlocks(plain);
          if (blocks.length === 0) return false;

          const currentDocEmpty = view.state.doc.textContent.trim().length === 0;
          const tiptapNodes = blocks.map((b) => ({
            type: 'screenplayBlock',
            attrs: { blockType: b.blockType },
            content: b.text ? [{ type: 'text', text: b.text }] : undefined,
          }));

          userEditedRef.current = true;
          const activeEditor = editorRef.current;
          if (!activeEditor) return false;
          if (currentDocEmpty) {
            activeEditor.commands.setContent({ type: 'doc', content: tiptapNodes });
          } else {
            activeEditor.commands.insertContent(tiptapNodes);
          }
          return true;
        },
      },
      onSelectionUpdate: ({ editor: ed }) => {
        const $from = ed.state.selection.$from;
        const current = ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action';
        setActiveBlockType(current);
        setActiveScene(getActiveSceneContext(ed));
        setCursorBlockInfo({
          blockType: current,
          text: $from.parent.textContent || '',
          from: $from.start(),
          to: $from.end(),
        });
      },
      onUpdate: ({ editor: ed, transaction }) => {
        const structure = analyzeScreenplayStructure(ed);
        setScenes(structure.scenes);
        setCharacters(structure.characters);
        setEstimatedPages(structure.estimatedPages);
        setWordCount(structure.wordCount);
        setActiveScene(getActiveSceneContext(ed));
        setDocRevision((r) => r + 1);
        const $from = ed.state.selection.$from;
        setCursorBlockInfo({
          blockType: ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action',
          text: $from.parent.textContent || '',
          from: $from.start(),
          to: $from.end(),
        });

        // Only treat non-remote post-hydration changes as user edits
        const isRemoteYjs = Boolean(transaction?.getMeta('y-sync$'));
        if (hydratedRef.current && !isRemoteYjs && transaction?.docChanged) {
          userEditedRef.current = true;
        }

        // 1. Fast local autosave to IndexedDB (450ms) so edits survive disconnects & reloads
        if (!isReadOnly && hydratedRef.current && userEditedRef.current && offlineFirstEnabledRef.current) {
          if (localSaveTimerRef.current) window.clearTimeout(localSaveTimerRef.current);
          localSaveTimerRef.current = window.setTimeout(() => {
            if (ed.isDestroyed) return;
            const blocks = extractBlocksFromEditor(ed);
            const fountain = serializeBlocksToFountain(blocks);
            const currentScript = scriptRef.current;
            if (!fountain.trim() && currentScript?.content_fountain?.trim() && !userEditedRef.current) {
              return;
            }
            void saveLocalScriptAutosave(scriptId, {
              content_fountain: fountain,
              scene_count: structure.scenes.length,
              page_count: structure.estimatedPages,
              pendingSync: !isOfflineOnly,
              fallbackDetail: currentScript || undefined,
            }).then((saved) => {
              if (saved) {
                setLastLocalSavedAt(saved.localSavedAt);
                setPendingLocalSync(!isOfflineOnly);
              }
            });
          }, 450);
        }

        // 2. Debounced Fountain mirror sync to PostgreSQL — never overwrite before hydration completes
        if (!isReadOnly && !isOfflineOnly && hydratedRef.current && userEditedRef.current) {
          if (saveMirrorTimerRef.current) window.clearTimeout(saveMirrorTimerRef.current);
          saveMirrorTimerRef.current = window.setTimeout(() => {
            if (ed.isDestroyed) return;
            const blocks = extractBlocksFromEditor(ed);
            const fountain = serializeBlocksToFountain(blocks);
            const currentScript = scriptRef.current;
            if (!fountain.trim() && currentScript?.content_fountain?.trim() && !userEditedRef.current) {
              return;
            }
            if (isOfflineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) {
              setPendingLocalSync(!isOfflineOnly);
              return;
            }
            apiFetch<{ updated_at?: string }>(`/api/scripts/${scriptId}${queryShareSuffix}`, {
              method: 'PATCH',
              body: {
                contentFountain: fountain,
                baseUpdatedAt: serverUpdatedAtRef.current || undefined,
              },
            })
              .then((res) => {
                if (res?.updated_at) {
                  serverUpdatedAtRef.current = res.updated_at;
                }
                if (offlineFirstEnabledRef.current) {
                  void saveLocalScriptAutosave(scriptId, {
                    content_fountain: fountain,
                    scene_count: structure.scenes.length,
                    page_count: structure.estimatedPages,
                    baseUpdatedAt: res?.updated_at || serverUpdatedAtRef.current || undefined,
                    pendingSync: false,
                    fallbackDetail: currentScript || undefined,
                  }).then((saved) => {
                    if (saved) setLastLocalSavedAt(saved.localSavedAt);
                    setPendingLocalSync(false);
                  });
                } else {
                  setPendingLocalSync(false);
                }
              })
              .catch((err: unknown) => {
                if (err instanceof ApiError && err.status === 409) {
                  const serverUpdatedAt =
                    typeof err.data?.serverScript?.updated_at === 'string'
                      ? err.data.serverScript.updated_at
                      : null;
                  if (serverUpdatedAt) {
                    serverUpdatedAtRef.current = serverUpdatedAt;
                  }
                  setPendingLocalSync(false);
                  collabResources.provider.connect();
                  pushToast(
                    'Edição online preservada',
                    'Detectamos alterações mais recentes no servidor. A sincronização em tempo real vai mesclar ambas as versões.',
                    'warning'
                  );
                  return;
                }
                // Offline edits remain safely saved in IndexedDB (y-indexeddb + offlineCache)
                setPendingLocalSync(true);
              });
          }, 1800);
        }
      },
    },
    [collabResources, isReadOnly]
  );

  editorRef.current = editor;

  // Clean up any pending autosave timers on unmount
  useEffect(() => {
    return () => {
      if (localSaveTimerRef.current) {
        window.clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
      }
      if (saveMirrorTimerRef.current) {
        window.clearTimeout(saveMirrorTimerRef.current);
        saveMirrorTimerRef.current = null;
      }
    };
  }, []);

  // Keep Sumário & metrics live whenever remote Yjs updates arrive
  useEffect(() => {
    if (!editor) return;
    const handleYjsUpdate = () => {
      window.requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const structure = analyzeScreenplayStructure(editor);
        setScenes(structure.scenes);
        setCharacters(structure.characters);
        setEstimatedPages(structure.estimatedPages);
        setWordCount(structure.wordCount);
        setActiveScene(getActiveSceneContext(editor));
        setDocRevision((r) => r + 1);
      });
    };
    collabResources.ydoc.on('update', handleYjsUpdate);
    return () => {
      collabResources.ydoc.off('update', handleYjsUpdate);
    };
  }, [editor, collabResources]);

  // Hydrate initial Fountain content into empty Yjs doc once IndexedDB & WS sync settle
  useEffect(() => {
    if (!editor || !script || hydratedRef.current) return;

    let cancelled = false;
    const tryHydrate = () => {
      if (cancelled || hydratedRef.current || editor.isDestroyed) return;
      const xmlFrag = collabResources.ydoc.getXmlFragment('default');
      const currentText = editor.getText().trim();

      if (xmlFrag.length === 0 || !currentText) {
        if (script.content_fountain?.trim() && !isReadOnly) {
          const blocks = parseFountainToBlocks(script.content_fountain);
          editor.commands.setContent(blocksToTipTapDoc(blocks));
        } else if (script.content_fountain?.trim() && isReadOnly && !currentText) {
          const blocks = parseFountainToBlocks(script.content_fountain);
          editor.setEditable(true);
          editor.commands.setContent(blocksToTipTapDoc(blocks));
          editor.setEditable(false);
        }
      }

      hydratedRef.current = true;
      const structure = analyzeScreenplayStructure(editor);
      setScenes(structure.scenes);
      setCharacters(structure.characters);
      setEstimatedPages(structure.estimatedPages);
      setWordCount(structure.wordCount);
      setActiveScene(getActiveSceneContext(editor));
      setDocRevision((r) => r + 1);
    };

    let timer: number | null = null;
    collabResources.idb.whenSynced.then(() => {
      if (cancelled) return;
      if (wsSynced || !browserOnline || isOfflineOnly) {
        tryHydrate();
      } else {
        // Wait briefly for initial server sync before hydrating fallback Fountain text
        timer = window.setTimeout(tryHydrate, 700);
      }
    });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [editor, script, collabResources, wsSynced, browserOnline, isReadOnly, isOfflineOnly]);

  // Keep editable flag synced if permission changes
  useEffect(() => {
    if (editor) {
      editor.setEditable(!isReadOnly);
    }
  }, [editor, isReadOnly]);

  // Google Docs standard keyboard shortcuts (Ctrl+F, Ctrl+H, Ctrl+P, Ctrl+K)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;

      const key = e.key.toLowerCase();
      if (key === 'f' || key === 'h') {
        e.preventDefault();
        setLeftTab('search');
      } else if (key === 'p') {
        e.preventDefault();
        handleExportPdf();
      } else if (key === 'k') {
        e.preventDefault();
        setShowShareModal(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Story Intelligence & Live Table of Contents derivation
  const storyReport = useMemo(() => {
    if (!editor) return buildStoryIntelligence([]);
    return buildStoryIntelligence(extractBlocksFromEditor(editor));
  }, [editor, docRevision]);

  const commentCountsByScene = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of comments) {
      if (!c.resolved) {
        map.set(c.scene_id, (map.get(c.scene_id) || 0) + 1);
      }
    }
    return map;
  }, [comments]);

  const filteredTocCards = useMemo(() => {
    return storyReport.sceneCards.filter((card) => {
      if (tocSettingFilter === 'INT.') return card.setting === 'INT.' || card.setting === 'INT./EXT.';
      if (tocSettingFilter === 'EXT.') return card.setting === 'EXT.' || card.setting === 'INT./EXT.';
      if (tocSettingFilter === 'DAY') {
        return (
          card.timeOfDay === 'DIA' ||
          card.timeOfDay === 'AMANHECER' ||
          card.timeOfDay === 'ENTARDECER'
        );
      }
      if (tocSettingFilter === 'NIGHT') {
        return card.timeOfDay === 'NOITE' || card.timeOfDay === 'MADRUGADA';
      }
      return true;
    });
  }, [storyReport.sceneCards, tocSettingFilter]);

  const tocGroups = useMemo(() => {
    const cards = filteredTocCards;
    if (tocGroupBy === 'sequence') {
      return [{ key: 'all', title: null as string | null, subtitle: null as string | null, cards }];
    }


    // Group by normalized location
    const locGroups = new Map<string, SceneBreakdownCard[]>();
    for (const c of cards) {
      const list = locGroups.get(c.location) || [];
      list.push(c);
      locGroups.set(c.location, list);
    }
    return Array.from(locGroups.entries()).map(([loc, list]) => ({
      key: `loc-${loc}`,
      title: loc,
      subtitle: `${list.length} ${list.length === 1 ? 'cena' : 'cenas'}`,
      cards: list,
    }));
  }, [filteredTocCards, tocGroupBy, storyReport.sceneCards.length]);

  const handleRefreshToc = () => {
    if (!editor) return;
    const structure = analyzeScreenplayStructure(editor);
    setScenes(structure.scenes);
    setCharacters(structure.characters);
    setEstimatedPages(structure.estimatedPages);
    setWordCount(structure.wordCount);
    setActiveScene(getActiveSceneContext(editor));
    setDocRevision((r) => r + 1);
    pushToast(
      'Sumário atualizado',
      `${structure.scenes.length} cenas e ${structure.characters.length} personagens indexados.`,
      'success'
    );
  };





  const jumpToPos = (pos: number) => {
    if (!editor) return;
    const focusAndScroll = () => {
      const safePos = Math.min(Math.max(1, pos + 1), editor.state.doc.content.size);
      editor.chain().focus().setTextSelection(safePos).scrollIntoView().run();
    };
    if (workspaceMode !== 'script') {
      setWorkspaceMode('script');
      window.requestAnimationFrame(() => window.requestAnimationFrame(focusAndScroll));
    } else {
      focusAndScroll();
    }
  };

  const handleTitleSave = async () => {
    if (!script || isReadOnly) return;
    const trimmed = titleInput.trim();
    if (!trimmed || trimmed === script.title) {
      setTitleInput(script.title);
      return;
    }

    setScript((prev) => (prev ? { ...prev, title: trimmed } : prev));
    if (offlineFirstEnabledRef.current || isOfflineOnly) {
      const saved = await saveLocalScriptAutosave(script.id, {
        title: trimmed,
        pendingSync: !isOfflineOnly,
        fallbackDetail: script,
      });
      if (saved) setLastLocalSavedAt(saved.localSavedAt);
    }

    if (isOfflineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      setPendingLocalSync(!isOfflineOnly);
      pushToast(
        localFolderActive ? 'Título salvo na pasta local' : 'Título salvo localmente',
        localFolderActive
          ? 'Arquivo atualizado automaticamente na pasta local.'
          : standaloneLocal
          ? 'Alteração gravada automaticamente no navegador.'
          : 'Será sincronizado automaticamente ao reconectar.',
        'info'
      );
      return;
    }

    try {
      await apiFetch(`/api/scripts/${script.id}${queryShareSuffix}`, {
        method: 'PATCH',
        body: { title: trimmed },
      });
      if (offlineFirstEnabledRef.current) {
        await saveLocalScriptAutosave(script.id, {
          title: trimmed,
          pendingSync: false,
          fallbackDetail: script,
        });
      }
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        setPendingLocalSync(true);
        pushToast('Título salvo localmente', 'Será sincronizado assim que a conexão voltar.', 'info');
      } else {
        pushToast('Erro ao renomear', err?.message, 'error');
      }
    }
  };

  const handleSaveProjectSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!script || isReadOnly) return;
    const trimmedTitle = titleInput.trim();
    const trimmedLogline = loglineInput.trim();
    if (!trimmedTitle) return;
    setSavingProjectSettings(true);

    setScript((prev) =>
      prev ? { ...prev, title: trimmedTitle, logline: trimmedLogline } : prev
    );
    if (offlineFirstEnabledRef.current || isOfflineOnly) {
      const saved = await saveLocalScriptAutosave(script.id, {
        title: trimmedTitle,
        logline: trimmedLogline,
        pendingSync: !isOfflineOnly,
        fallbackDetail: script,
      });
      if (saved) setLastLocalSavedAt(saved.localSavedAt);
    }

    try {
      if (isOfflineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        setPendingLocalSync(!isOfflineOnly);
        pushToast(
          localFolderActive ? 'Configurações salvas na pasta local' : 'Configurações salvas localmente',
          localFolderActive
            ? 'Dados gerais do projeto atualizados em disco.'
            : standaloneLocal
            ? 'Os dados do projeto foram salvos neste dispositivo.'
            : 'Os dados do projeto foram salvos localmente e serão sincronizados ao reconectar.',
          'success'
        );
        return;
      }

      await apiFetch(`/api/scripts/${script.id}${queryShareSuffix}`, {
        method: 'PATCH',
        body: { title: trimmedTitle, logline: trimmedLogline },
      });
      if (offlineFirstEnabledRef.current) {
        await saveLocalScriptAutosave(script.id, {
          title: trimmedTitle,
          logline: trimmedLogline,
          pendingSync: false,
          fallbackDetail: script,
        });
      }
      pushToast('Configurações salvas', 'Dados gerais do projeto atualizados.', 'success');
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        setPendingLocalSync(true);
        pushToast(
          'Configurações salvas localmente',
          'Alterações protegidas neste dispositivo e agendadas para sincronização.',
          'info'
        );
      } else {
        pushToast('Erro ao salvar configurações', err?.message, 'error');
      }
    } finally {
      setSavingProjectSettings(false);
    }
  };

  const handleClearOfflineCache = async () => {
    try {
      await Promise.all([
        collabResources.idb.clearData(),
        removeCachedScript(scriptId),
      ]);
      setLastLocalSavedAt(null);
      setPendingLocalSync(false);
      pushToast(
        'Cópia local limpa',
        'Os dados temporários deste roteiro neste dispositivo foram limpos.',
        'info'
      );
    } catch {
      pushToast('Aviso', 'Não foi possível limpar a cópia local agora.', 'warning');
    }
  };

  // Search results memoized
  const searchMatches = useMemo(() => {
    if (!editor || !searchTerm.trim()) return [];
    return searchScreenplayBlocks(editor, searchTerm);
  }, [editor, searchTerm, docRevision]);



  // Exporters
  const handleExportPdf = () => {
    if (!editor || !script) return;
    setShowExportMenu(false);
    const blocks = extractBlocksFromEditor(editor);
    exportScreenplayToPdf({
      title: script.title,
      authorName: script.author_name,
      logline: script.logline,
      blocks,
    });
    pushToast('PDF gerado', `${script.title}.pdf baixado com sucesso.`, 'success');
  };

  const handleExportDocx = async () => {
    if (!editor || !script) return;
    setShowExportMenu(false);
    try {
      const blocks = extractBlocksFromEditor(editor);
      await exportScreenplayToDocx({
        title: script.title,
        authorName: script.author_name,
        blocks,
      });
      pushToast('Word (.docx) gerado', `${script.title}.docx baixado com sucesso.`, 'success');
    } catch (err: any) {
      pushToast('Erro na exportação', err?.message, 'error');
    }
  };

  const handleExportFountain = () => {
    if (!editor || !script) return;
    setShowExportMenu(false);
    const fountain = serializeBlocksToFountain(extractBlocksFromEditor(editor));
    exportScreenplayToFountain(script.title, script.author_name, fountain);
    pushToast('Fountain exportado', `${script.title}.fountain baixado.`, 'success');
  };

  const handleExportFdx = () => {
    if (!editor || !script) return;
    setShowExportMenu(false);
    const blocks = extractBlocksFromEditor(editor);
    exportScreenplayToFdx(script.title, script.author_name, blocks);
    pushToast('Arquivo .FDX gerado', `${script.title}.fdx baixado com sucesso.`, 'success');
  };

  const importFileRef = useRef<HTMLInputElement>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      const formData = new FormData();
      formData.append('file', file);

      const parsed = await apiFetch<{ title: string; contentFountain: string }>('/api/scripts/import-file', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });

      const contentFountain = parsed.contentFountain;
      const blocks = parseFountainToBlocks(contentFountain);
      if (editor) {
        editor.commands.setContent(blocksToTipTapDoc(blocks));
      }

      setScript((prev) => (prev ? { ...prev, content_fountain: contentFountain, title: parsed.title || prev.title } : prev));
      setTitleInput(parsed.title || titleInput);
      if (scriptId) {
        await apiFetch(`/api/scripts/${scriptId}`, {
          method: 'PATCH',
          body: { contentFountain, title: parsed.title },
        });
      }
      pushToast('Roteiro importado', `Arquivo ${file.name} processado e carregado com sucesso.`, 'success');
    } catch (err: any) {
      console.error('Import error:', err);
      pushToast('Erro na importação', err?.message || 'Não foi possível ler o arquivo.', 'error');
    }
  };

  // Google Drive 1P OAuth Backup
  const handleGoogleSignIn = async () => {
    setDriveError(null);
    setDriveBusy(true);
    try {
      const res = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveEmail(res.user.email);
    } catch (err: any) {
      setDriveError(err?.message || 'Não foi possível conectar ao Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleConfirmDriveBackup = async () => {
    if (!editor || !script) return;
    setDriveConfirmOpen(false);
    setDriveBusy(true);
    setDriveError(null);
    try {
      const fountainContent = serializeBlocksToFountain(extractBlocksFromEditor(editor));
      const header = `Título: ${script.title}\nCrédito: escrito por\nAutor: ${script.author_name}\n\n`;
      const result = await backupScriptToGoogleDrive({
        title: script.title,
        fountainContent: header + fountainContent,
        existingFileId: script.drive_file_id,
      });

      // Record Drive file ID on server for seamless future updates
      if (user) {
        const syncRes = await apiFetch<{ drive_file_id: string; drive_synced_at: string }>(
          `/api/scripts/${script.id}/drive-synced`,
          {
            method: 'POST',
            body: { driveFileId: result.fileId },
          }
        );
        setScript((prev) =>
          prev
            ? {
                ...prev,
                drive_file_id: syncRes.drive_file_id,
                drive_synced_at: syncRes.drive_synced_at,
              }
            : prev
        );
      }

      pushToast('Backup no Google Drive concluído', `Arquivo "${result.name}" salvo com sucesso.`, 'success');
      setShowDriveModal(false);
    } catch (err: any) {
      if (!getGoogleDriveToken()) {
        setDriveConnected(false);
        setDriveEmail(null);
      }
      setDriveError(err?.message || 'Falha ao salvar no Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  };

  // Mentor IA Actions (reused by both "Analisar Cena Atual" and Scene Card Mentor action)
  const runSceneAnalysis = async (sceneHeading: string, sceneText: string) => {
    if (!script || mentorLoading) return;
    if (!user) {
      pushToast('Login necessário', 'Faça login para utilizar o Mentor IA.', 'warning');
      return;
    }
    if (!sceneText.trim()) {
      pushToast('Cena vazia', 'Escreva ou selecione uma cena com texto para análise.', 'warning');
      return;
    }

    setRightOpen(true);
    setRightTab('mentor');
    setMentorLoading(true);

    const userBubble: MentorMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      mode: 'analyze_scene',
      content: `Analisar cena: ${sceneHeading}`,
      timestamp: new Date().toISOString(),
    };
    setMentorMessages((prev) => [...prev, userBubble]);

    try {
      const res = await apiFetch<{ reply: string; principlesApplied: number }>('/api/mentor', {
        method: 'POST',
        body: {
          mode: 'analyze_scene',
          scriptId: script.id,
          scriptTitle: script.title,
          sceneHeading,
          sceneText,
        },
      });
      setMentorMessages((prev) => [
        ...prev,
        {
          id: `m-a-${Date.now()}`,
          role: 'assistant',
          mode: 'analyze_scene',
          content: res.reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err: any) {
      setMentorMessages((prev) => [
        ...prev,
        {
          id: `m-e-${Date.now()}`,
          role: 'assistant',
          content: `Não foi possível concluir a análise no momento. Tente novamente em instantes.`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setMentorLoading(false);
    }
  };

  const handleAnalyzeCurrentScene = async () => {
    if (!editor) return;
    const ctx = getActiveSceneContext(editor);
    await runSceneAnalysis(ctx.sceneHeading, ctx.sceneText);
  };

  const handleAnalyzeSceneCard = async (card: SceneBreakdownCard) => {
    await runSceneAnalysis(card.heading, card.sceneText);
  };

  const handleMentorChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = mentorInput.trim();
    if (!text || mentorLoading || !editor || !script) return;
    if (!user) {
      pushToast('Login necessário', 'Faça login para conversar com o Mentor IA.', 'warning');
      return;
    }

    const ctx = getActiveSceneContext(editor);
    const userBubble: MentorMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      mode: 'chat',
      content: text,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...mentorMessages, userBubble];
    setMentorMessages(nextHistory);
    setMentorInput('');
    setMentorLoading(true);

    try {
      const res = await apiFetch<{ reply: string }>('/api/mentor', {
        method: 'POST',
        body: {
          mode: 'chat',
          scriptId: script.id,
          scriptTitle: script.title,
          sceneHeading: ctx.sceneHeading,
          sceneText: ctx.sceneText,
          message: text,
          history: nextHistory
            .filter((m) => m.id !== 'mentor-intro')
            .slice(-8)
            .map((m) => ({ role: m.role, content: m.content })),
        },
      });
      setMentorMessages((prev) => [
        ...prev,
        {
          id: `m-a-${Date.now()}`,
          role: 'assistant',
          mode: 'chat',
          content: res.reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err: any) {
      const raw = typeof err?.message === 'string' ? err.message : '';
      const safeMessage =
        raw && !raw.includes('{') && !raw.toLowerCase().includes('api key')
          ? raw
          : 'Não foi possível consultar o Mentor IA no momento. Tente novamente em instantes.';
      setMentorMessages((prev) => [
        ...prev,
        {
          id: `m-e-${Date.now()}`,
          role: 'assistant',
          content: safeMessage,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setMentorLoading(false);
    }
  };

  // Comments Handlers (with offline & local folder persistence)
  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || !script) return;
    setPostingComment(true);

    const saveLocalComment = async () => {
      const localComment: ScriptComment = {
        id: `local-c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        script_id: script.id,
        scene_id: activeScene.sceneId,
        scene_heading: activeScene.sceneHeading,
        user_id: user?.id || 'local-offline-user',
        author_name: displayName,
        body: newCommentText.trim(),
        resolved: 0,
        created_at: new Date().toISOString(),
      };
      const nextComments = [localComment, ...comments];
      setComments(nextComments);
      setNewCommentText('');
      const saved = await saveLocalScriptAutosave(script.id, {
        comments: nextComments,
        pendingSync: !isOfflineOnly,
        fallbackDetail: script,
      });
      if (saved) setLastLocalSavedAt(saved.localSavedAt);
    };

    try {
      if (isOfflineOnly || !browserOnline) {
        await saveLocalComment();
        return;
      }
      const res = await apiFetch<{ comment: ScriptComment }>(
        `/api/scripts/${script.id}/comments${queryShareSuffix}`,
        {
          method: 'POST',
          body: {
            body: newCommentText.trim(),
            sceneId: activeScene.sceneId,
            sceneHeading: activeScene.sceneHeading,
            guestName: displayName,
          },
        }
      );
      setComments((prev) => {
        if (prev.some((c) => c.id === res.comment.id)) return prev;
        return [res.comment, ...prev];
      });
      setNewCommentText('');
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        await saveLocalComment();
      } else {
        pushToast('Erro ao comentar', err?.message, 'error');
      }
    } finally {
      setPostingComment(false);
    }
  };

  const handleToggleResolveComment = async (comment: ScriptComment) => {
    if (!script || isReadOnly) return;
    const nextResolved = comment.resolved ? 0 : 1;
    const nextComments = comments.map((c) =>
      c.id === comment.id ? { ...c, resolved: nextResolved } : c
    );
    try {
      if (isOfflineOnly || !browserOnline) {
        setComments(nextComments);
        await saveLocalScriptAutosave(script.id, {
          comments: nextComments,
          pendingSync: !isOfflineOnly,
          fallbackDetail: script,
        });
        return;
      }
      await apiFetch(`/api/scripts/${script.id}/comments/${comment.id}${queryShareSuffix}`, {
        method: 'PATCH',
        body: { resolved: Boolean(nextResolved) },
      });
      setComments(nextComments);
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        setComments(nextComments);
        await saveLocalScriptAutosave(script.id, {
          comments: nextComments,
          pendingSync: !isOfflineOnly,
          fallbackDetail: script,
        });
      } else {
        pushToast('Erro', err?.message, 'error');
      }
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!script || isReadOnly) return;
    const nextComments = comments.filter((c) => c.id !== commentId);
    try {
      if (isOfflineOnly || !browserOnline) {
        setComments(nextComments);
        await saveLocalScriptAutosave(script.id, {
          comments: nextComments,
          pendingSync: !isOfflineOnly,
          fallbackDetail: script,
        });
        return;
      }
      await apiFetch(`/api/scripts/${script.id}/comments/${commentId}${queryShareSuffix}`, {
        method: 'DELETE',
      });
      setComments(nextComments);
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        setComments(nextComments);
        await saveLocalScriptAutosave(script.id, {
          comments: nextComments,
          pendingSync: !isOfflineOnly,
          fallbackDetail: script,
        });
      } else {
        pushToast('Erro', err?.message, 'error');
      }
    }
  };

  // Snapshots Handlers (with offline & local folder persistence)
  const handleCreateSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || !script || isReadOnly) return;
    setSavingSnapshot(true);
    const contentFountain = serializeBlocksToFountain(extractBlocksFromEditor(editor));
    const label = snapshotLabel.trim() || `Revisão (${scenes.length} cenas)`;

    const saveLocalSnap = async () => {
      const localSnap: ScriptSnapshot = {
        id: `local-s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        script_id: script.id,
        label,
        author_name: displayName,
        content_fountain: contentFountain,
        created_at: new Date().toISOString(),
      };
      const nextSnaps = [localSnap, ...snapshots];
      setSnapshots(nextSnaps);
      setSnapshotLabel('');
      const saved = await saveLocalScriptAutosave(script.id, {
        snapshots: nextSnaps,
        pendingSync: !isOfflineOnly,
        fallbackDetail: script,
      });
      if (saved) setLastLocalSavedAt(saved.localSavedAt);
      pushToast('Versão salva localmente', `Snapshot "${label}" registrado.`, 'success');
    };

    try {
      if (isOfflineOnly || !browserOnline) {
        await saveLocalSnap();
        return;
      }
      const res = await apiFetch<{ snapshot: ScriptSnapshot }>(
        `/api/scripts/${script.id}/snapshots${queryShareSuffix}`,
        {
          method: 'POST',
          body: { label, contentFountain },
        }
      );
      setSnapshots((prev) => [res.snapshot, ...prev]);
      setSnapshotLabel('');
      pushToast('Versão salva', `Snapshot "${res.snapshot.label}" registrado.`, 'success');
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        await saveLocalSnap();
      } else {
        pushToast('Erro ao salvar versão', err?.message, 'error');
      }
    } finally {
      setSavingSnapshot(false);
    }
  };

  const handleRestoreSnapshot = async (snap: ScriptSnapshot) => {
    if (!editor || !script || isReadOnly) return;
    setRestoringId(snap.id);

    const applyLocalRestore = async (fountainText: string, label: string) => {
      const blocks = parseFountainToBlocks(fountainText);
      userEditedRef.current = true;
      editor.commands.setContent(blocksToTipTapDoc(blocks));
      setScript((prev) => (prev ? { ...prev, content_fountain: fountainText } : prev));
      setPreviewSnapshot(null);
      setDocRevision((r) => r + 1);
      await saveLocalScriptAutosave(script.id, {
        content_fountain: fountainText,
        pendingSync: !isOfflineOnly,
        fallbackDetail: script,
      });
      pushToast('Versão restaurada', `"${label}" aplicada ao roteiro.`, 'success');
    };

    try {
      if (isOfflineOnly || !browserOnline || snap.id.startsWith('local-')) {
        await applyLocalRestore(snap.content_fountain, snap.label);
        return;
      }
      const res = await apiFetch<{ contentFountain: string; label: string }>(
        `/api/scripts/${script.id}/snapshots/${snap.id}/restore${queryShareSuffix}`,
        { method: 'POST' }
      );
      await applyLocalRestore(res.contentFountain, res.label);
    } catch (err: any) {
      if (isNetworkOfflineError(err)) {
        await applyLocalRestore(snap.content_fountain, snap.label);
      } else {
        pushToast('Erro ao restaurar', err?.message, 'error');
      }
    } finally {
      setRestoringId(null);
    }
  };

  // Copy share link
  const buildShareLink = (mode: 'edit' | 'view') => {
    if (!script) return '';
    const token = mode === 'edit' ? script.share_edit_token : script.share_view_token;
    return `${window.location.origin}/?script=${encodeURIComponent(script.id)}&share=${encodeURIComponent(
      token || ''
    )}`;
  };

  const handleCopyShareLink = async (mode: 'edit' | 'view') => {
    const link = buildShareLink(mode);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedKey(mode);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      pushToast('Link pronto', link, 'info');
    }
  };

  // Offline / Local Folder / Online / Synced explicit state (never hue-only)
  const syncState = localFolderActive
    ? {
        label: 'Pasta Local · Salvo em disco',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: HardDrive,
      }
    : standaloneLocal
    ? {
        label: 'Modo Local · Salvo',
        toneClass: 'text-[#9A6B2F] dark:text-[#D4A862]',
        Icon: HardDrive,
      }
    : !browserOnline || loadedFromCache || isLocalOfflineScriptId(scriptId)
    ? {
        label: 'Offline · Salvo no dispositivo',
        toneClass: 'text-amber-700 dark:text-amber-400',
        Icon: WifiOff,
      }
    : syncingLocalCache || pendingLocalSync
    ? {
        label: 'Sincronizando...',
        toneClass: 'text-[#9A6B2F] dark:text-[#D4A862]',
        Icon: RefreshCw,
      }
    : wsConnected || browserOnline
    ? {
        label: 'Online · Sincronizado',
        toneClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: Wifi,
      }
    : {
        label: 'Sincronizando...',
        toneClass: 'text-[#9A6B2F] dark:text-[#D4A862]',
        Icon: RefreshCw,
      };

  const visibleComments =
    commentFilter === 'scene'
      ? comments.filter((c) => c.scene_id === activeScene.sceneId)
      : comments;

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#54514A] dark:text-[#B0ABA1]">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-[#9A6B2F] dark:text-[#D4A862]" />
          <span>Carregando estúdio colaborativo Via_texto...</span>
        </div>
      </div>
    );
  }

  if (loadError || !script) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F5F2EB] dark:bg-[#0B0B0D] p-6">
        <div className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-semibold text-[#141413] dark:text-[#F2EFE9]">
            Não foi possível abrir o roteiro
          </h1>
          <p className="text-sm text-[#54514A] dark:text-[#B0ABA1]">
            {loadError || 'Roteiro indisponível ou link expirado.'}
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer"
          >
            Voltar ao início
          </button>
        </div>
      </div>
    );
  }

  const commentsDockBody = (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-3.5 py-2.5 border-b border-[#ECE8DE] dark:border-[#202027] flex items-center justify-between text-xs">
        <span className="text-[#78746A] dark:text-[#847F75] tabular-nums">
          {visibleComments.length} comentários
        </span>
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20]">
          <button
            type="button"
            onClick={() => setCommentFilter('all')}
            className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
              commentFilter === 'all'
                ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white font-medium'
                : 'text-[#78746A] dark:text-[#847F75]'
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setCommentFilter('scene')}
            className={`px-2 py-0.5 text-[11px] rounded cursor-pointer ${
              commentFilter === 'scene'
                ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white font-medium'
                : 'text-[#78746A] dark:text-[#847F75]'
            }`}
          >
            Cena ativa
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 studio-scroll">
        {visibleComments.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#78746A] dark:text-[#847F75]">
            Nenhuma nota registrada {commentFilter === 'scene' ? 'nesta cena' : 'ainda'}.
          </p>
        ) : (
          visibleComments.map((c) => (
            <div
              key={c.id}
              className={`p-3 rounded-md border text-xs space-y-2 ${
                c.resolved
                  ? 'border-[#ECE8DE] dark:border-[#202027] opacity-60 bg-[#FAF8F4] dark:bg-[#101014]'
                  : 'border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#18181D]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold truncate">{c.author_name}</span>
                <span className="text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums shrink-0">
                  {new Date(c.created_at).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-[10px] font-mono text-[#9A6B2F] dark:text-[#D4A862] truncate">
                {c.scene_heading}
              </p>
              <p className="text-[#262522] dark:text-[#E6E2D8] leading-relaxed">{c.body}</p>
              {!isReadOnly && (
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleResolveComment(c)}
                    className="inline-flex items-center gap-1 text-[11px] text-[#54514A] dark:text-[#B0ABA1] hover:text-emerald-600 cursor-pointer"
                  >
                    {c.resolved ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                    <span>{c.resolved ? 'Resolvido' : 'Resolver'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteComment(c.id)}
                    className="p-1 text-[#78746A] hover:text-red-600 cursor-pointer"
                    aria-label="Excluir comentário"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleAddComment}
        className="p-3 border-t border-[#ECE8DE] dark:border-[#202027] space-y-2"
      >
        <p className="text-[11px] text-[#78746A] dark:text-[#847F75] truncate">
          Vincular a: <span className="font-medium text-[#141413] dark:text-[#F2EFE9]">{activeScene.sceneHeading}</span>
        </p>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newCommentText}
            onChange={(e) => setNewCommentText(e.target.value)}
            placeholder="Escrever nota de revisão..."
            className="flex-1 px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
          />
          <button
            type="submit"
            disabled={postingComment || !newCommentText.trim()}
            className="px-3 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer"
          >
            Enviar
          </button>
        </div>
      </form>
    </div>
  );

  const versionsDockBody = (
    <div className="flex-1 flex flex-col min-h-0">
      {!isReadOnly && (
        <form
          onSubmit={handleCreateSnapshot}
          className="p-3.5 border-b border-[#ECE8DE] dark:border-[#202027] space-y-2"
        >
          <input
            type="text"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            placeholder="Nome da versão (ex.: Tratamento 2 - Final)"
            className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
          />
          <button
            type="submit"
            disabled={savingSnapshot}
            className="w-full py-2 px-3 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-60 cursor-pointer"
          >
            {savingSnapshot ? 'Salvando...' : 'Salvar Versão (Snapshot)'}
          </button>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 studio-scroll">
        {snapshots.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#78746A] dark:text-[#847F75]">
            Nenhuma versão salva ainda. Salve um snapshot para registrar marcos do roteiro.
          </p>
        ) : (
          snapshots.map((snap) => (
            <div
              key={snap.id}
              className="p-3 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#18181D] space-y-1.5"
            >
              <p className="text-xs font-semibold">{snap.label}</p>
              <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                {snap.author_name} · {new Date(snap.created_at).toLocaleString('pt-BR')}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPreviewSnapshot(snap)}
                  className="text-[11px] font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                >
                  Visualizar
                </button>
                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={restoringId === snap.id}
                    onClick={() => handleRestoreSnapshot(snap)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{restoringId === snap.id ? 'Restaurando...' : 'Restaurar'}</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9]">
      {/* ====================================================================
          TOP STUDIO BAR (Architectural editorial single-row bar)
          ==================================================================== */}
      <header className="h-14 shrink-0 px-4 border-b border-[#DFD9CC] dark:border-[#24242B] bg-white dark:bg-[#131316] flex items-center justify-between gap-4">
        {/* Left: Back + Editable Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-md text-[#54514A] dark:text-[#B0ABA1] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] transition-colors cursor-pointer shrink-0"
            title="Voltar à sala de roteiros"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-[#DFD9CC] dark:bg-[#24242B] shrink-0" />

          <input
            type="text"
            value={titleInput}
            disabled={isReadOnly}
            onChange={(e) => setTitleInput(e.target.value)}
            onBlur={handleTitleSave}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
            className="font-display font-semibold text-base sm:text-lg bg-transparent border border-transparent hover:border-[#CDC6B6] dark:hover:border-[#32323C] focus:border-[#9A6B2F] dark:focus:border-[#D4A862] focus:bg-[#FAF8F4] dark:focus:bg-[#0D0D10] rounded-md px-2 py-0.5 min-w-[140px] max-w-[300px] truncate focus:outline-none"
            aria-label="Título do roteiro"
          />

          {isReadOnly && (
            <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
              <Eye className="w-3.5 h-3.5" />
              <span>Somente leitura</span>
            </span>
          )}
        </div>

        {/* Center: Live Sync Status + Connected Collaborators */}
        <div className="hidden lg:flex items-center gap-5 shrink-0">
          <div className={`inline-flex items-center gap-1.5 text-xs font-medium ${syncState.toneClass}`}>
            <syncState.Icon
              className={`w-3.5 h-3.5 ${syncState.Icon === RefreshCw ? 'animate-spin' : ''}`}
            />
            <span className="whitespace-nowrap">{syncState.label}</span>
          </div>

          {collaborators.length > 0 && (
            <div className="flex items-center gap-1.5" title="Colaboradores ativos nesta sala">
              <div className="flex -space-x-1.5">
                {collaborators.slice(0, 5).map((col) => (
                  <div
                    key={col.clientId}
                    title={col.name}
                    style={{ backgroundColor: col.color }}
                    className="w-7 h-7 rounded-full border-2 border-white dark:border-[#131316] flex items-center justify-center text-[11px] font-semibold text-white select-none"
                  >
                    {col.name.slice(0, 2).toUpperCase()}
                  </div>
                ))}
              </div>
              <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums pl-1">
                {collaborators.length} online
              </span>
            </div>
          )}
        </div>

        {/* Right: Import + Share + Export + Theme */}
        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={importFileRef}
            type="file"
            accept=".fountain,.fdx,.txt,.docx,.pdf,.wdz"
            className="hidden"
            onChange={handleImportFile}
          />
          <button
            type="button"
            onClick={() => importFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#17171C] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Importar</span>
          </button>

          <button
            type="button"
            onClick={() => setShowShareModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#17171C] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Compartilhar Roteiro</span>
          </button>

          {/* Export Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar</span>
            </button>

            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-60 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] shadow-xl py-1.5 z-40">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="w-full px-4 py-2.5 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                >
                  <span className="font-medium">PDF Padrão Indústria</span>
                  <span className="text-[#78746A] dark:text-[#847F75]">.pdf</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDocx}
                  className="w-full px-4 py-2.5 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                >
                  <span className="font-medium">Documento Editável</span>
                  <span className="text-[#78746A] dark:text-[#847F75]">.docx</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFountain}
                  className="w-full px-4 py-2.5 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                >
                  <span className="font-medium">Texto Aberto Fountain</span>
                  <span className="text-[#78746A] dark:text-[#847F75]">.fountain</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFdx}
                  className="w-full px-4 py-2.5 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                >
                  <span className="font-medium">Formato Padrão Cinema</span>
                  <span className="text-[#78746A] dark:text-[#847F75]">.fdx</span>
                </button>
                <div className="my-1 border-t border-[#ECE8DE] dark:border-[#24242B]" />
                <button
                  type="button"
                  onClick={() => {
                    setShowExportMenu(false);
                    setShowDriveModal(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center gap-2 text-[#9A6B2F] dark:text-[#D4A862] font-medium cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Backup no Google Drive</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#17171C] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer"
            title="Alternar tema Claro/Escuro"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* ====================================================================
          ADOBE-STYLE RESIZABLE DOCKED WORKSPACE
          ==================================================================== */}
      <div
        ref={workspaceContainerRef}
        className="flex-1 flex min-h-0 overflow-hidden bg-[#EAE5DA] dark:bg-[#08080A]"
      >
        {/* LEFT DOCKED PANEL: Table of Contents (Sumário), Characters, Instant Search */}
        {leftOpen && (maximizedPanel === null || maximizedPanel === 'left') && (
          <aside
            onMouseDown={() => setFocusedPanel('left')}
            style={
              maximizedPanel === 'left'
                ? { flex: '1 1 auto', width: '100%' }
                : { width: `${dockLayout.leftWidth}px` }
            }
            className="shrink-0 bg-white dark:bg-[#131316] flex flex-col min-h-0 relative"
          >
            {/* Active focus top hairline */}
            <div
              className={`h-[2px] w-full shrink-0 transition-colors ${
                focusedPanel === 'left' ? 'bg-[#9A6B2F] dark:bg-[#D4A862]' : 'bg-transparent'
              }`}
            />

            {/* Panel Tab Strip & Dock Controls */}
            <div className="px-2.5 py-2 border-b border-[#ECE8DE] dark:border-[#202027] space-y-2.5">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20]">
                  <button
                    type="button"
                    onClick={() => setLeftTab('scenes')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      leftTab === 'scenes'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Sumário</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('characters')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      leftTab === 'characters'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Elenco</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('search')}
                    className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                      leftTab === 'search'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75]'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Busca</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMaximizedPanel((cur) => (cur === 'left' ? null : 'left'))
                  }
                  title={maximizedPanel === 'left' ? 'Restaurar tamanho dos painéis' : 'Maximizar painel esquerdo'}
                  className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-white hover:bg-[#EFECE4] dark:hover:bg-[#1E1E25] transition-colors cursor-pointer shrink-0"
                >
                  {maximizedPanel === 'left' ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (maximizedPanel === 'left') setMaximizedPanel(null);
                    setLeftOpen(false);
                  }}
                  title="Fechar painel esquerdo"
                  className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-white hover:bg-[#EFECE4] dark:hover:bg-[#1E1E25] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Table of Contents (Sumário) toolbar: Grouping, Filters, Compact/Detailed, Refresh */}
              {leftTab === 'scenes' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5 text-[11px]">
                      {(
                        [
                          { id: 'sequence', label: 'Cenas' },
                          { id: 'locations', label: 'Locações' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setTocGroupBy(g.id)}
                          className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                            tocGroupBy === g.id
                              ? 'bg-[#9A6B2F]/12 dark:bg-[#D4A862]/15 text-[#9A6B2F] dark:text-[#D4A862]'
                              : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTocDetailed((v) => !v)}
                        title={tocDetailed ? 'Alternar para sumário compacto' : 'Mostrar sinopse e elenco no sumário'}
                        className={`p-1 rounded-md transition-colors cursor-pointer ${
                          tocDetailed
                            ? 'text-[#9A6B2F] dark:text-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/15'
                            : 'text-[#78746A] hover:bg-[#EFECE4] dark:hover:bg-[#1E1E25]'
                        }`}
                      >
                        <AlignLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleRefreshToc}
                        title="Atualizar sumário e índice estrutural"
                        className="p-1 rounded-md text-[#78746A] hover:text-[#9A6B2F] dark:hover:text-[#D4A862] hover:bg-[#EFECE4] dark:hover:bg-[#1E1E25] transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-1 text-[10px]">
                    {(
                      [
                        { id: 'ALL', label: 'Todas' },
                        { id: 'INT.', label: 'INT.' },
                        { id: 'EXT.', label: 'EXT.' },
                        { id: 'DAY', label: 'Dia' },
                        { id: 'NIGHT', label: 'Noite' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setTocSettingFilter(f.id)}
                        className={`py-1 px-1 rounded border font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                          tocSettingFilter === f.id
                            ? 'border-[#9A6B2F]/50 dark:border-[#D4A862]/50 bg-[#9A6B2F]/10 dark:bg-[#D4A862]/12 text-[#9A6B2F] dark:text-[#D4A862]'
                            : 'border-[#E6E1D5] dark:border-[#24242B] text-[#78746A] dark:text-[#847F75] hover:border-[#CDC6B6] dark:hover:border-[#363640]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 studio-scroll">
              {leftTab === 'scenes' && (
                <>
                  {storyReport.sceneCards.length === 0 ? (
                    <div className="p-3 space-y-3">
                      <p className="text-xs text-[#78746A] dark:text-[#847F75] leading-relaxed">
                        Digite um cabeçalho começando com <code className="font-mono">INT.</code> ou{' '}
                        <code className="font-mono">EXT.</code> para montar o sumário automaticamente.
                      </p>
                      {!isReadOnly && (
                        <div className="flex flex-col gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (!editor) return;
                              userEditedRef.current = true;
                              const isEmpty = !editor.getText().trim();
                              if (isEmpty) {
                                editor
                                  .chain()
                                  .focus()
                                  .setContent(
                                    blocksToTipTapDoc([
                                      { blockType: 'sceneHeading', text: 'INT. NOVA CENA - DIA' },
                                      { blockType: 'action', text: '' },
                                    ])
                                  )
                                  .run();
                              } else {
                                editor
                                  .chain()
                                  .focus('end')
                                  .insertContent({
                                    type: 'screenplayBlock',
                                    attrs: { blockType: 'sceneHeading' },
                                    content: [{ type: 'text', text: 'INT. NOVA CENA - DIA' }],
                                  })
                                  .run();
                              }
                            }}
                            className="w-full px-3 py-1.5 rounded-md border border-[#CDC6B6] dark:border-[#32323C] text-xs font-medium text-[#141413] dark:text-[#F2EFE9] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer text-center"
                          >
                            Inserir cabeçalho de cena
                          </button>
                          {snapshots.length > 0 && wordCount === 0 && (
                            <button
                              type="button"
                              onClick={() => handleRestoreSnapshot(snapshots[0])}
                              disabled={restoringId === snapshots[0].id}
                              className="w-full px-3 py-1.5 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] text-xs font-medium transition-colors cursor-pointer text-center disabled:opacity-60"
                            >
                              {restoringId === snapshots[0].id
                                ? 'Restaurando...'
                                : `Restaurar "${snapshots[0].label}"`}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : filteredTocCards.length === 0 ? (
                    <div className="p-3 text-center space-y-2">
                      <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                        Nenhuma cena neste filtro.
                      </p>
                      <button
                        type="button"
                        onClick={() => setTocSettingFilter('ALL')}
                        className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                      >
                        Mostrar todas as cenas
                      </button>
                    </div>
                  ) : (
                    tocGroups.map((group) => (
                      <div key={group.key} className="space-y-1">
                        {group.title && (
                          <div className="px-2 pt-2 pb-1 flex items-center justify-between gap-2 border-b border-[#ECE8DE] dark:border-[#202027]">
                            <span className="text-[11px] font-semibold text-[#54514A] dark:text-[#B0ABA1] truncate inline-flex items-center gap-1">
                              {tocGroupBy === 'locations' && <MapPin className="w-3 h-3 shrink-0" />}
                              <span className="truncate">{group.title}</span>
                            </span>
                            {group.subtitle && (
                              <span className="text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums shrink-0">
                                {group.subtitle}
                              </span>
                            )}
                          </div>
                        )}

                        {group.cards.map((card) => {
                          const isActive = card.id === activeScene.sceneId;
                          const openNotes = commentCountsByScene.get(card.id) || 0;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => jumpToPos(card.pos)}
                              className={`w-full text-left px-3 py-2.5 rounded-md transition-colors cursor-pointer border ${
                                isActive
                                  ? 'bg-[#9A6B2F]/10 dark:bg-[#D4A862]/12 border-[#9A6B2F]/40 dark:border-[#D4A862]/40 text-[#141413] dark:text-[#F2EFE9]'
                                  : 'border-transparent hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] text-[#2A2926] dark:text-[#DCD7CC]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums mb-0.5">
                                <span className={`font-mono font-semibold ${isActive ? 'text-[#9A6B2F] dark:text-[#D4A862]' : 'text-[#54514A] dark:text-[#B0ABA1]'}`}>
                                  #{card.sceneNumber} · {card.setting}
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                  <span>~{formatDurationSeconds(card.estimatedSeconds)}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>p.{card.page}</span>
                                </span>
                              </div>

                              <p className="text-xs font-medium leading-snug line-clamp-2">
                                {card.heading}
                              </p>

                              {tocDetailed && (
                                <div className="mt-1 space-y-1">
                                  <p className="text-[11px] text-[#78746A] dark:text-[#847F75] line-clamp-1">
                                    {card.synopsis}
                                  </p>
                                  {(card.characters.length > 0 || openNotes > 0) && (
                                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                                      <span className="truncate">
                                        {card.characters.length > 0
                                          ? card.characters.slice(0, 3).join(', ') +
                                            (card.characters.length > 3
                                              ? ` +${card.characters.length - 3}`
                                              : '')
                                          : ''}
                                      </span>
                                      {openNotes > 0 && (
                                        <span className="inline-flex items-center gap-0.5 text-[#9A6B2F] dark:text-[#D4A862] shrink-0">
                                          <MessageSquare className="w-2.5 h-2.5" />
                                          {openNotes}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </>
              )}

              {leftTab === 'characters' && (
                <>
                  {storyReport.characterReports.length === 0 ? (
                    <p className="p-3 text-xs text-[#78746A] dark:text-[#847F75]">
                      Nenhum personagem detectado ainda. Use o elemento Personagem (Ctrl+3).
                    </p>
                  ) : (
                    storyReport.characterReports.map((ch) => (
                      <button
                        key={ch.name}
                        type="button"
                        onClick={() => jumpToPos(ch.firstPos)}
                        className="w-full text-left px-3 py-2 rounded-md hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium truncate">{ch.name}</span>
                          <span className="text-[11px] font-mono text-[#9A6B2F] dark:text-[#D4A862] tabular-nums shrink-0">
                            {ch.sharePercent}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                          <span>
                            {ch.sceneCount} {ch.sceneCount === 1 ? 'cena' : 'cenas'} ·{' '}
                            {ch.dialogueBlocks} {ch.dialogueBlocks === 1 ? 'fala' : 'falas'}
                          </span>
                          <span>{ch.wordCount} pal.</span>
                        </div>
                      </button>
                    ))
                  )}
                </>
              )}

              {leftTab === 'search' && (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#78746A] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Buscar no roteiro..."
                      className="w-full pl-8 pr-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                    />
                  </div>
                  {searchTerm.trim() && searchMatches.length === 0 && (
                    <p className="px-2 text-xs text-[#78746A] dark:text-[#847F75]">Nenhuma ocorrência encontrada.</p>
                  )}
                  <div className="space-y-1.5">
                    {searchMatches.map((m, idx) => (
                      <button
                        key={`${m.pos}-${idx}`}
                        type="button"
                        onClick={() => jumpToPos(m.pos)}
                        className="w-full text-left p-2.5 rounded-md border border-[#ECE8DE] dark:border-[#24242B] hover:border-[#9A6B2F]/50 dark:hover:border-[#D4A862]/50 bg-[#FAF8F4] dark:bg-[#101014] transition-colors cursor-pointer space-y-1"
                      >
                        <p className="text-[10px] font-medium text-[#78746A] dark:text-[#847F75] truncate">
                          {m.sceneHeading} · {BLOCK_TYPE_META[m.blockType].shortLabel}
                        </p>
                        <p className="text-xs text-[#262522] dark:text-[#E6E2D8] line-clamp-2">
                          {m.snippet}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Quiet structural summary footer */}
            <div className="px-4 py-2.5 border-t border-[#ECE8DE] dark:border-[#202027] text-[11px] text-[#78746A] dark:text-[#847F75] flex items-center justify-between tabular-nums">
              <span>
                {storyReport.summary.totalScenes} cenas · {storyReport.summary.uniqueCharacters} pers.
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>
                  ~{formatDurationSeconds(storyReport.summary.totalSeconds)} · {estimatedPages}p
                </span>
              </span>
            </div>
          </aside>
        )}

        {/* VERTICAL SPLITTER: Left Dock <-> Center Stage */}
        {leftOpen && maximizedPanel === null && (
          <PanelSplitter
            orientation="vertical"
            ariaLabel="Redimensionar painel esquerdo"
            currentValue={dockLayout.leftWidth}
            minValue={210}
            maxValue={520}
            onResizeDelta={handleResizeLeft}
            onReset={() =>
              setDockLayout((prev) => ({
                ...prev,
                leftWidth: DEFAULT_DOCK_LAYOUT.leftWidth,
              }))
            }
          />
        )}

        {/* CENTER COLUMN: Main Stage + Optional Resizable Bottom Timeline Dock */}
        <section
          className={
            maximizedPanel === 'left' || maximizedPanel === 'right'
              ? 'hidden'
              : 'flex-1 flex flex-col min-w-0 min-h-0 bg-[#F5F2EB] dark:bg-[#0B0B0D]'
          }
        >
          {/* CENTER TOP STAGE (Editor / Cards / Intelligence / Settings) */}
          <div
            onMouseDown={() => setFocusedPanel('center')}
            className={
              maximizedPanel === 'bottom'
                ? 'hidden'
                : 'flex-1 flex flex-col min-w-0 min-h-0'
            }
          >
            {/* Active focus top hairline */}
            <div
              className={`h-[2px] w-full shrink-0 transition-colors ${
                focusedPanel === 'center' ? 'bg-[#9A6B2F] dark:bg-[#D4A862]' : 'bg-transparent'
              }`}
            />

            {/* Agile Studio Toolbar + Workspace Presets */}
            <div className="shrink-0 px-3 py-2 border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#FAF8F4] dark:bg-[#111115] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 overflow-x-auto studio-scroll">
              <button
                type="button"
                onClick={() => setLeftOpen((v) => !v)}
                className="p-1.5 rounded-md text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24] cursor-pointer"
                title={leftOpen ? 'Recolher sumário' : 'Abrir sumário'}
              >
                {leftOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>

              {/* Workspace View Switcher: Roteiro | Cartões | Inteligência | Configurações */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#EAE5DA] dark:bg-[#191920]">
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('script')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'script'
                      ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Roteiro</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'cards'
                      ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cartões</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('intelligence')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'intelligence'
                      ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Inteligência</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('settings')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'settings'
                      ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Configurações</span>
                </button>
              </div>

              {workspaceMode === 'script' && (
                <>
                  <div className="h-4 w-px bg-[#DFD9CC] dark:bg-[#26262D] shrink-0" />
                  <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#EAE5DA] dark:bg-[#191920]">
                    {ELEMENT_ORDER.map((type) => {
                      const meta = BLOCK_TYPE_META[type];
                      const active = activeBlockType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => editor?.chain().focus().setScreenplayBlockType(type).run()}
                          title={`${meta.label} (${meta.shortcut})`}
                          className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'bg-white dark:bg-[#262630] text-[#9A6B2F] dark:text-[#D4A862] shadow-xs'
                              : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                          }`}
                        >
                          {meta.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {workspaceMode === 'script' && !isReadOnly && (
                <>
                  <button
                    type="button"
                    onClick={() => editor?.chain().focus().undo().run()}
                    className="p-1.5 rounded-md text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24] cursor-pointer"
                    title="Desfazer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => editor?.chain().focus().redo().run()}
                    className="p-1.5 rounded-md text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24] cursor-pointer"
                    title="Refazer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}





              {darkMode && workspaceMode === 'script' && (
                <button
                  type="button"
                  onClick={() => setLightPaperInDark((v) => !v)}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#2E2E37] bg-[#16161B] hover:border-[#D4A862] text-[#D8D3C8] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {lightPaperInDark ? 'Folha Escura' : 'Folha Clara'}
                </button>
              )}

              {/* Workspace Presets Menu (Espaços de Trabalho) */}
              <div className="relative" ref={workspaceMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowWorkspaceMenu((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#16161B] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
                  title="Alternar espaços de trabalho e painéis dimensionáveis"
                >
                  <Columns3 className="w-3.5 h-3.5 text-[#9A6B2F] dark:text-[#D4A862]" />
                  <span className="hidden xl:inline">
                    {WORKSPACE_PRESETS[dockLayout.preset].label}
                  </span>
                  <span className="xl:hidden">Painéis</span>
                  <ChevronDown className="w-3 h-3 opacity-65" />
                </button>

                {showWorkspaceMenu && (
                  <div className="absolute right-0 mt-2 w-72 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] shadow-xl py-2 z-40">
                    <div className="px-3.5 pb-1.5 text-[11px] font-semibold text-[#78746A] dark:text-[#847F75]">
                      Espaços de Trabalho
                    </div>
                    {(Object.keys(WORKSPACE_PRESETS) as WorkspacePresetId[]).map((presetKey) => {
                      const item = WORKSPACE_PRESETS[presetKey];
                      const active = dockLayout.preset === presetKey;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          onClick={() => applyWorkspacePreset(presetKey)}
                          className={`w-full px-3.5 py-2 text-left transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            active
                              ? 'bg-[#9A6B2F]/10 dark:bg-[#D4A862]/15 text-[#9A6B2F] dark:text-[#D4A862]'
                              : 'hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20]'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium">{item.label}</p>
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] leading-snug">
                              {item.description}
                            </p>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                        </button>
                      );
                    })}

                    <div className="my-1.5 border-t border-[#ECE8DE] dark:border-[#202027]" />

                    <button
                      type="button"
                      onClick={() => {
                        setBottomOpen((v) => !v);
                        setShowWorkspaceMenu(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        {bottomOpen ? (
                          <PanelBottomClose className="w-3.5 h-3.5 text-[#78746A]" />
                        ) : (
                          <PanelBottomOpen className="w-3.5 h-3.5 text-[#78746A]" />
                        )}
                        <span>Linha do Tempo inferior</span>
                      </span>
                      <span className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                        {bottomOpen ? 'Visível' : 'Oculta'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRightOpen(true);
                        setRightSplit((v) => !v);
                        setShowWorkspaceMenu(false);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center justify-between cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Rows2 className="w-3.5 h-3.5 text-[#78746A]" />
                        <span>Dividir painel direito</span>
                      </span>
                      <span className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                        {rightSplit ? 'Empilhado' : 'Único'}
                      </span>
                    </button>

                    <div className="my-1.5 border-t border-[#ECE8DE] dark:border-[#202027]" />

                    <button
                      type="button"
                      onClick={resetAllPanelSizes}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:bg-[#FAF8F4] dark:hover:bg-[#1A1A20] flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Redefinir dimensões dos painéis</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setBottomOpen((v) => !v)}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  bottomOpen
                    ? 'text-[#9A6B2F] dark:text-[#D4A862] bg-[#9A6B2F]/12 dark:bg-[#D4A862]/15'
                    : 'text-[#78746A] dark:text-[#847F75] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24]'
                }`}
                title={bottomOpen ? 'Ocultar Linha do Tempo inferior' : 'Abrir Linha do Tempo inferior'}
              >
                {bottomOpen ? (
                  <PanelBottomClose className="w-4 h-4" />
                ) : (
                  <PanelBottomOpen className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  setMaximizedPanel((cur) => (cur === 'center' ? null : 'center'))
                }
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  maximizedPanel === 'center'
                    ? 'text-[#9A6B2F] dark:text-[#D4A862] bg-[#9A6B2F]/12 dark:bg-[#D4A862]/15'
                    : 'text-[#78746A] dark:text-[#847F75] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24]'
                }`}
                title={
                  maximizedPanel === 'center'
                    ? 'Restaurar painéis laterais'
                    : 'Maximizar área central'
                }
              >
                {maximizedPanel === 'center' ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setRightOpen((v) => !v)}
                className="p-1.5 rounded-md text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#EAE5DA] dark:hover:bg-[#1D1D24] cursor-pointer"
                title={rightOpen ? 'Recolher painel direito' : 'Abrir Mentor e Comentários'}
              >
                {rightOpen ? (
                  <PanelRightClose className="w-4 h-4" />
                ) : (
                  <PanelRightOpen className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* Paginated Screenplay Paper Viewport (kept mounted so Yjs CRDT & cursors stay continuously active) */}
          <div
            className={
              workspaceMode === 'script'
                ? 'flex-1 overflow-y-auto px-6 sm:px-16 py-8 studio-scroll bg-white dark:bg-[#131316] text-[#141413] dark:text-[#EFECE4]'
                : 'hidden'
            }
          >
            <div className="w-full max-w-5xl mx-auto flex flex-col items-center">
              <div
                className="screenplay-sheet"
                style={{ fontSize: fontScale }}
              >
                {/* Top-right page indicator */}
                <div className="absolute top-6 right-10 text-xs font-mono opacity-45 select-none tabular-nums">
                  {estimatedPages} {estimatedPages === 1 ? 'página' : 'páginas'} · {wordCount} palavras
                </div>

                {/* Smart Autocomplete Suggestions (Characters & Locations) */}
                {!isReadOnly &&
                  (cursorBlockInfo.blockType === 'character' ||
                    cursorBlockInfo.blockType === 'sceneHeading') &&
                  (() => {
                    const rawText = cursorBlockInfo.text;
                    const trimmedUpper = rawText.trim().toUpperCase();
                    let suggestions: Array<{ label: string; value: string; kind: string }> = [];

                    if (cursorBlockInfo.blockType === 'character') {
                      if (trimmedUpper.length >= 1) {
                        const seen = new Set<string>();
                        suggestions = characters
                          .map((c) => c.name.trim().toUpperCase())
                          .filter((name) => {
                            if (!name || name === trimmedUpper || seen.has(name)) return false;
                            seen.add(name);
                            return name.startsWith(trimmedUpper) || name.includes(trimmedUpper);
                          })
                          .slice(0, 5)
                          .map((name) => ({ label: name, value: name, kind: 'Personagem' }));
                      }
                    } else if (cursorBlockInfo.blockType === 'sceneHeading') {
                      const prefixMatch = rawText.match(
                        /^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?)\s*/i
                      );
                      const prefix = prefixMatch ? `${prefixMatch[1].toUpperCase()} ` : 'INT. ';
                      const queryPart = prefixMatch
                        ? rawText.slice(prefixMatch[0].length).trim().toUpperCase()
                        : trimmedUpper;

                      const uniqueLocations = new Map<string, string>();
                      for (const sc of scenes) {
                        const cleaned = sc.heading
                          .replace(/^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?)\s*/i, '')
                          .replace(/\s*-\s*(DIA|NOITE|TARDE|MANHÃ|MANHA|ENTARDECER|AMANHECER|CONT[IÍ]NUO|MAIS TARDE|MOMENTOS DEPOIS).*$/i, '')
                          .trim()
                          .toUpperCase();
                        if (cleaned && !uniqueLocations.has(cleaned)) {
                          uniqueLocations.set(cleaned, cleaned);
                        }
                      }

                      suggestions = Array.from(uniqueLocations.values())
                        .filter((loc) => {
                          if (!queryPart) return true;
                          return (
                            loc !== queryPart &&
                            (loc.startsWith(queryPart) || loc.includes(queryPart))
                          );
                        })
                        .slice(0, 5)
                        .map((loc) => ({
                          label: `${prefix}${loc}`,
                          value: `${prefix}${loc} - `,
                          kind: 'Locação',
                        }));
                    }

                    if (suggestions.length === 0) return null;

                    return (
                      <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-md border border-[#DFD9CC] dark:border-[#2C2C35] bg-[#FAF8F4] dark:bg-[#19191F] px-3 py-2 text-[11px] font-sans">
                        <span className="text-[#78746A] dark:text-[#847F75] font-medium mr-1">
                          Sugestões ({suggestions[0].kind}):
                        </span>
                        {suggestions.map((item) => (
                          <button
                            key={item.label}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              const activeEd = editorRef.current;
                              if (!activeEd || activeEd.isDestroyed) return;
                              const { from, to } = cursorBlockInfo;
                              activeEd
                                .chain()
                                .focus()
                                .insertContentAt({ from, to }, item.value)
                                .run();
                            }}
                            className="px-2 py-0.5 rounded border border-[#CDC6B6] dark:border-[#343440] bg-white dark:bg-[#111115] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] text-[#141413] dark:text-[#EFECE4] font-mono text-[11px] transition-colors cursor-pointer"
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    );
                  })()}

                <div className="screenplay-editor-content">
                  <EditorContent editor={editor} />
                </div>
              </div>
              <div className="h-16 shrink-0" />
            </div>
          </div>

          {/* Scene Breakdown Cards View (Escaleta) */}
          {workspaceMode === 'cards' && (
            <SceneCardsView
              report={storyReport}
              activeSceneId={activeScene.sceneId}
              onJumpToScene={jumpToPos}
              onAnalyzeSceneCard={handleAnalyzeSceneCard}
            />
          )}

          {/* Story Intelligence & Timeline Analytics View */}
          {workspaceMode === 'intelligence' && (
            <StoryIntelligenceView report={storyReport} onJumpToPos={jumpToPos} />
          )}

          {/* Project General Settings View (Setagem Geral do Projeto) */}
          {workspaceMode === 'settings' && (
            <div className="flex-1 overflow-y-auto studio-scroll px-6 py-8">
              <div className="max-w-3xl mx-auto space-y-6">
                <div className="space-y-1 pb-4 border-b border-[#DFD9CC] dark:border-[#24242B]">
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
                    Configurações Gerais do Projeto
                  </h2>
                  <p className="text-sm text-[#54514A] dark:text-[#B0ABA1]">
                    Defina tipografia de página, formato Fountain, colaboração em tempo real e modo
                    offline-first do projeto.
                  </p>
                </div>

                {/* 01. Project Identity */}
                <form
                  onSubmit={handleSaveProjectSettings}
                  className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold">
                      Identificação do Projeto
                    </h3>
                    <span className="text-xs text-[#78746A] dark:text-[#847F75]">
                      Autor: {script.author_name}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                      Título do roteiro
                    </label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      value={titleInput}
                      onChange={(e) => setTitleInput(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] disabled:opacity-60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                      Logline / Sinopse
                    </label>
                    <textarea
                      rows={3}
                      disabled={isReadOnly}
                      value={loglineInput}
                      onChange={(e) => setLoglineInput(e.target.value)}
                      placeholder="Resumo objetivo da premissa do roteiro..."
                      className="w-full px-3.5 py-2 text-sm rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] resize-none disabled:opacity-60"
                    />
                  </div>

                  {!isReadOnly && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingProjectSettings}
                        className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {savingProjectSettings ? 'Salvando...' : 'Salvar identificação'}
                      </button>
                    </div>
                  )}
                </form>

                {/* 02. Typography & Page Layout (Courier Prime 12pt) */}
                <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <Type className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                    <h3 className="font-display text-xl font-semibold">
                      Tipografia e Folha (Courier Prime 12pt)
                    </h3>
                  </div>
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    A folha segue o padrão cinematográfico US Letter (1 página ≈ 1 minuto de tela)
                    com margens oficiais de roteiro.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setFontScale('12pt')}
                      className={`p-3.5 rounded-md border text-left transition-colors cursor-pointer ${
                        fontScale === '12pt'
                          ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/12'
                          : 'border-[#DFD9CC] dark:border-[#26262D] hover:border-[#9A6B2F]/50 dark:hover:border-[#D4A862]/50'
                      }`}
                    >
                      <p className="text-xs font-semibold">Courier Prime 12pt (Padrão Indústria)</p>
                      <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-0.5">
                        Proporção oficial de leitura e paginação cinematográfica.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFontScale('11pt')}
                      className={`p-3.5 rounded-md border text-left transition-colors cursor-pointer ${
                        fontScale === '11pt'
                          ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/12'
                          : 'border-[#DFD9CC] dark:border-[#26262D] hover:border-[#9A6B2F]/50 dark:hover:border-[#D4A862]/50'
                      }`}
                    >
                      <p className="text-xs font-semibold">Courier Prime 11pt (Compacto)</p>
                      <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-0.5">
                        Visualização mais densa para telas menores durante revisão.
                      </p>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-4 pt-2 border-t border-[#ECE8DE] dark:border-[#202027]">
                    {darkMode && (
                      <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lightPaperInDark}
                          onChange={(e) => setLightPaperInDark(e.target.checked)}
                          className="rounded border-[#CDC6B6] accent-[#9A6B2F] dark:accent-[#D4A862]"
                        />
                        <span>Manter folha clara no modo escuro</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* 03. Fountain Syntax & Yjs CRDT Real-Time Collaboration */}
                <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                      <h3 className="font-display text-xl font-semibold">
                        Colaboração em Tempo Real
                      </h3>
                    </div>
                    <span className={`text-xs font-medium ${syncState.toneClass}`}>
                      {syncState.label}
                    </span>
                  </div>

                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Edição simultânea sem conflitos entre roteiristas com cursores ao vivo e
                    compatibilidade com arquivos .FDX (Final Draft) e .Fountain.
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowShareModal(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Gerenciar links colaborativos</span>
                    </button>
                  </div>
                </div>

                {/* 04. Offline-First & Google Drive Backup */}
                <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                      <h3 className="font-display text-xl font-semibold">
                        Modo Offline &amp; Google Drive
                      </h3>
                    </div>
                    <span className={`text-xs font-medium ${syncState.toneClass}`}>
                      {pendingLocalSync ? 'Alterações pendentes' : 'Sincronizado'}
                    </span>
                  </div>

                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Seu roteiro é salvo automaticamente neste dispositivo, permitindo continuar
                    escrevendo mesmo sem internet com sincronização automática ao reconectar.
                  </p>

                  <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                    Último salvamento local:{' '}
                    {lastLocalSavedAt
                      ? new Date(lastLocalSavedAt).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })
                      : 'Aguardando edição'}
                    {' '}· Conexão: {browserOnline ? 'Online' : 'Offline'}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={offlineFirstEnabled}
                        onChange={(e) => handleToggleOfflineFirst(e.target.checked)}
                        className="rounded border-[#CDC6B6] accent-[#9A6B2F] dark:accent-[#D4A862]"
                      />
                      <span>Salvamento automático offline ativo para este projeto</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void flushLocalCacheToServer({ manual: true })}
                        disabled={syncingLocalCache || !browserOnline}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingLocalCache ? 'animate-spin' : ''}`}
                        />
                        <span>{syncingLocalCache ? 'Sincronizando...' : 'Sincronizar agora'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClearOfflineCache}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer"
                      >
                        Limpar cópia local
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDriveModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors cursor-pointer"
                      >
                        <Cloud className="w-3.5 h-3.5" />
                        <span>Backup Google Drive</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
          </div>

          {/* HORIZONTAL SPLITTER: Center Stage <-> Bottom Timeline Dock */}
          {bottomOpen && maximizedPanel === null && (
            <PanelSplitter
              orientation="horizontal"
              ariaLabel="Redimensionar Linha do Tempo inferior"
              currentValue={dockLayout.bottomHeight}
              minValue={112}
              maxValue={380}
              onResizeDelta={handleResizeBottom}
              onReset={() =>
                setDockLayout((prev) => ({
                  ...prev,
                  bottomHeight: DEFAULT_DOCK_LAYOUT.bottomHeight,
                }))
              }
            />
          )}

          {/* BOTTOM DOCKED PANEL: Proportional Scene Timeline */}
          {bottomOpen && (maximizedPanel === null || maximizedPanel === 'bottom') && (
            <div
              onMouseDown={() => setFocusedPanel('bottom')}
              style={
                maximizedPanel === 'bottom'
                  ? { flex: '1 1 auto' }
                  : { height: `${dockLayout.bottomHeight}px` }
              }
              className="shrink-0 bg-white dark:bg-[#131316] flex flex-col min-h-0"
            >
              <div
                className={`h-[2px] w-full shrink-0 transition-colors ${
                  focusedPanel === 'bottom' ? 'bg-[#9A6B2F] dark:bg-[#D4A862]' : 'bg-transparent'
                }`}
              />
              <div className="px-3 py-1.5 border-b border-[#ECE8DE] dark:border-[#202027] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-semibold tracking-tight whitespace-nowrap">
                    Linha do Tempo de Cenas
                  </span>
                  <span className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums whitespace-nowrap">
                    {storyReport.summary.totalScenes} cenas · ~
                    {formatDurationSeconds(storyReport.summary.totalSeconds)} · {estimatedPages}p
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setMaximizedPanel((cur) => (cur === 'bottom' ? null : 'bottom'))
                    }
                    title={
                      maximizedPanel === 'bottom'
                        ? 'Restaurar tamanho dos painéis'
                        : 'Maximizar Linha do Tempo'
                    }
                    className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer"
                  >
                    {maximizedPanel === 'bottom' ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (maximizedPanel === 'bottom') setMaximizedPanel(null);
                      setBottomOpen(false);
                    }}
                    title="Fechar Linha do Tempo"
                    className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-x-auto overflow-y-auto p-3 studio-scroll">
                {storyReport.sceneCards.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-[#78746A] dark:text-[#847F75]">
                    Adicione cabeçalhos de cena (INT. / EXT.) para visualizar a trilha proporcional de cenas.
                  </div>
                ) : (
                  <div className="flex items-stretch gap-2 min-w-max h-full">
                    {storyReport.sceneCards.map((card) => {
                      const isActive = card.id === activeScene.sceneId;
                      const widthPx = Math.max(132, Math.min(280, Math.round(card.estimatedSeconds * 1.45)));
                      const isNight =
                        card.timeOfDay === 'NOITE' || card.timeOfDay === 'MADRUGADA';
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => jumpToPos(card.pos)}
                          style={{ width: `${widthPx}px` }}
                          className={`shrink-0 text-left rounded-md border p-2.5 flex flex-col justify-between transition-colors cursor-pointer ${
                            isActive
                              ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-[#9A6B2F]/10 dark:bg-[#D4A862]/14 text-[#141413] dark:text-[#F2EFE9]'
                              : 'border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#0F0F13] hover:border-[#9A6B2F]/50 dark:hover:border-[#D4A862]/50'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
                              <span>
                                #{card.sceneNumber} · {card.setting}
                              </span>
                              <span>{isNight ? 'NOITE' : 'DIA'}</span>
                            </div>
                            <p className="text-xs font-medium leading-snug line-clamp-2">
                              {card.heading}
                            </p>
                          </div>
                          <div className="pt-2 flex items-center justify-between text-[10px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                            <span>~{formatDurationSeconds(card.estimatedSeconds)}</span>
                            <span>p.{card.page}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* VERTICAL SPLITTER: Center Stage <-> Right Dock */}
        {rightOpen && maximizedPanel === null && (
          <PanelSplitter
            orientation="vertical"
            ariaLabel="Redimensionar painel direito"
            currentValue={dockLayout.rightWidth}
            minValue={260}
            maxValue={620}
            onResizeDelta={handleResizeRight}
            onReset={() =>
              setDockLayout((prev) => ({
                ...prev,
                rightWidth: DEFAULT_DOCK_LAYOUT.rightWidth,
              }))
            }
          />
        )}

        {/* RIGHT DOCKED PANEL: Mentor IA, Comments, Versions (supports vertical split) */}
        {rightOpen && (maximizedPanel === null || maximizedPanel === 'right') && (
          <aside
            ref={rightColumnRef}
            style={
              maximizedPanel === 'right'
                ? { flex: '1 1 auto', width: '100%' }
                : { width: `${dockLayout.rightWidth}px` }
            }
            className="shrink-0 bg-white dark:bg-[#131316] flex flex-col min-h-0"
          >
            {/* TOP RIGHT DOCK (or full Right Dock when rightSplit is false) */}
            <div
              onMouseDown={() => setFocusedPanel('right-top')}
              style={
                rightSplit
                  ? { height: `${Math.round(dockLayout.rightTopRatio * 100)}%` }
                  : { flex: '1 1 auto' }
              }
              className="flex flex-col min-h-0"
            >
              <div
                className={`h-[2px] w-full shrink-0 transition-colors ${
                  focusedPanel === 'right-top'
                    ? 'bg-[#9A6B2F] dark:bg-[#D4A862]'
                    : 'bg-transparent'
                }`}
              />

              <div className="px-2.5 py-2 border-b border-[#ECE8DE] dark:border-[#202027] flex items-center gap-1.5">
                {rightSplit ? (
                  <div className="flex-1 flex items-center gap-1.5 px-1.5 py-1 text-xs font-semibold">
                    <Sparkles className="w-3.5 h-3.5 text-[#9A6B2F] dark:text-[#D4A862]" />
                    <span>Mentor IA</span>
                  </div>
                ) : (
                  <div className="flex-1 grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20]">
                    <button
                      type="button"
                      onClick={() => setRightTab('mentor')}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        rightTab === 'mentor'
                          ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                          : 'text-[#78746A] dark:text-[#847F75]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Mentor IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('comments')}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        rightTab === 'comments'
                          ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                          : 'text-[#78746A] dark:text-[#847F75]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Notas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightTab('versions')}
                      className={`inline-flex items-center justify-center gap-1 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        rightTab === 'versions'
                          ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                          : 'text-[#78746A] dark:text-[#847F75]'
                      }`}
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Versões</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setRightSplit((v) => !v)}
                  title={
                    rightSplit
                      ? 'Unificar abas do painel direito'
                      : 'Dividir painel direito (Mentor IA em cima · Notas/Versões embaixo)'
                  }
                  className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
                    rightSplit
                      ? 'text-[#9A6B2F] dark:text-[#D4A862] bg-[#9A6B2F]/12 dark:bg-[#D4A862]/15'
                      : 'text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24]'
                  }`}
                >
                  <Rows2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMaximizedPanel((cur) => (cur === 'right' ? null : 'right'))
                  }
                  title={
                    maximizedPanel === 'right'
                      ? 'Restaurar tamanho dos painéis'
                      : 'Maximizar painel direito'
                  }
                  className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] transition-colors cursor-pointer shrink-0"
                >
                  {maximizedPanel === 'right' ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (maximizedPanel === 'right') setMaximizedPanel(null);
                    setRightOpen(false);
                  }}
                  title="Fechar painel direito"
                  className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

            {/* TAB 1: MENTOR IA (Text Chat + Scene Analysis) */}
            {(rightSplit || rightTab === 'mentor') && (
              <div className="flex-1 flex flex-col min-h-0">
                    <div className="p-3.5 border-b border-[#ECE8DE] dark:border-[#202027] space-y-2">
                      <button
                        type="button"
                        disabled={mentorLoading}
                        onClick={handleAnalyzeCurrentScene}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {mentorLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>Analisar Cena Atual</span>
                      </button>
                      <p className="text-[11px] text-[#78746A] dark:text-[#847F75] truncate">
                        Cena ativa: <span className="font-medium text-[#141413] dark:text-[#F2EFE9]">{activeScene.sceneHeading}</span>
                      </p>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 studio-scroll">
                      {mentorMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            msg.role === 'user' ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                              msg.role === 'user'
                                ? 'bg-[#141413] dark:bg-[#F2EFE9] text-[#F5F2EB] dark:text-[#111110]'
                                : 'bg-[#FAF8F4] dark:bg-[#19191F] text-[#141413] dark:text-[#EDE9E0] border border-[#ECE8DE] dark:border-[#24242B]'
                            }`}
                          >
                            {msg.content}
                          </div>
                        </div>
                      ))}
                      {mentorLoading && (
                        <div className="flex items-center gap-2 text-xs text-[#78746A] dark:text-[#847F75]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Mentor avaliando conflito, ritmo e subtexto...</span>
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleMentorChatSubmit}
                      className="p-3 border-t border-[#ECE8DE] dark:border-[#202027] flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={mentorInput}
                        onChange={(e) => setMentorInput(e.target.value)}
                        placeholder="Pergunte ao Mentor de Roteiro..."
                        className="flex-1 px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                      />
                      <button
                        type="submit"
                        disabled={mentorLoading || !mentorInput.trim()}
                        className="p-2 rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer"
                        aria-label="Enviar mensagem ao Mentor"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
              </div>
            )}

            {/* TAB 2 & 3 WHEN RIGHT DOCK IS UNIFIED */}
            {!rightSplit && rightTab === 'comments' && commentsDockBody}
            {!rightSplit && rightTab === 'versions' && versionsDockBody}
            </div>

            {/* HORIZONTAL SPLITTER + BOTTOM RIGHT DOCK (Notas & Versões stacked below Mentor IA) */}
            {rightSplit && (
              <>
                <PanelSplitter
                  orientation="horizontal"
                  ariaLabel="Redimensionar divisão vertical do painel direito"
                  currentValue={Math.round(dockLayout.rightTopRatio * 100)}
                  minValue={25}
                  maxValue={75}
                  onResizeDelta={handleResizeRightSplit}
                  onReset={() =>
                    setDockLayout((prev) => ({
                      ...prev,
                      rightTopRatio: DEFAULT_DOCK_LAYOUT.rightTopRatio,
                    }))
                  }
                />
                <div
                  onMouseDown={() => setFocusedPanel('right-bottom')}
                  className="flex-1 flex flex-col min-h-0 bg-white dark:bg-[#131316]"
                >
                  <div
                    className={`h-[2px] w-full shrink-0 transition-colors ${
                      focusedPanel === 'right-bottom'
                        ? 'bg-[#9A6B2F] dark:bg-[#D4A862]'
                        : 'bg-transparent'
                    }`}
                  />
                  <div className="px-2.5 py-1.5 border-b border-[#ECE8DE] dark:border-[#202027] flex items-center gap-1.5 shrink-0">
                    <div className="flex-1 grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20]">
                      <button
                        type="button"
                        onClick={() => setRightBottomTab('comments')}
                        className={`inline-flex items-center justify-center gap-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          rightBottomTab === 'comments'
                            ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                            : 'text-[#78746A] dark:text-[#847F75]'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Notas</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRightBottomTab('versions')}
                        className={`inline-flex items-center justify-center gap-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                          rightBottomTab === 'versions'
                            ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                            : 'text-[#78746A] dark:text-[#847F75]'
                        }`}
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>Versões</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRightSplit(false)}
                      title="Unificar painel direito"
                      className="p-1 rounded-md text-[#78746A] hover:text-[#141413] dark:hover:text-[#F2EFE9] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {rightBottomTab === 'comments' ? commentsDockBody : versionsDockBody}
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {/* ====================================================================
          SHARE MODAL (Edit & View-Only Links)
          ==================================================================== */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">Compartilhar Roteiro</h2>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1.5 rounded-md text-[#78746A] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {script.share_edit_token && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">
                    Link de Edição Colaborativa (tempo real)
                  </label>
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                    Quem abrir este link pode editar simultaneamente, comentar e salvar versões.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={buildShareLink('edit')}
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10]"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink('edit')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'edit' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === 'edit' ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold">
                  Link de Visualização (somente leitura)
                </label>
                <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                  Ideal para produtores, diretores ou leitores revisarem sem alterar o texto.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={buildShareLink('view')}
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink('view')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'view' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'view' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* ====================================================================
          SNAPSHOT PREVIEW MODAL
          ==================================================================== */}
      {previewSnapshot && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-semibold">{previewSnapshot.label}</h2>
                <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                  Salvo por {previewSnapshot.author_name} em{' '}
                  {new Date(previewSnapshot.created_at).toLocaleString('pt-BR')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSnapshot(null)}
                className="p-1.5 rounded-md text-[#78746A] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre
              style={{ fontFamily: 'var(--font-script)' }}
              className="max-h-96 overflow-y-auto p-4 text-xs leading-relaxed whitespace-pre-wrap rounded-md border border-[#CDC6B6] dark:border-[#32323C] bg-[#FAF8F4] dark:bg-[#0D0D10] studio-scroll"
            >
              {previewSnapshot.content_fountain}
            </pre>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewSnapshot(null)}
                className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
              >
                Fechar
              </button>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => handleRestoreSnapshot(previewSnapshot)}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer"
                >
                  Restaurar esta versão
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          GOOGLE DRIVE PERSONAL BACKUP MODAL (1P OAuth + Mandatory Confirmation)
          ==================================================================== */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 shadow-xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                <h2 className="font-display text-xl font-semibold">Backup no Google Drive</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowDriveModal(false);
                  setDriveConfirmOpen(false);
                }}
                className="p-1.5 rounded-md text-[#78746A] hover:bg-[#F5F2EB] dark:hover:bg-[#1D1D24] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {driveError && (
              <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                {driveError}
              </div>
            )}

            {!driveConnected ? (
              <div className="space-y-4">
                <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                  Conecte sua conta Google para salvar uma cópia atualizada de{' '}
                  <strong>{script.title}</strong> diretamente no seu Google Drive pessoal.
                </p>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={handleGoogleSignIn}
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
              </div>
            ) : driveConfirmOpen ? (
              /* Explicit user confirmation before creating/updating file in Google Drive */
              <div className="space-y-4">
                <div className="p-4 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1.5">
                  <p className="font-semibold">Confirmar gravação no Google Drive</p>
                  <p>
                    {script.drive_file_id
                      ? `Deseja atualizar o arquivo "${script.title} - Via_texto.fountain" existente no seu Google Drive (${driveEmail}) com o conteúdo atual do roteiro?`
                      : `Deseja criar o arquivo "${script.title} - Via_texto.fountain" na sua conta do Google Drive (${driveEmail})?`}
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDriveConfirmOpen(false)}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={handleConfirmDriveBackup}
                    className="px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-60 cursor-pointer"
                  >
                    {driveBusy ? 'Salvando...' : 'Confirmar e Salvar'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#0F0F13] text-xs space-y-1">
                  <p className="text-[#78746A] dark:text-[#847F75]">Conta Google conectada</p>
                  <p className="font-medium">{driveEmail || 'Conta autorizada'}</p>
                  {script.drive_synced_at && (
                    <p className="text-[#78746A] dark:text-[#847F75] pt-1 tabular-nums">
                      Último backup: {new Date(script.drive_synced_at).toLocaleString('pt-BR')}
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await disconnectGoogleDrive();
                      setDriveConnected(false);
                      setDriveEmail(null);
                    }}
                    className="text-xs text-[#78746A] hover:text-red-600 cursor-pointer"
                  >
                    Desconectar conta
                  </button>
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={() => setDriveConfirmOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {script.drive_file_id ? 'Atualizar Backup no Drive' : 'Salvar Backup no Drive'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          LIVE TOAST NOTIFICATIONS (Joins, Comments, Snapshots, Exports)
          ==================================================================== */}
      {toasts.length > 0 && (
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-xs w-full pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="pointer-events-auto rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] px-4 py-3 shadow-lg text-xs space-y-0.5"
            >
              <p className="font-semibold">{t.title}</p>
              {t.description && (
                <p className="text-[#54514A] dark:text-[#B0ABA1] leading-snug">{t.description}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
