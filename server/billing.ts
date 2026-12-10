import crypto from 'crypto';
import { and, count, desc, eq, gte } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  knowledgeDocuments,
  mentorLogs,
  scripts,
  subscriptionEvents,
  userKnowledgeDrives,
  users,
} from '../src/db/schema.ts';
import { logAdminEvent } from './db.ts';
import {
  computeFreeTrialStatus,
  FREE_TRIAL_DAYS,
  isOwnerEmail,
  type AuthUser,
} from './auth.ts';

export type PlanTierId = 'free' | 'writer' | 'pro' | 'studio';
export type PaidPlanTierId = 'writer' | 'pro' | 'studio';
export type PlanStatusId = 'active' | 'trialing' | 'past_due' | 'canceled';

export interface PlanQuotaLimits {
  id: PlanTierId;
  name: string;
  monthlyBrl: number;
  monthlyBrlCents: number;
  maxCloudScripts: number | null; // null = unlimited
  maxMonthlyAiQueries: number;
  voiceMentorEnabled: boolean;
  maxKbDocuments: number;
  maxDriveFolders: number;
  maxCollaboratorsPerScript: number;
}

export const PLAN_LIMITS: Record<PlanTierId, PlanQuotaLimits> = {
  free: {
    id: 'free',
    name: 'Via_texto Livre (30 dias grátis)',
    monthlyBrl: 0,
    monthlyBrlCents: 0,
    maxCloudScripts: 3,
    maxMonthlyAiQueries: 15,
    voiceMentorEnabled: false,
    maxKbDocuments: 3,
    maxDriveFolders: 1,
    maxCollaboratorsPerScript: 2,
  },
  writer: {
    id: 'writer',
    name: 'Via_texto Roteirista',
    monthlyBrl: 25,
    monthlyBrlCents: 2500,
    maxCloudScripts: null,
    maxMonthlyAiQueries: 200,
    voiceMentorEnabled: false,
    maxKbDocuments: 25,
    maxDriveFolders: 3,
    maxCollaboratorsPerScript: 3,
  },
  pro: {
    id: 'pro',
    name: 'Via_texto Pro',
    monthlyBrl: 45,
    monthlyBrlCents: 4500,
    maxCloudScripts: null,
    maxMonthlyAiQueries: 1000,
    voiceMentorEnabled: true,
    maxKbDocuments: 100,
    maxDriveFolders: 10,
    maxCollaboratorsPerScript: 6,
  },
  studio: {
    id: 'studio',
    name: 'Via_texto Estúdio (5 assentos)',
    monthlyBrl: 85,
    monthlyBrlCents: 8500,
    maxCloudScripts: null,
    maxMonthlyAiQueries: 3000,
    voiceMentorEnabled: true,
    maxKbDocuments: 500,
    maxDriveFolders: 50,
    maxCollaboratorsPerScript: 25,
  },
};

export function normalizePlanTier(value: unknown): PlanTierId {
  if (value === 'writer' || value === 'pro' || value === 'studio' || value === 'free') {
    return value;
  }
  return 'free';
}

export function normalizePlanStatus(value: unknown): PlanStatusId {
  if (value === 'active' || value === 'trialing' || value === 'past_due' || value === 'canceled') {
    return value;
  }
  return 'active';
}

export function isPaidPlanTier(value: unknown): value is PaidPlanTierId {
  return value === 'writer' || value === 'pro' || value === 'studio';
}

export function isStripeConfigured(): boolean {
  return Boolean((process.env.STRIPE_SECRET_KEY || '').trim());
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim());
}

function getSafeAppOrigin(): string {
  const raw = (process.env.APP_URL || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fallback below
    }
  }
  const domain = (process.env.PUBLIC_APP_DOMAIN || 'viatexto.app.br')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  return `https://${domain || 'viatexto.app.br'}`;
}

function getMonthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)).toISOString();
}

export function getEffectivePlanTier(user: Pick<AuthUser, 'role' | 'isOwner' | 'planTier' | 'planStatus'>): PlanTierId {
  if (user.isOwner || user.role === 'admin') {
    return 'studio';
  }
  const tier = normalizePlanTier(user.planTier);
  const status = normalizePlanStatus(user.planStatus);
  if (tier !== 'free' && (status === 'canceled' || status === 'past_due')) {
    return 'free';
  }
  return tier;
}

export interface BillingUsageSnapshot {
  planTier: PlanTierId;
  effectivePlanTier: PlanTierId;
  planName: string;
  planStatus: PlanStatusId;
  monthlyBrl: number;
  planCurrentPeriodEnd: string | null;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
  termsAcceptedAt: string | null;
  freeTrialDaysTotal: number;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
  limits: PlanQuotaLimits;
  usage: {
    cloudScripts: number;
    monthlyAiQueries: number;
    kbDocuments: number;
    driveFolders: number;
  };
  recentEvents: Array<{
    id: string;
    provider: string;
    eventType: string;
    planTier: string;
    amountBrlCents: number;
    status: string;
    createdAt: string;
  }>;
}

export async function getUserBillingSnapshot(user: AuthUser): Promise<BillingUsageSnapshot> {
  const monthStart = getMonthStartIso();
  const [userRows, scriptCntRows, aiCntRows, docCntRows, folderCntRows, events] =
    await Promise.all([
      db
        .select({
          planTier: users.planTier,
          planStatus: users.planStatus,
          stripeCustomerId: users.stripeCustomerId,
          planCurrentPeriodEnd: users.planCurrentPeriodEnd,
          termsAcceptedAt: users.termsAcceptedAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, user.id))
        .limit(1),
      db.select({ cnt: count() }).from(scripts).where(eq(scripts.authorId, user.id)),
      db
        .select({ cnt: count() })
        .from(mentorLogs)
        .where(and(eq(mentorLogs.userId, user.id), gte(mentorLogs.createdAt, monthStart))),
      db
        .select({ cnt: count() })
        .from(knowledgeDocuments)
        .where(eq(knowledgeDocuments.ownerUserId, user.id)),
      db
        .select({ cnt: count() })
        .from(userKnowledgeDrives)
        .where(eq(userKnowledgeDrives.userId, user.id)),
      db
        .select({
          id: subscriptionEvents.id,
          provider: subscriptionEvents.provider,
          eventType: subscriptionEvents.eventType,
          planTier: subscriptionEvents.planTier,
          amountBrlCents: subscriptionEvents.amountBrlCents,
          status: subscriptionEvents.status,
          createdAt: subscriptionEvents.createdAt,
        })
        .from(subscriptionEvents)
        .where(eq(subscriptionEvents.userId, user.id))
        .orderBy(desc(subscriptionEvents.createdAt))
        .limit(10),
    ]);

  const row = userRows[0];
  const storedTier = normalizePlanTier(row?.planTier ?? user.planTier);
  const storedStatus = normalizePlanStatus(row?.planStatus ?? user.planStatus);
  const effectiveTier = getEffectivePlanTier({
    role: user.role,
    isOwner: user.isOwner,
    planTier: storedTier,
    planStatus: storedStatus,
  });
  const limits = PLAN_LIMITS[effectiveTier];
  const trial = computeFreeTrialStatus({
    role: user.role,
    isOwner: user.isOwner,
    planTier: storedTier,
    planStatus: storedStatus,
    createdAt: row?.createdAt ?? user.createdAt,
  });

  return {
    planTier: storedTier,
    effectivePlanTier: effectiveTier,
    planName: limits.name,
    planStatus: storedStatus,
    monthlyBrl: PLAN_LIMITS[storedTier].monthlyBrl,
    planCurrentPeriodEnd: row?.planCurrentPeriodEnd ?? null,
    hasStripeCustomer: Boolean(row?.stripeCustomerId),
    stripeConfigured: isStripeConfigured(),
    termsAcceptedAt: row?.termsAcceptedAt ?? null,
    freeTrialDaysTotal: FREE_TRIAL_DAYS,
    freeTrialEndsAt: trial.freeTrialEndsAt,
    freeTrialDaysRemaining: trial.freeTrialDaysRemaining,
    freeTrialExpired: trial.freeTrialExpired,
    limits,
    usage: {
      cloudScripts: Number(scriptCntRows[0]?.cnt ?? 0),
      monthlyAiQueries: Number(aiCntRows[0]?.cnt ?? 0),
      kbDocuments: Number(docCntRows[0]?.cnt ?? 0),
      driveFolders: Number(folderCntRows[0]?.cnt ?? 0),
    },
    recentEvents: events,
  };
}

export type QuotaAction =
  | 'create_script'
  | 'edit_script'
  | 'mentor_query'
  | 'voice_mentor'
  | 'kb_document'
  | 'drive_folder';

export type QuotaCheckResult =
  | { allowed: true }
  | {
      allowed: false;
      code: 'PLAN_LIMIT_REACHED' | 'FREE_TRIAL_EXPIRED';
      error: string;
      currentPlan: PlanTierId;
      requiredPlan: PaidPlanTierId;
      usage?: { used: number; limit: number };
      freeTrialEndsAt?: string | null;
    };

export async function checkUserQuota(user: AuthUser, action: QuotaAction): Promise<QuotaCheckResult> {
  if (user.isOwner || user.role === 'admin') {
    return { allowed: true };
  }

  const trial = computeFreeTrialStatus({
    role: user.role,
    isOwner: user.isOwner,
    planTier: user.planTier,
    planStatus: user.planStatus,
    createdAt: user.createdAt,
  });

  if (trial.freeTrialExpired) {
    return {
      allowed: false,
      code: 'FREE_TRIAL_EXPIRED',
      currentPlan: 'free',
      requiredPlan: 'writer',
      freeTrialEndsAt: trial.freeTrialEndsAt,
      error:
        'Seu período gratuito de 30 dias no Via_texto encerrou. Assine um plano mensal (a partir de R$ 25,00/mês) em Planos para continuar criando, editando roteiros e usando o Mentor IA.',
    };
  }

  if (action === 'edit_script') {
    return { allowed: true };
  }

  const effectiveTier = getEffectivePlanTier(user);
  const limits = PLAN_LIMITS[effectiveTier];

  if (action === 'create_script') {
    if (limits.maxCloudScripts === null) return { allowed: true };
    const cntRows = await db
      .select({ cnt: count() })
      .from(scripts)
      .where(eq(scripts.authorId, user.id));
    const used = Number(cntRows[0]?.cnt ?? 0);
    if (used >= limits.maxCloudScripts) {
      return {
        allowed: false,
        code: 'PLAN_LIMIT_REACHED',
        currentPlan: effectiveTier,
        requiredPlan: 'writer',
        usage: { used, limit: limits.maxCloudScripts },
        error: `Seu plano ${limits.name} permite até ${limits.maxCloudScripts} roteiros na nuvem. Faça upgrade para o plano Roteirista (R$ 25,00/mês) para roteiros ilimitados.`,
      };
    }
    return { allowed: true };
  }

  if (action === 'mentor_query') {
    const monthStart = getMonthStartIso();
    const cntRows = await db
      .select({ cnt: count() })
      .from(mentorLogs)
      .where(and(eq(mentorLogs.userId, user.id), gte(mentorLogs.createdAt, monthStart)));
    const used = Number(cntRows[0]?.cnt ?? 0);
    if (used >= limits.maxMonthlyAiQueries) {
      const nextPlan: PaidPlanTierId =
        effectiveTier === 'free' ? 'writer' : effectiveTier === 'writer' ? 'pro' : 'studio';
      return {
        allowed: false,
        code: 'PLAN_LIMIT_REACHED',
        currentPlan: effectiveTier,
        requiredPlan: nextPlan,
        usage: { used, limit: limits.maxMonthlyAiQueries },
        error: `Você atingiu a cota mensal de ${limits.maxMonthlyAiQueries} consultas ao Mentor IA do plano ${limits.name}. Atualize seu plano em Planos para continuar.`,
      };
    }
    return { allowed: true };
  }

  if (action === 'voice_mentor') {
    if (!limits.voiceMentorEnabled) {
      return {
        allowed: false,
        code: 'PLAN_LIMIT_REACHED',
        currentPlan: effectiveTier,
        requiredPlan: 'pro',
        error:
          'O Mentor Dramatúrgico por Voz ao Vivo está disponível a partir do plano Via_texto Pro (R$ 45,00/mês).',
      };
    }
    return { allowed: true };
  }

  if (action === 'kb_document') {
    const cntRows = await db
      .select({ cnt: count() })
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.ownerUserId, user.id));
    const used = Number(cntRows[0]?.cnt ?? 0);
    if (used >= limits.maxKbDocuments) {
      const nextPlan: PaidPlanTierId =
        effectiveTier === 'free' ? 'writer' : effectiveTier === 'writer' ? 'pro' : 'studio';
      return {
        allowed: false,
        code: 'PLAN_LIMIT_REACHED',
        currentPlan: effectiveTier,
        requiredPlan: nextPlan,
        usage: { used, limit: limits.maxKbDocuments },
        error: `Limite de ${limits.maxKbDocuments} documentos na Base de Conhecimento atingido no plano ${limits.name}. Atualize seu plano para expandir o acervo.`,
      };
    }
    return { allowed: true };
  }

  if (action === 'drive_folder') {
    const cntRows = await db
      .select({ cnt: count() })
      .from(userKnowledgeDrives)
      .where(eq(userKnowledgeDrives.userId, user.id));
    const used = Number(cntRows[0]?.cnt ?? 0);
    if (used >= limits.maxDriveFolders) {
      const nextPlan: PaidPlanTierId =
        effectiveTier === 'free' ? 'writer' : effectiveTier === 'writer' ? 'pro' : 'studio';
      return {
        allowed: false,
        code: 'PLAN_LIMIT_REACHED',
        currentPlan: effectiveTier,
        requiredPlan: nextPlan,
        usage: { used, limit: limits.maxDriveFolders },
        error: `Limite de ${limits.maxDriveFolders} ${limits.maxDriveFolders === 1 ? 'pasta' : 'pastas'} do Google Drive atingido no plano ${limits.name}. Atualize seu plano para conectar mais pastas.`,
      };
    }
    return { allowed: true };
  }

  return { allowed: true };
}

function getStripePriceIdForPlan(planId: PaidPlanTierId): string | null {
  const map: Record<PaidPlanTierId, string | undefined> = {
    writer: process.env.STRIPE_PRICE_WRITER,
    pro: process.env.STRIPE_PRICE_PRO,
    studio: process.env.STRIPE_PRICE_STUDIO,
  };
  const val = (map[planId] || '').trim();
  return val || null;
}

function resolvePlanFromStripePriceId(priceId: string | undefined | null): PaidPlanTierId | null {
  if (!priceId) return null;
  if (process.env.STRIPE_PRICE_WRITER && priceId === process.env.STRIPE_PRICE_WRITER.trim()) {
    return 'writer';
  }
  if (process.env.STRIPE_PRICE_PRO && priceId === process.env.STRIPE_PRICE_PRO.trim()) {
    return 'pro';
  }
  if (process.env.STRIPE_PRICE_STUDIO && priceId === process.env.STRIPE_PRICE_STUDIO.trim()) {
    return 'studio';
  }
  return null;
}

/**
 * Creates a Stripe Checkout Session for a monthly recurring BRL subscription.
 * Uses only the hardcoded Stripe REST API origin (https://api.stripe.com) and server-side secrets.
 */
export async function createStripeCheckoutSession(params: {
  user: AuthUser;
  planId: PaidPlanTierId;
}): Promise<{ checkoutUrl: string; sessionId: string }> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('STRIPE_NOT_CONFIGURED');
  }

  const plan = PLAN_LIMITS[params.planId];
  const origin = getSafeAppOrigin();
  const successUrl = `${origin}/planos?checkout=success&plan=${encodeURIComponent(params.planId)}`;
  const cancelUrl = `${origin}/planos?checkout=canceled`;

  const userRow = await db
    .select({ stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.id, params.user.id))
    .limit(1);

  const form = new URLSearchParams();
  form.set('mode', 'subscription');
  form.set('success_url', successUrl);
  form.set('cancel_url', cancelUrl);
  form.set('client_reference_id', params.user.id);
  form.set('allow_promotion_codes', 'true');
  form.set('metadata[userId]', params.user.id);
  form.set('metadata[planTier]', params.planId);
  form.set('subscription_data[metadata][userId]', params.user.id);
  form.set('subscription_data[metadata][planTier]', params.planId);

  if (userRow[0]?.stripeCustomerId) {
    form.set('customer', userRow[0].stripeCustomerId);
  } else {
    form.set('customer_email', params.user.email);
  }

  const configuredPriceId = getStripePriceIdForPlan(params.planId);
  if (configuredPriceId) {
    form.set('line_items[0][price]', configuredPriceId);
    form.set('line_items[0][quantity]', '1');
  } else {
    form.set('line_items[0][price_data][currency]', 'brl');
    form.set('line_items[0][price_data][unit_amount]', String(plan.monthlyBrlCents));
    form.set('line_items[0][price_data][recurring][interval]', 'month');
    form.set('line_items[0][price_data][product_data][name]', plan.name);
    form.set(
      'line_items[0][price_data][product_data][description]',
      `Assinatura mensal Via_texto — R$ ${plan.monthlyBrl.toFixed(2).replace('.', ',')}/mês (sem fidelidade)`
    );
    form.set('line_items[0][quantity]', '1');
  }

  const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await response.json()) as any;
  if (!response.ok || !data?.url) {
    console.error('[Via_texto Billing] Stripe Checkout error:', data?.error || data);
    throw new Error(
      data?.error?.message || 'Não foi possível iniciar a sessão de pagamento no Stripe.'
    );
  }

  return {
    checkoutUrl: String(data.url),
    sessionId: String(data.id),
  };
}

/**
 * Creates a Stripe Customer Billing Portal session so subscribers can update card or cancel anytime.
 */
export async function createStripePortalSession(user: AuthUser): Promise<{ portalUrl: string }> {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw new Error('STRIPE_NOT_CONFIGURED');
  }

  const rows = await db
    .select({ stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  const customerId = rows[0]?.stripeCustomerId;
  if (!customerId) {
    throw new Error('Nenhuma assinatura Stripe vinculada a esta conta.');
  }

  const origin = getSafeAppOrigin();
  const form = new URLSearchParams();
  form.set('customer', customerId);
  form.set('return_url', `${origin}/planos`);

  const response = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });

  const data = (await response.json()) as any;
  if (!response.ok || !data?.url) {
    console.error('[Via_texto Billing] Stripe Portal error:', data?.error || data);
    throw new Error(data?.error?.message || 'Não foi possível abrir o portal de assinatura.');
  }

  return { portalUrl: String(data.url) };
}

/**
 * Constant-time HMAC-SHA256 verification for Stripe webhooks (rejects replay > 5 min).
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string
): boolean {
  if (!signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(',');
  let timestamp = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.trim().split('=');
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum)) return false;
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - tsNum);
  if (ageSeconds > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  for (const candidate of signatures) {
    if (!/^[a-fA-F0-9]+$/.test(candidate) || candidate.length !== expectedHex.length) {
      continue;
    }
    const candidateBuf = Buffer.from(candidate, 'hex');
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Processes verified Stripe webhook events idempotently and updates Cloud SQL subscription state.
 */
export async function processVerifiedStripeEvent(event: any): Promise<{ processed: boolean; reason?: string }> {
  const eventId = typeof event?.id === 'string' ? event.id : '';
  const eventType = typeof event?.type === 'string' ? event.type : '';
  const obj = event?.data?.object;

  if (!eventId || !eventType || !obj) {
    return { processed: false, reason: 'invalid_payload' };
  }

  // Idempotency check
  const existing = await db
    .select({ id: subscriptionEvents.id })
    .from(subscriptionEvents)
    .where(eq(subscriptionEvents.externalEventId, eventId))
    .limit(1);
  if (existing.length > 0) {
    return { processed: false, reason: 'already_processed' };
  }

  const nowIso = new Date().toISOString();

  if (eventType === 'checkout.session.completed') {
    const userId =
      typeof obj.metadata?.userId === 'string'
        ? obj.metadata.userId
        : typeof obj.client_reference_id === 'string'
        ? obj.client_reference_id
        : null;
    const rawTier = obj.metadata?.planTier;
    const planTier: PlanTierId = isPaidPlanTier(rawTier) ? rawTier : 'writer';
    const stripeCustomerId = typeof obj.customer === 'string' ? obj.customer : null;
    const stripeSubscriptionId = typeof obj.subscription === 'string' ? obj.subscription : null;

    if (userId) {
      await db
        .update(users)
        .set({
          planTier,
          planStatus: 'active',
          stripeCustomerId,
          stripeSubscriptionId,
        })
        .where(eq(users.id, userId));

      await db.insert(subscriptionEvents).values({
        id: crypto.randomUUID(),
        userId,
        provider: 'stripe',
        eventType,
        externalEventId: eventId,
        planTier,
        amountBrlCents: Number(obj.amount_total ?? PLAN_LIMITS[planTier].monthlyBrlCents),
        status: 'active',
        createdAt: nowIso,
      });

      await logAdminEvent(
        'subscription_activated',
        `Assinatura Stripe ativada (${PLAN_LIMITS[planTier].name}) via Checkout.`,
        userId
      );
      return { processed: true };
    }
  }

  if (
    eventType === 'customer.subscription.updated' ||
    eventType === 'customer.subscription.deleted'
  ) {
    const stripeCustomerId = typeof obj.customer === 'string' ? obj.customer : null;
    const stripeSubscriptionId = typeof obj.id === 'string' ? obj.id : null;
    const metadataUserId = typeof obj.metadata?.userId === 'string' ? obj.metadata.userId : null;

    let targetUserId: string | null = metadataUserId;
    if (!targetUserId && stripeCustomerId) {
      const rows = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.stripeCustomerId, stripeCustomerId))
        .limit(1);
      targetUserId = rows[0]?.id ?? null;
    }

    if (targetUserId) {
      const priceId = obj.items?.data?.[0]?.price?.id;
      const inferredTier =
        (isPaidPlanTier(obj.metadata?.planTier) ? obj.metadata.planTier : null) ||
        resolvePlanFromStripePriceId(priceId);

      const isDeleted = eventType === 'customer.subscription.deleted' || obj.status === 'canceled';
      const nextStatus: PlanStatusId = isDeleted
        ? 'canceled'
        : obj.status === 'past_due' || obj.status === 'unpaid'
        ? 'past_due'
        : obj.status === 'trialing'
        ? 'trialing'
        : 'active';

      const nextTier: PlanTierId = isDeleted ? 'free' : inferredTier || 'writer';
      const periodEnd =
        typeof obj.current_period_end === 'number'
          ? new Date(obj.current_period_end * 1000).toISOString()
          : null;

      await db
        .update(users)
        .set({
          planTier: nextTier,
          planStatus: nextStatus,
          stripeSubscriptionId: isDeleted ? null : stripeSubscriptionId,
          planCurrentPeriodEnd: periodEnd,
        })
        .where(eq(users.id, targetUserId));

      await db.insert(subscriptionEvents).values({
        id: crypto.randomUUID(),
        userId: targetUserId,
        provider: 'stripe',
        eventType,
        externalEventId: eventId,
        planTier: nextTier,
        amountBrlCents: PLAN_LIMITS[nextTier].monthlyBrlCents,
        status: nextStatus,
        createdAt: nowIso,
      });

      await logAdminEvent(
        'subscription_updated',
        `Assinatura Stripe atualizada: ${nextTier} (${nextStatus}).`,
        targetUserId
      );
      return { processed: true };
    }
  }

  if (eventType === 'invoice.payment_failed') {
    const stripeCustomerId = typeof obj.customer === 'string' ? obj.customer : null;
    if (stripeCustomerId) {
      const rows = await db
        .select({ id: users.id, planTier: users.planTier })
        .from(users)
        .where(eq(users.stripeCustomerId, stripeCustomerId))
        .limit(1);
      const userRow = rows[0];
      if (userRow) {
        await db
          .update(users)
          .set({ planStatus: 'past_due' })
          .where(eq(users.id, userRow.id));

        await db.insert(subscriptionEvents).values({
          id: crypto.randomUUID(),
          userId: userRow.id,
          provider: 'stripe',
          eventType,
          externalEventId: eventId,
          planTier: normalizePlanTier(userRow.planTier),
          amountBrlCents: Number(obj.amount_due ?? 0),
          status: 'past_due',
          createdAt: nowIso,
        });
        return { processed: true };
      }
    }
  }

  return { processed: false, reason: 'ignored_event_type' };
}

/**
 * Lists all users and their current subscription plans + usage for MFA-protected Admin Panel.
 */
export async function listAdminSubscriptions() {
  const monthStart = getMonthStartIso();
  const [allUsers, scriptCounts, aiCounts, recentEvents] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        planTier: users.planTier,
        planStatus: users.planStatus,
        stripeCustomerId: users.stripeCustomerId,
        planCurrentPeriodEnd: users.planCurrentPeriodEnd,
        termsAcceptedAt: users.termsAcceptedAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .limit(200),
    db
      .select({ authorId: scripts.authorId, cnt: count() })
      .from(scripts)
      .groupBy(scripts.authorId),
    db
      .select({ userId: mentorLogs.userId, cnt: count() })
      .from(mentorLogs)
      .where(gte(mentorLogs.createdAt, monthStart))
      .groupBy(mentorLogs.userId),
    db
      .select({
        id: subscriptionEvents.id,
        userId: subscriptionEvents.userId,
        provider: subscriptionEvents.provider,
        eventType: subscriptionEvents.eventType,
        planTier: subscriptionEvents.planTier,
        amountBrlCents: subscriptionEvents.amountBrlCents,
        status: subscriptionEvents.status,
        createdAt: subscriptionEvents.createdAt,
      })
      .from(subscriptionEvents)
      .orderBy(desc(subscriptionEvents.createdAt))
      .limit(25),
  ]);

  const scriptsByUser = new Map(scriptCounts.map((r) => [r.authorId, Number(r.cnt)]));
  const aiByUser = new Map(aiCounts.map((r) => [r.userId, Number(r.cnt)]));

  const subscribers = allUsers.map((u) => {
    const tier = normalizePlanTier(u.planTier);
    const status = normalizePlanStatus(u.planStatus);
    const trial = computeFreeTrialStatus({
      role: u.role,
      isOwner: isOwnerEmail(u.email),
      planTier: tier,
      planStatus: status,
      createdAt: u.createdAt,
    });
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      planTier: tier,
      planStatus: status,
      monthlyBrl: PLAN_LIMITS[tier].monthlyBrl,
      hasStripeCustomer: Boolean(u.stripeCustomerId),
      planCurrentPeriodEnd: u.planCurrentPeriodEnd,
      termsAcceptedAt: u.termsAcceptedAt,
      createdAt: u.createdAt,
      freeTrialEndsAt: trial.freeTrialEndsAt,
      freeTrialDaysRemaining: trial.freeTrialDaysRemaining,
      freeTrialExpired: trial.freeTrialExpired,
      scriptCount: scriptsByUser.get(u.id) || 0,
      monthlyAiQueries: aiByUser.get(u.id) || 0,
    };
  });

  const activePaid = subscribers.filter((s) => s.planTier !== 'free' && s.planStatus === 'active');
  const mrrBrl = activePaid.reduce((acc, s) => acc + s.monthlyBrl, 0);

  return {
    stripeConfigured: isStripeConfigured(),
    stripeWebhookConfigured: isStripeWebhookConfigured(),
    summary: {
      totalUsers: subscribers.length,
      paidUsers: activePaid.length,
      mrrBrl,
    },
    subscribers,
    recentEvents,
  };
}

/**
 * Manual admin/owner plan assignment (useful for Pix, corporate deals, or educational grants).
 */
export async function adminUpdateUserSubscription(params: {
  actorUserId: string;
  targetUserId: string;
  planTier: PlanTierId;
  planStatus: PlanStatusId;
  provider?: 'manual_pix' | 'admin';
  periodDays?: number;
}) {
  const existing = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(eq(users.id, params.targetUserId))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Usuário não encontrado.');
  }

  const nowIso = new Date().toISOString();
  const periodDays = Number.isFinite(params.periodDays) && (params.periodDays || 0) > 0
    ? Math.min(365, Math.floor(params.periodDays!))
    : 30;
  const periodEnd =
    params.planTier === 'free' || params.planStatus === 'canceled'
      ? null
      : new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000).toISOString();

  await db
    .update(users)
    .set({
      planTier: params.planTier,
      planStatus: params.planStatus,
      planCurrentPeriodEnd: periodEnd,
    })
    .where(eq(users.id, params.targetUserId));

  const provider = params.provider || 'manual_pix';
  await db.insert(subscriptionEvents).values({
    id: crypto.randomUUID(),
    userId: params.targetUserId,
    provider,
    eventType: 'admin_plan_updated',
    externalEventId: `admin_${crypto.randomUUID()}`,
    planTier: params.planTier,
    amountBrlCents: PLAN_LIMITS[params.planTier].monthlyBrlCents,
    status: params.planStatus,
    createdAt: nowIso,
  });

  await logAdminEvent(
    'admin_subscription_updated',
    `Plano de ${existing[0].email} alterado para ${PLAN_LIMITS[params.planTier].name} (${params.planStatus}) via ${provider}.`,
    params.actorUserId
  );

  return {
    userId: params.targetUserId,
    planTier: params.planTier,
    planStatus: params.planStatus,
    planCurrentPeriodEnd: periodEnd,
  };
}
