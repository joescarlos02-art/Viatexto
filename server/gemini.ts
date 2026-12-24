import { GoogleGenAI } from '@google/genai';
import { desc, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { adminLogs, users } from '../src/db/schema.ts';
import { logAdminEvent } from './db.ts';

export const GEMINI_MODELS = {
  FAST_CHAT: 'gemini-3.5-flash-lite',
  FALLBACK_CHAT: 'gemini-helium',
  SCENE_ANALYSIS: 'gemini-3.5-flash-lite',
  EMBEDDING: 'gemini-embedding-2',
} as const;

export type GeminiModelName = (typeof GEMINI_MODELS)[keyof typeof GEMINI_MODELS];

export type GenAiOperation = 'chat' | 'analyze_scene' | 'kb_chat' | 'embedding';

export interface GenAiUsageEntry {
  model: GeminiModelName;
  operation: GenAiOperation;
  userId?: string | null;
  promptTokens?: number;
  outputTokens?: number;
  thinkingTokens?: number;
  totalTokens?: number;
  thinkingLevel?: string;
  durationSec?: number;
}

export interface GenAiModelUsageRow {
  model: string;
  calls: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  operations: string[];
}

export interface GenAiUsageSummary {
  totalCalls: number;
  totalTokens: number;
  byModel: GenAiModelUsageRow[];
  routing: {
    chat: string;
    kbChat: string;
    sceneAnalysis: string;
    embedding: string;
  };
  embeddingCache: {
    hits: number;
    misses: number;
    size: number;
    hitRatePct: number;
  };
}

let cachedClient: GoogleGenAI | null = null;
let cachedClientKey: string | null = null;

function requireGeminiApiKey(): string {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    console.error('[Via_texto GenAI] GEMINI_API_KEY não configurada no servidor.');
    throw new Error('O Mentor IA está temporariamente indisponível no momento. Tente novamente em breve.');
  }
  return apiKey;
}

export class GeminiServiceError extends Error {
  readonly statusCode: number;
  readonly code: 'RATE_LIMIT' | 'QUOTA_EXHAUSTED' | 'UNAVAILABLE' | 'AUTH_ERROR' | 'UPSTREAM_ERROR';

  constructor(
    message: string,
    statusCode: number,
    code: 'RATE_LIMIT' | 'QUOTA_EXHAUSTED' | 'UNAVAILABLE' | 'AUTH_ERROR' | 'UPSTREAM_ERROR'
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getRawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err ?? '');
  }
}

export function getGeminiErrorStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const candidate = err as { status?: unknown; code?: unknown };
    if (typeof candidate.status === 'number' && Number.isFinite(candidate.status)) {
      return candidate.status;
    }
    if (typeof candidate.code === 'number' && Number.isFinite(candidate.code)) {
      return candidate.code;
    }
  }
  const raw = getRawErrorMessage(err);
  const match = raw.match(/"code"\s*:\s*(\d{3})|\b(400|401|403|404|429|500|502|503|504)\b/);
  if (match) {
    const parsed = Number(match[1] || match[2]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function isGeminiQuotaExhaustedPermanently(err: unknown): boolean {
  const lower = getRawErrorMessage(err).toLowerCase();
  if (
    lower.includes('limit: 0') ||
    lower.includes('limit:0') ||
    lower.includes('"limit":"0"') ||
    lower.includes('billing') ||
    lower.includes('requestsperday') ||
    lower.includes('per_day') ||
    lower.includes('per day') ||
    lower.includes('daily quota') ||
    lower.includes('exceeded your current quota')
  ) {
    return true;
  }
  return false;
}

export function isGeminiAuthError(err: unknown): boolean {
  const status = getGeminiErrorStatus(err);
  if (status === 401 || status === 403) return true;
  const lower = getRawErrorMessage(err).toLowerCase();
  return (
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('access_token_type_unsupported')
  );
}

export function isGeminiRateLimitOrUnavailable(err: unknown): boolean {
  const status = getGeminiErrorStatus(err);
  if (status === 429 || status === 503 || status === 504) return true;
  const lower = getRawErrorMessage(err).toLowerCase();
  return (
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded')
  );
}

export function isGeminiRetryableError(err: unknown): boolean {
  if (isGeminiAuthError(err) || isGeminiQuotaExhaustedPermanently(err)) {
    return false;
  }
  const status = getGeminiErrorStatus(err);
  if (status === 400 || status === 404) {
    return false;
  }
  return isGeminiRateLimitOrUnavailable(err);
}

function parseRetryDelayMs(err: unknown, maxDelayMs: number): number | null {
  const raw = getRawErrorMessage(err);
  const match = raw.match(/retry(?:delay["']?\s*[:=]\s*["']?|\s+in\s+)(\d+(?:\.\d+)?)\s*s/i);
  if (!match) return null;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.min(maxDelayMs, Math.round(seconds * 1000));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withGeminiRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: {
    maxRetries?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    contextLabel?: string;
  } = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 900;
  const maxDelayMs = options.maxDelayMs ?? 4500;
  const label = options.contextLabel ?? 'GenAI';

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation(attempt);
    } catch (err: unknown) {
      lastError = err;
      if (attempt >= maxRetries || !isGeminiRetryableError(err)) {
        throw err;
      }
      const serverHintMs = parseRetryDelayMs(err, maxDelayMs);
      const jitterMs = Math.floor(Math.random() * 250);
      const expDelayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt) + jitterMs);
      const waitMs = serverHintMs !== null ? Math.max(serverHintMs, baseDelayMs) : expDelayMs;
      console.warn(
        `[Via_texto ${label}] Tentativa ${attempt + 1}/${maxRetries + 1} recebeu erro transitório (${getGeminiErrorStatus(err) ?? 'network'}). Nova tentativa em ${waitMs}ms.`
      );
      await sleep(waitMs);
    }
  }
  throw lastError;
}

export function createGeminiServiceError(
  err: unknown,
  contextLabel = 'Mentor IA'
): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const raw = getRawErrorMessage(err);
  const status = getGeminiErrorStatus(err);
  console.error(`[Via_texto ${contextLabel}] Gemini API error (status=${status ?? 'n/a'}):`, err);

  const lower = raw.toLowerCase();

  if (isGeminiAuthError(err)) {
    return new GeminiServiceError(
      'O Mentor IA está temporariamente indisponível neste ambiente. Tente novamente em breve.',
      503,
      'AUTH_ERROR'
    );
  }

  if (isGeminiQuotaExhaustedPermanently(err)) {
    return new GeminiServiceError(
      'A cota da API do Mentor IA foi atingida para este plano. Verifique a cota ou o faturamento configurado no servidor, ou tente novamente após a renovação do limite.',
      429,
      'QUOTA_EXHAUSTED'
    );
  }

  if (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return new GeminiServiceError(
      'O Mentor IA atingiu o limite temporário de solicitações por minuto. Aguarde alguns segundos e tente novamente.',
      429,
      'RATE_LIMIT'
    );
  }

  if (
    status === 503 ||
    status === 504 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded')
  ) {
    return new GeminiServiceError(
      'O serviço do Mentor IA está temporariamente sobrecarregado. Tente novamente em instantes.',
      503,
      'UNAVAILABLE'
    );
  }

  return new GeminiServiceError(
    'Não foi possível consultar o Mentor IA no momento. Tente novamente em instantes.',
    500,
    'UPSTREAM_ERROR'
  );
}

export function formatUserFriendlyGeminiError(err: unknown, contextLabel = 'Mentor IA'): string {
  return createGeminiServiceError(err, contextLabel).message;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = requireGeminiApiKey();
  if (!cachedClient || cachedClientKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedClientKey = apiKey;
  }
  return cachedClient;
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export async function recordGenAiUsage(entry: GenAiUsageEntry): Promise<void> {
  const promptTokens = Math.max(0, Math.round(entry.promptTokens || 0));
  const outputTokens = Math.max(0, Math.round(entry.outputTokens || 0));
  const thinkingTokens = Math.max(0, Math.round(entry.thinkingTokens || 0));
  const totalTokens = Math.max(
    0,
    Math.round(entry.totalTokens || promptTokens + outputTokens + thinkingTokens)
  );

  const payload: Record<string, unknown> = {
    model: entry.model,
    operation: entry.operation,
    promptTokens,
    outputTokens,
    thinkingTokens,
    totalTokens,
  };
  if (entry.thinkingLevel) payload.thinkingLevel = entry.thinkingLevel;
  if (typeof entry.durationSec === 'number') {
    payload.durationSec = Math.max(0, Math.round(entry.durationSec));
  }

  try {
    await logAdminEvent('genai_usage', JSON.stringify(payload), entry.userId ?? null);
  } catch (err) {
    console.warn('[Via_texto GenAI] Failed to record genai_usage audit event:', err);
  }
}

export async function getGenAiUsageSummary(embeddingCache: {
  hits: number;
  misses: number;
  size: number;
}): Promise<GenAiUsageSummary> {
  const byModelMap = new Map<
    string,
    {
      model: string;
      calls: number;
      promptTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
      operations: Set<string>;
    }
  >();

  let totalCalls = 0;
  let totalTokens = 0;

  try {
    const rows = await db
      .select({ details: adminLogs.details })
      .from(adminLogs)
      .where(eq(adminLogs.eventType, 'genai_usage'))
      .orderBy(desc(adminLogs.createdAt))
      .limit(1000);

    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.details) as Partial<GenAiUsageEntry> & { model?: string };
        const model = typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model : 'unknown';
        const op = typeof parsed.operation === 'string' ? parsed.operation : 'other';
        const pTok = Number(parsed.promptTokens || 0);
        const oTok = Number(parsed.outputTokens || 0);
        const thTok = Number(parsed.thinkingTokens || 0);
        const tot = Number(parsed.totalTokens || pTok + oTok + thTok);

        let bucket = byModelMap.get(model);
        if (!bucket) {
          bucket = {
            model,
            calls: 0,
            promptTokens: 0,
            outputTokens: 0,
            thinkingTokens: 0,
            totalTokens: 0,
            operations: new Set<string>(),
          };
          byModelMap.set(model, bucket);
        }
        bucket.calls += 1;
        bucket.promptTokens += pTok;
        bucket.outputTokens += oTok;
        bucket.thinkingTokens += thTok;
        bucket.totalTokens += tot;
        bucket.operations.add(op);

        totalCalls += 1;
        totalTokens += tot;
      } catch {
        // Ignore malformed legacy log entries
      }
    }
  } catch (err) {
    console.error('[Via_texto GenAI] Failed to aggregate usage summary:', err);
  }

  const byModel: GenAiModelUsageRow[] = Array.from(byModelMap.values())
    .map((b) => ({
      model: b.model,
      calls: b.calls,
      promptTokens: b.promptTokens,
      outputTokens: b.outputTokens,
      thinkingTokens: b.thinkingTokens,
      totalTokens: b.totalTokens,
      operations: Array.from(b.operations),
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const cacheTotal = embeddingCache.hits + embeddingCache.misses;
  const hitRatePct = cacheTotal > 0 ? Math.round((embeddingCache.hits / cacheTotal) * 100) : 0;

  return {
    totalCalls,
    totalTokens,
    byModel,
    routing: {
      chat: `${GEMINI_MODELS.FAST_CHAT} (MINIMAL)`,
      kbChat: `${GEMINI_MODELS.FAST_CHAT} (MINIMAL)`,
      sceneAnalysis: `${GEMINI_MODELS.SCENE_ANALYSIS} (MINIMAL)`,
      embedding: `${GEMINI_MODELS.EMBEDDING} (cache LRU)`,
    },
    embeddingCache: {
      ...embeddingCache,
      hitRatePct,
    },
  };
}

export type TokenAuditModelCategory =
  | 'flash_lite'
  | 'flash_reasoning'
  | 'embedding'
  | 'other';

const PT_MONTH_ABBR = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

const REFERENCE_FX_BRL_PER_USD = 5.8;

/**
 * Reference per-1M-token USD pricing used for cost auditing across model families.
 */
const MODEL_RATES_PER_MILLION_USD: Record<
  TokenAuditModelCategory,
  { input: number; output: number; thinking: number }
> = {
  flash_lite: { input: 0.1, output: 0.4, thinking: 0.4 },
  flash_reasoning: { input: 0.3, output: 2.5, thinking: 2.5 },
  embedding: { input: 0.05, output: 0.05, thinking: 0.05 },
  other: { input: 0.25, output: 1.5, thinking: 1.5 },
};

function classifyModelCategory(model: string, thinkingTokens: number): TokenAuditModelCategory {
  const normalized = model.toLowerCase();
  if (normalized.includes('embedding')) return 'embedding';
  if (normalized.includes('flash-lite')) return 'flash_lite';
  if (
    normalized.includes('hydrogen') ||
    normalized.includes('pro') ||
    (normalized.includes('flash') && !normalized.includes('flash-lite')) ||
    thinkingTokens > 0
  ) {
    return 'flash_reasoning';
  }
  return 'other';
}

function getModelDisplayLabel(model: string, category: TokenAuditModelCategory): string {
  switch (category) {
    case 'flash_lite':
      return `Flash Lite (${model})`;
    case 'flash_reasoning':
      return `Flash c/ Raciocínio (${model})`;
    case 'embedding':
      return `Embeddings (${model})`;
    default:
      return model;
  }
}

function estimateUsageCostUsd(
  category: TokenAuditModelCategory,
  promptTokens: number,
  outputTokens: number,
  thinkingTokens: number
): number {
  const rate = MODEL_RATES_PER_MILLION_USD[category];
  return (
    (promptTokens * rate.input + outputTokens * rate.output + thinkingTokens * rate.thinking) /
    1_000_000
  );
}

function buildRecentMonthKeys(monthsBack: number): Array<{ month: string; label: string }> {
  const now = new Date();
  const result: Array<{ month: string; label: string }> = [];
  for (let i = monthsBack - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const shortYear = String(yyyy).slice(-2);
    result.push({
      month: `${yyyy}-${mm}`,
      label: `${PT_MONTH_ABBR[d.getUTCMonth()]}/${shortYear}`,
    });
  }
  return result;
}

export async function getTokenAuditReport(
  embeddingCache: { hits: number; misses: number; size: number },
  monthsBack = 6
) {
  const clampedMonths = Math.min(12, Math.max(3, Math.round(monthsBack || 6)));
  const monthSkeleton = buildRecentMonthKeys(clampedMonths);
  const monthlyMap = new Map(
    monthSkeleton.map((m) => [
      m.month,
      {
        month: m.month,
        label: m.label,
        flashLiteTokens: 0,
        flashLiteCalls: 0,
        flashReasoningTokens: 0,
        flashReasoningCalls: 0,
        flashReasoningThinkingTokens: 0,
        embeddingTokens: 0,
        promptTokens: 0,
        outputTokens: 0,
        thinkingTokens: 0,
        totalTokens: 0,
        calls: 0,
        estimatedCostUsd: 0,
      },
    ])
  );

  const byUserMap = new Map<
    string,
    {
      userId: string;
      userName: string;
      userEmail: string | null;
      calls: number;
      flashLiteCalls: number;
      flashLiteTokens: number;
      flashReasoningCalls: number;
      flashReasoningTokens: number;
      thinkingTokens: number;
      embeddingTokens: number;
      promptTokens: number;
      outputTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
      lastUsedAt: string;
    }
  >();

  const byModelMap = new Map<
    string,
    {
      model: string;
      category: TokenAuditModelCategory;
      label: string;
      calls: number;
      promptTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >();

  const recentEvents: Array<{
    id: string;
    createdAt: string;
    userId: string | null;
    userName: string;
    userEmail: string | null;
    model: string;
    modelCategory: TokenAuditModelCategory;
    operation: string;
    promptTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    thinkingLevel: string | null;
    durationSec: number | null;
    estimatedCostUsd: number;
  }> = [];

  let totalCalls = 0;
  let totalTokens = 0;
  let promptTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let flashLiteCalls = 0;
  let flashLiteTokens = 0;
  let flashReasoningCalls = 0;
  let flashReasoningTokens = 0;
  let embeddingTokens = 0;
  let estimatedCostUsd = 0;

  try {
    const rows = await db
      .select({
        id: adminLogs.id,
        userId: adminLogs.userId,
        details: adminLogs.details,
        createdAt: adminLogs.createdAt,
        userName: users.name,
        userEmail: users.email,
      })
      .from(adminLogs)
      .leftJoin(users, eq(users.id, adminLogs.userId))
      .where(eq(adminLogs.eventType, 'genai_usage'))
      .orderBy(desc(adminLogs.createdAt))
      .limit(5000);

    for (const row of rows) {
      let parsed: Partial<GenAiUsageEntry> & { model?: string };
      try {
        parsed = JSON.parse(row.details) as Partial<GenAiUsageEntry> & { model?: string };
      } catch {
        continue;
      }

      const model =
        typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : 'unknown';
      const operation = typeof parsed.operation === 'string' ? parsed.operation : 'other';
      const pTok = Math.max(0, Number(parsed.promptTokens || 0));
      const oTok = Math.max(0, Number(parsed.outputTokens || 0));
      const thTok = Math.max(0, Number(parsed.thinkingTokens || 0));
      const tot = Math.max(0, Number(parsed.totalTokens || pTok + oTok + thTok));
      const category = classifyModelCategory(model, thTok);
      const costUsd = estimateUsageCostUsd(category, pTok, oTok, thTok);

      totalCalls += 1;
      totalTokens += tot;
      promptTokens += pTok;
      outputTokens += oTok;
      thinkingTokens += thTok;
      estimatedCostUsd += costUsd;

      if (category === 'flash_lite') {
        flashLiteCalls += 1;
        flashLiteTokens += tot;
      } else if (category === 'flash_reasoning') {
        flashReasoningCalls += 1;
        flashReasoningTokens += tot;
      } else if (category === 'embedding') {
        embeddingTokens += tot;
      }

      // Monthly bucket (if within requested rolling window)
      const monthKey = typeof row.createdAt === 'string' ? row.createdAt.slice(0, 7) : '';
      const monthBucket = monthlyMap.get(monthKey);
      if (monthBucket) {
        monthBucket.calls += 1;
        monthBucket.promptTokens += pTok;
        monthBucket.outputTokens += oTok;
        monthBucket.thinkingTokens += thTok;
        monthBucket.totalTokens += tot;
        monthBucket.estimatedCostUsd += costUsd;
        if (category === 'flash_lite') {
          monthBucket.flashLiteCalls += 1;
          monthBucket.flashLiteTokens += tot;
        } else if (category === 'flash_reasoning') {
          monthBucket.flashReasoningCalls += 1;
          monthBucket.flashReasoningTokens += tot;
          monthBucket.flashReasoningThinkingTokens += thTok;
        } else if (category === 'embedding') {
          monthBucket.embeddingTokens += tot;
        }
      }

      // Per-user aggregation
      const userKey = row.userId || '__system__';
      const displayName = row.userName || (row.userId ? `Usuário (${row.userId.slice(0, 6)})` : 'Sistema / Background');
      let userBucket = byUserMap.get(userKey);
      if (!userBucket) {
        userBucket = {
          userId: userKey,
          userName: displayName,
          userEmail: row.userEmail ?? null,
          calls: 0,
          flashLiteCalls: 0,
          flashLiteTokens: 0,
          flashReasoningCalls: 0,
          flashReasoningTokens: 0,
          thinkingTokens: 0,
          embeddingTokens: 0,
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          lastUsedAt: row.createdAt,
        };
        byUserMap.set(userKey, userBucket);
      }
      userBucket.calls += 1;
      userBucket.promptTokens += pTok;
      userBucket.outputTokens += oTok;
      userBucket.thinkingTokens += thTok;
      userBucket.totalTokens += tot;
      userBucket.estimatedCostUsd += costUsd;
      if (category === 'flash_lite') {
        userBucket.flashLiteCalls += 1;
        userBucket.flashLiteTokens += tot;
      } else if (category === 'flash_reasoning') {
        userBucket.flashReasoningCalls += 1;
        userBucket.flashReasoningTokens += tot;
      } else if (category === 'embedding') {
        userBucket.embeddingTokens += tot;
      }
      if (row.createdAt > userBucket.lastUsedAt) {
        userBucket.lastUsedAt = row.createdAt;
      }

      // Per-model aggregation
      let modelBucket = byModelMap.get(model);
      if (!modelBucket) {
        modelBucket = {
          model,
          category,
          label: getModelDisplayLabel(model, category),
          calls: 0,
          promptTokens: 0,
          outputTokens: 0,
          thinkingTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
        };
        byModelMap.set(model, modelBucket);
      }
      modelBucket.calls += 1;
      modelBucket.promptTokens += pTok;
      modelBucket.outputTokens += oTok;
      modelBucket.thinkingTokens += thTok;
      modelBucket.totalTokens += tot;
      modelBucket.estimatedCostUsd += costUsd;

      // Live feed (first 35 rows are already newest-first)
      if (recentEvents.length < 35) {
        recentEvents.push({
          id: row.id,
          createdAt: row.createdAt,
          userId: row.userId,
          userName: displayName,
          userEmail: row.userEmail ?? null,
          model,
          modelCategory: category,
          operation,
          promptTokens: pTok,
          outputTokens: oTok,
          thinkingTokens: thTok,
          totalTokens: tot,
          thinkingLevel: typeof parsed.thinkingLevel === 'string' ? parsed.thinkingLevel : null,
          durationSec: typeof parsed.durationSec === 'number' ? parsed.durationSec : null,
          estimatedCostUsd: Number(costUsd.toFixed(6)),
        });
      }
    }
  } catch (err) {
    console.error('[Via_texto GenAI] Failed to build token audit report:', err);
  }

  const flashPairTotal = flashLiteTokens + flashReasoningTokens;
  const flashLiteSharePct =
    flashPairTotal > 0 ? Math.round((flashLiteTokens / flashPairTotal) * 100) : 0;
  const flashReasoningSharePct =
    flashPairTotal > 0 ? Math.max(0, 100 - flashLiteSharePct) : 0;

  const monthly = Array.from(monthlyMap.values()).map((m) => ({
    ...m,
    estimatedCostUsd: Number(m.estimatedCostUsd.toFixed(6)),
  }));

  const byUser = Array.from(byUserMap.values())
    .map((u) => ({
      ...u,
      estimatedCostUsd: Number(u.estimatedCostUsd.toFixed(6)),
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const byModel = Array.from(byModelMap.values())
    .map((m) => ({
      ...m,
      estimatedCostUsd: Number(m.estimatedCostUsd.toFixed(6)),
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const cacheTotal = embeddingCache.hits + embeddingCache.misses;
  const hitRatePct = cacheTotal > 0 ? Math.round((embeddingCache.hits / cacheTotal) * 100) : 0;

  return {
    generatedAt: new Date().toISOString(),
    monthsWindow: clampedMonths,
    referenceFxBrlPerUsd: REFERENCE_FX_BRL_PER_USD,
    totals: {
      totalCalls,
      totalTokens,
      promptTokens,
      outputTokens,
      thinkingTokens,
      flashLiteCalls,
      flashLiteTokens,
      flashReasoningCalls,
      flashReasoningTokens,
      embeddingTokens,
      activeUsersCount: byUser.filter((u) => u.userId !== '__system__').length,
      flashLiteSharePct,
      flashReasoningSharePct,
      estimatedCostUsd: Number(estimatedCostUsd.toFixed(6)),
    },
    monthly,
    byUser,
    byModel,
    recentEvents,
    embeddingCache: {
      ...embeddingCache,
      hitRatePct,
    },
  };
}

