import React, { useState, useEffect } from 'react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { EditorWorkspace } from './components/EditorWorkspace';
import { KnowledgeHubView } from './components/KnowledgeHubView';
import { AdminView } from './components/AdminView';
import { PricingView } from './components/PricingView';
import { PresentationDeckView } from './components/PresentationDeckView';
import { LegalView } from './components/LegalView';
import { auth } from './lib/firebase';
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
import type { AuthUser } from './types';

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
  const [authReady, setAuthReady] = useState(false);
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

      unsubscribeFirebase = onIdTokenChanged(auth, async (fbUser) => {
        if (!active || isStandaloneLocalMode()) return;

        if (!fbUser) {
          clearAuthToken();
          setUser(null);
          setAuthReady(true);
          return;
        }

        try {
          const idToken = await fbUser.getIdToken();
          setAuthToken(idToken);

          const res = await apiFetch<{ user: AuthUser; sampleScriptId?: string }>('/api/auth/me');
          if (!active) return;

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
      await signOut(auth);
    } catch {
      // ignore
    }
    clearAuthToken();
    void clearCachedUserProfile();
    setUser(null);
    setActiveScriptId(null);
    setActiveShareToken(null);
    setView('dashboard');
    safeReplaceUrl('/');
  };

  // Allow direct access to shared links even before login
  if (view === 'editor' && activeScriptId && (user || activeShareToken)) {
    return (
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
    );
  }

  if (view === 'pricing') {
    return (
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
    );
  }

  if (view === 'presentation' && canAccessPresentation) {
    return (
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
    );
  }

  if (view === 'terms' || view === 'privacy') {
    return (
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
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#54514A] dark:text-[#B0ABA1] text-sm">
        Carregando estúdio Via_texto...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        darkMode={darkMode}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={handleAuthenticated}
        onEnterOfflineMode={handleEnterOfflineMode}
        onOpenPricing={() => handleNavigate('pricing')}
        onOpenTerms={() => handleNavigate('terms')}
        onOpenPrivacy={() => handleNavigate('privacy')}
      />
    );
  }

  if (view === 'knowledge') {
    return (
      <KnowledgeHubView
        user={user}
        darkMode={darkMode}
        onToggleTheme={handleToggleTheme}
        onNavigate={handleNavigate}
      />
    );
  }

  if (view === 'admin') {
    return (
      <AdminView
        user={user}
        darkMode={darkMode}
        onToggleTheme={handleToggleTheme}
        onMfaVerified={(updated) => setUser(updated)}
        onNavigate={handleNavigate}
      />
    );
  }

  return (
    <DashboardView
      user={user}
      darkMode={darkMode}
      onToggleTheme={handleToggleTheme}
      onOpenScript={handleOpenScript}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
    />
  );
}
