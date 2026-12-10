import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  RefreshCw,
  Search,
  Download,
  Radio,
  Pause,
  Cpu,
  Users,
  Activity,
} from 'lucide-react';
import type {
  TokenAuditModelCategory,
  TokenAuditMonthlyPoint,
  TokenAuditResponse,
} from '../types';

interface TokenAuditPanelProps {
  report: TokenAuditResponse;
  darkMode: boolean;
  loading: boolean;
  livePolling: boolean;
  monthsWindow: number;
  onToggleLivePolling: () => void;
  onMonthsChange: (months: number) => void;
  onRefresh: () => void;
}

type CurrencyMode = 'BRL' | 'USD';
type ModelFilter = 'all' | 'flash_lite' | 'flash_reasoning';

const CATEGORY_LABELS: Record<TokenAuditModelCategory, string> = {
  flash_lite: 'Flash Lite',
  flash_reasoning: 'Flash c/ Raciocínio',
  live_voice: 'Voz Live',
  embedding: 'Embeddings',
  other: 'Outro',
};

const OPERATION_LABELS: Record<string, string> = {
  chat: 'Chat Mentor',
  kb_chat: 'Chat Base RAG',
  analyze_scene: 'Análise de Cena',
  live_voice: 'Mentor por Voz',
  embedding: 'Embedding Busca',
};

function formatCompactTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

function formatTokens(value: number): string {
  return Math.round(value).toLocaleString('pt-BR');
}

function formatCost(usd: number, currency: CurrencyMode, fx: number): string {
  const amount = currency === 'BRL' ? usd * fx : usd;
  const prefix = currency === 'BRL' ? 'R$' : 'US$';
  const decimals = amount > 0 && amount < 0.01 ? 4 : 2;
  return `${prefix} ${amount.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function TokenAuditPanel({
  report,
  darkMode,
  loading,
  livePolling,
  monthsWindow,
  onToggleLivePolling,
  onMonthsChange,
  onRefresh,
}: TokenAuditPanelProps) {
  const [currency, setCurrency] = useState<CurrencyMode>('BRL');
  const [userSearch, setUserSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilter>('all');
  const [includeAuxiliaryInBar, setIncludeAuxiliaryInBar] = useState(true);

  const fx = report.referenceFxBrlPerUsd || 5.8;

  // Palette tuned for both Light Paper & Dark Studio themes
  const palette = useMemo(
    () => ({
      grid: darkMode ? '#24242C' : '#ECE8DE',
      axisText: darkMode ? '#9A958A' : '#78746A',
      flashLite: darkMode ? '#34D399' : '#237A5E',
      flashReasoning: darkMode ? '#D4A862' : '#9A6B2F',
      auxiliary: darkMode ? '#7C8BA1' : '#5B6B82',
      prompt: darkMode ? '#60A5FA' : '#2E629E',
      output: darkMode ? '#34D399' : '#237A5E',
      thinking: darkMode ? '#D4A862' : '#9A6B2F',
      tooltipBg: darkMode ? '#141418' : '#FFFFFF',
      tooltipBorder: darkMode ? '#2E2E37' : '#DFD9CC',
      tooltipText: darkMode ? '#F2EFE9' : '#141413',
      tooltipMuted: darkMode ? '#A19C92' : '#54514A',
    }),
    [darkMode]
  );

  const monthlyChartData = useMemo(
    () =>
      report.monthly.map((m) => ({
        ...m,
        auxiliaryTokens: m.liveVoiceTokens + m.embeddingTokens,
      })),
    [report.monthly]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return report.byUser.filter((u) => {
      if (modelFilter === 'flash_lite' && u.flashLiteTokens <= 0) return false;
      if (modelFilter === 'flash_reasoning' && u.flashReasoningTokens <= 0) return false;
      if (!q) return true;
      return (
        u.userName.toLowerCase().includes(q) ||
        (u.userEmail && u.userEmail.toLowerCase().includes(q))
      );
    });
  }, [report.byUser, userSearch, modelFilter]);

  const filteredEvents = useMemo(() => {
    if (modelFilter === 'all') return report.recentEvents;
    return report.recentEvents.filter((ev) => ev.modelCategory === modelFilter);
  }, [report.recentEvents, modelFilter]);

  const handleExportUsersCsv = () => {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = [
      'Usuário',
      'E-mail',
      'Chamadas',
      'Flash Lite (Tokens)',
      'Flash Lite (Chamadas)',
      'Flash c/ Raciocínio (Tokens)',
      'Flash c/ Raciocínio (Chamadas)',
      'Tokens de Raciocínio',
      'Voz Live (Tokens)',
      'Embeddings (Tokens)',
      'Total Tokens',
      `Custo Estimado (${currency})`,
      'Último Uso (ISO)',
    ];
    const rows = filteredUsers.map((u) => [
      u.userName,
      u.userEmail || '',
      u.calls,
      u.flashLiteTokens,
      u.flashLiteCalls,
      u.flashReasoningTokens,
      u.flashReasoningCalls,
      u.thinkingTokens,
      u.liveVoiceTokens,
      u.embeddingTokens,
      u.totalTokens,
      currency === 'BRL'
        ? (u.estimatedCostUsd * fx).toFixed(4)
        : u.estimatedCostUsd.toFixed(4),
      u.lastUsedAt,
    ]);
    const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `via-texto-auditoria-tokens-${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const updatedTimeStr = useMemo(() => {
    try {
      return new Date(report.generatedAt).toLocaleTimeString('pt-BR');
    } catch {
      return '--:--:--';
    }
  }, [report.generatedAt]);

  const hasAnyUsage = report.totals.totalCalls > 0;

  return (
    <div className="space-y-8">
      {/* Control Header Strip */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="font-display text-2xl font-semibold tracking-tight">
              Auditoria de Tokens em Tempo Real
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
              Atualizado às {updatedTimeStr}
            </span>
          </div>
          <p className="text-xs text-[#54514A] dark:text-[#B0ABA1]">
            Consumo real por usuário e família de modelo (Flash Lite vs. Flash com raciocínio) ·
            Cache LRU de embeddings:{' '}
            <span className="font-mono tabular-nums font-medium text-[#141413] dark:text-[#F2EFE9]">
              {report.embeddingCache.hits} hits / {report.embeddingCache.misses} misses (
              {report.embeddingCache.hitRatePct}%)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Rolling monthly window */}
          <div className="inline-flex items-center p-0.5 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0E0E11] text-xs font-mono">
            {[3, 6, 12].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMonthsChange(m)}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap cursor-pointer ${
                  monthsWindow === m
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110] font-semibold'
                    : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                {m}M
              </button>
            ))}
          </div>

          {/* Currency selector */}
          <div className="inline-flex items-center p-0.5 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0E0E11] text-xs font-mono">
            {(['BRL', 'USD'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap cursor-pointer ${
                  currency === cur
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110] font-semibold'
                    : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>

          {/* Live polling toggle */}
          <button
            type="button"
            onClick={onToggleLivePolling}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
              livePolling
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                : 'border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] text-[#54514A] dark:text-[#B0ABA1]'
            }`}
          >
            {livePolling ? <Radio className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{livePolling ? 'Ao vivo (15s)' : 'Pausado'}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={handleExportUsersCsv}
            disabled={filteredUsers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV Usuários</span>
          </button>
        </div>
      </section>

      {/* 4-Column Executive KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#78746A] dark:text-[#847F75]">
            <span>Total de Tokens Auditados</span>
            <Activity className="w-3.5 h-3.5" />
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums">
            {formatTokens(report.totals.totalTokens)}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
            In {formatCompactTokens(report.totals.promptTokens)} · Out{' '}
            {formatCompactTokens(report.totals.outputTokens)} · Racioc.{' '}
            {formatCompactTokens(report.totals.thinkingTokens)}
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#78746A] dark:text-[#847F75]">
            <span>Flash Lite (Rápido)</span>
            <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
              {report.totals.flashLiteSharePct}%
            </span>
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
            {formatTokens(report.totals.flashLiteTokens)}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
            {report.totals.flashLiteCalls.toLocaleString('pt-BR')} chamadas · gemini-3.1-flash-lite
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#78746A] dark:text-[#847F75]">
            <span>Flash c/ Raciocínio</span>
            <span className="font-mono text-[#9A6B2F] dark:text-[#D4A862] font-semibold tabular-nums">
              {report.totals.flashReasoningSharePct}%
            </span>
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums text-[#9A6B2F] dark:text-[#D4A862]">
            {formatTokens(report.totals.flashReasoningTokens)}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
            {report.totals.flashReasoningCalls.toLocaleString('pt-BR')} análises ·{' '}
            {formatCompactTokens(report.totals.thinkingTokens)} tokens thinking
          </p>
        </div>

        <div className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[#78746A] dark:text-[#847F75]">
            <span>Custo Est. ({currency}) &amp; Usuários</span>
            <Users className="w-3.5 h-3.5" />
          </div>
          <p className="font-display text-3xl font-semibold tabular-nums">
            {formatCost(report.totals.estimatedCostUsd, currency, fx)}
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
            {report.totals.activeUsersCount} usuários ativos ·{' '}
            {report.totals.totalCalls.toLocaleString('pt-BR')} chamadas totais
          </p>
        </div>
      </section>

      {/* Recharts Monthly Charts (2-Column Desktop Grid) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Monthly Flash Lite vs Flash with Reasoning */}
        <div className="lg:col-span-7 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-xl font-semibold">
                Consumo Mensal: Flash Lite vs. Flash c/ Raciocínio
              </h3>
              <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                Comparativo mensal de tokens consumidos nos últimos {monthsWindow} meses
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#54514A] dark:text-[#B0ABA1] cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={includeAuxiliaryInBar}
                onChange={(e) => setIncludeAuxiliaryInBar(e.target.checked)}
                className="accent-[#9A6B2F] dark:accent-[#D4A862] cursor-pointer"
              />
              <span>Exibir Voz/Embeddings</span>
            </label>
          </div>

          <div className="w-full h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyChartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: palette.axisText, fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactTokens}
                  tick={{ fill: palette.axisText, fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  cursor={{ fill: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(20,20,19,0.04)' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as TokenAuditMonthlyPoint & {
                      auxiliaryTokens: number;
                    };
                    return (
                      <div
                        style={{
                          backgroundColor: palette.tooltipBg,
                          borderColor: palette.tooltipBorder,
                          color: palette.tooltipText,
                        }}
                        className="rounded-md border px-3.5 py-2.5 shadow-sm text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-5 font-semibold border-b border-[#ECE8DE] dark:border-[#24242B] pb-1">
                          <span>{label}</span>
                          <span className="font-mono tabular-nums text-[#9A6B2F] dark:text-[#D4A862]">
                            {formatCost(row.estimatedCostUsd, currency, fx)}
                          </span>
                        </div>
                        <div className="space-y-1 font-mono tabular-nums text-[11px]">
                          <div className="flex items-center justify-between gap-4">
                            <span style={{ color: palette.flashLite }}>Flash Lite:</span>
                            <span>
                              {formatTokens(row.flashLiteTokens)} ({row.flashLiteCalls}x)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span style={{ color: palette.flashReasoning }}>Flash c/ Raciocínio:</span>
                            <span>
                              {formatTokens(row.flashReasoningTokens)} ({row.flashReasoningCalls}x)
                            </span>
                          </div>
                          {includeAuxiliaryInBar && (
                            <div className="flex items-center justify-between gap-4">
                              <span style={{ color: palette.auxiliary }}>Voz + Embeddings:</span>
                              <span>{formatTokens(row.auxiliaryTokens)}</span>
                            </div>
                          )}
                          <div
                            style={{ color: palette.tooltipMuted }}
                            className="flex items-center justify-between gap-4 pt-1 border-t border-[#ECE8DE] dark:border-[#24242B]"
                          >
                            <span>Total no mês:</span>
                            <span className="font-semibold text-[#141413] dark:text-[#F2EFE9]">
                              {formatTokens(row.totalTokens)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                  iconType="square"
                  iconSize={9}
                />
                <Bar
                  dataKey="flashLiteTokens"
                  name="Flash Lite"
                  fill={palette.flashLite}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={32}
                />
                <Bar
                  dataKey="flashReasoningTokens"
                  name="Flash c/ Raciocínio"
                  fill={palette.flashReasoning}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={32}
                />
                {includeAuxiliaryInBar && (
                  <Bar
                    dataKey="auxiliaryTokens"
                    name="Voz Live / Embeddings"
                    fill={palette.auxiliary}
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Monthly Token Composition (Input vs Output vs Thinking) */}
        <div className="lg:col-span-5 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] p-6 space-y-4">
          <div>
            <h3 className="font-display text-xl font-semibold">
              Composição Mensal de Tokens
            </h3>
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">
              Evolução de entrada (prompt), saída e raciocínio interno (thinking)
            </p>
          </div>

          <div className="w-full h-[290px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={monthlyChartData}
                margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: palette.axisText, fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={{ stroke: palette.grid }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactTokens}
                  tick={{ fill: palette.axisText, fontSize: 11, fontFamily: 'monospace' }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0]?.payload as TokenAuditMonthlyPoint;
                    const thinkingPct =
                      row.totalTokens > 0
                        ? Math.round((row.thinkingTokens / row.totalTokens) * 100)
                        : 0;
                    return (
                      <div
                        style={{
                          backgroundColor: palette.tooltipBg,
                          borderColor: palette.tooltipBorder,
                          color: palette.tooltipText,
                        }}
                        className="rounded-md border px-3.5 py-2.5 shadow-sm text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-4 font-semibold border-b border-[#ECE8DE] dark:border-[#24242B] pb-1">
                          <span>{label}</span>
                          <span className="font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
                            {row.calls} chamadas
                          </span>
                        </div>
                        <div className="space-y-1 font-mono tabular-nums text-[11px]">
                          <div className="flex items-center justify-between gap-4">
                            <span style={{ color: palette.prompt }}>Entrada (Prompt):</span>
                            <span>{formatTokens(row.promptTokens)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span style={{ color: palette.output }}>Saída (Resposta):</span>
                            <span>{formatTokens(row.outputTokens)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span style={{ color: palette.thinking }}>Raciocínio (Thinking):</span>
                            <span>
                              {formatTokens(row.thinkingTokens)} ({thinkingPct}%)
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
                  iconType="square"
                  iconSize={9}
                />
                <Area
                  type="monotone"
                  dataKey="promptTokens"
                  name="Entrada"
                  stackId="1"
                  stroke={palette.prompt}
                  fill={palette.prompt}
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="outputTokens"
                  name="Saída"
                  stackId="1"
                  stroke={palette.output}
                  fill={palette.output}
                  fillOpacity={0.25}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="thinkingTokens"
                  name="Raciocínio"
                  stackId="1"
                  stroke={palette.thinking}
                  fill={palette.thinking}
                  fillOpacity={0.35}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Per-User Consumption Breakdown Table */}
      <section className="rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-semibold">
              Consumo de Tokens por Usuário e Modelo
            </h3>
            <p className="text-xs text-[#78746A] dark:text-[#847F75]">
              Atribuição auditada por roteirista comparando uso de Flash Lite vs. Flash c/ Raciocínio
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Category filter */}
            <div className="inline-flex items-center p-0.5 rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0E0E11] text-xs">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'flash_lite', label: 'Flash Lite' },
                  { id: 'flash_reasoning', label: 'Flash c/ Raciocínio' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setModelFilter(opt.id)}
                  className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap cursor-pointer ${
                    modelFilter === opt.id
                      ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110] font-medium'
                      : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#78746A]" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Filtrar usuário..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-[#FAF8F4] dark:bg-[#0E0E11] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862] w-48"
              />
            </div>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <div className="px-6 py-8 text-xs text-[#78746A] dark:text-[#847F75]">
            {hasAnyUsage
              ? 'Nenhum usuário encontrado com os filtros aplicados.'
              : 'Nenhum consumo de tokens registrado ainda. Assim que um roteirista usar o Mentor IA (chat ou análise de cena), a Busca Semântica ou o Mentor por Voz, os números aparecerão aqui em tempo real.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                <tr>
                  <th className="px-6 py-3 font-medium">Usuário</th>
                  <th className="px-4 py-3 font-medium text-right">Chamadas</th>
                  <th className="px-4 py-3 font-medium text-right">Flash Lite</th>
                  <th className="px-4 py-3 font-medium text-right">Flash c/ Raciocínio</th>
                  <th className="px-4 py-3 font-medium text-right">Raciocínio</th>
                  <th className="px-4 py-3 font-medium text-right">Total Tokens</th>
                  <th className="px-4 py-3 font-medium text-right">Custo Est.</th>
                  <th className="px-6 py-3 font-medium text-right">Último Uso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                {filteredUsers.map((u) => (
                  <tr
                    key={u.userId}
                    className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                  >
                    <td className="px-6 py-3">
                      <p className="font-medium text-[#141413] dark:text-[#F2EFE9]">{u.userName}</p>
                      {u.userEmail && (
                        <p className="text-[11px] font-mono text-[#78746A] dark:text-[#847F75]">
                          {u.userEmail}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {u.calls.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      <div>{formatTokens(u.flashLiteTokens)}</div>
                      <div className="text-[10px] text-[#78746A] dark:text-[#847F75]">
                        {u.flashLiteCalls}x
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#9A6B2F] dark:text-[#D4A862]">
                      <div>{formatTokens(u.flashReasoningTokens)}</div>
                      <div className="text-[10px] text-[#78746A] dark:text-[#847F75]">
                        {u.flashReasoningCalls}x
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#54514A] dark:text-[#B0ABA1]">
                      {formatTokens(u.thinkingTokens)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                      {formatTokens(u.totalTokens)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatCost(u.estimatedCostUsd, currency, fx)}
                    </td>
                    <td className="px-6 py-3 text-right font-mono tabular-nums whitespace-nowrap text-[#78746A] dark:text-[#847F75]">
                      {new Date(u.lastUsedAt).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Model Summary + Live Event Stream */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Per-model breakdown */}
        <div className="lg:col-span-4 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#9A6B2F] dark:text-[#D4A862]" />
              <h3 className="font-display text-lg font-semibold">Por Modelo</h3>
            </div>
            <span className="text-[11px] font-mono text-[#78746A] dark:text-[#847F75]">
              {report.byModel.length} modelos
            </span>
          </div>
          {report.byModel.length === 0 ? (
            <div className="p-5 text-xs text-[#78746A] dark:text-[#847F75]">
              Aguardando chamadas aos modelos Gemini.
            </div>
          ) : (
            <div className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
              {report.byModel.map((m) => (
                <div key={m.model} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#141413] dark:text-[#F2EFE9]">
                      {CATEGORY_LABELS[m.category]}
                    </span>
                    <span className="text-xs font-mono tabular-nums font-semibold">
                      {formatCost(m.estimatedCostUsd, currency, fx)}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#78746A] dark:text-[#847F75]">
                    {m.model}
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#54514A] dark:text-[#B0ABA1] pt-0.5">
                    <span>{m.calls.toLocaleString('pt-BR')} chamadas</span>
                    <span>{formatTokens(m.totalTokens)} tokens</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live Stream of Latest Token Events */}
        <div className="lg:col-span-8 rounded-lg border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#DFD9CC] dark:border-[#24242B] flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold">
                Últimas Chamadas de Tokens (Tempo Real)
              </h3>
              <p className="text-xs text-[#78746A] dark:text-[#847F75]">
                Fluxo cronológico das últimas {filteredEvents.length} requisições auditadas
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#78746A] dark:text-[#847F75]">
              {livePolling ? 'Polling 15s ativo' : 'Atualização manual'}
            </span>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="px-6 py-8 text-xs text-[#78746A] dark:text-[#847F75]">
              Nenhum evento de consumo de tokens registrado para o filtro atual.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#FAF8F4] dark:bg-[#18181D] text-[#78746A] dark:text-[#847F75] border-b border-[#ECE8DE] dark:border-[#24242B]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Data / Hora</th>
                    <th className="px-3 py-2.5 font-medium">Usuário</th>
                    <th className="px-3 py-2.5 font-medium">Modelo</th>
                    <th className="px-3 py-2.5 font-medium">Operação</th>
                    <th className="px-3 py-2.5 font-medium text-right">In / Out</th>
                    <th className="px-3 py-2.5 font-medium text-right">Racioc.</th>
                    <th className="px-5 py-2.5 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8DE] dark:divide-[#202027]">
                  {filteredEvents.map((ev) => (
                    <tr
                      key={ev.id}
                      className="hover:bg-[#FAF8F4] dark:hover:bg-[#18181D] transition-colors"
                    >
                      <td className="px-5 py-2.5 font-mono tabular-nums whitespace-nowrap text-[#78746A] dark:text-[#847F75]">
                        {new Date(ev.createdAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-medium">
                        {ev.userName}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-medium ${
                            ev.modelCategory === 'flash_lite'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : ev.modelCategory === 'flash_reasoning'
                              ? 'text-[#9A6B2F] dark:text-[#D4A862]'
                              : 'text-[#54514A] dark:text-[#B0ABA1]'
                          }`}
                        >
                          {CATEGORY_LABELS[ev.modelCategory]}
                        </span>
                        <span className="block text-[10px] font-mono text-[#78746A] dark:text-[#847F75]">
                          {ev.model}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-[#54514A] dark:text-[#B0ABA1]">
                        {OPERATION_LABELS[ev.operation] || ev.operation}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap text-[#54514A] dark:text-[#B0ABA1]">
                        {formatCompactTokens(ev.promptTokens)} / {formatCompactTokens(ev.outputTokens)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {ev.thinkingTokens > 0 ? formatTokens(ev.thinkingTokens) : '—'}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums font-semibold">
                        {formatTokens(ev.totalTokens)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <p className="text-[11px] text-[#78746A] dark:text-[#847F75]">
        Estimativa de custos calculada com taxas de referência por 1M tokens (Flash Lite: US$ 0,10
        entrada / US$ 0,40 saída; Flash c/ Raciocínio: US$ 0,30 entrada / US$ 2,50 saída e
        raciocínio; câmbio de referência R$ {fx.toFixed(2)}/USD). Dados agregados diretamente da
        tabela de auditoria PostgreSQL.
      </p>
    </div>
  );
}
