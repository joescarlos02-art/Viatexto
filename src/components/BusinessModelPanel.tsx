import React, { useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import type { BusinessModelData, ViaTextoTierPlan } from '../types';

interface BusinessModelPanelProps {
  model: BusinessModelData;
  ownerEmail: string;
}

type CurrencyCode = 'BRL' | 'USD';
type BenchmarkBasis = 'market_avg' | 'lowest_competitor';

const SCALE_PRESETS = [
  {
    id: 'validation',
    label: 'Validação · 100 pagos',
    writer: 55,
    pro: 38,
    studio: 7,
    fixedCostUsd: 85,
  },
  {
    id: 'traction',
    label: 'Tração · 500 pagos',
    writer: 260,
    pro: 205,
    studio: 35,
    fixedCostUsd: 260,
  },
  {
    id: 'scale',
    label: 'Escala · 2.000 pagos',
    writer: 980,
    pro: 870,
    studio: 150,
    fixedCostUsd: 820,
  },
] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function BusinessModelPanel({ model, ownerEmail }: BusinessModelPanelProps) {
  const [currency, setCurrency] = useState<CurrencyCode>('BRL');
  const [basis, setBasis] = useState<BenchmarkBasis>('market_avg');
  const [fxRate, setFxRate] = useState<number>(model.referenceFxBrlPerUsd || 5.8);

  const initialWriterBrl = model.viaTextoPlans.find((p) => p.id === 'writer')?.viaTextoMonthlyBrl ?? 25;
  const initialProBrl = model.viaTextoPlans.find((p) => p.id === 'pro')?.viaTextoMonthlyBrl ?? 45;
  const initialStudioBrl = model.viaTextoPlans.find((p) => p.id === 'studio')?.viaTextoMonthlyBrl ?? 85;

  const [writerPriceBrl, setWriterPriceBrl] = useState<number>(initialWriterBrl);
  const [proPriceBrl, setProPriceBrl] = useState<number>(initialProBrl);
  const [studioPriceBrl, setStudioPriceBrl] = useState<number>(initialStudioBrl);

  // Interactive scale simulator state (100% monthly recurring plans)
  const [writerUsers, setWriterUsers] = useState<number>(120);
  const [proUsers, setProUsers] = useState<number>(95);
  const [studioTeams, setStudioTeams] = useState<number>(15);
  const [fixedCostUsd, setFixedCostUsd] = useState<number>(
    model.unitEconomicsAssumptions.infraBaseFixedMonthlyUsd || 65
  );
  const [monthlyChurnPct, setMonthlyChurnPct] = useState<number>(
    model.unitEconomicsAssumptions.defaultMonthlyChurnPct || 4.5
  );

  const formatMoney = (usdValue: number): string => {
    const converted = currency === 'BRL' ? usdValue * fxRate : usdValue;
    return new Intl.NumberFormat(currency === 'BRL' ? 'pt-BR' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(converted);
  };

  const formatCompactMoney = (usdValue: number): string => {
    const converted = currency === 'BRL' ? usdValue * fxRate : usdValue;
    return new Intl.NumberFormat(currency === 'BRL' ? 'pt-BR' : 'en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: converted >= 1000 ? 0 : 2,
    }).format(converted);
  };

  const formatPlanPrice = (priceBrl: number, priceUsd: number): string => {
    const amount = currency === 'BRL' ? priceBrl : priceUsd;
    return new Intl.NumberFormat(currency === 'BRL' ? 'pt-BR' : 'en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const getTierBaseUsd = (plan: ViaTextoTierPlan): number => {
    if (plan.billingModel === 'free') return 0;
    if (basis === 'lowest_competitor') {
      return plan.lowestCompetitorMonthlyUsd;
    }
    return plan.marketBaseMonthlyUsd;
  };

  const getPlanPriceBrl = (plan: ViaTextoTierPlan): number => {
    if (plan.id === 'writer') return writerPriceBrl;
    if (plan.id === 'pro') return proPriceBrl;
    if (plan.id === 'studio') return studioPriceBrl;
    return 0;
  };

  const computedPlans = useMemo(() => {
    const gwPct = model.unitEconomicsAssumptions.paymentGatewayPct / 100;
    const gwFixed = model.unitEconomicsAssumptions.paymentFixedFeeUsd;

    return model.viaTextoPlans.map((plan) => {
      const baseUsd = getTierBaseUsd(plan);
      const priceBrl = getPlanPriceBrl(plan);
      const priceUsd = priceBrl > 0 ? round2(priceBrl / fxRate) : 0;
      const savingsUsd = round2(Math.max(0, baseUsd - priceUsd));
      const effectiveDiscountPct =
        baseUsd > 0 && priceUsd > 0
          ? Math.max(0, Math.round(((baseUsd - priceUsd) / baseUsd) * 100))
          : 0;
      const gatewayFeeUsd = priceUsd > 0 ? round2(priceUsd * gwPct + gwFixed) : 0;
      const unitCogsUsd = round2(plan.estimatedCogsMonthlyUsd + gatewayFeeUsd);
      const netContributionUsd = round2(priceUsd - unitCogsUsd);
      const grossMarginPct =
        priceUsd > 0 ? Math.max(0, Math.round((netContributionUsd / priceUsd) * 100)) : 0;

      return {
        ...plan,
        baseUsd,
        priceBrl,
        priceUsd,
        savingsUsd,
        effectiveDiscountPct,
        gatewayFeeUsd,
        unitCogsUsd,
        netContributionUsd,
        grossMarginPct,
      };
    });
  }, [model, basis, fxRate, writerPriceBrl, proPriceBrl, studioPriceBrl]);

  const simulation = useMemo(() => {
    const writerPlan = computedPlans.find((p) => p.id === 'writer')!;
    const proPlan = computedPlans.find((p) => p.id === 'pro')!;
    const studioPlan = computedPlans.find((p) => p.id === 'studio')!;

    const mrrWriter = writerUsers * writerPlan.priceUsd;
    const mrrPro = proUsers * proPlan.priceUsd;
    const mrrStudio = studioTeams * studioPlan.priceUsd;
    const totalMrrUsd = round2(mrrWriter + mrrPro + mrrStudio);
    const totalArrUsd = round2(totalMrrUsd * 12);

    const variableCogsUsd = round2(
      writerUsers * writerPlan.unitCogsUsd +
        proUsers * proPlan.unitCogsUsd +
        studioTeams * studioPlan.unitCogsUsd
    );

    const totalCostUsd = round2(variableCogsUsd + fixedCostUsd);
    const netProfitMonthlyUsd = round2(totalMrrUsd - totalCostUsd);
    const grossMarginPct =
      totalMrrUsd > 0 ? Math.round(((totalMrrUsd - variableCogsUsd) / totalMrrUsd) * 100) : 0;
    const netMarginPct =
      totalMrrUsd > 0 ? Math.round((netProfitMonthlyUsd / totalMrrUsd) * 100) : 0;

    const totalRecurringAccounts = writerUsers + proUsers + studioTeams;
    const arpuUsd = totalRecurringAccounts > 0 ? round2(totalMrrUsd / totalRecurringAccounts) : 0;
    const avgContributionPerAccountUsd =
      totalRecurringAccounts > 0
        ? round2((totalMrrUsd - variableCogsUsd) / totalRecurringAccounts)
        : 0;

    const ltvUsd =
      monthlyChurnPct > 0 && avgContributionPerAccountUsd > 0
        ? round2(avgContributionPerAccountUsd / (monthlyChurnPct / 100))
        : 0;

    const breakEvenAccounts =
      avgContributionPerAccountUsd > 0
        ? Math.ceil(fixedCostUsd / avgContributionPerAccountUsd)
        : 0;

    return {
      totalMrrUsd,
      totalArrUsd,
      totalMonthlyRevenueUsd: totalMrrUsd,
      variableCogsUsd,
      totalCostUsd,
      netProfitMonthlyUsd,
      grossMarginPct,
      netMarginPct,
      totalRecurringAccounts,
      arpuUsd,
      ltvUsd,
      breakEvenAccounts,
    };
  }, [computedPlans, writerUsers, proUsers, studioTeams, fixedCostUsd, monthlyChurnPct]);

  const scaleRoadmapRows = useMemo(() => {
    const writerPlan = computedPlans.find((p) => p.id === 'writer')!;
    const proPlan = computedPlans.find((p) => p.id === 'pro')!;
    const studioPlan = computedPlans.find((p) => p.id === 'studio')!;

    return SCALE_PRESETS.map((preset) => {
      const mrr =
        preset.writer * writerPlan.priceUsd +
        preset.pro * proPlan.priceUsd +
        preset.studio * studioPlan.priceUsd;
      const variableCost =
        preset.writer * writerPlan.unitCogsUsd +
        preset.pro * proPlan.unitCogsUsd +
        preset.studio * studioPlan.unitCogsUsd;
      const netProfit = mrr - variableCost - preset.fixedCostUsd;
      const margin = mrr > 0 ? Math.round(((mrr - variableCost) / mrr) * 100) : 0;

      return {
        ...preset,
        totalPaid: preset.writer + preset.pro + preset.studio,
        mrrUsd: round2(mrr),
        arrUsd: round2(mrr * 12),
        totalRevenueUsd: round2(mrr),
        netProfitUsd: round2(netProfit),
        grossMarginPct: margin,
      };
    });
  }, [computedPlans]);

  const handleExportCsv = () => {
    const esc = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows: Array<Array<string | number>> = [
      ['Via_texto — Modelo de Negócio e Precificação Mensal em Reais'],
      ['Proprietário', ownerEmail, 'Câmbio USD/BRL', fxRate, 'Cadência', 'Somente Mensal'],
      [],
      ['BENCHMARK DE CONCORRENTES — REFERÊNCIA MENSAL (USD)'],
      ['Concorrente', 'Plano', 'Segmento', 'Valor Mensal (USD)', 'Diferenciais'],
      ...model.competitors.map((c) => [
        c.competitor,
        c.planName,
        c.segment,
        c.monthlyUsd.toFixed(2),
        c.highlights,
      ]),
      [],
      ['TABELA DE PLANOS MENSAIS VIA_TEXTO'],
      ['Plano', 'Público', 'Base Mercado Mensal (USD)', 'Via_texto (BRL)', 'Via_texto (USD)', 'Desconto vs Base', 'COGS Estimado (USD)', 'Margem Bruta %', 'Cota IA'],
      ...computedPlans.map((p) => [
        p.name,
        p.audience,
        p.baseUsd.toFixed(2),
        p.priceBrl.toFixed(2),
        p.priceUsd.toFixed(2),
        `${p.effectiveDiscountPct}%`,
        p.unitCogsUsd.toFixed(2),
        `${p.grossMarginPct}%`,
        p.aiQuotaSummary,
      ]),
      [],
      ['SIMULAÇÃO FINANCEIRA MENSAL ATUAL'],
      ['Métrica', 'Valor (USD)', 'Valor (BRL)'],
      ['MRR Recorrente', simulation.totalMrrUsd.toFixed(2), round2(simulation.totalMrrUsd * fxRate).toFixed(2)],
      ['ARR Anualizado', simulation.totalArrUsd.toFixed(2), round2(simulation.totalArrUsd * fxRate).toFixed(2)],
      ['Custo Variável (IA + Infra + Gateway)', simulation.variableCogsUsd.toFixed(2), round2(simulation.variableCogsUsd * fxRate).toFixed(2)],
      ['Lucro Líquido / mês', simulation.netProfitMonthlyUsd.toFixed(2), round2(simulation.netProfitMonthlyUsd * fxRate).toFixed(2)],
      ['Margem Bruta %', `${simulation.grossMarginPct}%`, `${simulation.grossMarginPct}%`],
      ['ARPU Mensal', simulation.arpuUsd.toFixed(2), round2(simulation.arpuUsd * fxRate).toFixed(2)],
      ['LTV Estimado', simulation.ltvUsd.toFixed(2), round2(simulation.ltvUsd * fxRate).toFixed(2)],
      ['Break-even (assinantes)', simulation.breakEvenAccounts, simulation.breakEvenAccounts],
    ];

    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `via-texto-modelo-negocio-mensal-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-8">
      {/* Owner-Only Confidentiality Header + Global Pricing Controls */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#ECE8DE] dark:border-[#24242B]">
          <div className="space-y-1">
            <p className="text-xs text-[#9A6B2F] dark:text-[#D4A862] font-medium">
              Painel Confidencial do Proprietário · {ownerEmail} · Invisível para usuários pagantes
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-balance">
              Modelo de Negócio Sustentável &amp; Precificação Mensal em Reais
            </h2>
            <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1] max-w-3xl">
              Análise interna comparativa de mercado frente a referências internacionais (WriterDuet, Celtx e Final Draft 13) com tabela mensal fixa em reais (
              <strong className="text-[#141413] dark:text-[#F2EFE9] font-mono tabular-nums">
                R$ {writerPriceBrl.toFixed(2).replace('.', ',')} / R$ {proPriceBrl.toFixed(2).replace('.', ',')} / R$ {studioPriceBrl.toFixed(2).replace('.', ',')}
              </strong>
              ) e margens protegidas por roteamento híbrido de IA.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-center"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar Estudo (.CSV)</span>
          </button>
        </div>

        {/* Interactive Parameter Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">

          {/* Benchmark Reference Basis */}
          <div className="space-y-1.5">
            <label className="block text-xs text-[#78746A] dark:text-[#847F75]">
              Base de Referência
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs">
              <button
                type="button"
                onClick={() => setBasis('market_avg')}
                className={`py-1.5 px-2 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  basis === 'market_avg'
                    ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                    : 'text-[#78746A] dark:text-[#847F75]'
                }`}
              >
                Média Mercado
              </button>
              <button
                type="button"
                onClick={() => setBasis('lowest_competitor')}
                className={`py-1.5 px-2 rounded font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  basis === 'lowest_competitor'
                    ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                    : 'text-[#78746A] dark:text-[#847F75]'
                }`}
              >
                Menor Rival
              </button>
            </div>
          </div>

          {/* Currency & FX */}
          <div className="space-y-1.5">
            <label className="block text-xs text-[#78746A] dark:text-[#847F75]">
              Moeda &amp; Câmbio (R$/US$)
            </label>
            <div className="flex items-center gap-2">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#EFECE4] dark:bg-[#1A1A20] text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setCurrency('BRL')}
                  className={`py-1.5 px-2.5 rounded font-medium transition-colors cursor-pointer ${
                    currency === 'BRL'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75]'
                  }`}
                >
                  BRL
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('USD')}
                  className={`py-1.5 px-2.5 rounded font-medium transition-colors cursor-pointer ${
                    currency === 'USD'
                      ? 'bg-white dark:bg-[#262630] text-[#141413] dark:text-white shadow-xs'
                      : 'text-[#78746A] dark:text-[#847F75]'
                  }`}
                >
                  USD
                </button>
              </div>
              <input
                type="number"
                step="0.05"
                min="1"
                max="15"
                value={fxRate}
                onChange={(e) => setFxRate(Math.max(1, Number(e.target.value) || 5.8))}
                aria-label="Cotação do dólar em reais"
                className="w-full px-2.5 py-2 text-xs font-mono tabular-nums rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>
          </div>

          {/* Direct Monthly BRL Price Override Controls */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="text-[#78746A] dark:text-[#847F75]">
                Preços Mensais (R$)
              </label>
              <button
                type="button"
                onClick={() => {
                  setWriterPriceBrl(initialWriterBrl);
                  setProPriceBrl(initialProBrl);
                  setStudioPriceBrl(initialStudioBrl);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#9A6B2F] dark:text-[#D4A862] hover:underline cursor-pointer"
                title="Restaurar tabela oficial R$ 25 / R$ 45 / R$ 85"
              >
                <RotateCcw className="w-3 h-3" />
                <span>25 / 45 / 85</span>
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                min={1}
                step={1}
                value={writerPriceBrl}
                onChange={(e) => setWriterPriceBrl(Math.max(1, Number(e.target.value) || 25))}
                aria-label="Preço Roteirista em reais"
                title="Roteirista (R$)"
                className="w-full px-2 py-2 text-xs font-mono tabular-nums rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
              <input
                type="number"
                min={1}
                step={1}
                value={proPriceBrl}
                onChange={(e) => setProPriceBrl(Math.max(1, Number(e.target.value) || 45))}
                aria-label="Preço Pro em reais"
                title="Pro (R$)"
                className="w-full px-2 py-2 text-xs font-mono tabular-nums rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
              <input
                type="number"
                min={1}
                step={1}
                value={studioPriceBrl}
                onChange={(e) => setStudioPriceBrl(Math.max(1, Number(e.target.value) || 85))}
                aria-label="Preço Estúdio em reais"
                title="Estúdio (R$)"
                className="w-full px-2 py-2 text-xs font-mono tabular-nums rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0D0D10] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Top 4 Executive KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">MRR Projetado (Simulador)</p>
          <p className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums">
            {formatCompactMoney(simulation.totalMrrUsd)}
          </p>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
            ARR: {formatCompactMoney(simulation.totalArrUsd)} · {simulation.totalRecurringAccounts} contas
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Lucro Líquido Mensal</p>
          <p
            className={`font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums ${
              simulation.netProfitMonthlyUsd >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-red-400'
            }`}
          >
            {formatCompactMoney(simulation.netProfitMonthlyUsd)}
          </p>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
            Margem líquida {simulation.netMarginPct}% · 100% recorrência mensal
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Margem Bruta SaaS</p>
          <p className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums text-[#9A6B2F] dark:text-[#D4A862]">
            {simulation.grossMarginPct}%
          </p>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
            COGS (IA + infra + gateway): {formatCompactMoney(simulation.variableCogsUsd)}
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <p className="text-xs text-[#78746A] dark:text-[#847F75]">Ponto de Equilíbrio &amp; LTV</p>
          <p className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums">
            {simulation.breakEvenAccounts}
          </p>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] tabular-nums">
            pagantes p/ break-even · LTV {formatCompactMoney(simulation.ltvUsd)}
          </p>
        </div>
      </section>

      {/* Market Benchmark Table: WriterDuet vs Celtx vs Final Draft 13 */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-semibold">
              Análise de Preços de Mercado — Base Comparativa
            </h3>
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">
              Preços públicos de referência consultados em pesquisa interna, convertidos na moeda ativa ({currency})
            </p>
          </div>
          <span className="text-xs text-[#78746A] dark:text-[#847F75] font-mono tabular-nums">
            Base real: {model.livePlatformBaseline.registeredUsers} usuários · {model.livePlatformBaseline.totalScripts} roteiros na plataforma
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
              <tr>
                <th className="px-6 py-3 font-medium">Concorrente</th>
                <th className="px-4 py-3 font-medium">Plano</th>
                <th className="px-4 py-3 font-medium text-right">Mensal ({currency})</th>
                <th className="px-6 py-3 font-medium">O que entrega</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {model.competitors.map((comp) => (
                <tr
                  key={`${comp.competitor}-${comp.planName}`}
                  className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                >
                  <td className="px-6 py-3 font-semibold whitespace-nowrap">{comp.competitor}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{comp.planName}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatMoney(comp.monthlyUsd)}/mês
                  </td>
                  <td className="px-6 py-3 text-[#54514A] dark:text-[#B0ABA1]">{comp.highlights}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-6 py-3 text-[11px] text-[#78746A] dark:text-[#847F75] border-t border-[#ECE8DE] dark:border-[#24242B] bg-[#FAF8F4]/60 dark:bg-[#151519]">
          Nota de isenção: WriterDuet, Celtx e Final Draft são marcas registradas de seus respectivos titulares, citadas neste painel administrativo interno exclusivamente para fins de referência de mercado, sem qualquer vínculo comercial ou endosso.
        </p>
      </section>

      {/* Via_texto Pricing Architecture */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-2xl font-semibold">
              Tabela de Preços Mensais Via_texto vs. {basis === 'market_avg' ? 'Média de Mercado' : 'Menor Oferta Rival'}
            </h3>
            <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1]">
              Estrutura sustentável com 4 camadas exclusivamente mensais em reais: Livre (grátis), Roteirista (R$ 25), Pro (R$ 45) e Estúdio (R$ 85).
            </p>
          </div>
          <p className="text-xs text-[#78746A] dark:text-[#847F75] font-mono tabular-nums">
            Educacional: {model.unitEconomicsAssumptions.educationDiscountPct}% OFF nas assinaturas mensais
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {computedPlans.map((plan) => (
            <article
              key={plan.id}
              className={`rounded-lg border bg-white dark:bg-[#131316] p-5 flex flex-col justify-between gap-5 ${
                plan.id === 'pro'
                  ? 'border-[#9A6B2F] dark:border-[#D4A862]'
                  : 'border-[#DFD9CC] dark:border-[#26262D]'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-[#9A6B2F] dark:text-[#D4A862]">
                    {plan.billingModel === 'free'
                      ? 'Aquisição PLG'
                      : `Mensal · -${plan.effectiveDiscountPct}% vs Base`}
                  </p>
                  <h4 className="font-display text-xl font-semibold">{plan.name}</h4>
                  <p className="text-xs text-[#78746A] dark:text-[#847F75] leading-snug">
                    {plan.audience}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#ECE8DE] dark:border-[#202027] space-y-1">
                  {plan.baseUsd > 0 && (
                    <p className="text-xs text-[#78746A] dark:text-[#847F75] font-mono tabular-nums">
                      Base: <span className="line-through">{formatMoney(plan.baseUsd)}</span>
                    </p>
                  )}
                  <p className="font-display text-3xl font-semibold font-mono tabular-nums">
                    {formatPlanPrice(plan.priceBrl, plan.priceUsd)}
                    {plan.billingModel === 'subscription' && (
                      <span className="text-xs font-sans font-normal text-[#78746A] dark:text-[#847F75]">
                        /mês
                      </span>
                    )}
                  </p>
                  {plan.savingsUsd > 0 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                      Economia cliente: {formatMoney(plan.savingsUsd)}/mês
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 text-xs text-[#54514A] dark:text-[#B0ABA1]">
                  <p className="font-medium text-[#141413] dark:text-[#F2EFE9]">
                    Cota IA: <span className="font-normal">{plan.aiQuotaSummary}</span>
                  </p>
                  <ul className="space-y-1.5 pt-1">
                    {plan.limits.map((lim) => (
                      <li key={lim} className="leading-snug">
                        · {lim}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-[#ECE8DE] dark:border-[#202027] space-y-1 text-[11px]">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-[#78746A] dark:text-[#847F75]">COGS unitário</span>
                  <span>{formatMoney(plan.unitCogsUsd)}</span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-[#78746A] dark:text-[#847F75]">Margem bruta</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {plan.billingModel === 'free' ? 'Funil PLG' : `${plan.grossMarginPct}%`}
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Interactive Unit Economics Simulator & 3-Stage Scalability Roadmap */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Interactive Financial Simulator */}
        <div className="lg:col-span-6 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#ECE8DE] dark:border-[#202027]">
            <div>
              <h3 className="font-display text-xl font-semibold">Simulador de Escala &amp; Lucro</h3>
              <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                Ajuste a base de pagantes para projetar receita, custos de IA e lucro mensal
              </p>
            </div>
          </div>

          {/* Quick Scenario Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {SCALE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setWriterUsers(preset.writer);
                  setProUsers(preset.pro);
                  setStudioTeams(preset.studio);
                  setFixedCostUsd(preset.fixedCostUsd);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5 block">
              <div className="flex justify-between">
                <span className="text-[#54514A] dark:text-[#B0ABA1]">Assinantes Roteirista</span>
                <span className="font-mono tabular-nums font-semibold">{writerUsers}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={5}
                value={writerUsers}
                onChange={(e) => setWriterUsers(Number(e.target.value))}
                className="w-full accent-[#9A6B2F] cursor-pointer"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between">
                <span className="text-[#54514A] dark:text-[#B0ABA1]">Assinantes Pro</span>
                <span className="font-mono tabular-nums font-semibold">{proUsers}</span>
              </div>
              <input
                type="range"
                min={0}
                max={2000}
                step={5}
                value={proUsers}
                onChange={(e) => setProUsers(Number(e.target.value))}
                className="w-full accent-[#9A6B2F] cursor-pointer"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between">
                <span className="text-[#54514A] dark:text-[#B0ABA1]">Salas / Estúdios (5 assentos)</span>
                <span className="font-mono tabular-nums font-semibold">{studioTeams}</span>
              </div>
              <input
                type="range"
                min={0}
                max={300}
                step={1}
                value={studioTeams}
                onChange={(e) => setStudioTeams(Number(e.target.value))}
                className="w-full accent-[#9A6B2F] cursor-pointer"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between">
                <span className="text-[#54514A] dark:text-[#B0ABA1]">Custo Fixo Mensal (Infra/Ops)</span>
                <span className="font-mono tabular-nums font-semibold">{formatCompactMoney(fixedCostUsd)}</span>
              </div>
              <input
                type="range"
                min={20}
                max={3000}
                step={10}
                value={fixedCostUsd}
                onChange={(e) => setFixedCostUsd(Number(e.target.value))}
                className="w-full accent-[#9A6B2F] cursor-pointer"
              />
            </label>

            <label className="space-y-1.5 block">
              <div className="flex justify-between">
                <span className="text-[#54514A] dark:text-[#B0ABA1]">Churn Mensal Estimado</span>
                <span className="font-mono tabular-nums font-semibold">{monthlyChurnPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={monthlyChurnPct}
                onChange={(e) => setMonthlyChurnPct(Number(e.target.value))}
                className="w-full accent-[#9A6B2F] cursor-pointer"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-[#ECE8DE] dark:border-[#202027] grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <p className="text-[#78746A] dark:text-[#847F75]">Receita Total / mês</p>
              <p className="font-mono tabular-nums font-semibold text-base">
                {formatCompactMoney(simulation.totalMonthlyRevenueUsd)}
              </p>
            </div>
            <div>
              <p className="text-[#78746A] dark:text-[#847F75]">Custo Total / mês</p>
              <p className="font-mono tabular-nums font-semibold text-base">
                {formatCompactMoney(simulation.totalCostUsd)}
              </p>
            </div>
            <div>
              <p className="text-[#78746A] dark:text-[#847F75]">ARPU Recorrente</p>
              <p className="font-mono tabular-nums font-semibold text-base">
                {formatMoney(simulation.arpuUsd)}
              </p>
            </div>
          </div>
        </div>

        {/* Right: 3-Stage Scalability Projection Table + Strategic Pillars */}
        <div className="lg:col-span-6 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-xl font-semibold">Projeção de Escala (3 Estágios)</h3>
              <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                Sustentabilidade financeira com planos mensais em reais (R$ {writerPriceBrl} / R$ {proPriceBrl} / R$ {studioPriceBrl})
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-y border-[#ECE8DE] dark:border-[#24242B]">
                  <tr>
                    <th className="py-2.5 pr-3 font-medium">Estágio</th>
                    <th className="py-2.5 px-2 font-medium text-right">MRR</th>
                    <th className="py-2.5 px-2 font-medium text-right">ARR</th>
                    <th className="py-2.5 px-2 font-medium text-right">Lucro/mês</th>
                    <th className="py-2.5 pl-2 font-medium text-right">Margem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027] font-mono tabular-nums">
                  {scaleRoadmapRows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-3 pr-3 font-sans font-medium whitespace-nowrap">
                        {row.label}
                      </td>
                      <td className="py-3 px-2 text-right whitespace-nowrap">
                        {formatCompactMoney(row.mrrUsd)}
                      </td>
                      <td className="py-3 px-2 text-right whitespace-nowrap">
                        {formatCompactMoney(row.arrUsd)}
                      </td>
                      <td className="py-3 px-2 text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400 font-semibold">
                        {formatCompactMoney(row.netProfitUsd)}
                      </td>
                      <td className="py-3 pl-2 text-right whitespace-nowrap">
                        {row.grossMarginPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#ECE8DE] dark:border-[#202027]">
            <h4 className="font-display text-lg font-semibold">Pilares de Sustentabilidade &amp; Escala</h4>
            <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {model.scalabilityPillars.map((pillar) => (
                <div key={pillar.index} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-xs font-semibold">
                    {pillar.index}. {pillar.title}
                  </p>
                  <p className="text-xs text-[#54514A] dark:text-[#B0ABA1] leading-relaxed">
                    {pillar.mechanism}
                  </p>
                  <p className="text-[11px] text-[#9A6B2F] dark:text-[#D4A862]">
                    Impacto: {pillar.financialImpact}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
