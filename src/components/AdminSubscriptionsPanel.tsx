import React, { useState } from 'react';
import { RefreshCw, Search, CheckCircle2, Loader2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  AdminSubscriptionsResponse,
  SubscriptionPlanStatus,
  SubscriptionPlanTier,
} from '../types';

interface AdminSubscriptionsPanelProps {
  data: AdminSubscriptionsResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
}

const PLAN_LABELS: Record<SubscriptionPlanTier, string> = {
  free: 'Livre (30 dias grátis)',
  writer: 'Roteirista (R$ 25/mês)',
  pro: 'Pro (R$ 45/mês)',
  studio: 'Estúdio (R$ 85/mês)',
};

const STATUS_LABELS: Record<SubscriptionPlanStatus, string> = {
  active: 'Ativo',
  trialing: 'Teste',
  past_due: 'Pendente',
  canceled: 'Cancelado',
};

export function AdminSubscriptionsPanel({
  data,
  loading,
  onRefresh,
}: AdminSubscriptionsPanelProps) {
  const [search, setSearch] = useState('');
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [draftPlans, setDraftPlans] = useState<
    Record<string, { planTier: SubscriptionPlanTier; planStatus: SubscriptionPlanStatus }>
  >({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSaveUserPlan = async (
    userId: string,
    currentTier: SubscriptionPlanTier,
    currentStatus: SubscriptionPlanStatus
  ) => {
    const draft = draftPlans[userId] || { planTier: currentTier, planStatus: currentStatus };
    setSavingUserId(userId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/subscriptions/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: {
          planTier: draft.planTier,
          planStatus: draft.planStatus,
          provider: 'manual_pix',
          periodDays: 30,
        },
      });
      setNotice('Plano do usuário atualizado e registrado no histórico de assinaturas.');
      await onRefresh();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível atualizar o plano deste usuário.');
    } finally {
      setSavingUserId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-10 text-center text-sm text-[#78746A]">
        Carregando assinaturas e limites dos usuários...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-8 text-center space-y-3">
        <p className="text-sm text-[#78746A]">Não foi possível carregar os dados de assinaturas.</p>
        <button
          type="button"
          onClick={() => onRefresh()}
          className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const filtered = data.subscribers.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.planTier.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">MRR Atual (Ativos)</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1.5 text-[#9A6B2F] dark:text-[#D4A862]">
            R${' '}
            {data.summary.mrrBrl.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </p>
          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-1">
            Receita recorrente mensal registrada
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Assinantes Pagantes</p>
          <p className="font-mono text-2xl font-semibold tabular-nums mt-1.5">
            {data.summary.paidUsers}{' '}
            <span className="text-sm font-normal text-[#78746A]">/ {data.summary.totalUsers}</span>
          </p>
          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-1">
            Roteirista, Pro e Estúdio ativos
          </p>
        </div>

        <div className="min-w-0 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Checkout Stripe</p>
          <p
            className={`text-base font-semibold leading-snug mt-1.5 ${
              data.stripeConfigured
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#141413] dark:text-[#F2EFE9]'
            }`}
          >
            {data.stripeConfigured ? 'Ativo no servidor' : 'Pendente de configuração'}
          </p>
          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-1 leading-relaxed break-words">
            {data.stripeConfigured ? (
              'Pronto para cobrança mensal automática'
            ) : (
              <>
                Ative via Pix abaixo ou defina{' '}
                <code className="font-mono text-[10px] break-all">STRIPE_SECRET_KEY</code>
              </>
            )}
          </p>
        </div>

        <div className="min-w-0 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Webhook Stripe</p>
          <p
            className={`text-base font-semibold leading-snug mt-1.5 ${
              data.stripeWebhookConfigured
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#141413] dark:text-[#F2EFE9]'
            }`}
          >
            {data.stripeWebhookConfigured ? 'Verificado (HMAC)' : 'Pendente de configuração'}
          </p>
          <p className="text-[11px] text-[#78746A] dark:text-[#847F75] mt-1 leading-relaxed break-words">
            {data.stripeWebhookConfigured ? (
              <span className="font-mono text-[10px] break-all">/api/billing/webhook/stripe</span>
            ) : (
              <>
                Defina{' '}
                <code className="font-mono text-[10px] break-all">STRIPE_WEBHOOK_SECRET</code> ·{' '}
                <span className="font-mono text-[10px] break-all">
                  /api/billing/webhook/stripe
                </span>
              </>
            )}
          </p>
        </div>
      </section>

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-md border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Subscribers Management Table */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#ECE8DE] dark:border-[#22222A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold">
              Gestão de Assinantes &amp; Ativação Manual (Pix)
            </h2>
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">
              Altere o plano mensal de qualquer conta para liberar limites imediatamente após
              confirmação de Pix ou contrato.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#78746A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome ou e-mail..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] w-56 focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>
            <button
              type="button"
              onClick={() => onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#ECE8DE] dark:border-[#22222A] bg-[#FAF8F4] dark:bg-[#17171C] text-[#54514A] dark:text-[#B0ABA1]">
                <th className="py-3 px-5 font-semibold">Usuário</th>
                <th className="py-3 px-4 font-semibold">Uso (Roteiros · IA/mês)</th>
                <th className="py-3 px-4 font-semibold">Plano Mensal</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Vigência / Termos</th>
                <th className="py-3 px-5 font-semibold text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {filtered.map((sub) => {
                const draft = draftPlans[sub.id] || {
                  planTier: sub.planTier,
                  planStatus: sub.planStatus,
                };
                const changed =
                  draft.planTier !== sub.planTier || draft.planStatus !== sub.planStatus;
                const isSaving = savingUserId === sub.id;

                return (
                  <tr key={sub.id} className="hover:bg-[#FAF8F4]/70 dark:hover:bg-[#17171C]/60">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#141413] dark:text-[#F2EFE9]">{sub.name}</p>
                      <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                        {sub.email} · {sub.role === 'admin' ? 'Admin' : 'Roteirista'}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#54514A] dark:text-[#B0ABA1]">
                      {sub.scriptCount} rot. · {sub.monthlyAiQueries} IA
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={draft.planTier}
                        onChange={(e) =>
                          setDraftPlans((prev) => ({
                            ...prev,
                            [sub.id]: {
                              ...draft,
                              planTier: e.target.value as SubscriptionPlanTier,
                            },
                          }))
                        }
                        className="px-2.5 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#0D0D10]"
                      >
                        {(Object.keys(PLAN_LABELS) as SubscriptionPlanTier[]).map((tier) => (
                          <option key={tier} value={tier}>
                            {PLAN_LABELS[tier]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={draft.planStatus}
                        onChange={(e) =>
                          setDraftPlans((prev) => ({
                            ...prev,
                            [sub.id]: {
                              ...draft,
                              planStatus: e.target.value as SubscriptionPlanStatus,
                            },
                          }))
                        }
                        className="px-2.5 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#0D0D10]"
                      >
                        {(Object.keys(STATUS_LABELS) as SubscriptionPlanStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-[11px] text-[#78746A] dark:text-[#847F75]">
                      <p className="tabular-nums">
                        {sub.planCurrentPeriodEnd ? (
                          `Até ${new Date(sub.planCurrentPeriodEnd).toLocaleDateString('pt-BR')}`
                        ) : sub.freeTrialExpired ? (
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            Grátis 30d expirado
                          </span>
                        ) : sub.freeTrialDaysRemaining !== null ? (
                          `Teste 30d: ${sub.freeTrialDaysRemaining}d restantes`
                        ) : (
                          'Sem expiração (Admin)'
                        )}
                      </p>
                      <p>{sub.termsAcceptedAt ? 'Termos LGPD aceitos' : 'Aceite pendente'}</p>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        disabled={!changed || isSaving}
                        onClick={() => handleSaveUserPlan(sub.id, sub.planTier, sub.planStatus)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        {isSaving && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>Salvar</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Billing Events Audit Table */}
      {data.recentEvents.length > 0 && (
        <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#ECE8DE] dark:border-[#22222A]">
            <h3 className="font-display text-xl font-semibold">Eventos Recentes de Faturamento</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#ECE8DE] dark:border-[#22222A] bg-[#FAF8F4] dark:bg-[#17171C] text-[#54514A] dark:text-[#B0ABA1]">
                  <th className="py-2.5 px-5 font-semibold">Data/Hora</th>
                  <th className="py-2.5 px-4 font-semibold">Origem</th>
                  <th className="py-2.5 px-4 font-semibold">Evento</th>
                  <th className="py-2.5 px-4 font-semibold">Plano</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                {data.recentEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-[#78746A]">
                      {new Date(ev.createdAt).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 px-4">{ev.provider}</td>
                    <td className="py-2.5 px-4 font-mono">{ev.eventType}</td>
                    <td className="py-2.5 px-4 capitalize">{ev.planTier}</td>
                    <td className="py-2.5 px-4">{ev.status}</td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums">
                      R${' '}
                      {(ev.amountBrlCents / 100).toLocaleString('pt-BR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
