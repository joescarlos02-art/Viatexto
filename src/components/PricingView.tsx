import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  CheckCircle2,
  Loader2,
  Moon,
  Sun,
  ArrowRight,
  GraduationCap,
  X,
  CreditCard,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import type {
  AuthUser,
  BillingStatusResponse,
  PublicPlansCatalog,
  PublicPlanTier,
} from '../types';

interface PricingViewProps {
  user: AuthUser | null;
  standaloneLocal?: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (
    view: 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation' | 'terms' | 'privacy'
  ) => void;
  onRequestAuth?: () => void;
}

type CurrencyCode = 'BRL' | 'USD';

function formatMoney(usd: number, currency: CurrencyCode, fx: number): string {
  const value = currency === 'BRL' ? usd * fx : usd;
  const prefix = currency === 'BRL' ? 'R$' : 'US$';
  return `${prefix} ${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPlanPrice(plan: PublicPlanTier, currency: CurrencyCode): string {
  const value = currency === 'BRL' ? plan.monthlyBrl : plan.monthlyUsd;
  const prefix = currency === 'BRL' ? 'R$' : 'US$';
  return `${prefix} ${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function isSafeHttpsUrl(raw: string | undefined | null): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatDatePtBr(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getStatusLabel(status: BillingStatusResponse['planStatus']): string {
  switch (status) {
    case 'active':
      return 'Ativa';
    case 'trialing':
      return 'Em avaliação';
    case 'past_due':
      return 'Pagamento pendente';
    case 'canceled':
      return 'Cancelada';
    default:
      return status;
  }
}

export function PricingView({
  user,
  standaloneLocal = false,
  darkMode,
  onToggleTheme,
  onNavigate,
  onRequestAuth,
}: PricingViewProps) {
  const [catalog, setCatalog] = useState<PublicPlansCatalog | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currency, setCurrency] = useState<CurrencyCode>('BRL');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [selectedPlan, setSelectedPlan] = useState<PublicPlanTier | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [checkoutBanner, setCheckoutBanner] = useState<'success' | 'canceled' | null>(null);
  const [termsChecked, setTermsChecked] = useState(false);
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('checkout');
      if (status === 'success' || status === 'canceled') {
        setCheckoutBanner(status);
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const catalogReq = apiFetch<PublicPlansCatalog>('/api/plans').catch(async () => {
      const staticRes = await fetch('./plans-catalog.json');
      if (!staticRes.ok) {
        throw new Error('Não foi possível carregar os planos no momento.');
      }
      return (await staticRes.json()) as PublicPlansCatalog;
    });
    const billingReq =
      user && !standaloneLocal
        ? apiFetch<BillingStatusResponse>('/api/billing/status').catch(() => null)
        : Promise.resolve(null);

    Promise.all([catalogReq, billingReq])
      .then(([catRes, billRes]) => {
        if (!active) return;
        setCatalog(catRes);
        if (billRes) {
          setBillingStatus(billRes);
          if (billRes.termsAcceptedAt) {
            setTermsChecked(true);
          }
        }
      })
      .catch((err: any) => {
        if (active) setError(err?.message || 'Não foi possível carregar os planos no momento.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id, standaloneLocal]);

  const fx = catalog?.referenceFxBrlPerUsd || 5.8;

  const handleSelectPlan = (plan: PublicPlanTier) => {
    if (plan.id === 'free') {
      if (user) {
        onNavigate('dashboard');
      } else {
        onRequestAuth?.();
      }
      return;
    }
    setCopiedEmail(false);
    setCheckoutNotice(null);
    setCheckoutError(null);
    if (billingStatus?.termsAcceptedAt) {
      setTermsChecked(true);
    }
    setSelectedPlan(plan);
  };

  const handleCopyContact = async () => {
    const email = catalog?.contactEmail || 'contato@viatexto.app.br';
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleStartCheckout = async () => {
    if (!selectedPlan || selectedPlan.id === 'free') return;
    if (!user) {
      onRequestAuth?.();
      return;
    }
    if (!termsChecked) {
      setCheckoutError(
        'Confirme que leu e concorda com os Termos de Uso e a Política de Privacidade (LGPD) antes de prosseguir.'
      );
      return;
    }

    setCheckoutSubmitting(true);
    setCheckoutError(null);
    setCheckoutNotice(null);

    try {
      if (!billingStatus?.termsAcceptedAt) {
        const accepted = await apiFetch<{ termsAcceptedAt: string }>('/api/billing/accept-terms', {
          method: 'POST',
        });
        setBillingStatus((prev) =>
          prev ? { ...prev, termsAcceptedAt: accepted.termsAcceptedAt } : prev
        );
      }

      const res = await apiFetch<{ checkoutUrl: string; sessionId: string }>(
        '/api/billing/checkout',
        {
          method: 'POST',
          body: JSON.stringify({ planId: selectedPlan.id }),
        }
      );

      if (isSafeHttpsUrl(res.checkoutUrl)) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      setCheckoutError('URL de checkout inválida retornada pelo servidor.');
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (
        msg.includes('STRIPE_NOT_CONFIGURED') ||
        msg.toLowerCase().includes('stripe') ||
        !billingStatus?.stripeConfigured
      ) {
        setCheckoutNotice(
          'O checkout automático por cartão será ativado assim que a chave Stripe for configurada no servidor. Enquanto isso, solicite a ativação imediata via Pix pelo e-mail abaixo.'
        );
      } else {
        setCheckoutError(msg || 'Não foi possível iniciar o checkout mensal no momento.');
      }
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    setPortalLoading(true);
    setPortalError(null);
    try {
      const res = await apiFetch<{ portalUrl: string }>('/api/billing/portal', {
        method: 'POST',
      });
      if (isSafeHttpsUrl(res.portalUrl)) {
        window.location.assign(res.portalUrl);
        return;
      }
      setPortalError('Não foi possível validar o link do portal de cobrança.');
    } catch (err: any) {
      setPortalError(err?.message || 'Não foi possível abrir o portal de assinatura.');
    } finally {
      setPortalLoading(false);
    }
  };

  const renderUsageMeter = (label: string, used: number, limit: number | null) => {
    const unlimited = limit === null;
    const pct = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(1, limit)) * 100));
    const nearLimit = !unlimited && pct >= 85;
    return (
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-[#54514A] dark:text-[#B0ABA1]">{label}</span>
          <span className="font-mono font-medium tabular-nums">
            {unlimited ? `${used} · Ilimitado` : `${used} / ${limit}`}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-sm bg-[#ECE8DE] dark:bg-[#23232A] overflow-hidden">
          <div
            className={`h-full transition-all ${
              unlimited
                ? 'bg-[#9A6B2F]/40 dark:bg-[#D4A862]/40 w-1/4'
                : nearLimit
                ? 'bg-amber-600 dark:bg-amber-500'
                : 'bg-[#9A6B2F] dark:bg-[#D4A862]'
            }`}
            style={unlimited ? undefined : { width: `${pct}%` }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone Architectural Top Bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 lg:px-14 py-[18.5px] border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#F5F2EB]/92 dark:bg-[#0B0B0D]/92 backdrop-blur-md">
        <button
          type="button"
          onClick={() => (user ? onNavigate('dashboard') : onRequestAuth?.())}
          aria-label="Via_texto — Início"
          className="inline-flex items-center shrink-0 cursor-pointer"
        >
          <BrandLogo className="h-12 sm:h-14 w-auto object-contain" />
        </button>

        <nav className="flex items-center gap-7 text-[12pt] font-medium">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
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
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onRequestAuth?.()}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Estúdio
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Planos
              </button>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkMode ? 'Claro' : 'Escuro'}</span>
          </button>
          {!user && (
            <button
              type="button"
              onClick={() => onRequestAuth?.()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Abrir Estúdio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-14 py-12 space-y-12">
        {/* Checkout Return Banners */}
        {checkoutBanner === 'success' && (
          <div className="rounded-lg border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 px-5 py-4 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="font-semibold text-emerald-950 dark:text-emerald-200">
                  Assinatura mensal confirmada com sucesso.
                </p>
                <p className="text-emerald-800 dark:text-emerald-300/90">
                  Seus novos limites de roteiros, Mentor IA e Base de Conhecimento já estão
                  liberados na sua conta Via_texto.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutBanner(null)}
              className="text-emerald-800 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {checkoutBanner === 'canceled' && (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-5 py-4 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="font-semibold text-amber-950 dark:text-amber-200">
                  Checkout cancelado antes da conclusão.
                </p>
                <p className="text-amber-800 dark:text-amber-300/90">
                  Nenhuma cobrança foi realizada. Você pode selecionar seu plano mensal novamente a
                  qualquer momento.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutBanner(null)}
              className="text-amber-800 dark:text-amber-300 hover:opacity-75 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Editorial Hero Header + Currency Control */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-8 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
              Planos Mensais em Reais · Sem fidelidade
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.06] [text-wrap:balance]">
              Invista na sua história com assinatura mensal transparente.
            </h1>
            <p className="text-sm sm:text-base text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
              Sem fidelidade e sem taxas ocultas. Teste grátis por 30 dias sem cartão de crédito e
              escolha o plano mensal ideal para sua escrita independente ou sala de roteiro.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-[#78746A] dark:text-[#847F75]">Moeda:</span>
            <div className="inline-flex items-center p-1 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] text-xs font-mono">
              {(['BRL', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={`px-3 py-1.5 rounded transition-colors whitespace-nowrap cursor-pointer ${
                    currency === cur
                      ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110] font-semibold'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Live Subscription & Monthly Usage Summary for Logged-In Users */}
        {user && !standaloneLocal && billingStatus && (
          <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#ECE8DE] dark:border-[#24242B]">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                  Sua Assinatura & Consumo do Mês
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="font-display text-2xl font-semibold">
                    {billingStatus.planName}
                  </h2>
                  <span className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
                    Situação:{' '}
                    <strong className="text-[#141413] dark:text-[#F2EFE9]">
                      {billingStatus.freeTrialExpired
                        ? 'Período de 30 dias encerrado'
                        : getStatusLabel(billingStatus.planStatus)}
                    </strong>
                    {billingStatus.planCurrentPeriodEnd &&
                      ` · Renova até ${formatDatePtBr(billingStatus.planCurrentPeriodEnd)}`}
                    {!billingStatus.planCurrentPeriodEnd &&
                      !billingStatus.freeTrialExpired &&
                      billingStatus.freeTrialDaysRemaining !== null &&
                      ` · ${billingStatus.freeTrialDaysRemaining} de ${billingStatus.freeTrialDaysTotal} dias gratuitos restantes${
                        billingStatus.freeTrialEndsAt
                          ? ` (até ${formatDatePtBr(billingStatus.freeTrialEndsAt)})`
                          : ''
                      }`}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {billingStatus.hasStripeCustomer && billingStatus.stripeConfigured && (
                  <button
                    type="button"
                    disabled={portalLoading}
                    onClick={handleOpenBillingPortal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {portalLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>Gerenciar assinatura / Cancelar</span>
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </button>
                )}
              </div>
            </div>

            {billingStatus.freeTrialExpired && (
              <div className="rounded-md border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                Seu período gratuito de 30 dias encerrou. Escolha um dos planos mensais abaixo (a
                partir de R$ 25,00/mês) para voltar a criar, editar roteiros e utilizar o Mentor IA.
                Seus roteiros já escritos seguem acessíveis para leitura e exportação.
              </div>
            )}

            {portalError && (
              <p className="text-xs text-red-700 dark:text-red-400">{portalError}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {renderUsageMeter(
                'Roteiros na nuvem',
                billingStatus.usage.cloudScripts,
                billingStatus.limits.maxCloudScripts
              )}
              {renderUsageMeter(
                'Consultas Mentor IA (mês)',
                billingStatus.usage.monthlyAiQueries,
                billingStatus.limits.maxMonthlyAiQueries
              )}
              {renderUsageMeter(
                'Documentos na Base',
                billingStatus.usage.kbDocuments,
                billingStatus.limits.maxKbDocuments
              )}
              {renderUsageMeter(
                'Pastas Google Drive',
                billingStatus.usage.driveFolders,
                billingStatus.limits.maxDriveFolders
              )}
            </div>
          </section>
        )}

        {loading ? (
          <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-12 text-center text-sm text-[#78746A] dark:text-[#847F75] inline-flex items-center justify-center gap-2 w-full">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Carregando tabela de planos...</span>
          </div>
        ) : error ? (
          <div className="p-4 rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : catalog ? (
          <>
            {/* 4-Column Monthly Plans Grid */}
            <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              {catalog.plans.map((plan) => {
                const isCurrentPlan = Boolean(
                  billingStatus &&
                    billingStatus.planTier === plan.id &&
                    billingStatus.planStatus === 'active'
                );

                return (
                  <article
                    key={plan.id}
                    className={`rounded-lg border bg-white dark:bg-[#131316] p-6 flex flex-col justify-between gap-6 ${
                      plan.recommended
                        ? 'border-[#9A6B2F] dark:border-[#D4A862] border-t-2'
                        : 'border-[#DFD9CC] dark:border-[#26262D]'
                    }`}
                  >
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-2xl font-semibold tracking-tight">
                            {plan.name.replace('Via_texto ', '')}
                          </h2>
                          {isCurrentPlan ? (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              Seu plano
                            </span>
                          ) : plan.recommended ? (
                            <span className="text-[11px] font-semibold text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap">
                              Mais escolhido
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed min-h-[34px]">
                          {plan.tagline}
                        </p>
                      </div>

                      {/* Monthly Price Display */}
                      <div className="pb-5 border-b border-[#ECE8DE] dark:border-[#24242B] space-y-1">
                        {plan.billingModel === 'free' ? (
                          <>
                            <div className="flex items-baseline gap-1.5">
                              <span className="font-mono text-3xl font-semibold tabular-nums">
                                Grátis
                              </span>
                              <span className="text-xs text-[#78746A] dark:text-[#847F75]">
                                / 30 dias
                              </span>
                            </div>
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                              Limitado a 30 dias corridos · sem cartão de crédito
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="flex items-baseline gap-1.5">
                              <span className="font-mono text-3xl font-semibold tabular-nums">
                                {formatPlanPrice(plan, currency)}
                              </span>
                              <span className="text-xs text-[#78746A] dark:text-[#847F75]">
                                /mês
                              </span>
                            </div>
                            {plan.marketReferenceMonthlyUsd > 0 && (
                              <p className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75] line-through">
                                Média mercado:{' '}
                                {formatMoney(plan.marketReferenceMonthlyUsd, currency, fx)}/mês
                              </p>
                            )}
                            <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
                              Assinatura mensal · cancele quando quiser
                            </p>
                          </>
                        )}
                      </div>

                      {/* AI Quota summary */}
                      <p className="text-[11px] leading-relaxed text-[#54514A] dark:text-[#B0ABA1]">
                        <span className="font-semibold text-[#141413] dark:text-[#F2EFE9]">
                          IA inclusa:{' '}
                        </span>
                        {plan.aiQuotaSummary}
                      </p>

                      {/* Features */}
                      <ul className="space-y-2.5 text-xs text-[#3C3A35] dark:text-[#D4D0C7]">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2 leading-snug">
                            <Check className="w-3.5 h-3.5 text-[#9A6B2F] dark:text-[#D4A862] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled={
                        isCurrentPlan || (plan.id === 'free' && Boolean(billingStatus?.freeTrialExpired))
                      }
                      onClick={() => handleSelectPlan(plan)}
                      className={`w-full py-2.5 px-4 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        plan.id === 'free' && billingStatus?.freeTrialExpired
                          ? 'border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 cursor-default'
                          : isCurrentPlan
                          ? 'border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 cursor-default'
                          : plan.recommended
                          ? 'bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer'
                          : 'border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#19191E] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] cursor-pointer'
                      }`}
                    >
                      {plan.id === 'free' && billingStatus?.freeTrialExpired
                        ? 'Período de 30 dias encerrado'
                        : isCurrentPlan
                        ? 'Plano Atual'
                        : plan.ctaLabel}
                    </button>
                  </article>
                );
              })}
            </section>

            {/* Educational Monthly Discount Callout */}
            <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <GraduationCap className="w-5 h-5 text-[#9A6B2F] dark:text-[#D4A862] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-semibold">
                    Programa Educacional ({catalog.educationDiscountPct}% OFF mensal)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1]">
                    Estudantes e docentes de cinema, audiovisual e escrita criativa contam com{' '}
                    {catalog.educationDiscountPct}% de desconto na mensalidade dos planos Roteirista
                    e Pro mediante comprovação acadêmica.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyContact}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedEmail ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>E-mail copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{catalog.contactEmail}</span>
                  </>
                )}
              </button>
            </section>

            {/* Complete Feature Comparison Table */}
            <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
              <div className="px-6 py-5 border-b border-[#DFD9CC] dark:border-[#24242B]">
                <h2 className="font-display text-2xl font-semibold">
                  Comparativo Detalhado de Recursos
                </h2>
                <p className="text-xs text-[#78746A] dark:text-[#847F75] mt-1">
                  Veja exatamente o que está incluído em cada plano mensal do Via_texto.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                    <tr>
                      <th className="px-6 py-3 font-medium">Recurso</th>
                      <th className="px-4 py-3 font-medium">Livre</th>
                      <th className="px-4 py-3 font-medium">Roteirista</th>
                      <th className="px-4 py-3 font-semibold text-[#9A6B2F] dark:text-[#D4A862]">
                        Pro
                      </th>
                      <th className="px-6 py-3 font-medium">Estúdio (5x)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                    {catalog.featureMatrix.map((row) => (
                      <tr
                        key={row.feature}
                        className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                      >
                        <td className="px-6 py-3 font-medium text-[#141413] dark:text-[#F2EFE9]">
                          {row.feature}
                        </td>
                        <td className="px-4 py-3 text-[#54514A] dark:text-[#B0ABA1]">{row.free}</td>
                        <td className="px-4 py-3 text-[#54514A] dark:text-[#B0ABA1]">
                          {row.writer}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#141413] dark:text-[#F2EFE9]">
                          {row.pro}
                        </td>
                        <td className="px-6 py-3 text-[#54514A] dark:text-[#B0ABA1]">
                          {row.studio}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* FAQ Section */}
            <section className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold">
                  Perguntas Frequentes
                </h2>
                <p className="text-xs sm:text-sm text-[#78746A] dark:text-[#847F75]">
                  Dúvidas comuns sobre cobrança mensal, modo offline, desconto educacional e
                  segurança do seu roteiro.
                </p>
              </div>

              <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                {catalog.faq.map((item, idx) => {
                  const isOpen = openFaqIdx === idx;
                  return (
                    <div key={item.question}>
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                        className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                      >
                        <span className="text-sm font-medium">{item.question}</span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#78746A] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-6 pb-5 text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <footer className="pt-6 border-t border-[#DFD9CC] dark:border-[#24242B] flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[11px] text-[#78746A] dark:text-[#847F75]">
              <p>
                Valores mensais em reais (câmbio de referência R$ {fx.toFixed(2)}/USD). Propostas
                corporativas ou produtoras:{' '}
                <span className="font-mono text-[#141413] dark:text-[#F2EFE9]">
                  {catalog.contactEmail}
                </span>
                .
              </p>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('terms')}
                  className="hover:text-[#141413] dark:hover:text-[#F2EFE9] underline underline-offset-2 cursor-pointer"
                >
                  Termos de Uso
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('privacy')}
                  className="hover:text-[#141413] dark:hover:text-[#F2EFE9] underline underline-offset-2 cursor-pointer"
                >
                  Política de Privacidade (LGPD)
                </button>
                {user?.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('presentation')}
                    className="hover:text-[#141413] dark:hover:text-[#F2EFE9] underline underline-offset-2 cursor-pointer"
                  >
                    Apresentação em PDF
                  </button>
                )}
              </div>
            </footer>
          </>
        ) : null}
      </main>

      {/* Plan Selection & Monthly Checkout Modal */}
      {selectedPlan && catalog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => !checkoutSubmitting && setSelectedPlan(null)}
        >
          <div
            className="max-w-md w-full rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 sm:p-7 space-y-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                  Assinatura Mensal Via_texto
                </p>
                <h3 className="font-display text-2xl font-semibold">{selectedPlan.name}</h3>
              </div>
              <button
                type="button"
                disabled={checkoutSubmitting}
                onClick={() => setSelectedPlan(null)}
                className="p-1 text-[#78746A] hover:text-[#141413] dark:hover:text-white cursor-pointer disabled:opacity-40"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-md border border-[#ECE8DE] dark:border-[#24242B] bg-[#FAF8F4] dark:bg-[#0E0E11] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#78746A] dark:text-[#847F75]">Modalidade</span>
                <span className="font-medium">Mensal recorrente (sem fidelidade)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#78746A] dark:text-[#847F75]">Valor ({currency})</span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {formatPlanPrice(selectedPlan, currency)}/mês
                </span>
              </div>
              {user && (
                <div className="flex items-center justify-between pt-1 border-t border-[#ECE8DE] dark:border-[#24242B]">
                  <span className="text-[#78746A] dark:text-[#847F75]">Conta</span>
                  <span className="font-mono text-[11px] truncate max-w-[220px]">{user.email}</span>
                </div>
              )}
            </div>

            {user && (
              <label className="flex items-start gap-2.5 text-xs text-[#54514A] dark:text-[#B0ABA1] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={termsChecked}
                  onChange={(e) => {
                    setTermsChecked(e.target.checked);
                    if (e.target.checked) setCheckoutError(null);
                  }}
                  className="mt-0.5 rounded border-[#CDC6B6] accent-[#9A6B2F] cursor-pointer"
                />
                <span className="leading-relaxed">
                  Li e concordo com os{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(null);
                      onNavigate('terms');
                    }}
                    className="font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                  >
                    Termos de Uso
                  </button>{' '}
                  e a{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(null);
                      onNavigate('privacy');
                    }}
                    className="font-medium text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                  >
                    Política de Privacidade (LGPD)
                  </button>
                  .
                </span>
              </label>
            )}

            {checkoutError && (
              <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                {checkoutError}
              </div>
            )}

            {(checkoutNotice || (user && billingStatus && !billingStatus.stripeConfigured)) && (
              <div className="rounded-md border border-[#DFD9CC] dark:border-[#2C2C35] bg-[#FAF8F4] dark:bg-[#0E0E11] p-3.5 space-y-2.5 text-xs text-[#54514A] dark:text-[#B0ABA1]">
                <p className="leading-relaxed">
                  {checkoutNotice ||
                    'O checkout automático por cartão entra no ar assim que a chave Stripe for adicionada em produção. Você já pode ativar sua assinatura mensal via Pix enviando seu e-mail de cadastro para:'}
                </p>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] font-mono">
                  <span className="truncate">{catalog.contactEmail}</span>
                  <button
                    type="button"
                    onClick={handleCopyContact}
                    className="inline-flex items-center gap-1 text-[#9A6B2F] dark:text-[#D4A862] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedEmail ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={checkoutSubmitting}
                onClick={() => setSelectedPlan(null)}
                className="px-4 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] cursor-pointer disabled:opacity-50"
              >
                Fechar
              </button>
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlan(null);
                    onRequestAuth?.();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer"
                >
                  <span>Entrar com Google para assinar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={checkoutSubmitting || !termsChecked}
                  onClick={handleStartCheckout}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {checkoutSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Iniciando checkout...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>Ir para Checkout Mensal</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

