import React, { Suspense, lazy, useState, useEffect } from 'react';
import { AuthView } from './components/AuthView';
import { apiFetch, clearAuthToken, setAuthToken } from './lib/api';
import {
  LOCAL_OFFLINE_USER,
  cacheUserProfile,
  clearCachedUserProfile,
  detectLocalFolderServer,
  ensureOfflineSampleScript,
  getCachedUserProfile,
  isNetworkOfflineError,
  isStandaloneLocalMode,
  setStandaloneLocalMode,
  syncPendingScriptsToServer,
} from './lib/offlineCache';
import type { AuthUser, PlatformSettingsState, PublicPlatformStatus } from './types';

const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const EditorWorkspace = lazy(() =>
  import('./components/EditorWorkspace').then((m) => ({ default: m.EditorWorkspace }))
);
const KnowledgeHubView = lazy(() =>
  import('./components/KnowledgeHubView').then((m) => ({ default: m.KnowledgeHubView }))
);
const AdminView = lazy(() =>
  import('./components/AdminView').then((m) => ({ default: m.AdminView }))
);
const PricingView = lazy(() =>
  import('./components/PricingView').then((m) => ({ default: m.PricingView }))
);
const PresentationDeckView = lazy(() =>
  import('./components/PresentationDeckView').then((m) => ({ default: m.PresentationDeckView }))
);
const LegalView = lazy(() =>
  import('./components/LegalView').then((m) => ({ default: m.LegalView }))
);

type AppView =
  | 'dashboard'
  | 'editor'
  | 'knowledge'
  | 'admin'
  | 'pricing'
  | 'presentation'
  | 'terms'
  | 'privacy';

const THEME_STORAGE_KEY = 'via_texto_theme_v2';
const SESSION_HINT_KEY = 'via_texto_has_session_v1';

function hasStoredSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function setStoredSessionHint(active: boolean): void {
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function safeReplaceUrl(url: string): void {
  try {
    if (window.location.protocol === 'file:') return;
    window.history.replaceState({}, '', url);
  } catch {
    // Ignore SecurityError on file:// or sandboxed origins
  }
}

function readInitialDarkMode(): boolean {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // ignore storage errors
  }
  return false;
}

function readUrlState(): {
  scriptId: string | null;
  shareToken: string | null;
  isAdminPath: boolean;
  isPricingPath: boolean;
  isPresentationPath: boolean;
  isTermsPath: boolean;
  isPrivacyPath: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  const scriptId = params.get('script');
  const shareToken = params.get('share');
  const pathname = window.location.pathname;
  const isAdminPath = pathname === '/admin';
  const isPricingPath = pathname === '/planos' || pathname === '/pricing';
  const isPresentationPath = pathname === '/apresentacao' || pathname === '/presentation';
  const isTermsPath = pathname === '/termos' || pathname === '/terms';
  const isPrivacyPath = pathname === '/privacidade' || pathname === '/privacy';
  return {
    scriptId,
    shareToken,
    isAdminPath,
    isPricingPath,
    isPresentationPath,
    isTermsPath,
    isPrivacyPath,
  };
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(readInitialDarkMode);
  const [authReady, setAuthReady] = useState<boolean>(
    () => !isStandaloneLocalMode() && !hasStoredSessionHint()
  );
  const [localOfflineMode, setLocalOfflineMode] = useState<boolean>(() => isStandaloneLocalMode());
  const [isLocalPendriveServer, setIsLocalPendriveServer] = useState<boolean>(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [view, setView] = useState<AppView>(() => {
    const { isAdminPath, isPricingPath, isPresentationPath, isTermsPath, isPrivacyPath } =
      readUrlState();
    if (isAdminPath) return 'admin';
    if (isPricingPath) return 'pricing';
    if (isPresentationPath) return 'presentation';
    if (isTermsPath) return 'terms';
    if (isPrivacyPath) return 'privacy';
    return 'dashboard';
  });
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [activeShareToken, setActiveShareToken] = useState<string | null>(null);
  const [platformStatus, setPlatformStatus] = useState<PublicPlatformStatus | null>(null);
  const [dismissedBannerText, setDismissedBannerText] = useState<string | null>(null);
  const [authPolicyNotice, setAuthPolicyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (localOfflineMode || isStandaloneLocalMode()) return;
    let active = true;
    apiFetch<PublicPlatformStatus>('/api/platform/status')
      .then((res) => {
        if (active) setPlatformStatus(res);
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, [localOfflineMode]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    const titles: Record<AppView, string> = {
      dashboard: 'Via_texto — Estúdio Colaborativo de Roteiros',
      editor: 'Editor — Via_texto',
      knowledge: 'Pesquisa — Via_texto',
      admin: 'Painel Admin — Via_texto',
      pricing: 'Planos e Assinaturas — Via_texto',
      presentation: 'Apresentação — Via_texto',
      terms: 'Termos de Uso — Via_texto',
      privacy: 'Política de Privacidade (LGPD) — Via_texto',
    };
    document.title = titles[view];
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical && window.location.protocol !== 'file:') {
      canonical.href = `${window.location.origin}${window.location.pathname}`;
    }
  }, [view]);

  // Handle direct shared screenplay links (?script=...&share=...), /admin, /planos, /apresentacao, /termos, /privacidade
  useEffect(() => {
    const {
      scriptId,
      shareToken,
      isAdminPath,
      isPricingPath,
      isPresentationPath,
      isTermsPath,
      isPrivacyPath,
    } = readUrlState();
    if (scriptId && shareToken) {
      setActiveScriptId(scriptId);
      setActiveShareToken(shareToken);
      setView('editor');
    } else if (isAdminPath) {
      setView('admin');
    } else if (isPricingPath) {
      setView('pricing');
    } else if (isPresentationPath) {
      setView('presentation');
    } else if (isTermsPath) {
      setView('terms');
    } else if (isPrivacyPath) {
      setView('privacy');
    }
  }, []);

  // Detect standalone local folder launcher or offline mode; otherwise synchronize Firebase Auth
  useEffect(() => {
    let active = true;
    let unsubscribeFirebase: (() => void) | null = null;

    const bootstrapSession = async () => {
      const localServer = await detectLocalFolderServer();
      if (!active) return;

      if (localServer.active || isStandaloneLocalMode() || localOfflineMode) {
        setLocalOfflineMode(true);
        setIsLocalPendriveServer(localServer.active);
        await ensureOfflineSampleScript(LOCAL_OFFLINE_USER);
        if (!active) return;

        const { scriptId, shareToken, isPresentationPath } = readUrlState();
        if (scriptId) {
          setActiveScriptId(scriptId);
          setActiveShareToken(shareToken);
          setView('editor');
        } else if (isPresentationPath && localServer.active) {
          setView('presentation');
        } else {
          setView('dashboard');
        }
        setUser(LOCAL_OFFLINE_USER);
        setAuthReady(true);
        return;
      }

      const [{ onIdTokenChanged }, { auth }] = await Promise.all([
        import('firebase/auth'),
        import('./lib/firebase'),
      ]);
      if (!active) return;

      unsubscribeFirebase = onIdTokenChanged(auth, async (fbUser) => {
        if (!active || isStandaloneLocalMode()) return;

        if (!fbUser) {
          clearAuthToken();
          setStoredSessionHint(false);
          setUser(null);
          setAuthReady(true);
          return;
        }

        try {
          const idToken = await fbUser.getIdToken();
          setAuthToken(idToken);

          const res = await apiFetch<{ user: AuthUser; sampleScriptId?: string }>('/api/auth/me');
          if (!active) return;

          setStoredSessionHint(true);
          void cacheUserProfile(res.user);

          setUser((prev) => {
            const isFreshLogin = !prev;
            if (isFreshLogin) {
              const {
                scriptId,
                shareToken,
                isAdminPath,
                isPricingPath,
                isPresentationPath,
                isTermsPath,
                isPrivacyPath,
              } = readUrlState();
              if (scriptId && shareToken) {
                setActiveScriptId(scriptId);
                setActiveShareToken(shareToken);
                setView('editor');
              } else if (scriptId) {
                setActiveScriptId(scriptId);
                setActiveShareToken(null);
                setView('editor');
              } else if (isPricingPath) {
                setView('pricing');
              } else if (isPresentationPath && res.user.role === 'admin') {
                setView('presentation');
              } else if (isTermsPath) {
                setView('terms');
              } else if (isPrivacyPath) {
                setView('privacy');
              } else if (isAdminPath && res.user.role === 'admin') {
                setView('admin');
              } else if (res.sampleScriptId) {
                setActiveScriptId(res.sampleScriptId);
                setActiveShareToken(null);
                setView('editor');
                safeReplaceUrl(`/?script=${encodeURIComponent(res.sampleScriptId)}`);
              }
            }
            return res.user;
          });

          // Flush any locally cached offline edits once authenticated online
          void syncPendingScriptsToServer({
            onScriptPromoted: (oldLocalId, newServerId) => {
              setActiveScriptId((curr) => {
                if (curr === oldLocalId) {
                  safeReplaceUrl(`/?script=${encodeURIComponent(newServerId)}`);
                  return newServerId;
                }
                return curr;
              });
            },
          });
        } catch (err) {
          // Offline resilience: keep authenticated session alive from IndexedDB cache when offline
          if (isNetworkOfflineError(err)) {
            const cached = await getCachedUserProfile();
            if (!active) return;
            const fallbackUser: AuthUser = cached || {
              id: fbUser.uid,
              name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Roteirista',
              email: fbUser.email || '',
              role: 'writer',
              avatarColor: '#9A6B2F',
              mfaEnabled: false,
              mfaVerified: false,
            };
            setUser((prev) => {
              if (!prev) {
                const { scriptId, shareToken } = readUrlState();
                if (scriptId) {
                  setActiveScriptId(scriptId);
                  setActiveShareToken(shareToken);
                  setView('editor');
                }
              }
              return fallbackUser;
            });
          } else {
            const errMsg = err instanceof Error ? err.message : '';
            if (
              errMsg.includes('Acesso suspenso') ||
              errMsg.includes('Novos cadastros estão temporariamente pausados')
            ) {
              setAuthPolicyNotice(errMsg);
            }
            console.error('[Via_texto] Falha ao sincronizar sessão Firebase:', err);
            clearAuthToken();
            setUser(null);
          }
        } finally {
          if (active) setAuthReady(true);
        }
      });
    };

    void bootstrapSession();

    return () => {
      active = false;
      unsubscribeFirebase?.();
    };
  }, [localOfflineMode]);

  // Automatically refresh token & flush IndexedDB offline cache when connection is restored
  useEffect(() => {
    const handleReconnect = async () => {
      if (localOfflineMode || isStandaloneLocalMode()) return;
      const { auth } = await import('./lib/firebase');
      const fbUser = auth.currentUser;
      if (!fbUser) return;
      try {
        const freshToken = await fbUser.getIdToken(true);
        setAuthToken(freshToken);
        const meRes = await apiFetch<{ user: AuthUser }>('/api/auth/me');
        setUser(meRes.user);
        void cacheUserProfile(meRes.user);
        await syncPendingScriptsToServer({
          onScriptPromoted: (oldLocalId, newServerId) => {
            setActiveScriptId((curr) => {
              if (curr === oldLocalId) {
                safeReplaceUrl(`/?script=${encodeURIComponent(newServerId)}`);
                return newServerId;
              }
              return curr;
            });
          },
        });
      } catch {
        // Will retry on next reconnect or explicit sync action
      }
    };

    window.addEventListener('online', handleReconnect);
    return () => window.removeEventListener('online', handleReconnect);
  }, [localOfflineMode]);

  const handleToggleTheme = () => setDarkMode((prev) => !prev);

  const handleEnterOfflineMode = async () => {
    setStandaloneLocalMode(true);
    setLocalOfflineMode(true);
    await ensureOfflineSampleScript(LOCAL_OFFLINE_USER);
    setUser(LOCAL_OFFLINE_USER);
    setActiveScriptId(null);
    setActiveShareToken(null);
    setView('dashboard');
    setAuthReady(true);
    safeReplaceUrl('/');
  };

  const handleAuthenticated = (authedUser: AuthUser, sampleScriptId?: string) => {
    setStandaloneLocalMode(false);
    setLocalOfflineMode(false);
    setStoredSessionHint(true);
    setUser(authedUser);
    const { scriptId, shareToken, isAdminPath } = readUrlState();
    if (scriptId && shareToken) {
      setActiveScriptId(scriptId);
      setActiveShareToken(shareToken);
      setView('editor');
    } else if (isAdminPath && authedUser.role === 'admin') {
      setView('admin');
    } else if (sampleScriptId) {
      setActiveScriptId(sampleScriptId);
      setActiveShareToken(null);
      setView('editor');
      safeReplaceUrl(`/?script=${encodeURIComponent(sampleScriptId)}`);
    } else {
      setView('dashboard');
    }
  };

  const handleOpenScript = (scriptId: string) => {
    setActiveScriptId(scriptId);
    setActiveShareToken(null);
    setView('editor');
    safeReplaceUrl(`/?script=${encodeURIComponent(scriptId)}`);
  };

  const canAccessPresentation = user?.role === 'admin' || isLocalPendriveServer;

  const handleNavigate = (
    nextView: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation' | 'terms' | 'privacy'
  ) => {
    if (nextView === 'presentation' && !canAccessPresentation) {
      setView('dashboard');
      setActiveScriptId(null);
      setActiveShareToken(null);
      safeReplaceUrl('/');
      return;
    }
    setView(nextView);
    setActiveScriptId(null);
    setActiveShareToken(null);
    if (nextView === 'admin') {
      safeReplaceUrl('/admin');
    } else if (nextView === 'pricing') {
      safeReplaceUrl('/planos');
    } else if (nextView === 'presentation') {
      safeReplaceUrl('/apresentacao');
    } else if (nextView === 'terms') {
      safeReplaceUrl('/termos');
    } else if (nextView === 'privacy') {
      safeReplaceUrl('/privacidade');
    } else {
      safeReplaceUrl('/');
    }
  };

  const handleLogout = async () => {
    if (localOfflineMode || isStandaloneLocalMode()) {
      setStandaloneLocalMode(false);
      setLocalOfflineMode(false);
      setUser(null);
      setActiveScriptId(null);
      setActiveShareToken(null);
      setView('dashboard');
      safeReplaceUrl('/');
      return;
    }

    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    try {
      const [{ signOut }, { auth }] = await Promise.all([
        import('firebase/auth'),
        import('./lib/firebase'),
      ]);
      await signOut(auth);
    } catch {
      // ignore
    }
    clearAuthToken();
    setStoredSessionHint(false);
    void clearCachedUserProfile();
    setUser(null);
    setActiveScriptId(null);
    setActiveShareToken(null);
    setView('dashboard');
    safeReplaceUrl('/');
  };

  const routeFallback = (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#54514A] dark:text-[#B0ABA1] text-sm">
      Carregando estúdio Via_texto...
    </div>
  );

  // Allow direct access to shared links even before login
  if (view === 'editor' && activeScriptId && (user || activeShareToken)) {
    return (
      <Suspense fallback={routeFallback}>
        <EditorWorkspace
          scriptId={activeScriptId}
          shareToken={activeShareToken}
          user={user}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onScriptIdPromoted={(newId) => {
            setActiveScriptId(newId);
            safeReplaceUrl(`/?script=${encodeURIComponent(newId)}`);
          }}
          onBack={() => {
            if (user) {
              handleNavigate('dashboard');
            } else {
              setActiveScriptId(null);
              setActiveShareToken(null);
              safeReplaceUrl('/');
            }
          }}
        />
      </Suspense>
    );
  }

  if (view === 'pricing') {
    return (
      <Suspense fallback={routeFallback}>
        <PricingView
          user={user}
          standaloneLocal={localOfflineMode}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onNavigate={handleNavigate}
          onRequestAuth={() => {
            setView('dashboard');
            safeReplaceUrl('/');
          }}
        />
      </Suspense>
    );
  }

  if (view === 'presentation' && canAccessPresentation) {
    return (
      <Suspense fallback={routeFallback}>
        <PresentationDeckView
          user={user}
          standaloneLocal={localOfflineMode}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onNavigate={handleNavigate}
          onRequestAuth={() => {
            setView('dashboard');
            safeReplaceUrl('/');
          }}
        />
      </Suspense>
    );
  }

  if (view === 'terms' || view === 'privacy') {
    return (
      <Suspense fallback={routeFallback}>
        <LegalView
          docType={view}
          user={user}
          standaloneLocal={localOfflineMode}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onSwitchDoc={(next) => handleNavigate(next)}
          onNavigate={handleNavigate}
          onRequestAuth={() => {
            setView('dashboard');
            safeReplaceUrl('/');
          }}
          onTermsAccepted={(acceptedAt) =>
            setUser((prev) => (prev ? { ...prev, termsAcceptedAt: acceptedAt } : prev))
          }
        />
      </Suspense>
    );
  }

  if (!authReady) {
    return routeFallback;
  }

  const showAnnouncement =
    !localOfflineMode &&
    Boolean(platformStatus?.announcementBanner?.trim()) &&
    dismissedBannerText !== platformStatus?.announcementBanner?.trim();

  const renderGlobalBanner = () => {
    const items: React.ReactNode[] = [];
    if (platformStatus?.maintenanceMode && user?.role === 'admin') {
      items.push(
        <div
          key="maint-admin"
          className="px-4 py-2 text-xs text-center bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900/60 flex items-center justify-center gap-3 flex-wrap"
        >
          <span>
            Modo de Manutenção ATIVO para roteiristas. Você está navegando com acesso privilegiado
            de {user.isOwner ? 'Proprietário' : 'Administrador'}.
          </span>
          {view !== 'admin' && (
            <button
              type="button"
              onClick={() => handleNavigate('admin')}
              className="underline font-semibold cursor-pointer"
            >
              Abrir Painel Admin
            </button>
          )}
        </div>
      );
    }
    if (showAnnouncement && platformStatus) {
      const toneClasses =
        platformStatus.announcementTone === 'warning'
          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-900/60'
          : platformStatus.announcementTone === 'success'
            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-900/60'
            : 'bg-[#EFECE4] dark:bg-[#17171D] text-[#141413] dark:text-[#F2EFE9] border-[#DFD9CC] dark:border-[#26262D]';
      items.push(
        <div
          key="global-announcement"
          className={`px-4 py-2 text-xs border-b flex items-center justify-center gap-3 ${toneClasses}`}
        >
          <span className="text-center">{platformStatus.announcementBanner}</span>
          <button
            type="button"
            onClick={() => setDismissedBannerText(platformStatus.announcementBanner.trim())}
            className="opacity-70 hover:opacity-100 font-semibold cursor-pointer"
            aria-label="Dispensar aviso"
          >
            ✕
          </button>
        </div>
      );
    }
    if (authPolicyNotice && !user) {
      items.push(
        <div
          key="auth-policy-notice"
          className="px-4 py-2.5 text-xs text-center bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-200 border-b border-red-200 dark:border-red-900/60 flex items-center justify-center gap-3"
        >
          <span>{authPolicyNotice}</span>
          <button
            type="button"
            onClick={() => setAuthPolicyNotice(null)}
            className="opacity-70 hover:opacity-100 font-semibold cursor-pointer"
            aria-label="Fechar aviso"
          >
            ✕
          </button>
        </div>
      );
    }
    if (items.length === 0) return null;
    return <>{items}</>;
  };

  if (
    !localOfflineMode &&
    platformStatus?.maintenanceMode &&
    user &&
    user.role !== 'admin'
  ) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9]">
        <div className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9A6B2F] dark:text-[#D4A862]">
            Manutenção Programada
          </p>
          <h1 className="font-display text-2xl font-semibold">Via_texto em manutenção</h1>
          <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
            {platformStatus.maintenanceMessage ||
              'A plataforma Via_texto está passando por manutenção programada. Voltaremos em breve.'}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer"
            >
              Sair da conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {renderGlobalBanner()}
        <AuthView
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onAuthenticated={(authedUser, sampleScriptId) => {
            setAuthPolicyNotice(null);
            handleAuthenticated(authedUser, sampleScriptId);
          }}
          onEnterOfflineMode={handleEnterOfflineMode}
          onOpenPricing={() => handleNavigate('pricing')}
          onOpenTerms={() => handleNavigate('terms')}
          onOpenPrivacy={() => handleNavigate('privacy')}
        />
      </>
    );
  }

  if (view === 'knowledge') {
    return (
      <>
        {renderGlobalBanner()}
        <Suspense fallback={routeFallback}>
          <KnowledgeHubView
            user={user}
            darkMode={darkMode}
            onToggleTheme={handleToggleTheme}
            onNavigate={handleNavigate}
          />
        </Suspense>
      </>
    );
  }

  if (view === 'admin') {
    return (
      <>
        {renderGlobalBanner()}
        <Suspense fallback={routeFallback}>
          <AdminView
            user={user}
            darkMode={darkMode}
            onToggleTheme={handleToggleTheme}
            onMfaVerified={(updated) => setUser(updated)}
            onOpenScript={handleOpenScript}
            onPlatformSettingsUpdated={(updated: PlatformSettingsState) =>
              setPlatformStatus({
                allowNewSignups: updated.allowNewSignups,
                mentorAiEnabled: updated.mentorAiEnabled,
                maintenanceMode: updated.maintenanceMode,
                maintenanceMessage: updated.maintenanceMessage,
                announcementBanner: updated.announcementBanner,
                announcementTone: updated.announcementTone,
              })
            }
            onNavigate={handleNavigate}
          />
        </Suspense>
      </>
    );
  }

  return (
    <>
      {renderGlobalBanner()}
      <Suspense fallback={routeFallback}>
        <DashboardView
          user={user}
          darkMode={darkMode}
          onToggleTheme={handleToggleTheme}
          onOpenScript={handleOpenScript}
          onNavigate={handleNavigate}
          onLogout={handleLogout}
        />
      </Suspense>
    </>
  );
}
