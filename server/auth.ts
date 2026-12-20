import type { Request, Response, NextFunction } from 'express';
import { and, count, eq } from 'drizzle-orm';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { db } from '../src/db/index.ts';
import { scriptMembers, scripts, users } from '../src/db/schema.ts';
import { createSampleScriptForUser, logAdminEvent } from './db.ts';
import { getPlatformSettings } from './platformSettings.ts';

authenticator.options = { window: 1 };

export class AccountSuspendedError extends Error {
  public readonly code = 'ACCOUNT_SUSPENDED';
  public readonly reason: string;

  constructor(reason?: string | null) {
    const cleanReason =
      (reason || '').trim() || 'Esta conta está suspensa pela administração da plataforma Via_texto.';
    super(cleanReason);
    this.name = 'AccountSuspendedError';
    this.reason = cleanReason;
  }
}

export class SignupsDisabledError extends Error {
  public readonly code = 'SIGNUPS_DISABLED';

  constructor() {
    super(
      'Novos cadastros estão temporariamente pausados pela administração da plataforma Via_texto.'
    );
    this.name = 'SignupsDisabledError';
  }
}

const LAST_SEEN_THROTTLE_MS = 5 * 60 * 1000;
const lastSeenCache = new Map<string, number>();

function touchUserLastSeen(userId: string): void {
  const nowMs = Date.now();
  const prev = lastSeenCache.get(userId) ?? 0;
  if (nowMs - prev < LAST_SEEN_THROTTLE_MS) return;
  lastSeenCache.set(userId, nowMs);
  const nowIso = new Date(nowMs).toISOString();
  void db
    .update(users)
    .set({ lastSeenAt: nowIso })
    .where(eq(users.id, userId))
    .catch(() => {
      // Non-fatal telemetry timestamp
    });
}

const AVATAR_PALETTE = [
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#059669',
  '#DB2777',
  '#4F46E5',
];

export const OWNER_EMAIL = 'joescarlos.02@gmail.com';
export const FREE_TRIAL_DAYS = 30;
const FREE_TRIAL_MS = FREE_TRIAL_DAYS * 24 * 60 * 60 * 1000;

export function isOwnerEmail(email: string | undefined | null): boolean {
  return (email || '').trim().toLowerCase() === OWNER_EMAIL;
}

export interface FreeTrialStatus {
  isFreeTrialAccount: boolean;
  freeTrialDaysTotal: number;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
}

export function computeFreeTrialStatus(params: {
  role: 'admin' | 'writer' | string;
  isOwner: boolean;
  planTier: string | null | undefined;
  planStatus: string | null | undefined;
  createdAt: string | null | undefined;
}): FreeTrialStatus {
  const isPaidActive =
    (params.planTier === 'writer' || params.planTier === 'pro' || params.planTier === 'studio') &&
    (params.planStatus === 'active' || params.planStatus === 'trialing');

  if (params.isOwner || params.role === 'admin' || isPaidActive) {
    return {
      isFreeTrialAccount: false,
      freeTrialDaysTotal: FREE_TRIAL_DAYS,
      freeTrialEndsAt: null,
      freeTrialDaysRemaining: null,
      freeTrialExpired: false,
    };
  }

  const createdMs = params.createdAt ? new Date(params.createdAt).getTime() : NaN;
  const safeStartMs = Number.isFinite(createdMs) ? createdMs : Date.now();
  const endsMs = safeStartMs + FREE_TRIAL_MS;
  const remainingMs = endsMs - Date.now();
  const freeTrialExpired = remainingMs <= 0;
  const freeTrialDaysRemaining = freeTrialExpired
    ? 0
    : Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  return {
    isFreeTrialAccount: true,
    freeTrialDaysTotal: FREE_TRIAL_DAYS,
    freeTrialEndsAt: new Date(endsMs).toISOString(),
    freeTrialDaysRemaining,
    freeTrialExpired,
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'writer';
  isOwner: boolean;
  avatarColor: string;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  planTier: 'free' | 'writer' | 'pro' | 'studio';
  planStatus: 'active' | 'trialing' | 'past_due' | 'canceled';
  planCurrentPeriodEnd?: string | null;
  termsAcceptedAt?: string | null;
  createdAt: string;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  newlyCreatedSampleScriptId?: string;
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function isMfaSessionActive(mfaVerifiedUntil: string | null | undefined): boolean {
  if (!mfaVerifiedUntil) return false;
  const ts = new Date(mfaVerifiedUntil).getTime();
  return Number.isFinite(ts) && ts > Date.now();
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  name?: string | null;
}): Promise<{ user: AuthUser; sampleScriptId?: string }> {
  const email = (params.email || `${params.uid}@via-texto.local`).trim().toLowerCase();
  const displayName =
    (params.name && params.name.trim()) || email.split('@')[0] || 'Roteirista';

  try {
    const existingRows = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    if (existingRows.length > 0) {
      const row = existingRows[0];
      const owner = isOwnerEmail(row.email);
      if (row.isSuspended && !owner) {
        throw new AccountSuspendedError(row.suspendedReason);
      }
      let effectiveRole: 'admin' | 'writer' = row.role === 'admin' ? 'admin' : 'writer';
      if (owner && (effectiveRole !== 'admin' || row.isSuspended)) {
        effectiveRole = 'admin';
        await db
          .update(users)
          .set({ role: 'admin', isSuspended: false, suspendedReason: null })
          .where(eq(users.id, row.id));
      }
      touchUserLastSeen(row.id);

      const planTier =
        row.planTier === 'writer' || row.planTier === 'pro' || row.planTier === 'studio'
          ? row.planTier
          : 'free';
      const planStatus =
        row.planStatus === 'trialing' ||
        row.planStatus === 'past_due' ||
        row.planStatus === 'canceled'
          ? row.planStatus
          : 'active';
      const trial = computeFreeTrialStatus({
        role: effectiveRole,
        isOwner: owner,
        planTier,
        planStatus,
        createdAt: row.createdAt,
      });

      return {
        user: {
          id: row.id,
          name: row.name,
          email: row.email,
          role: effectiveRole,
          isOwner: owner,
          avatarColor: row.avatarColor,
          mfaEnabled: Boolean(row.mfaEnabled),
          mfaVerified: isMfaSessionActive(row.mfaVerifiedUntil),
          planTier,
          planStatus,
          planCurrentPeriodEnd: row.planCurrentPeriodEnd ?? null,
          termsAcceptedAt: row.termsAcceptedAt ?? null,
          createdAt: row.createdAt,
          freeTrialEndsAt: trial.freeTrialEndsAt,
          freeTrialDaysRemaining: trial.freeTrialDaysRemaining,
          freeTrialExpired: trial.freeTrialExpired,
        },
      };
    }

    const owner = isOwnerEmail(email);
    if (!owner) {
      const settings = await getPlatformSettings();
      if (!settings.allowNewSignups) {
        throw new SignupsDisabledError();
      }
    }
    const role: 'admin' | 'writer' = owner ? 'admin' : 'writer';
    const avatarColor = pickAvatarColor(email);
    const now = new Date().toISOString();

    const upserted = await db
      .insert(users)
      .values({
        id: params.uid,
        uid: params.uid,
        name: displayName.slice(0, 80),
        email,
        role,
        avatarColor,
        mfaEnabled: false,
        mfaVerifiedUntil: null,
        isSuspended: false,
        lastSeenAt: now,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          name: displayName.slice(0, 80),
          lastSeenAt: now,
        },
      })
      .returning();

    const row = upserted[0];
    let sampleScriptId: string | undefined;

    // Seed sample screenplay if the user has no scripts yet
    const ownedScripts = await db
      .select({ cnt: count() })
      .from(scripts)
      .where(eq(scripts.authorId, row.id));
    if (Number(ownedScripts[0]?.cnt ?? 0) === 0) {
      sampleScriptId = await createSampleScriptForUser(row.id, row.name);
      await logAdminEvent(
        'user_registered',
        `Novo usuário autenticado via Google (${row.role}): ${row.name} <${row.email}>`,
        row.id
      );
    }

    const effectiveRole: 'admin' | 'writer' =
      row.role === 'admin' || isOwnerEmail(row.email) ? 'admin' : 'writer';
    const isRowOwner = isOwnerEmail(row.email);
    const planTier =
      row.planTier === 'writer' || row.planTier === 'pro' || row.planTier === 'studio'
        ? row.planTier
        : 'free';
    const planStatus =
      row.planStatus === 'trialing' ||
      row.planStatus === 'past_due' ||
      row.planStatus === 'canceled'
        ? row.planStatus
        : 'active';
    const trial = computeFreeTrialStatus({
      role: effectiveRole,
      isOwner: isRowOwner,
      planTier,
      planStatus,
      createdAt: row.createdAt,
    });

    return {
      sampleScriptId,
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: effectiveRole,
        isOwner: isRowOwner,
        avatarColor: row.avatarColor,
        mfaEnabled: Boolean(row.mfaEnabled),
        mfaVerified: isMfaSessionActive(row.mfaVerifiedUntil),
        planTier,
        planStatus,
        planCurrentPeriodEnd: row.planCurrentPeriodEnd ?? null,
        termsAcceptedAt: row.termsAcceptedAt ?? null,
        createdAt: row.createdAt,
        freeTrialEndsAt: trial.freeTrialEndsAt,
        freeTrialDaysRemaining: trial.freeTrialDaysRemaining,
        freeTrialExpired: trial.freeTrialExpired,
      },
    };
  } catch (error) {
    if (error instanceof AccountSuspendedError || error instanceof SignupsDisabledError) {
      throw error;
    }
    console.error('[Via_texto Auth] Failed to sync user in Cloud SQL:', error);
    throw new Error('Não foi possível sincronizar o perfil do usuário.', { cause: error });
  }
}

export async function getUserFromBearerToken(
  token: string | undefined | null,
  options?: { rethrowPolicyErrors?: boolean }
): Promise<{ user: AuthUser; sampleScriptId?: string } | null> {
  if (!token) return null;
  const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
  if (!clean) return null;

  try {
    const decoded = await adminAuth.verifyIdToken(clean);
    const synced = await getOrCreateUser({
      uid: decoded.uid,
      email: decoded.email || `${decoded.uid}@google.user`,
      name: decoded.name || decoded.email?.split('@')[0] || 'Roteirista',
    });
    return synced;
  } catch (error) {
    if (
      options?.rethrowPolicyErrors &&
      (error instanceof AccountSuspendedError || error instanceof SignupsDisabledError)
    ) {
      throw error;
    }
    console.warn('[Via_texto Auth] Firebase ID token verification failed:', error);
    return null;
  }
}

export async function optionalAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const result = await getUserFromBearerToken(authHeader);
    if (result) {
      req.user = result.user;
      req.newlyCreatedSampleScriptId = result.sampleScriptId;
    }
  } catch {
    // Ignore optional auth failures
  }
  next();
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const result = await getUserFromBearerToken(authHeader, { rethrowPolicyErrors: true });
    if (!result) {
      res
        .status(401)
        .json({ error: 'Sessão expirada ou não autenticada. Faça login com Google para continuar.' });
      return;
    }
    req.user = result.user;
    req.newlyCreatedSampleScriptId = result.sampleScriptId;
    next();
  } catch (error) {
    if (error instanceof AccountSuspendedError) {
      res.status(403).json({
        code: error.code,
        error: `Acesso suspenso: ${error.reason}`,
      });
      return;
    }
    if (error instanceof SignupsDisabledError) {
      res.status(403).json({
        code: error.code,
        error: error.message,
      });
      return;
    }
    console.error('[Via_texto Auth] requireAuth error:', error);
    res.status(500).json({ error: 'Erro ao validar a autenticação.' });
  }
}

export async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Acesso restrito a administradores da plataforma.' });
      return;
    }
    next();
  });
}

export async function requireAdminMfa(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAdmin(req, res, () => {
    if (!req.user?.mfaEnabled || !req.user?.mfaVerified) {
      res.status(403).json({
        error: 'Autenticação multifator (2FA) obrigatória para acessar o painel administrativo.',
        mfaRequired: true,
        mfaEnabled: Boolean(req.user?.mfaEnabled),
      });
      return;
    }
    next();
  });
}

export async function requireOwnerMfa(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAdminMfa(req, res, () => {
    if (!req.user?.isOwner) {
      res.status(403).json({
        error: 'Acesso exclusivo do proprietário da plataforma Via_texto.',
      });
      return;
    }
    next();
  });
}

export async function generateMfaSetup(
  userId: string,
  email: string
): Promise<{
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}> {
  const secret = authenticator.generateSecret();
  try {
    await db.update(users).set({ totpSecret: secret }).where(eq(users.id, userId));
  } catch (error) {
    console.error('[Via_texto MFA] Failed to store TOTP secret:', error);
    throw new Error('Não foi possível salvar a configuração MFA.', { cause: error });
  }

  const otpauthUrl = authenticator.keyuri(email, 'Via_texto', secret);
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 1,
    color: { dark: '#16161A', light: '#FFFFFF' },
  });

  return { secret, otpauthUrl, qrDataUrl };
}

export async function verifyMfaCode(userId: string, code: string): Promise<boolean> {
  try {
    const rows = await db
      .select({ totpSecret: users.totpSecret })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const secret = rows[0]?.totpSecret;
    if (!secret) return false;

    const sanitized = code.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(sanitized)) return false;

    const isValid = authenticator.verify({ token: sanitized, secret });
    if (!isValid) return false;

    const verifiedUntil = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
    await db
      .update(users)
      .set({ mfaEnabled: true, mfaVerifiedUntil: verifiedUntil })
      .where(eq(users.id, userId));

    return true;
  } catch (error) {
    console.error('[Via_texto MFA] Failed to verify TOTP code:', error);
    return false;
  }
}

export type ScriptPermission = 'owner' | 'edit' | 'view' | null;

export async function resolveScriptPermission(
  scriptId: string,
  user: AuthUser | undefined,
  shareToken?: string | null
): Promise<{ permission: ScriptPermission; script: typeof scripts.$inferSelect | null }> {
  try {
    const scriptRows = await db
      .select()
      .from(scripts)
      .where(eq(scripts.id, scriptId))
      .limit(1);

    const script = scriptRows[0];
    if (!script) return { permission: null, script: null };

    if (user) {
      if (script.authorId === user.id || user.role === 'admin') {
        return { permission: 'owner', script };
      }
      const memberRows = await db
        .select({ permission: scriptMembers.permission })
        .from(scriptMembers)
        .where(and(eq(scriptMembers.scriptId, scriptId), eq(scriptMembers.userId, user.id)))
        .limit(1);

      if (memberRows[0]) {
        const perm = memberRows[0].permission as 'owner' | 'edit' | 'view';
        return { permission: perm, script };
      }
    }

    if (shareToken) {
      if (shareToken === script.shareEditToken) {
        if (user) {
          await db
            .insert(scriptMembers)
            .values({
              scriptId,
              userId: user.id,
              permission: 'edit',
              joinedAt: new Date().toISOString(),
            })
            .onConflictDoNothing();
        }
        return { permission: 'edit', script };
      }
      if (shareToken === script.shareViewToken) {
        if (user) {
          await db
            .insert(scriptMembers)
            .values({
              scriptId,
              userId: user.id,
              permission: 'view',
              joinedAt: new Date().toISOString(),
            })
            .onConflictDoNothing();
        }
        return { permission: 'view', script };
      }
    }

    return { permission: null, script };
  } catch (error) {
    console.error('[Via_texto Auth] Failed to resolve script permission:', error);
    return { permission: null, script: null };
  }
}
