import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  Trash2,
  Download,
  FileSpreadsheet,
  Lock,
  Loader2,
  Moon,
  Sun,
  HardDrive,
  Crown,
  Search,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { exportAdminReportPdf } from '../lib/exporters';
import { BusinessModelPanel } from './BusinessModelPanel';
import { TokenAuditPanel } from './TokenAuditPanel';
import { AdminSubscriptionsPanel } from './AdminSubscriptionsPanel';
import { AdminUsersPanel } from './AdminUsersPanel';
import { AdminContentPanel } from './AdminContentPanel';
import { AdminPlatformControlsPanel } from './AdminPlatformControlsPanel';
import { BrandLogo } from './BrandLogo';
import type {
  AdminAuditLogRow,
  AdminKnowledgeResponse,
  AdminMetricsResponse,
  AdminScriptsResponse,
  AdminSettingsResponse,
  AdminSubscriptionsResponse,
  AdminUsersDirectoryResponse,
  AuthUser,
  BusinessModelData,
  PlatformSettingsState,
  TokenAuditResponse,
} from '../types';

interface AdminViewProps {
  user: AuthUser;
  darkMode: boolean;
  onToggleTheme: () => void;
  onMfaVerified: (updatedUser: AuthUser) => void;
  onOpenScript: (scriptId: string) => void;
  onPlatformSettingsUpdated?: (settings: PlatformSettingsState) => void;
  onNavigate: (view: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation') => void;
}

type AdminTab =
  | 'operations'
  | 'users'
  | 'content'
  | 'subscriptions'
  | 'token_audit'
  | 'platform_controls'
  | 'business_model';

export function AdminView({
  user,
  darkMode,
  onToggleTheme,
  onMfaVerified,
  onOpenScript,
  onPlatformSettingsUpdated,
  onNavigate,
}: AdminViewProps) {
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    otpauthUrl: string;
    qrDataUrl: string;
  } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [mfaLoading, setMfaLoading] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);

  const [data, setData] = useState<AdminMetricsResponse | null>(null);
  const [usersData, setUsersData] = useState<AdminUsersDirectoryResponse | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [scriptsData, setScriptsData] = useState<AdminScriptsResponse | null>(null);
  const [knowledgeData, setKnowledgeData] = useState<AdminKnowledgeResponse | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [settingsData, setSettingsData] = useState<AdminSettingsResponse | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [filteredLogs, setFilteredLogs] = useState<AdminAuditLogRow[] | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [businessModel, setBusinessModel] = useState<BusinessModelData | null>(null);
  const [loadingBusinessModel, setLoadingBusinessModel] = useState(false);
  const [tokenAudit, setTokenAudit] = useState<TokenAuditResponse | null>(null);
  const [loadingTokenAudit, setLoadingTokenAudit] = useState(false);
  const [subscriptionsData, setSubscriptionsData] = useState<AdminSubscriptionsResponse | null>(
    null
  );
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(false);
  const [tokenAuditLivePolling, setTokenAuditLivePolling] = useState(true);
  const [tokenAuditMonths, setTokenAuditMonths] = useState(6);
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('operations');
  const [loadingMetrics, setLoadingMetrics] = useState(false);
  const [cleaningLogs, setCleaningLogs] = useState(false);
  const [downloadingOfflineKit, setDownloadingOfflineKit] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isOwner = Boolean(user.isOwner);
  const isUnlocked = user.role === 'admin' && user.mfaEnabled && user.mfaVerified;

  const loadMetrics = async () => {
    setLoadingMetrics(true);
    setError(null);
    try {
      const res = await apiFetch<AdminMetricsResponse>('/api/admin/metrics');
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar métricas administrativas.');
    } finally {
      setLoadingMetrics(false);
    }
  };

  const loadTokenAudit = async (months = tokenAuditMonths, silent = false) => {
    if (!silent) {
      setLoadingTokenAudit(true);
      setError(null);
    }
    try {
      const res = await apiFetch<TokenAuditResponse>(`/api/admin/token-audit?months=${months}`);
      setTokenAudit(res);
    } catch (err: any) {
      if (!silent) {
        setError(err?.message || 'Erro ao carregar auditoria de tokens.');
      }
    } finally {
      if (!silent) {
        setLoadingTokenAudit(false);
      }
    }
  };

  const loadBusinessModel = async () => {
    if (!isOwner) return;
    setLoadingBusinessModel(true);
    setError(null);
    try {
      const res = await apiFetch<BusinessModelData>('/api/admin/business-model');
      setBusinessModel(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar o painel de modelo de negócio.');
    } finally {
      setLoadingBusinessModel(false);
    }
  };

  const loadSubscriptions = async () => {
    setLoadingSubscriptions(true);
    setError(null);
    try {
      const res = await apiFetch<AdminSubscriptionsResponse>('/api/admin/subscriptions');
      setSubscriptionsData(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar assinaturas dos usuários.');
    } finally {
      setLoadingSubscriptions(false);
    }
  };

  const loadUsersDirectory = async () => {
    setLoadingUsers(true);
    setError(null);
    try {
      const res = await apiFetch<AdminUsersDirectoryResponse>('/api/admin/users');
      setUsersData(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar usuários e permissões.');
    } finally {
      setLoadingUsers(false);
    }
  };

  const loadGlobalContent = async () => {
    setLoadingContent(true);
    setError(null);
    try {
      const [sRes, kRes] = await Promise.all([
        apiFetch<AdminScriptsResponse>('/api/admin/scripts'),
        apiFetch<AdminKnowledgeResponse>('/api/admin/knowledge'),
      ]);
      setScriptsData(sRes);
      setKnowledgeData(kRes);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar roteiros e acervo da plataforma.');
    } finally {
      setLoadingContent(false);
    }
  };

  const loadPlatformSettings = async () => {
    setLoadingSettings(true);
    setError(null);
    try {
      const res = await apiFetch<AdminSettingsResponse>('/api/admin/settings');
      setSettingsData(res);
    } catch (err: any) {
      setError(err?.message || 'Erro ao carregar controles globais da plataforma.');
    } finally {
      setLoadingSettings(false);
    }
  };

  const handleSearchLogs = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoadingLogs(true);
    setError(null);
    try {
      const res = await apiFetch<{ logs: AdminAuditLogRow[] }>(
        `/api/admin/logs?q=${encodeURIComponent(logSearch.trim())}&limit=100`
      );
      setFilteredLogs(res.logs);
    } catch (err: any) {
      setError(err?.message || 'Erro ao filtrar logs administrativos.');
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    if (isUnlocked) {
      loadMetrics();
      loadUsersDirectory();
      loadGlobalContent();
      loadTokenAudit(tokenAuditMonths);
      loadSubscriptions();
      if (isOwner) {
        loadPlatformSettings();
        loadBusinessModel();
      }
    } else if (user.role === 'admin' && !user.mfaEnabled && !mfaSetup) {
      apiFetch<{ secret: string; otpauthUrl: string; qrDataUrl: string }>('/api/auth/mfa/setup', {
        method: 'POST',
      })
        .then(setMfaSetup)
        .catch((err) => setMfaError(err?.message || 'Erro ao preparar MFA.'));
    }
  }, [isUnlocked, isOwner, user.role, user.mfaEnabled]);

  // Real-time 15s polling while viewing the Token Audit tab
  useEffect(() => {
    if (!isUnlocked || activeAdminTab !== 'token_audit' || !tokenAuditLivePolling) {
      return;
    }
    const timer = window.setInterval(() => {
      loadTokenAudit(tokenAuditMonths, true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isUnlocked, activeAdminTab, tokenAuditLivePolling, tokenAuditMonths]);

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError(null);
    setMfaLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; user: AuthUser }>('/api/auth/mfa/verify', {
        method: 'POST',
        body: { code: totpCode.trim() },
      });
      setTotpCode('');
      onMfaVerified(res.user);
    } catch (err: any) {
      setMfaError(err?.message || 'Código TOTP inválido.');
    } finally {
      setMfaLoading(false);
    }
  };

  const handleCleanupLogs = async () => {
    setCleaningLogs(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{
        removedAdmin: number;
        removedMentor: number;
        expiredSessions: number;
      }>('/api/admin/logs/cleanup', {
        method: 'POST',
        body: { olderThanDays: 0 },
      });
      setNotice(
        `Limpeza concluída: ${res.removedAdmin} logs obsoletos e ${res.expiredSessions} sessões expiradas removidos.`
      );
      await loadMetrics();
    } catch (err: any) {
      setError(err?.message || 'Erro ao limpar logs.');
    } finally {
      setCleaningLogs(false);
    }
  };

  const handleDownloadCsv = async () => {
    setError(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/admin/reports/csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Falha ao exportar relatório CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `via-texto-relatorio-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err: any) {
      setError(err?.message || 'Erro ao baixar CSV.');
    }
  };

  const handleDownloadOwnerOfflineKit = async () => {
    if (!isOwner) return;
    setDownloadingOfflineKit(true);
    setError(null);
    setNotice(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/owner/offline-bundle', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Falha ao gerar o pacote offline.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Via_texto_Pendrive_Offline.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setNotice(
        'Pacote atualizado (Via_texto_Pendrive_Offline.zip) baixado. Extraia em uma única pasta e apague as cópias antigas.'
      );
    } catch (err: any) {
      setError(err?.message || 'Erro ao baixar o kit offline do proprietário.');
    } finally {
      setDownloadingOfflineKit(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone top bar */}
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
            className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Painel Admin
          </button>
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

      {user.role !== 'admin' ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 text-center space-y-3">
            <Lock className="w-7 h-7 mx-auto text-[#78746A]" />
            <h1 className="font-display text-2xl font-semibold">Acesso Restrito</h1>
            <p className="text-sm text-[#54514A] dark:text-[#B0ABA1]">
              Esta área é exclusiva para administradores da plataforma Via_texto.
            </p>
          </div>
        </main>
      ) : !isUnlocked ? (
        /* 2FA TOTP Gate */
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A6B2F] dark:text-[#D4A862]">
                <ShieldCheck className="w-4 h-4" />
                <span>Proteção Multifator (2FA · TOTP)</span>
              </div>
              <h1 className="font-display text-2xl font-semibold">
                {user.mfaEnabled
                  ? 'Confirme seu código autenticador'
                  : 'Ative o 2FA para acessar o Painel Admin'}
              </h1>
              <p className="text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                {user.mfaEnabled
                  ? 'Digite o código temporário de 6 dígitos gerado pelo Google Authenticator, Authy ou similar.'
                  : 'Escaneie o QR Code abaixo no seu aplicativo autenticador e informe o código de 6 dígitos para concluir a ativação.'}
              </p>
            </div>

            {!user.mfaEnabled && mfaSetup && (
              <div className="space-y-3 p-4 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#0E0E11] text-center">
                <img
                  src={mfaSetup.qrDataUrl}
                  alt="QR Code TOTP Via_texto"
                  className="w-44 h-44 mx-auto rounded border border-[#DFD9CC] bg-white p-1"
                />
                <div className="space-y-1">
                  <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                    Chave manual (Base32):
                  </p>
                  <code className="block text-xs font-mono tracking-wider select-all">
                    {mfaSetup.secret}
                  </code>
                </div>
              </div>
            )}

            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                  Código TOTP (6 dígitos)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-2.5 text-center font-mono text-lg tracking-[0.35em] rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
                />
              </div>

              {mfaError && (
                <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {mfaError}
                </div>
              )}

              <button
                type="submit"
                disabled={mfaLoading || totpCode.length !== 6}
                className="w-full py-2.5 px-4 text-xs font-semibold rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-50 cursor-pointer"
              >
                {mfaLoading ? 'Validando...' : 'Verificar e Desbloquear /admin'}
              </button>
            </form>
          </div>
        </main>
      ) : (
        /* Unlocked Admin Dashboard */
        <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-14 py-9 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#DFD9CC] dark:border-[#24242B]">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  Sessão administrativa verificada com 2FA
                </span>
                {isOwner && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#9A6B2F]/15 text-[#9A6B2F] dark:text-[#D4A862] font-semibold">
                    <Crown className="w-3 h-3" />
                    Proprietário da Plataforma ({user.email})
                  </span>
                )}
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight">
                Painel Administrativo &amp; Controle Total
              </h1>

              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs">
                <button
                  type="button"
                  onClick={() => setActiveAdminTab('operations')}
                  className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeAdminTab === 'operations'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  Operação &amp; Auditoria
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('users');
                    if (!usersData && !loadingUsers) loadUsersDirectory();
                  }}
                  className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeAdminTab === 'users'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  Usuários &amp; Permissões
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('content');
                    if (!scriptsData && !loadingContent) loadGlobalContent();
                  }}
                  className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeAdminTab === 'content'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  Conteúdo &amp; Acervo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('subscriptions');
                    if (!subscriptionsData && !loadingSubscriptions) {
                      loadSubscriptions();
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeAdminTab === 'subscriptions'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  Assinaturas &amp; Planos
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveAdminTab('token_audit');
                    if (!tokenAudit && !loadingTokenAudit) {
                      loadTokenAudit(tokenAuditMonths);
                    }
                  }}
                  className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeAdminTab === 'token_audit'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  Auditoria de Tokens
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAdminTab('platform_controls');
                      if (!settingsData && !loadingSettings) {
                        loadPlatformSettings();
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeAdminTab === 'platform_controls'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                    }`}
                  >
                    Controle da Plataforma
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAdminTab('business_model');
                      if (!businessModel && !loadingBusinessModel) {
                        loadBusinessModel();
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeAdminTab === 'business_model'
                        ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                        : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                    }`}
                  >
                    Modelo de Negócio
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFilteredLogs(null);
                  loadMetrics();
                  loadUsersDirectory();
                  loadGlobalContent();
                  loadTokenAudit(tokenAuditMonths);
                  loadSubscriptions();
                  if (isOwner) {
                    loadPlatformSettings();
                    loadBusinessModel();
                  }
                }}
                disabled={
                  loadingMetrics ||
                  loadingUsers ||
                  loadingContent ||
                  loadingSettings ||
                  loadingBusinessModel ||
                  loadingTokenAudit ||
                  loadingSubscriptions
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingMetrics ||
                    loadingUsers ||
                    loadingContent ||
                    loadingSettings ||
                    loadingBusinessModel ||
                    loadingTokenAudit ||
                    loadingSubscriptions
                      ? 'animate-spin'
                      : ''
                  }`}
                />
                <span>Atualizar</span>
              </button>
              <button
                type="button"
                onClick={() => data && exportAdminReportPdf(data)}
                disabled={!data}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Relatório PDF</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="p-3.5 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-800 dark:text-emerald-200">
              {notice}
            </div>
          )}
          {error && (
            <div className="p-3.5 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {activeAdminTab === 'users' ? (
            <AdminUsersPanel
              data={usersData}
              loading={loadingUsers}
              isOwner={isOwner}
              onRefresh={async () => {
                await Promise.all([loadUsersDirectory(), loadMetrics(), loadSubscriptions()]);
              }}
            />
          ) : activeAdminTab === 'content' ? (
            <AdminContentPanel
              scriptsData={scriptsData}
              knowledgeData={knowledgeData}
              loading={loadingContent}
              isOwner={isOwner}
              onOpenScript={onOpenScript}
              onRefresh={async () => {
                await Promise.all([loadGlobalContent(), loadMetrics()]);
              }}
            />
          ) : activeAdminTab === 'subscriptions' ? (
            <AdminSubscriptionsPanel
              data={subscriptionsData}
              loading={loadingSubscriptions}
              onRefresh={async () => {
                await Promise.all([loadSubscriptions(), loadUsersDirectory()]);
              }}
            />
          ) : activeAdminTab === 'token_audit' ? (
            loadingTokenAudit && !tokenAudit ? (
              <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando auditoria de tokens em tempo real...</span>
              </div>
            ) : tokenAudit ? (
              <TokenAuditPanel
                report={tokenAudit}
                darkMode={darkMode}
                loading={loadingTokenAudit}
                livePolling={tokenAuditLivePolling}
                monthsWindow={tokenAuditMonths}
                onToggleLivePolling={() => setTokenAuditLivePolling((prev) => !prev)}
                onMonthsChange={(nextMonths) => {
                  setTokenAuditMonths(nextMonths);
                  loadTokenAudit(nextMonths);
                }}
                onRefresh={() => loadTokenAudit(tokenAuditMonths)}
              />
            ) : null
          ) : isOwner && activeAdminTab === 'platform_controls' ? (
            <AdminPlatformControlsPanel
              data={settingsData}
              loading={loadingSettings}
              onUpdated={(updated) => {
                setSettingsData((prev) => (prev ? { ...prev, settings: updated } : prev));
                onPlatformSettingsUpdated?.(updated);
                void loadMetrics();
              }}
            />
          ) : isOwner && activeAdminTab === 'business_model' ? (
            loadingBusinessModel && !businessModel ? (
              <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando análise de mercado e modelo financeiro...</span>
              </div>
            ) : businessModel ? (
              <BusinessModelPanel model={businessModel} ownerEmail={user.email} />
            ) : null
          ) : data && (
            <>
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-5">
                {[
                  {
                    label: 'Roteiros Criados',
                    value: data.metrics.totalScripts,
                    sub: `${data.metrics.totalUsers} usuários · ${data.metrics.totalSnapshots} versões`,
                  },
                  {
                    label: 'Salas WebSocket Ativas',
                    value: data.metrics.activeRooms,
                    sub: `${data.metrics.activeConnections} participantes online agora`,
                  },
                  {
                    label: 'Consultas ao Mentor IA',
                    value: data.metrics.totalMentorQueries,
                    sub: `${data.metrics.totalComments} comentários registrados`,
                  },
                  {
                    label: 'Acervo de Pesquisa',
                    value: data.metrics.totalKbDocuments,
                    sub: `${data.metrics.totalKbChunks} fragmentos indexados`,
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5"
                  >
                    <p className="text-xs text-[#78746A] dark:text-[#847F75]">{kpi.label}</p>
                    <p className="font-display text-4xl font-semibold tabular-nums">{kpi.value}</p>
                    <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                      {kpi.sub}
                    </p>
                  </div>
                ))}
              </section>

              <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
                    <h2 className="font-display text-xl font-semibold">
                      Manutenção &amp; Auditoria
                    </h2>
                  </div>
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    Armazenamento gerenciado ativo para roteiros, snapshots, comentários e acervo de
                    Pesquisa.
                  </p>
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] tabular-nums">
                    {data.metrics.totalAdminLogs} registros de auditoria ·{' '}
                    {data.metrics.totalSnapshots} versões arquivadas ·{' '}
                    {data.driveStatus.driveDocuments} docs do Drive ·{' '}
                    {data.driveStatus.uploadDocuments} uploads PDF/DOCX
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('knowledge')}
                    className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer"
                  >
                    Gerenciar Pesquisa (PDF/DOCX)
                  </button>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={handleDownloadOwnerOfflineKit}
                      disabled={downloadingOfflineKit}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#19191F] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] disabled:opacity-50 cursor-pointer"
                    >
                      {downloadingOfflineKit ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {downloadingOfflineKit
                          ? 'Preparando pacote offline...'
                          : 'Baixar Kit Pendrive Atualizado'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCleanupLogs}
                    disabled={cleaningLogs}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{cleaningLogs ? 'Limpando...' : 'Limpar Logs Obsoletos'}</span>
                  </button>
                </div>
              </section>

              {data.genaiUsage && (
                <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
                  <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-semibold">
                        Consumo &amp; Atribuição GenAI por Modelo
                      </h2>
                      <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                        Roteamento híbrido ativo · Cache de embeddings:{' '}
                        <span className="font-mono tabular-nums">
                          {data.genaiUsage.embeddingCache.hits} hits /{' '}
                          {data.genaiUsage.embeddingCache.misses} misses (
                          {data.genaiUsage.embeddingCache.hitRatePct}%)
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-[#54514A] dark:text-[#B0ABA1] font-mono tabular-nums">
                        {data.genaiUsage.totalCalls} chamadas ·{' '}
                        {data.genaiUsage.totalTokens.toLocaleString('pt-BR')} tokens
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveAdminTab('token_audit');
                          if (!tokenAudit && !loadingTokenAudit) {
                            loadTokenAudit(tokenAuditMonths);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Abrir Auditoria Mensal
                      </button>
                    </div>
                  </div>

                  <div className="px-6 py-3 bg-[#FAF8F4] dark:bg-[#101014] border-b border-[#ECE8DE] dark:border-[#202027] grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px]">
                    <div>
                      <p className="text-[#78746A] dark:text-[#847F75]">Chat Mentor &amp; Base</p>
                      <p className="font-mono font-medium">{data.genaiUsage.routing.chat}</p>
                    </div>
                    <div>
                      <p className="text-[#78746A] dark:text-[#847F75]">Análise de Cena</p>
                      <p className="font-mono font-medium">{data.genaiUsage.routing.sceneAnalysis}</p>
                    </div>
                    <div>
                      <p className="text-[#78746A] dark:text-[#847F75]">Busca Semântica</p>
                      <p className="font-mono font-medium">{data.genaiUsage.routing.embedding}</p>
                    </div>
                  </div>

                  {data.genaiUsage.byModel.length === 0 ? (
                    <div className="px-6 py-5 text-xs text-[#78746A] dark:text-[#847F75]">
                      Nenhuma chamada registrada ainda após a atualização de roteamento. Assim que o Mentor IA ou a Busca Semântica forem utilizados, cada modelo aparecerá atribuído aqui.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                          <tr>
                            <th className="px-6 py-2.5 font-medium">Modelo Atribuído</th>
                            <th className="px-4 py-2.5 font-medium">Chamadas</th>
                            <th className="px-4 py-2.5 font-medium">Entrada</th>
                            <th className="px-4 py-2.5 font-medium">Saída</th>
                            <th className="px-4 py-2.5 font-medium">Raciocínio</th>
                            <th className="px-6 py-2.5 font-medium">Total Tokens</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027] font-mono tabular-nums">
                          {data.genaiUsage.byModel.map((row) => (
                            <tr
                              key={row.model}
                              className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                            >
                              <td className="px-6 py-2.5 font-medium text-[#141413] dark:text-[#F2EFE9]">
                                {row.model}
                              </td>
                              <td className="px-4 py-2.5">{row.calls.toLocaleString('pt-BR')}</td>
                              <td className="px-4 py-2.5">
                                {row.promptTokens.toLocaleString('pt-BR')}
                              </td>
                              <td className="px-4 py-2.5">
                                {row.outputTokens.toLocaleString('pt-BR')}
                              </td>
                              <td className="px-4 py-2.5">
                                {row.thinkingTokens.toLocaleString('pt-BR')}
                              </td>
                              <td className="px-6 py-2.5 font-semibold text-[#9A6B2F] dark:text-[#D4A862]">
                                {row.totalTokens.toLocaleString('pt-BR')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
                <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#26262D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-semibold">
                      Logs Administrativos &amp; Trilha de Auditoria
                    </h2>
                    <span className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
                      Exibindo {(filteredLogs ?? data.recentLogs).length} eventos
                    </span>
                  </div>
                  <form onSubmit={handleSearchLogs} className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#78746A]" />
                      <input
                        type="text"
                        value={logSearch}
                        onChange={(e) => setLogSearch(e.target.value)}
                        placeholder="Filtrar por evento, usuário ou texto..."
                        className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] w-56"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loadingLogs}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer"
                    >
                      {loadingLogs ? '...' : 'Filtrar'}
                    </button>
                    {filteredLogs && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogSearch('');
                          setFilteredLogs(null);
                        }}
                        className="px-2.5 py-1.5 text-xs text-[#78746A] hover:text-[#141413] dark:hover:text-white cursor-pointer"
                      >
                        Limpar
                      </button>
                    )}
                  </form>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                      <tr>
                        <th className="px-6 py-3 font-medium">Data / Hora</th>
                        <th className="px-4 py-3 font-medium">Evento</th>
                        <th className="px-4 py-3 font-medium">Usuário</th>
                        <th className="px-6 py-3 font-medium">Detalhes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                      {(filteredLogs ?? data.recentLogs).map((log) => (
                        <tr
                          key={log.id}
                          className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                        >
                          <td className="px-6 py-3 font-mono tabular-nums whitespace-nowrap text-[#78746A] dark:text-[#847F75]">
                            {new Date(log.created_at).toLocaleString('pt-BR')}
                          </td>
                          <td className="px-4 py-3 font-mono whitespace-nowrap">
                            {log.event_type}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {log.user_name || 'Sistema'}
                          </td>
                          <td className="px-6 py-3 text-[#54514A] dark:text-[#B0ABA1]">
                            {log.details}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      )}
    </div>
  );
}
