import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Crown,
  Gift,
  KeyRound,
  Loader2,
  Search,
  Shield,
  ShieldOff,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AdminUserDirectoryRow, AdminUsersDirectoryResponse } from '../types';

interface AdminUsersPanelProps {
  data: AdminUsersDirectoryResponse | null;
  loading: boolean;
  isOwner: boolean;
  onRefresh: () => Promise<void> | void;
}

type RoleFilter = 'all' | 'admin' | 'writer' | 'suspended';

const PLAN_LABELS: Record<string, string> = {
  free: 'Livre',
  writer: 'Roteirista',
  pro: 'Pro',
  studio: 'Estúdio',
};

export function AdminUsersPanel({ data, loading, isOwner, onRefresh }: AdminUsersPanelProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  // Inline modal states (no window.confirm / window.prompt)
  const [suspendTarget, setSuspendTarget] = useState<AdminUserDirectoryRow | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminUserDirectoryRow | null>(null);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      if (roleFilter === 'admin' && u.role !== 'admin') return false;
      if (roleFilter === 'writer' && u.role !== 'writer') return false;
      if (roleFilter === 'suspended' && !u.isSuspended) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.planTier.toLowerCase().includes(q)
      );
    });
  }, [data, search, roleFilter]);

  const runUserPatch = async (
    target: AdminUserDirectoryRow,
    payload: {
      role?: 'admin' | 'writer';
      isSuspended?: boolean;
      suspendedReason?: string;
      resetMfa?: boolean;
      grantCourtesyDays?: number;
    },
    successText: string
  ) => {
    if (!isOwner) return;
    setBusyUserId(target.id);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(target.id)}`, {
        method: 'PATCH',
        body: payload,
      });
      setFeedback({ tone: 'success', text: successText });
      await onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar usuário.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    const target = suspendTarget;
    const reason = suspendReason.trim();
    setSuspendTarget(null);
    setSuspendReason('');
    await runUserPatch(
      target,
      { isSuspended: true, suspendedReason: reason || undefined },
      `Conta de ${target.name} (${target.email}) suspensa com sucesso.`
    );
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !isOwner) return;
    const target = deleteTarget;
    if (deleteConfirmEmail.trim().toLowerCase() !== target.email.toLowerCase()) {
      setFeedback({
        tone: 'error',
        text: 'Digite o e-mail exato do usuário para confirmar a exclusão permanente.',
      });
      return;
    }

    setBusyUserId(target.id);
    setDeleteTarget(null);
    setDeleteConfirmEmail('');
    setFeedback(null);
    try {
      const res = await apiFetch<{ deletedEmail: string; deletedScripts: number }>(
        `/api/admin/users/${encodeURIComponent(target.id)}`,
        { method: 'DELETE' }
      );
      setFeedback({
        tone: 'success',
        text: `Conta ${res.deletedEmail} removida permanentemente (${res.deletedScripts} roteiros excluídos).`,
      });
      await onRefresh();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao excluir conta.';
      setFeedback({ tone: 'error', text: msg });
    } finally {
      setBusyUserId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Carregando diretório de usuários e permissões...</span>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Usuários Cadastrados',
            value: data.summary.totalUsers,
            sub: `${data.summary.activePaidCount} assinantes pagos ativos`,
          },
          {
            label: 'Administradores',
            value: data.summary.adminCount,
            sub: `${data.summary.mfaProtectedAdmins} com 2FA TOTP ativo`,
          },
          {
            label: 'Contas Suspensas',
            value: data.summary.suspendedCount,
            sub: data.summary.suspendedCount === 0 ? 'Nenhum bloqueio ativo' : 'Acesso bloqueado no login',
          },
          {
            label: 'Período Livre Expirado',
            value: data.summary.expiredFreeTrialCount,
            sub: `Proprietário: ${data.ownerEmail}`,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1"
          >
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">{kpi.label}</p>
            <p className="font-display text-3xl font-semibold tabular-nums">{kpi.value}</p>
            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] truncate">{kpi.sub}</p>
          </div>
        ))}
      </section>

      {!isOwner && (
        <div className="p-3.5 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
          Visualização somente leitura. Alteração de papéis, suspensão, reset de 2FA e exclusão de
          contas são ações exclusivas da conta proprietária ({data.ownerEmail}).
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-md border text-xs flex items-center justify-between gap-3 ${
            feedback.tone === 'success'
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search + filter bar */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#78746A]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail ou plano..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs">
            {(
              [
                ['all', `Todos (${data.users.length})`],
                ['admin', `Admins (${data.summary.adminCount})`],
                ['writer', 'Roteiristas'],
                ['suspended', `Suspensos (${data.summary.suspendedCount})`],
              ] as Array<[RoleFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRoleFilter(key)}
                className={`px-3 py-1 rounded font-medium transition-colors cursor-pointer ${
                  roleFilter === key
                    ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                    : 'text-[#78746A] dark:text-[#847F75] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Users table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
              <tr>
                <th className="px-5 py-3 font-medium">Usuário</th>
                <th className="px-4 py-3 font-medium">Perfil &amp; Segurança</th>
                <th className="px-4 py-3 font-medium">Plano &amp; Status</th>
                <th className="px-4 py-3 font-medium">Uso da Plataforma</th>
                <th className="px-4 py-3 font-medium">Último Acesso</th>
                {isOwner && <th className="px-5 py-3 font-medium text-right">Governança</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={isOwner ? 6 : 5}
                    className="px-5 py-8 text-center text-[#78746A] dark:text-[#847F75]"
                  >
                    Nenhum usuário encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const isBusy = busyUserId === u.id;
                  return (
                    <tr
                      key={u.id}
                      className={`transition-colors ${
                        u.isSuspended
                          ? 'bg-red-50/40 dark:bg-red-950/10'
                          : 'hover:bg-[#FAF8F4] dark:hover:bg-[#18181D]'
                      }`}
                    >
                      <td className="px-5 py-3.5 align-top">
                        <div className="flex items-start gap-2.5">
                          <span
                            className="w-7 h-7 rounded-full shrink-0 inline-flex items-center justify-center text-[11px] font-semibold text-white mt-0.5"
                            style={{ backgroundColor: u.avatarColor }}
                          >
                            {u.name.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-[#141413] dark:text-[#F2EFE9] truncate">
                                {u.name}
                              </span>
                              {u.isOwner && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#9A6B2F]/15 text-[#9A6B2F] dark:text-[#D4A862] text-[10px] font-semibold">
                                  <Crown className="w-3 h-3" />
                                  Proprietário
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75] font-mono truncate">
                              {u.email}
                            </p>
                            <p className="text-[10px] text-[#9A9589] dark:text-[#6E6A62] mt-0.5">
                              Cadastro: {new Date(u.createdAt).toLocaleDateString('pt-BR')}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top space-y-1">
                        <div className="flex items-center gap-1.5">
                          {u.role === 'admin' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A6B2F] dark:text-[#D4A862]">
                              <Shield className="w-3.5 h-3.5" />
                              Administrador
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#54514A] dark:text-[#B0ABA1]">
                              Roteirista
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                          2FA:{' '}
                          <span
                            className={
                              u.mfaEnabled
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : ''
                            }
                          >
                            {u.mfaEnabled ? 'Ativo' : 'Inativo'}
                          </span>
                        </p>
                        {u.isSuspended && (
                          <div className="text-[11px] text-red-700 dark:text-red-300 font-medium">
                            Conta suspensa
                            {u.suspendedReason && (
                              <p className="font-normal text-[10px] opacity-85 max-w-[180px] truncate">
                                {u.suspendedReason}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top space-y-1">
                        <p className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                          {u.isOwner
                            ? 'Estúdio (Acesso Total)'
                            : PLAN_LABELS[u.planTier] || u.planTier}
                        </p>
                        <p className="text-[11px] text-[#78746A] dark:text-[#847F75] tabular-nums">
                          {u.monthlyBrl > 0
                            ? `R$ ${u.monthlyBrl}/mês · ${u.planStatus}`
                            : u.isOwner || u.role === 'admin'
                              ? 'Sem expiração'
                              : u.freeTrialExpired
                                ? 'Teste grátis expirado'
                                : typeof u.freeTrialDaysRemaining === 'number'
                                  ? `${u.freeTrialDaysRemaining}d restantes no teste`
                                  : u.planStatus}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono tabular-nums text-[11px] text-[#54514A] dark:text-[#B0ABA1] space-y-0.5">
                        <p>
                          {u.usage.scripts} roteiros · {u.usage.snapshots} versões
                        </p>
                        <p>
                          {u.usage.monthlyAiQueries} IA/mês ({u.usage.totalAiQueries} total)
                        </p>
                        <p>
                          {u.usage.kbDocuments} docs · {u.usage.driveFolders} Drives
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono tabular-nums text-[11px] text-[#78746A] dark:text-[#847F75] whitespace-nowrap">
                        {u.lastSeenAt
                          ? new Date(u.lastSeenAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>

                      {isOwner && (
                        <td className="px-5 py-3.5 align-top text-right">
                          {u.isOwner ? (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#9A6B2F] dark:text-[#D4A862] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Conta Protegida
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {/* Promote / Demote Admin */}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  runUserPatch(
                                    u,
                                    { role: u.role === 'admin' ? 'writer' : 'admin' },
                                    u.role === 'admin'
                                      ? `${u.name} rebaixado para Roteirista.`
                                      : `${u.name} promovido a Administrador.`
                                  )
                                }
                                title={
                                  u.role === 'admin'
                                    ? 'Revogar privilégio de administrador'
                                    : 'Promover a administrador'
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] disabled:opacity-50 cursor-pointer"
                              >
                                {u.role === 'admin' ? (
                                  <>
                                    <ShieldOff className="w-3 h-3" />
                                    <span>Rebaixar</span>
                                  </>
                                ) : (
                                  <>
                                    <Shield className="w-3 h-3" />
                                    <span>Admin</span>
                                  </>
                                )}
                              </button>

                              {/* Grant 30-day courtesy */}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  runUserPatch(
                                    u,
                                    { grantCourtesyDays: 30 },
                                    `Cortesia de +30 dias (plano Roteirista) concedida a ${u.name}.`
                                  )
                                }
                                title="Conceder 30 dias de cortesia (Plano Roteirista)"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] disabled:opacity-50 cursor-pointer"
                              >
                                <Gift className="w-3 h-3" />
                                <span>+30d</span>
                              </button>

                              {/* Reset 2FA if enabled */}
                              {u.mfaEnabled && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runUserPatch(
                                      u,
                                      { resetMfa: true },
                                      `2FA TOTP de ${u.name} redefinido. O usuário deverá reconfigurar no próximo acesso.`
                                    )
                                  }
                                  title="Redefinir autenticador 2FA deste usuário"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] disabled:opacity-50 cursor-pointer"
                                >
                                  <KeyRound className="w-3 h-3" />
                                  <span>Reset 2FA</span>
                                </button>
                              )}

                              {/* Suspend / Reactivate */}
                              {u.isSuspended ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runUserPatch(
                                      u,
                                      { isSuspended: false },
                                      `Conta de ${u.name} reativada.`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 cursor-pointer"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>Reativar</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setSuspendTarget(u);
                                    setSuspendReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50 cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Suspender</span>
                                </button>
                              )}

                              {/* Permanent Delete */}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setDeleteTarget(u);
                                  setDeleteConfirmEmail('');
                                }}
                                title="Excluir conta e dados permanentemente"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Suspend Confirmation Modal */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmSuspend}
            className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold">Suspender Conta</h3>
                <p className="text-xs text-[#78746A] dark:text-[#847F75] mt-1">
                  {suspendTarget.name} ({suspendTarget.email})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="text-[#78746A] hover:text-[#141413] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                Motivo da suspensão (exibido ao usuário ao tentar acessar)
              </label>
              <textarea
                rows={3}
                maxLength={240}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Ex.: Violação dos Termos de Uso ou conta de teste encerrada."
                className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-md bg-amber-700 hover:bg-amber-800 text-white cursor-pointer"
              >
                Confirmar Suspensão
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleConfirmDelete}
            className="max-w-md w-full rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#131316] p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-semibold text-red-700 dark:text-red-300">
                  Excluir Conta Permanentemente
                </h3>
                <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] mt-1 leading-relaxed">
                  Esta ação removerá <strong>{deleteTarget.name}</strong> ({deleteTarget.email}),{' '}
                  {deleteTarget.usage.scripts} roteiro(s), documentos privados e pastas vinculadas.
                  Não pode ser desfeita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-[#78746A] hover:text-[#141413] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
                Digite <code className="font-mono">{deleteTarget.email}</code> para confirmar:
              </label>
              <input
                type="email"
                required
                value={deleteConfirmEmail}
                onChange={(e) => setDeleteConfirmEmail(e.target.value)}
                placeholder={deleteTarget.email}
                className="w-full px-3 py-2 text-xs font-mono rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  deleteConfirmEmail.trim().toLowerCase() !== deleteTarget.email.toLowerCase()
                }
                className="px-4 py-2 text-xs font-semibold rounded-md bg-red-700 hover:bg-red-800 text-white disabled:opacity-40 cursor-pointer"
              >
                Excluir Permanentemente
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
