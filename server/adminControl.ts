import crypto from 'crypto';
import { and, count, desc, eq, gte, ilike, or } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  adminLogs,
  comments,
  knowledgeDocuments,
  mentorLogs,
  scriptMembers,
  scripts,
  snapshots,
  subscriptionEvents,
  userKnowledgeDrives,
  users,
} from '../src/db/schema.ts';
import {
  computeFreeTrialStatus,
  isOwnerEmail,
  OWNER_EMAIL,
} from './auth.ts';
import {
  normalizePlanStatus,
  normalizePlanTier,
  PLAN_LIMITS,
  type PlanStatusId,
  type PlanTierId,
} from './billing.ts';
import { logAdminEvent } from './db.ts';
import { getRealtimeStats, resetRoomYjsState } from './ws.ts';

function getMonthStartIso(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0)).toISOString();
}

export interface AdminUserDirectoryRow {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'writer';
  isOwner: boolean;
  avatarColor: string;
  mfaEnabled: boolean;
  isSuspended: boolean;
  suspendedReason: string | null;
  planTier: PlanTierId;
  planStatus: PlanStatusId;
  monthlyBrl: number;
  planCurrentPeriodEnd: string | null;
  termsAcceptedAt: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  freeTrialEndsAt: string | null;
  freeTrialDaysRemaining: number | null;
  freeTrialExpired: boolean;
  usage: {
    scripts: number;
    snapshots: number;
    comments: number;
    kbDocuments: number;
    driveFolders: number;
    monthlyAiQueries: number;
    totalAiQueries: number;
  };
}

export interface AdminUsersDirectoryResponse {
  ownerEmail: string;
  summary: {
    totalUsers: number;
    adminCount: number;
    activePaidCount: number;
    suspendedCount: number;
    mfaProtectedAdmins: number;
    expiredFreeTrialCount: number;
  };
  users: AdminUserDirectoryRow[];
}

export async function listAdminUsers(): Promise<AdminUsersDirectoryResponse> {
  const monthStart = getMonthStartIso();

  const [
    userRows,
    scriptCounts,
    snapshotCounts,
    commentCounts,
    kbDocCounts,
    driveFolderCounts,
    monthlyAiCounts,
    totalAiCounts,
  ] = await Promise.all([
    db.select().from(users).orderBy(desc(users.createdAt)),
    db.select({ userId: scripts.authorId, cnt: count() }).from(scripts).groupBy(scripts.authorId),
    db.select({ userId: snapshots.userId, cnt: count() }).from(snapshots).groupBy(snapshots.userId),
    db.select({ userId: comments.userId, cnt: count() }).from(comments).groupBy(comments.userId),
    db
      .select({ userId: knowledgeDocuments.ownerUserId, cnt: count() })
      .from(knowledgeDocuments)
      .groupBy(knowledgeDocuments.ownerUserId),
    db
      .select({ userId: userKnowledgeDrives.userId, cnt: count() })
      .from(userKnowledgeDrives)
      .groupBy(userKnowledgeDrives.userId),
    db
      .select({ userId: mentorLogs.userId, cnt: count() })
      .from(mentorLogs)
      .where(gte(mentorLogs.createdAt, monthStart))
      .groupBy(mentorLogs.userId),
    db
      .select({ userId: mentorLogs.userId, cnt: count() })
      .from(mentorLogs)
      .groupBy(mentorLogs.userId),
  ]);

  const toMap = (rows: Array<{ userId: string | null; cnt: number }>): Map<string, number> => {
    const map = new Map<string, number>();
    for (const r of rows) {
      if (r.userId) {
        map.set(r.userId, Number(r.cnt ?? 0));
      }
    }
    return map;
  };

  const scriptMap = toMap(scriptCounts);
  const snapshotMap = toMap(snapshotCounts);
  const commentMap = toMap(commentCounts);
  const kbDocMap = toMap(kbDocCounts);
  const driveMap = toMap(driveFolderCounts);
  const monthlyAiMap = toMap(monthlyAiCounts);
  const totalAiMap = toMap(totalAiCounts);

  let adminCount = 0;
  let activePaidCount = 0;
  let suspendedCount = 0;
  let mfaProtectedAdmins = 0;
  let expiredFreeTrialCount = 0;

  const directory: AdminUserDirectoryRow[] = userRows.map((row) => {
    const owner = isOwnerEmail(row.email);
    const effectiveRole: 'admin' | 'writer' = owner || row.role === 'admin' ? 'admin' : 'writer';
    const planTier = normalizePlanTier(row.planTier);
    const planStatus = normalizePlanStatus(row.planStatus);
    const monthlyBrl =
      planTier !== 'free' && (planStatus === 'active' || planStatus === 'trialing')
        ? PLAN_LIMITS[planTier].monthlyBrl
        : 0;
    const isSuspended = owner ? false : Boolean(row.isSuspended);
    const trial = computeFreeTrialStatus({
      role: effectiveRole,
      isOwner: owner,
      planTier,
      planStatus,
      createdAt: row.createdAt,
    });

    if (effectiveRole === 'admin') {
      adminCount += 1;
      if (row.mfaEnabled) mfaProtectedAdmins += 1;
    }
    if (monthlyBrl > 0) activePaidCount += 1;
    if (isSuspended) suspendedCount += 1;
    if (trial.freeTrialExpired) expiredFreeTrialCount += 1;

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: effectiveRole,
      isOwner: owner,
      avatarColor: row.avatarColor,
      mfaEnabled: Boolean(row.mfaEnabled),
      isSuspended,
      suspendedReason: owner ? null : row.suspendedReason ?? null,
      planTier,
      planStatus,
      monthlyBrl,
      planCurrentPeriodEnd: row.planCurrentPeriodEnd ?? null,
      termsAcceptedAt: row.termsAcceptedAt ?? null,
      lastSeenAt: row.lastSeenAt ?? null,
      createdAt: row.createdAt,
      freeTrialEndsAt: trial.freeTrialEndsAt,
      freeTrialDaysRemaining: trial.freeTrialDaysRemaining,
      freeTrialExpired: trial.freeTrialExpired,
      usage: {
        scripts: scriptMap.get(row.id) ?? 0,
        snapshots: snapshotMap.get(row.id) ?? 0,
        comments: commentMap.get(row.id) ?? 0,
        kbDocuments: kbDocMap.get(row.id) ?? 0,
        driveFolders: driveMap.get(row.id) ?? 0,
        monthlyAiQueries: monthlyAiMap.get(row.id) ?? 0,
        totalAiQueries: totalAiMap.get(row.id) ?? 0,
      },
    };
  });

  // Sort Owner first, then Admins, then most recently created
  directory.sort((a, b) => {
    if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    ownerEmail: OWNER_EMAIL,
    summary: {
      totalUsers: directory.length,
      adminCount,
      activePaidCount,
      suspendedCount,
      mfaProtectedAdmins,
      expiredFreeTrialCount,
    },
    users: directory,
  };
}

export interface OwnerUserPatchInput {
  actorUserId: string;
  targetUserId: string;
  role?: 'admin' | 'writer';
  isSuspended?: boolean;
  suspendedReason?: string | null;
  resetMfa?: boolean;
  grantCourtesyDays?: number;
}

export async function ownerUpdateUser(input: OwnerUserPatchInput): Promise<{
  id: string;
  email: string;
  role: 'admin' | 'writer';
  isSuspended: boolean;
  mfaEnabled: boolean;
}> {
  const existingRows = await db
    .select()
    .from(users)
    .where(eq(users.id, input.targetUserId))
    .limit(1);

  const target = existingRows[0];
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }

  const targetIsOwner = isOwnerEmail(target.email);
  const isSelf = target.id === input.actorUserId;
  const changes: string[] = [];
  const updatePayload: Partial<typeof users.$inferInsert> = {};

  if (input.role !== undefined) {
    if (input.role !== 'admin' && input.role !== 'writer') {
      throw new Error('Perfil de acesso inválido. Use "admin" ou "writer".');
    }
    if ((targetIsOwner || isSelf) && input.role !== 'admin') {
      throw new Error(
        'A conta proprietária não pode ser rebaixada. Ela sempre mantém controle total.'
      );
    }
    if (target.role !== input.role) {
      updatePayload.role = input.role;
      changes.push(`papel: ${target.role} → ${input.role}`);
    }
  }

  if (typeof input.isSuspended === 'boolean') {
    if ((targetIsOwner || isSelf) && input.isSuspended) {
      throw new Error('A conta proprietária não pode ser suspensa.');
    }
    updatePayload.isSuspended = input.isSuspended;
    if (input.isSuspended) {
      const cleanReason =
        typeof input.suspendedReason === 'string' && input.suspendedReason.trim()
          ? input.suspendedReason.trim().slice(0, 240)
          : 'Acesso suspenso pela administração da plataforma.';
      updatePayload.suspendedReason = cleanReason;
      updatePayload.mfaVerifiedUntil = null;
      changes.push(`conta suspensa ("${cleanReason}")`);
    } else {
      updatePayload.suspendedReason = null;
      changes.push('conta reativada');
    }
  }

  if (input.resetMfa === true) {
    if (targetIsOwner || isSelf) {
      throw new Error(
        'Por segurança, o reset remoto de 2FA só pode ser aplicado a outras contas.'
      );
    }
    updatePayload.totpSecret = null;
    updatePayload.mfaEnabled = false;
    updatePayload.mfaVerifiedUntil = null;
    changes.push('2FA TOTP redefinido');
  }

  if (typeof input.grantCourtesyDays === 'number' && Number.isFinite(input.grantCourtesyDays)) {
    const days = Math.max(1, Math.min(365, Math.round(input.grantCourtesyDays)));
    const periodEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    updatePayload.planTier = 'writer';
    updatePayload.planStatus = 'trialing';
    updatePayload.planCurrentPeriodEnd = periodEnd;
    changes.push(`cortesia Roteirista (+${days} dias até ${periodEnd.slice(0, 10)})`);

    await db.insert(subscriptionEvents).values({
      id: crypto.randomUUID(),
      userId: target.id,
      provider: 'admin',
      eventType: 'owner_courtesy_grant',
      externalEventId: `courtesy_${target.id}_${Date.now()}`,
      planTier: 'writer',
      amountBrlCents: 0,
      status: 'trialing',
      createdAt: new Date().toISOString(),
    });
  }

  if (Object.keys(updatePayload).length === 0) {
    return {
      id: target.id,
      email: target.email,
      role: target.role === 'admin' ? 'admin' : 'writer',
      isSuspended: Boolean(target.isSuspended),
      mfaEnabled: Boolean(target.mfaEnabled),
    };
  }

  const [updated] = await db
    .update(users)
    .set(updatePayload)
    .where(eq(users.id, target.id))
    .returning();

  await logAdminEvent(
    'owner_user_updated',
    `Usuário ${target.name} <${target.email}> atualizado pelo proprietário: ${changes.join(' · ')}`,
    input.actorUserId
  );

  return {
    id: updated.id,
    email: updated.email,
    role: updated.role === 'admin' ? 'admin' : 'writer',
    isSuspended: Boolean(updated.isSuspended),
    mfaEnabled: Boolean(updated.mfaEnabled),
  };
}

export async function ownerDeleteUser(
  actorUserId: string,
  targetUserId: string
): Promise<{ deletedEmail: string; deletedScripts: number }> {
  const existingRows = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  const target = existingRows[0];
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }
  if (isOwnerEmail(target.email) || target.id === actorUserId) {
    throw new Error('A conta proprietária da plataforma não pode ser excluída.');
  }

  const ownedScripts = await db
    .select({ id: scripts.id })
    .from(scripts)
    .where(eq(scripts.authorId, target.id));

  for (const s of ownedScripts) {
    resetRoomYjsState(s.id);
  }

  await db.transaction(async (tx) => {
    await tx.delete(knowledgeDocuments).where(eq(knowledgeDocuments.ownerUserId, target.id));
    await tx.delete(mentorLogs).where(eq(mentorLogs.userId, target.id));
    await tx.delete(comments).where(eq(comments.userId, target.id));
    await tx.delete(users).where(eq(users.id, target.id));
  });

  await logAdminEvent(
    'owner_user_deleted',
    `Conta removida permanentemente pelo proprietário: ${target.name} <${target.email}> (${ownedScripts.length} roteiros removidos).`,
    actorUserId
  );

  return {
    deletedEmail: target.email,
    deletedScripts: ownedScripts.length,
  };
}

export interface AdminScriptDirectoryRow {
  id: string;
  title: string;
  logline: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  sceneCount: number;
  pageCount: number;
  snapshotCount: number;
  commentCount: number;
  memberCount: number;
  activeParticipants: number;
  createdAt: string;
  updatedAt: string;
}

export async function listAdminScripts(): Promise<{
  totalScripts: number;
  activeRooms: number;
  scripts: AdminScriptDirectoryRow[];
}> {
  const [scriptRows, snapCounts, commentCounts, memberCounts] = await Promise.all([
    db
      .select({
        id: scripts.id,
        title: scripts.title,
        logline: scripts.logline,
        authorId: scripts.authorId,
        authorName: users.name,
        authorEmail: users.email,
        sceneCount: scripts.sceneCount,
        pageCount: scripts.pageCount,
        createdAt: scripts.createdAt,
        updatedAt: scripts.updatedAt,
      })
      .from(scripts)
      .innerJoin(users, eq(users.id, scripts.authorId))
      .orderBy(desc(scripts.updatedAt))
      .limit(200),
    db
      .select({ scriptId: snapshots.scriptId, cnt: count() })
      .from(snapshots)
      .groupBy(snapshots.scriptId),
    db
      .select({ scriptId: comments.scriptId, cnt: count() })
      .from(comments)
      .groupBy(comments.scriptId),
    db
      .select({ scriptId: scriptMembers.scriptId, cnt: count() })
      .from(scriptMembers)
      .groupBy(scriptMembers.scriptId),
  ]);

  const toMap = (rows: Array<{ scriptId: string; cnt: number }>): Map<string, number> => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.scriptId, Number(r.cnt ?? 0));
    return map;
  };

  const snapMap = toMap(snapCounts);
  const commentMap = toMap(commentCounts);
  const memberMap = toMap(memberCounts);

  const realtime = getRealtimeStats();
  const activeMap = new Map<string, number>();
  for (const room of realtime.roomDetails) {
    activeMap.set(room.scriptId, room.participants);
  }

  return {
    totalScripts: scriptRows.length,
    activeRooms: realtime.activeRooms,
    scripts: scriptRows.map((row) => ({
      id: row.id,
      title: row.title,
      logline: row.logline,
      authorId: row.authorId,
      authorName: row.authorName,
      authorEmail: row.authorEmail,
      sceneCount: row.sceneCount,
      pageCount: row.pageCount,
      snapshotCount: snapMap.get(row.id) ?? 0,
      commentCount: commentMap.get(row.id) ?? 0,
      memberCount: memberMap.get(row.id) ?? 0,
      activeParticipants: activeMap.get(row.id) ?? 0,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
  };
}

export async function ownerDeleteScript(
  actorUserId: string,
  scriptId: string
): Promise<{ title: string }> {
  const rows = await db
    .select({
      id: scripts.id,
      title: scripts.title,
      authorName: users.name,
    })
    .from(scripts)
    .leftJoin(users, eq(users.id, scripts.authorId))
    .where(eq(scripts.id, scriptId))
    .limit(1);

  const target = rows[0];
  if (!target) {
    throw new Error('Roteiro não encontrado.');
  }

  resetRoomYjsState(target.id);
  await db.delete(scripts).where(eq(scripts.id, target.id));

  await logAdminEvent(
    'owner_script_deleted',
    `Roteiro "${target.title}" (autor: ${target.authorName || 'desconhecido'}) excluído pelo proprietário.`,
    actorUserId
  );

  return { title: target.title };
}

export interface AdminKnowledgeResponse {
  documents: Array<{
    id: string;
    source: string;
    fileType: string;
    internalTitle: string;
    chunkCount: number;
    charCount: number;
    visibility: string;
    indexedAt: string;
    ownerUserId: string | null;
    ownerName: string | null;
    ownerEmail: string | null;
  }>;
  driveFolders: Array<{
    id: string;
    folderId: string;
    folderName: string;
    driveMode: string;
    visibility: string;
    lastSyncedAt: string | null;
    lastSummary: string | null;
    createdAt: string;
    ownerUserId: string;
    ownerName: string;
    ownerEmail: string;
    docCount: number;
  }>;
}

export async function listAdminKnowledge(): Promise<AdminKnowledgeResponse> {
  const [docRows, folderRows] = await Promise.all([
    db
      .select({
        id: knowledgeDocuments.id,
        source: knowledgeDocuments.source,
        fileType: knowledgeDocuments.fileType,
        internalTitle: knowledgeDocuments.internalTitle,
        chunkCount: knowledgeDocuments.chunkCount,
        charCount: knowledgeDocuments.charCount,
        visibility: knowledgeDocuments.visibility,
        indexedAt: knowledgeDocuments.indexedAt,
        ownerUserId: knowledgeDocuments.ownerUserId,
        folderLinkId: knowledgeDocuments.folderLinkId,
        ownerName: users.name,
        ownerEmail: users.email,
      })
      .from(knowledgeDocuments)
      .leftJoin(users, eq(users.id, knowledgeDocuments.ownerUserId))
      .orderBy(desc(knowledgeDocuments.indexedAt))
      .limit(250),
    db
      .select({
        id: userKnowledgeDrives.id,
        folderId: userKnowledgeDrives.folderId,
        folderName: userKnowledgeDrives.folderName,
        driveMode: userKnowledgeDrives.driveMode,
        visibility: userKnowledgeDrives.visibility,
        lastSyncedAt: userKnowledgeDrives.lastSyncedAt,
        lastSummary: userKnowledgeDrives.lastSummary,
        createdAt: userKnowledgeDrives.createdAt,
        ownerUserId: userKnowledgeDrives.userId,
        ownerName: users.name,
        ownerEmail: users.email,
      })
      .from(userKnowledgeDrives)
      .innerJoin(users, eq(users.id, userKnowledgeDrives.userId))
      .orderBy(desc(userKnowledgeDrives.createdAt))
      .limit(100),
  ]);

  const folderDocCounts = new Map<string, number>();
  for (const doc of docRows) {
    if (doc.folderLinkId) {
      folderDocCounts.set(doc.folderLinkId, (folderDocCounts.get(doc.folderLinkId) ?? 0) + 1);
    }
  }

  return {
    documents: docRows.map((d) => ({
      id: d.id,
      source: d.source,
      fileType: d.fileType,
      internalTitle: d.internalTitle,
      chunkCount: d.chunkCount,
      charCount: d.charCount,
      visibility: d.visibility,
      indexedAt: d.indexedAt,
      ownerUserId: d.ownerUserId,
      ownerName: d.ownerName ?? null,
      ownerEmail: d.ownerEmail ?? null,
    })),
    driveFolders: folderRows.map((f) => ({
      ...f,
      docCount: folderDocCounts.get(f.id) ?? 0,
    })),
  };
}

export async function ownerDeleteKnowledgeDoc(
  actorUserId: string,
  docId: string
): Promise<{ title: string }> {
  const rows = await db
    .select({ id: knowledgeDocuments.id, internalTitle: knowledgeDocuments.internalTitle })
    .from(knowledgeDocuments)
    .where(eq(knowledgeDocuments.id, docId))
    .limit(1);

  const doc = rows[0];
  if (!doc) {
    throw new Error('Documento não encontrado na base de pesquisa.');
  }

  await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, doc.id));

  await logAdminEvent(
    'owner_kb_doc_deleted',
    `Documento "${doc.internalTitle}" removido da base de pesquisa pelo proprietário.`,
    actorUserId
  );

  return { title: doc.internalTitle };
}

export async function ownerDeleteKnowledgeDrive(
  actorUserId: string,
  folderLinkId: string,
  removeDocs = true
): Promise<{ folderName: string }> {
  const rows = await db
    .select({ id: userKnowledgeDrives.id, folderName: userKnowledgeDrives.folderName })
    .from(userKnowledgeDrives)
    .where(eq(userKnowledgeDrives.id, folderLinkId))
    .limit(1);

  const folder = rows[0];
  if (!folder) {
    throw new Error('Pasta vinculada não encontrada.');
  }

  await db.transaction(async (tx) => {
    if (removeDocs) {
      await tx.delete(knowledgeDocuments).where(eq(knowledgeDocuments.folderLinkId, folder.id));
    } else {
      await tx
        .update(knowledgeDocuments)
        .set({ folderLinkId: null })
        .where(eq(knowledgeDocuments.folderLinkId, folder.id));
    }
    await tx.delete(userKnowledgeDrives).where(eq(userKnowledgeDrives.id, folder.id));
  });

  await logAdminEvent(
    'owner_kb_drive_deleted',
    `Pasta do Google Drive "${folder.folderName}" desvinculada pelo proprietário (docs removidos: ${removeDocs ? 'sim' : 'não'}).`,
    actorUserId
  );

  return { folderName: folder.folderName };
}

export async function queryAdminLogs(params: {
  search?: string;
  eventType?: string;
  limit?: number;
}): Promise<
  Array<{
    id: string;
    event_type: string;
    details: string;
    created_at: string;
    user_name: string | null;
    user_email: string | null;
  }>
> {
  const limit = Math.max(10, Math.min(200, Math.round(params.limit || 80)));
  const searchTerm = (params.search || '').trim();
  const eventType = (params.eventType || '').trim();

  const conditions = [];
  if (eventType && eventType !== 'all') {
    conditions.push(eq(adminLogs.eventType, eventType));
  }
  if (searchTerm) {
    const pattern = `%${searchTerm}%`;
    conditions.push(
      or(
        ilike(adminLogs.details, pattern),
        ilike(adminLogs.eventType, pattern),
        ilike(users.name, pattern),
        ilike(users.email, pattern)
      )
    );
  }

  const baseQuery = db
    .select({
      id: adminLogs.id,
      event_type: adminLogs.eventType,
      details: adminLogs.details,
      created_at: adminLogs.createdAt,
      user_name: users.name,
      user_email: users.email,
    })
    .from(adminLogs)
    .leftJoin(users, eq(users.id, adminLogs.userId));

  const rows =
    conditions.length > 0
      ? await baseQuery
          .where(conditions.length === 1 ? conditions[0] : and(...conditions))
          .orderBy(desc(adminLogs.createdAt))
          .limit(limit)
      : await baseQuery.orderBy(desc(adminLogs.createdAt)).limit(limit);

  return rows;
}
