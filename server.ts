import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import { and, count, desc, eq, inArray, isNull, lt, notInArray, or } from 'drizzle-orm';
import { db, pool } from './src/db/index.ts';
import {
  adminLogs,
  comments,
  knowledgeChunks,
  knowledgeDocuments,
  mentorLogs,
  scriptMembers,
  scripts,
  snapshots,
  userKnowledgeDrives,
  users,
} from './src/db/schema.ts';
import { logAdminEvent, countFountainMetrics } from './server/db.ts';
import {
  type AuthedRequest,
  optionalAuth,
  requireAuth,
  requireAdmin,
  requireAdminMfa,
  requireOwnerMfa,
  generateMfaSetup,
  verifyMfaCode,
  resolveScriptPermission,
  OWNER_EMAIL,
} from './server/auth.ts';
import {
  getPlatformSettings,
  getPublicPlatformStatus,
  updatePlatformSettings,
} from './server/platformSettings.ts';
import {
  listAdminKnowledge,
  listAdminScripts,
  listAdminUsers,
  ownerDeleteKnowledgeDoc,
  ownerDeleteKnowledgeDrive,
  ownerDeleteScript,
  ownerDeleteUser,
  ownerUpdateUser,
  queryAdminLogs,
} from './server/adminControl.ts';
import { buildBusinessModelData, buildPublicPlansData } from './server/businessModel.ts';
import { getOfflineFolderZipBuffer } from './server/offlineBundle.ts';
import {
  ingestDocumentBuffer,
  searchKnowledgeChunks,
  getGoogleDriveSyncStatus,
  syncGoogleDriveKnowledge,
  extractFolderIdFromInput,
  syncUserGoogleDriveFolder,
  DriveSyncAuthError,
  getEmbeddingCacheStats,
  extractPdfText,
  extractDocxText,
  extractWdzText,
} from './server/knowledge.ts';
import {
  GeminiServiceError,
  getGenAiUsageSummary,
  getTokenAuditReport,
} from './server/gemini.ts';
import { runInvisibleMentor, runKnowledgeConversation } from './server/mentor.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  renderSeoHtml,
  resolvePublicBaseUrl,
} from './server/seo.ts';
import {
  attachWebSocketServer,
  broadcastRoomEvent,
  getRealtimeStats,
  resetRoomYjsState,
} from './server/ws.ts';
import {
  adminUpdateUserSubscription,
  checkUserQuota,
  createStripeCheckoutSession,
  createStripePortalSession,
  getUserBillingSnapshot,
  isPaidPlanTier,
  listAdminSubscriptions,
  normalizePlanStatus,
  normalizePlanTier,
  processVerifiedStripeEvent,
  verifyStripeWebhookSignature,
} from './server/billing.ts';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Stripe Webhook MUST receive raw body for HMAC-SHA256 signature verification
app.post(
  '/api/billing/webhook/stripe',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (req, res) => {
    try {
      const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
      if (!webhookSecret) {
        res.status(503).json({ error: 'Webhook Stripe não configurado no servidor.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      const signature = req.header('stripe-signature');
      if (!verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
        res.status(400).json({ error: 'Assinatura Stripe inválida.' });
        return;
      }

      const event = JSON.parse(rawBody.toString('utf8'));
      const result = await processVerifiedStripeEvent(event);
      res.json({ received: true, ...result });
    } catch (err) {
      console.error('[Via_texto Billing] Stripe webhook processing error:', err);
      res.status(400).json({ error: 'Falha ao processar evento Stripe.' });
    }
  }
);

app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExt = ['.pdf', '.docx', '.fdx', '.fountain', '.txt', '.wdz'].includes(ext);
    if (allowedExt) {
      cb(null, true);
    } else {
      cb(new Error('Formato não suportado. Envie arquivos .PDF, .DOCX, .FDX, .Fountain, .TXT ou .WDZ.'));
    }
  },
});

// ============================================================================
// HEALTH CHECK
// ============================================================================
app.get('/api/health', async (_req, res) => {
  let dbHealthy = true;
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB healthcheck timeout')), 3000);
      }),
    ]);
  } catch {
    dbHealthy = false;
  } finally {
    if (timer) clearTimeout(timer);
  }
  res.status(dbHealthy ? 200 : 503).json({
    ok: dbHealthy,
    database: dbHealthy ? 'ok' : 'unavailable',
    service: 'Via_texto',
    domain: process.env.PUBLIC_APP_DOMAIN || 'viatexto.com',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/plans', (_req, res) => {
  res.json(buildPublicPlansData());
});

app.get('/api/platform/status', async (_req, res) => {
  try {
    const status = await getPublicPlatformStatus();
    res.json(status);
  } catch (err) {
    console.error('[Via_texto] GET /api/platform/status failed:', err);
    res.json({
      allowNewSignups: true,
      mentorAiEnabled: true,
      maintenanceMode: false,
      maintenanceMessage: '',
      announcementBanner: '',
      announcementTone: 'info',
    });
  }
});

// ============================================================================
// BILLING, SUBSCRIPTIONS, CHECKOUT & LGPD TERMS ACCEPTANCE
// ============================================================================
app.get('/api/billing/status', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const snapshot = await getUserBillingSnapshot(req.user!);
    res.json(snapshot);
  } catch (err) {
    console.error('[Via_texto Billing] GET /api/billing/status failed:', err);
    res.status(500).json({ error: 'Não foi possível carregar os dados da sua assinatura.' });
  }
});

app.post('/api/billing/accept-terms', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const nowIso = new Date().toISOString();
    await db
      .update(users)
      .set({ termsAcceptedAt: nowIso })
      .where(eq(users.id, req.user!.id));
    res.json({ ok: true, termsAcceptedAt: nowIso });
  } catch (err) {
    console.error('[Via_texto Billing] POST /api/billing/accept-terms failed:', err);
    res.status(500).json({ error: 'Não foi possível registrar o aceite dos Termos.' });
  }
});

app.post('/api/billing/checkout', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const planId = req.body?.planId;
    if (!isPaidPlanTier(planId)) {
      res.status(400).json({
        error: 'Selecione um plano mensal válido: Roteirista, Pro ou Estúdio.',
      });
      return;
    }

    const session = await createStripeCheckoutSession({
      user: req.user!,
      planId,
    });
    res.json(session);
  } catch (err: any) {
    if (err?.message === 'STRIPE_NOT_CONFIGURED') {
      res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        error:
          'O pagamento por cartão estará disponível em breve. Você pode solicitar a ativação da sua assinatura via Pix.',
      });
      return;
    }
    res.status(400).json({
      error: err?.message || 'Não foi possível iniciar a assinatura no momento.',
    });
  }
});

app.post('/api/billing/portal', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const result = await createStripePortalSession(req.user!);
    res.json(result);
  } catch (err: any) {
    if (err?.message === 'STRIPE_NOT_CONFIGURED') {
      res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        error: 'O gerenciamento automático de assinatura estará disponível em breve.',
      });
      return;
    }
    res.status(400).json({
      error: err?.message || 'Não foi possível abrir o portal de gerenciamento de assinatura.',
    });
  }
});

// ============================================================================
// AUTHENTICATION (Firebase Auth) & ADMIN MFA (TOTP via otplib)
// ============================================================================
app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({
    user: req.user,
    sampleScriptId: req.newlyCreatedSampleScriptId,
  });
});

app.post('/api/auth/logout', optionalAuth, async (req: AuthedRequest, res) => {
  if (req.user) {
    try {
      await db
        .update(users)
        .set({ mfaVerifiedUntil: null })
        .where(eq(users.id, req.user.id));
    } catch {
      // ignore
    }
  }
  res.json({ ok: true });
});

app.post('/api/auth/mfa/setup', requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const setup = await generateMfaSetup(req.user!.id, req.user!.email);
    res.json(setup);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erro ao gerar segredo MFA.' });
  }
});

app.post('/api/auth/mfa/verify', requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const valid = await verifyMfaCode(req.user!.id, code);
    if (!valid) {
      res.status(400).json({
        error: 'Código TOTP inválido ou expirado. Confira seu aplicativo autenticador.',
      });
      return;
    }
    await logAdminEvent(
      'admin_mfa_verified',
      `Sessão administrativa validada via 2FA (${req.user!.email})`,
      req.user!.id
    );
    res.json({
      ok: true,
      user: {
        ...req.user!,
        mfaEnabled: true,
        mfaVerified: true,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erro ao validar o código 2FA.' });
  }
});

// ============================================================================
// SCRIPTS CRUD & COLLABORATION
// ============================================================================
app.get('/api/scripts', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;

    const memberships = await db
      .select({
        scriptId: scriptMembers.scriptId,
        permission: scriptMembers.permission,
      })
      .from(scriptMembers)
      .where(eq(scriptMembers.userId, userId));

    const memberPermMap = new Map<string, string>();
    for (const m of memberships) {
      memberPermMap.set(m.scriptId, m.permission);
    }
    const memberScriptIds = Array.from(memberPermMap.keys());

    const whereClause =
      memberScriptIds.length > 0
        ? or(eq(scripts.authorId, userId), inArray(scripts.id, memberScriptIds))
        : eq(scripts.authorId, userId);

    const rows = await db
      .select({
        id: scripts.id,
        title: scripts.title,
        logline: scripts.logline,
        author_id: scripts.authorId,
        scene_count: scripts.sceneCount,
        page_count: scripts.pageCount,
        drive_file_id: scripts.driveFileId,
        drive_synced_at: scripts.driveSyncedAt,
        created_at: scripts.createdAt,
        updated_at: scripts.updatedAt,
        author_name: users.name,
      })
      .from(scripts)
      .innerJoin(users, eq(users.id, scripts.authorId))
      .where(whereClause)
      .orderBy(desc(scripts.updatedAt));

    const enriched = rows.map((row) => ({
      ...row,
      permission:
        row.author_id === userId ? 'owner' : (memberPermMap.get(row.id) || 'view'),
    }));

    res.json({ scripts: enriched });
  } catch (err) {
    console.error('[Via_texto] GET /api/scripts failed:', err);
    res.status(500).json({ error: 'Não foi possível carregar os roteiros no momento.' });
  }
});

app.post('/api/scripts', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const logline = typeof req.body?.logline === 'string' ? req.body.logline.trim() : '';
    const initialFountain =
      typeof req.body?.contentFountain === 'string' && req.body.contentFountain.trim()
        ? req.body.contentFountain
        : `INT. LOCAÇÃO - DIA\n\nDescreva a ação inicial da cena aqui.\n\nPERSONAGEM\n(breve rubrica)\nPrimeira fala do roteiro.`;

    if (!title || title.length > 140) {
      res
        .status(400)
        .json({ error: 'Informe um título válido para o roteiro (até 140 caracteres).' });
      return;
    }

    const settings = await getPlatformSettings();
    if (settings.maintenanceMode && req.user!.role !== 'admin') {
      res.status(503).json({
        code: 'MAINTENANCE_MODE',
        error: settings.maintenanceMessage,
      });
      return;
    }

    const scriptQuota = await checkUserQuota(req.user!, 'create_script');
    if (!scriptQuota.allowed) {
      res.status(402).json(scriptQuota);
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const shareEditToken = crypto.randomBytes(16).toString('hex');
    const shareViewToken = crypto.randomBytes(16).toString('hex');
    const { sceneCount, pageCount } = countFountainMetrics(initialFountain);

    await db.transaction(async (tx) => {
      await tx.insert(scripts).values({
        id,
        title,
        logline,
        authorId: req.user!.id,
        yjsState: null,
        contentFountain: initialFountain,
        sceneCount,
        pageCount,
        shareEditToken,
        shareViewToken,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(scriptMembers).values({
        scriptId: id,
        userId: req.user!.id,
        permission: 'owner',
        joinedAt: now,
      });
    });

    await logAdminEvent('script_created', `Roteiro criado: "${title}"`, req.user!.id);

    res.status(201).json({
      script: {
        id,
        title,
        logline,
        author_id: req.user!.id,
        author_name: req.user!.name,
        content_fountain: initialFountain,
        scene_count: sceneCount,
        page_count: pageCount,
        share_edit_token: shareEditToken,
        share_view_token: shareViewToken,
        drive_file_id: null,
        drive_synced_at: null,
        permission: 'owner',
        created_at: now,
        updated_at: now,
      },
    });
  } catch (err) {
    console.error('[Via_texto] POST /api/scripts failed:', err);
    res.status(500).json({ error: 'Não foi possível criar o roteiro.' });
  }
});

app.get('/api/scripts/:id', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );

    if (!script) {
      res.status(404).json({ error: 'Roteiro não encontrado.' });
      return;
    }
    if (!permission) {
      res.status(403).json({ error: 'Você não tem permissão para abrir este roteiro.' });
      return;
    }

    const authorRows = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, script.authorId))
      .limit(1);

    const effectivePermission =
      req.user?.freeTrialExpired && (permission === 'owner' || permission === 'edit')
        ? 'view'
        : permission;

    res.json({
      script: {
        id: script.id,
        title: script.title,
        logline: script.logline,
        author_id: script.authorId,
        author_name: authorRows[0]?.name || 'Roteirista',
        content_fountain: script.contentFountain,
        has_yjs_state: Boolean(script.yjsState && script.yjsState.length > 0),
        scene_count: script.sceneCount,
        page_count: script.pageCount,
        share_edit_token:
          effectivePermission === 'owner' || effectivePermission === 'edit'
            ? script.shareEditToken
            : null,
        share_view_token: script.shareViewToken,
        drive_file_id: script.driveFileId,
        drive_synced_at: script.driveSyncedAt,
        permission: effectivePermission,
        created_at: script.createdAt,
        updated_at: script.updatedAt,
      },
    });
  } catch (err) {
    console.error('[Via_texto] GET /api/scripts/:id failed:', err);
    res.status(500).json({ error: 'Erro ao carregar o roteiro.' });
  }
});

app.patch('/api/scripts/:id', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );

    if (!script) {
      res.status(404).json({ error: 'Roteiro não encontrado.' });
      return;
    }
    if (permission !== 'owner' && permission !== 'edit') {
      res.status(403).json({ error: 'Este link permite apenas visualização.' });
      return;
    }
    if (req.user) {
      const editQuota = await checkUserQuota(req.user, 'edit_script');
      if (!editQuota.allowed) {
        res.status(402).json(editQuota);
        return;
      }
    }

    const baseUpdatedAtRaw =
      typeof req.body?.baseUpdatedAt === 'string' ? req.body.baseUpdatedAt.trim() : '';
    if (baseUpdatedAtRaw) {
      const baseTs = new Date(baseUpdatedAtRaw).getTime();
      const serverTs = new Date(script.updatedAt || 0).getTime();
      if (Number.isFinite(baseTs) && Number.isFinite(serverTs) && serverTs - baseTs > 1500) {
        res.status(409).json({
          code: 'SCRIPT_VERSION_CONFLICT',
          error:
            'Existe uma edição mais recente online para este roteiro. Suas alterações serão mescladas sem sobrescrever o texto do servidor.',
          serverScript: {
            title: script.title,
            logline: script.logline,
            content_fountain: script.contentFountain,
            scene_count: script.sceneCount,
            page_count: script.pageCount,
            updated_at: script.updatedAt,
          },
        });
        return;
      }
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140).replace(/\0/g, '')
        : script.title;
    const logline =
      typeof req.body?.logline === 'string'
        ? req.body.logline.trim().slice(0, 500).replace(/\0/g, '')
        : script.logline;
    const contentFountain =
      typeof req.body?.contentFountain === 'string'
        ? req.body.contentFountain.replace(/\0/g, '')
        : script.contentFountain;
    const metrics = countFountainMetrics(contentFountain);
    const now = new Date().toISOString();

    await db
      .update(scripts)
      .set({
        title,
        logline,
        contentFountain,
        sceneCount: metrics.sceneCount,
        pageCount: metrics.pageCount,
        updatedAt: now,
      })
      .where(eq(scripts.id, script.id));

    res.json({
      ok: true,
      title,
      logline,
      scene_count: metrics.sceneCount,
      page_count: metrics.pageCount,
      updated_at: now,
    });
  } catch (err) {
    console.error('[Via_texto] PATCH /api/scripts/:id failed:', err);
    res.status(500).json({ error: 'Erro ao salvar alterações do roteiro.' });
  }
});

app.post('/api/scripts/:id/drive-synced', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { permission, script } = await resolveScriptPermission(String(req.params.id), req.user);
    if (!script || !permission) {
      res.status(403).json({ error: 'Sem permissão para atualizar o status de backup.' });
      return;
    }
    const driveFileId =
      typeof req.body?.driveFileId === 'string' ? req.body.driveFileId.trim() : null;
    const now = new Date().toISOString();

    await db
      .update(scripts)
      .set({ driveFileId, driveSyncedAt: now })
      .where(eq(scripts.id, script.id));

    res.json({ ok: true, drive_file_id: driveFileId, drive_synced_at: now });
  } catch (err) {
    console.error('[Via_texto] POST drive-synced failed:', err);
    res.status(500).json({ error: 'Erro ao registrar backup no Google Drive.' });
  }
});

app.delete('/api/scripts/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { permission, script } = await resolveScriptPermission(String(req.params.id), req.user);
    if (!script) {
      res.status(404).json({ error: 'Roteiro não encontrado.' });
      return;
    }
    if (permission !== 'owner') {
      res.status(403).json({ error: 'Apenas o autor ou administrador pode excluir este roteiro.' });
      return;
    }
    resetRoomYjsState(script.id);
    await db.delete(scripts).where(eq(scripts.id, script.id));
    await logAdminEvent('script_deleted', `Roteiro excluído: "${script.title}"`, req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Via_texto] DELETE /api/scripts/:id failed:', err);
    res.status(500).json({ error: 'Não foi possível excluir o roteiro.' });
  }
});

app.post('/api/scripts/import-file', requireAuth, upload.single('file'), async (req: AuthedRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      return;
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    let rawText = '';
    const extractedTitle = (req.file.originalname || 'Roteiro').replace(/\.[^/.]+$/, '').trim().replace(/\0/g, '') || 'Roteiro Importado';

    if (ext === '.pdf') {
      rawText = await extractPdfText(req.file.buffer);
    } else if (ext === '.docx') {
      rawText = await extractDocxText(req.file.buffer);
    } else if (ext === '.wdz') {
      const wdz = extractWdzText(req.file.buffer);
      res.json({
        title: (wdz.title || extractedTitle).replace(/\0/g, ''),
        contentFountain: (wdz.contentFountain || '').replace(/\0/g, ''),
      });
      return;
    } else {
      rawText = req.file.buffer.toString('utf8');
    }

    let contentFountain = (rawText || '').replace(/\0/g, '');
    if (!contentFountain.trim()) {
      contentFountain = `INT. ${extractedTitle.toUpperCase()} - DIA\n\nConteúdo importado.`;
    }

    res.json({
      title: extractedTitle,
      contentFountain,
    });
  } catch (err: any) {
    console.error('[Via_texto Import File] Error:', err);
    res.status(400).json({ error: err?.message || 'Falha ao processar arquivo importado.' });
  }
});

// ============================================================================
// VERSION SNAPSHOTS
// ============================================================================
app.get('/api/scripts/:id/snapshots', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!permission) {
      res.status(403).json({ error: 'Sem permissão para visualizar o histórico.' });
      return;
    }

    const rows = await db
      .select({
        id: snapshots.id,
        script_id: snapshots.scriptId,
        author_name: snapshots.authorName,
        label: snapshots.label,
        content_fountain: snapshots.contentFountain,
        created_at: snapshots.createdAt,
      })
      .from(snapshots)
      .where(eq(snapshots.scriptId, String(req.params.id)))
      .orderBy(desc(snapshots.createdAt))
      .limit(50);

    res.json({ snapshots: rows });
  } catch (err) {
    console.error('[Via_texto] GET snapshots failed:', err);
    res.status(500).json({ error: 'Erro ao carregar o histórico de versões.' });
  }
});

app.post('/api/scripts/:id/snapshots', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!script || (permission !== 'owner' && permission !== 'edit')) {
      res.status(403).json({ error: 'Sem permissão para criar versões neste roteiro.' });
      return;
    }
    if (req.user) {
      const editQuota = await checkUserQuota(req.user, 'edit_script');
      if (!editQuota.allowed) {
        res.status(402).json(editQuota);
        return;
      }
    }

    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 120)
        : `Revisão ${new Date().toLocaleString('pt-BR')}`;
    const contentFountain =
      typeof req.body?.contentFountain === 'string'
        ? req.body.contentFountain
        : script.contentFountain;

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const actorName = req.user?.name || 'Colaborador';

    await db.insert(snapshots).values({
      id,
      scriptId: script.id,
      userId: req.user?.id || 'guest',
      authorName: actorName,
      label,
      contentFountain,
      yjsState: script.yjsState,
      createdAt: now,
    });

    broadcastRoomEvent(script.id, {
      type: 'snapshot:created',
      actorName,
      message: `${actorName} salvou a versão "${label}".`,
      payload: { snapshotId: id, label },
    });

    res.status(201).json({
      snapshot: {
        id,
        script_id: script.id,
        author_name: actorName,
        label,
        content_fountain: contentFountain,
        created_at: now,
      },
    });
  } catch (err) {
    console.error('[Via_texto] POST snapshots failed:', err);
    res.status(500).json({ error: 'Não foi possível salvar a versão.' });
  }
});

app.post(
  '/api/scripts/:id/snapshots/:snapshotId/restore',
  optionalAuth,
  async (req: AuthedRequest, res) => {
    try {
      const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
      const { permission, script } = await resolveScriptPermission(
        String(req.params.id),
        req.user,
        shareToken
      );
      if (!script || (permission !== 'owner' && permission !== 'edit')) {
        res.status(403).json({ error: 'Sem permissão para restaurar versões.' });
        return;
      }
      if (req.user) {
        const editQuota = await checkUserQuota(req.user, 'edit_script');
        if (!editQuota.allowed) {
          res.status(402).json(editQuota);
          return;
        }
      }

      const snapRows = await db
        .select()
        .from(snapshots)
        .where(
          and(
            eq(snapshots.id, String(req.params.snapshotId)),
            eq(snapshots.scriptId, script.id)
          )
        )
        .limit(1);

      const snap = snapRows[0];
      if (!snap) {
        res.status(404).json({ error: 'Versão não encontrada.' });
        return;
      }

      const metrics = countFountainMetrics(snap.contentFountain);
      const now = new Date().toISOString();

      await db
        .update(scripts)
        .set({
          contentFountain: snap.contentFountain,
          yjsState: null,
          sceneCount: metrics.sceneCount,
          pageCount: metrics.pageCount,
          updatedAt: now,
        })
        .where(eq(scripts.id, script.id));

      resetRoomYjsState(script.id);

      const actorName = req.user?.name || 'Colaborador';
      broadcastRoomEvent(script.id, {
        type: 'snapshot:restored',
        actorName,
        message: `${actorName} restaurou a versão "${snap.label}".`,
        payload: { snapshotId: snap.id, contentFountain: snap.contentFountain },
      });

      res.json({
        ok: true,
        contentFountain: snap.contentFountain,
        label: snap.label,
      });
    } catch (err) {
      console.error('[Via_texto] POST restore snapshot failed:', err);
      res.status(500).json({ error: 'Erro ao restaurar a versão.' });
    }
  }
);

// ============================================================================
// SCENE-LINKED COMMENTS
// ============================================================================
app.get('/api/scripts/:id/comments', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!permission) {
      res.status(403).json({ error: 'Sem permissão para ler comentários.' });
      return;
    }

    const rows = await db
      .select({
        id: comments.id,
        script_id: comments.scriptId,
        scene_id: comments.sceneId,
        scene_heading: comments.sceneHeading,
        user_id: comments.userId,
        author_name: comments.authorName,
        body: comments.body,
        resolved: comments.resolved,
        created_at: comments.createdAt,
      })
      .from(comments)
      .where(eq(comments.scriptId, String(req.params.id)))
      .orderBy(desc(comments.createdAt));

    res.json({ comments: rows });
  } catch (err) {
    console.error('[Via_texto] GET comments failed:', err);
    res.status(500).json({ error: 'Erro ao carregar comentários.' });
  }
});

app.post('/api/scripts/:id/comments', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!script || !permission) {
      res.status(403).json({ error: 'Sem permissão para comentar neste roteiro.' });
      return;
    }
    if (req.user) {
      const editQuota = await checkUserQuota(req.user, 'edit_script');
      if (!editQuota.allowed) {
        res.status(402).json(editQuota);
        return;
      }
    }

    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const sceneId = typeof req.body?.sceneId === 'string' ? req.body.sceneId.trim() : 'geral';
    const sceneHeading =
      typeof req.body?.sceneHeading === 'string' && req.body.sceneHeading.trim()
        ? req.body.sceneHeading.trim().slice(0, 140)
        : 'Roteiro Geral';

    if (!body || body.length > 2000) {
      res.status(400).json({ error: 'Digite um comentário válido (até 2000 caracteres).' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const actorName =
      req.user?.name ||
      (typeof req.body?.guestName === 'string' && req.body.guestName.trim()) ||
      'Leitor';

    await db.insert(comments).values({
      id,
      scriptId: script.id,
      sceneId,
      sceneHeading,
      userId: req.user?.id || 'guest',
      authorName: actorName,
      body,
      resolved: 0,
      createdAt: now,
    });

    const comment = {
      id,
      script_id: script.id,
      scene_id: sceneId,
      scene_heading: sceneHeading,
      user_id: req.user?.id || 'guest',
      author_name: actorName,
      body,
      resolved: 0,
      created_at: now,
    };

    broadcastRoomEvent(script.id, {
      type: 'comment:created',
      actorName,
      message: `${actorName} comentou em ${sceneHeading}.`,
      payload: { comment },
    });

    res.status(201).json({ comment });
  } catch (err) {
    console.error('[Via_texto] POST comments failed:', err);
    res.status(500).json({ error: 'Não foi possível enviar o comentário.' });
  }
});

app.patch('/api/scripts/:id/comments/:commentId', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!script || (permission !== 'owner' && permission !== 'edit')) {
      res.status(403).json({ error: 'Sem permissão para alterar comentários.' });
      return;
    }

    const resolved = req.body?.resolved ? 1 : 0;
    await db
      .update(comments)
      .set({ resolved })
      .where(
        and(eq(comments.id, String(req.params.commentId)), eq(comments.scriptId, script.id))
      );

    broadcastRoomEvent(script.id, {
      type: 'comment:resolved',
      actorName: req.user?.name || 'Colaborador',
      message: resolved
        ? 'Um comentário foi marcado como resolvido.'
        : 'Um comentário foi reaberto.',
      payload: { commentId: req.params.commentId, resolved },
    });

    res.json({ ok: true, resolved });
  } catch (err) {
    console.error('[Via_texto] PATCH comment failed:', err);
    res.status(500).json({ error: 'Erro ao atualizar comentário.' });
  }
});

app.delete('/api/scripts/:id/comments/:commentId', optionalAuth, async (req: AuthedRequest, res) => {
  try {
    const shareToken = typeof req.query.share === 'string' ? req.query.share : null;
    const { permission, script } = await resolveScriptPermission(
      String(req.params.id),
      req.user,
      shareToken
    );
    if (!script || (permission !== 'owner' && permission !== 'edit')) {
      res.status(403).json({ error: 'Sem permissão para remover comentários.' });
      return;
    }

    await db
      .delete(comments)
      .where(
        and(eq(comments.id, String(req.params.commentId)), eq(comments.scriptId, script.id))
      );
    res.json({ ok: true });
  } catch (err) {
    console.error('[Via_texto] DELETE comment failed:', err);
    res.status(500).json({ error: 'Erro ao remover comentário.' });
  }
});

// ============================================================================
// INVISIBLE MENTOR IA (/api/mentor)
// ============================================================================
app.post('/api/mentor', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const mode = req.body?.mode === 'analyze_scene' ? 'analyze_scene' : 'chat';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const sceneText = typeof req.body?.sceneText === 'string' ? req.body.sceneText : '';
    const sceneHeading = typeof req.body?.sceneHeading === 'string' ? req.body.sceneHeading : '';
    const scriptTitle = typeof req.body?.scriptTitle === 'string' ? req.body.scriptTitle : '';
    const scriptId = typeof req.body?.scriptId === 'string' ? req.body.scriptId : undefined;
    const history = Array.isArray(req.body?.history) ? req.body.history : [];

    if (mode === 'chat' && !message) {
      res.status(400).json({ error: 'Escreva sua dúvida ou pedido para o Mentor.' });
      return;
    }
    if (mode === 'analyze_scene' && !sceneText.trim()) {
      res.status(400).json({
        error: 'Posicione o cursor em uma cena com conteúdo antes de solicitar a análise.',
      });
      return;
    }

    const settings = await getPlatformSettings();
    if (settings.maintenanceMode && req.user!.role !== 'admin') {
      res.status(503).json({
        code: 'MAINTENANCE_MODE',
        error: settings.maintenanceMessage,
      });
      return;
    }
    if (!settings.mentorAiEnabled && req.user!.role !== 'admin') {
      res.status(503).json({
        code: 'MENTOR_AI_DISABLED',
        error: 'O Mentor IA está temporariamente desativado pela administração da plataforma.',
      });
      return;
    }

    const aiQuota = await checkUserQuota(req.user!, 'mentor_query');
    if (!aiQuota.allowed) {
      res.status(402).json(aiQuota);
      return;
    }

    const result = await runInvisibleMentor({
      userId: req.user!.id,
      scriptId,
      mode,
      message,
      sceneText,
      sceneHeading,
      scriptTitle,
      history,
    });

    res.json(result);
  } catch (err: unknown) {
    console.error('[Via_texto Mentor] Error:', err);
    const statusCode = err instanceof GeminiServiceError ? err.statusCode : 500;
    const message = err instanceof Error ? err.message : 'Erro ao consultar o Mentor IA.';
    res.status(statusCode).json({
      error: message,
      ...(err instanceof GeminiServiceError ? { code: err.code } : {}),
    });
  }
});

// ============================================================================
// INTEGRATED KNOWLEDGE BASE (PER-USER & COLLABORATIVE DRIVE, UPLOAD, SEARCH, Q&A)
// ============================================================================
app.get('/api/knowledge/documents', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;

    const docs = await db
      .select({
        id: knowledgeDocuments.id,
        source: knowledgeDocuments.source,
        file_type: knowledgeDocuments.fileType,
        internal_title: knowledgeDocuments.internalTitle,
        modified_time: knowledgeDocuments.modifiedTime,
        chunk_count: knowledgeDocuments.chunkCount,
        char_count: knowledgeDocuments.charCount,
        indexed_at: knowledgeDocuments.indexedAt,
        owner_user_id: knowledgeDocuments.ownerUserId,
        visibility: knowledgeDocuments.visibility,
        folder_link_id: knowledgeDocuments.folderLinkId,
      })
      .from(knowledgeDocuments)
      .where(
        or(
          isNull(knowledgeDocuments.ownerUserId),
          eq(knowledgeDocuments.visibility, 'shared'),
          eq(knowledgeDocuments.ownerUserId, userId)
        )
      )
      .orderBy(desc(knowledgeDocuments.indexedAt));

    const folderRows = await db
      .select({
        id: userKnowledgeDrives.id,
        user_id: userKnowledgeDrives.userId,
        folder_id: userKnowledgeDrives.folderId,
        folder_name: userKnowledgeDrives.folderName,
        drive_mode: userKnowledgeDrives.driveMode,
        visibility: userKnowledgeDrives.visibility,
        last_synced_at: userKnowledgeDrives.lastSyncedAt,
        last_summary: userKnowledgeDrives.lastSummary,
        created_at: userKnowledgeDrives.createdAt,
        owner_name: users.name,
      })
      .from(userKnowledgeDrives)
      .innerJoin(users, eq(users.id, userKnowledgeDrives.userId))
      .where(
        or(
          eq(userKnowledgeDrives.userId, userId),
          eq(userKnowledgeDrives.visibility, 'shared')
        )
      )
      .orderBy(desc(userKnowledgeDrives.createdAt));

    const docCountByFolder = new Map<string, number>();
    for (const d of docs) {
      if (d.folder_link_id) {
        docCountByFolder.set(
          d.folder_link_id,
          (docCountByFolder.get(d.folder_link_id) || 0) + 1
        );
      }
    }

    const linkedFolders = folderRows.map((f) => ({
      ...f,
      doc_count: docCountByFolder.get(f.id) || 0,
    }));

    const status = await getGoogleDriveSyncStatus(userId);
    res.json({ documents: docs, linkedFolders, status });
  } catch (err) {
    console.error('[Via_texto KB] GET /api/knowledge/documents failed:', err);
    res.status(500).json({ error: 'Erro ao carregar a Base de Conhecimento.' });
  }
});

app.post('/api/knowledge/drive-folders', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const rawFolderInput =
      typeof req.body?.folderIdOrUrl === 'string' ? req.body.folderIdOrUrl.trim() : '';
    const folderId = extractFolderIdFromInput(rawFolderInput);
    if (!folderId) {
      res.status(400).json({
        error:
          'Informe um ID ou link válido de pasta do Google Drive (ex.: https://drive.google.com/drive/folders/...).',
      });
      return;
    }

    const folderName =
      typeof req.body?.folderName === 'string' && req.body.folderName.trim()
        ? req.body.folderName.trim().slice(0, 120)
        : `Pasta Drive (${folderId.slice(0, 8)})`;
    const driveMode: 'personal' | 'collaborative' =
      req.body?.driveMode === 'collaborative' ? 'collaborative' : 'personal';
    const visibility: 'private' | 'shared' =
      req.body?.visibility === 'shared' ? 'shared' : 'private';

    const existingRows = await db
      .select()
      .from(userKnowledgeDrives)
      .where(
        and(
          eq(userKnowledgeDrives.userId, req.user!.id),
          eq(userKnowledgeDrives.folderId, folderId)
        )
      )
      .limit(1);

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      await db
        .update(userKnowledgeDrives)
        .set({ folderName, driveMode, visibility })
        .where(eq(userKnowledgeDrives.id, existing.id));

      const docCntRows = await db
        .select({ cnt: count() })
        .from(knowledgeDocuments)
        .where(eq(knowledgeDocuments.folderLinkId, existing.id));

      res.json({
        folder: {
          id: existing.id,
          user_id: existing.userId,
          folder_id: existing.folderId,
          folder_name: folderName,
          drive_mode: driveMode,
          visibility,
          last_synced_at: existing.lastSyncedAt,
          last_summary: existing.lastSummary,
          created_at: existing.createdAt,
          owner_name: req.user!.name,
          doc_count: Number(docCntRows[0]?.cnt ?? 0),
        },
      });
      return;
    }

    const folderQuota = await checkUserQuota(req.user!, 'drive_folder');
    if (!folderQuota.allowed) {
      res.status(402).json(folderQuota);
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.insert(userKnowledgeDrives).values({
      id,
      userId: req.user!.id,
      folderId,
      folderName,
      driveMode,
      visibility,
      createdAt: now,
    });

    await logAdminEvent(
      'kb_drive_linked',
      `Pasta do Google Drive vinculada (${driveMode}/${visibility}) pelo usuário.`,
      req.user!.id
    );

    res.status(201).json({
      folder: {
        id,
        user_id: req.user!.id,
        folder_id: folderId,
        folder_name: folderName,
        drive_mode: driveMode,
        visibility,
        last_synced_at: null,
        last_summary: null,
        created_at: now,
        owner_name: req.user!.name,
        doc_count: 0,
      },
    });
  } catch (err) {
    console.error('[Via_texto KB] POST drive-folders failed:', err);
    res.status(500).json({ error: 'Não foi possível vincular a pasta do Google Drive.' });
  }
});

app.post('/api/knowledge/drive-folders/:id/sync', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const folderLinkId = String(req.params.id);
    const rows = await db
      .select()
      .from(userKnowledgeDrives)
      .where(eq(userKnowledgeDrives.id, folderLinkId))
      .limit(1);

    const folder = rows[0];
    if (!folder) {
      res.status(404).json({ error: 'Pasta vinculada não encontrada.' });
      return;
    }
    if (folder.userId !== req.user!.id && folder.visibility !== 'shared') {
      res.status(403).json({ error: 'Sem permissão para sincronizar esta pasta.' });
      return;
    }
    const syncQuota = await checkUserQuota(req.user!, 'edit_script');
    if (!syncQuota.allowed) {
      res.status(402).json(syncQuota);
      return;
    }

    const bodyToken =
      req.body && typeof req.body === 'object' && typeof req.body.googleAccessToken === 'string'
        ? req.body.googleAccessToken
        : '';
    const headerToken = req.header('x-google-access-token') || '';
    const googleAccessToken = (bodyToken || headerToken).trim();

    if (!googleAccessToken) {
      res.status(401).json({
        code: 'DRIVE_REAUTH_REQUIRED',
        error: 'Conecte sua conta Google Drive primeiro para autorizar a leitura desta pasta.',
      });
      return;
    }

    if (googleAccessToken.length > 4096 || /[\r\n\0\s]/.test(googleAccessToken)) {
      res.status(400).json({
        code: 'DRIVE_TOKEN_INVALID',
        error: 'Token de autorização do Google Drive inválido. Reconecte sua conta e tente novamente.',
      });
      return;
    }

    const summary = await syncUserGoogleDriveFolder({
      userId: folder.userId,
      folderLinkId: folder.id,
      folderId: folder.folderId,
      visibility: folder.visibility === 'shared' ? 'shared' : 'private',
      googleAccessToken,
    });
    res.json({ ok: true, summary });
  } catch (err: unknown) {
    if (err instanceof DriveSyncAuthError) {
      res.status(401).json({ code: err.code, error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Falha ao sincronizar pasta do Google Drive.';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/knowledge/drive-folders/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const folderLinkId = String(req.params.id);
    const rows = await db
      .select({ id: userKnowledgeDrives.id, userId: userKnowledgeDrives.userId })
      .from(userKnowledgeDrives)
      .where(eq(userKnowledgeDrives.id, folderLinkId))
      .limit(1);

    const folder = rows[0];
    if (!folder) {
      res.status(404).json({ error: 'Pasta vinculada não encontrada.' });
      return;
    }
    if (folder.userId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({
        error: 'Apenas quem vinculou esta pasta ou um administrador pode removê-la.',
      });
      return;
    }

    const removeDocs = req.query.removeDocs !== 'false';
    await db.transaction(async (tx) => {
      if (removeDocs) {
        await tx
          .delete(knowledgeDocuments)
          .where(eq(knowledgeDocuments.folderLinkId, folder.id));
      } else {
        await tx
          .update(knowledgeDocuments)
          .set({ folderLinkId: null })
          .where(eq(knowledgeDocuments.folderLinkId, folder.id));
      }
      await tx.delete(userKnowledgeDrives).where(eq(userKnowledgeDrives.id, folder.id));
    });

    await logAdminEvent(
      'kb_drive_unlinked',
      `Pasta do Google Drive desvinculada (${folder.id}).`,
      req.user!.id
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[Via_texto KB] DELETE drive-folders failed:', err);
    res.status(500).json({ error: 'Erro ao desvincular a pasta.' });
  }
});

app.post('/api/knowledge/upload', requireAuth, (req: AuthedRequest, res) => {
  upload.single('file')(req, res, async (uploadErr: any) => {
    if (uploadErr) {
      res.status(400).json({ error: uploadErr.message || 'Falha no upload do arquivo.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Selecione um manual em formato PDF ou DOCX.' });
      return;
    }

    try {
      const kbQuota = await checkUserQuota(req.user!, 'kb_document');
      if (!kbQuota.allowed) {
        res.status(402).json(kbQuota);
        return;
      }

      const ext = path.extname(req.file.originalname).toLowerCase();
      const fileType: 'pdf' | 'docx' = ext === '.docx' ? 'docx' : 'pdf';
      const customLabel =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim().slice(0, 120)
          : path.basename(req.file.originalname, ext).slice(0, 120);
      const visibility: 'private' | 'shared' =
        req.body?.visibility === 'shared' ? 'shared' : 'private';

      const result = await ingestDocumentBuffer({
        buffer: req.file.buffer,
        fileType,
        internalTitle: customLabel,
        source: 'upload',
        ownerUserId: req.user!.id,
        visibility,
      });

      await logAdminEvent(
        'kb_upload',
        `Manual indexado (${fileType.toUpperCase()} / ${visibility}): ${result.chunkCount} fragmentos semânticos.`,
        req.user!.id
      );

      res.status(201).json({
        ok: true,
        ...result,
        title: customLabel,
        fileType,
        visibility,
      });
    } catch (err: any) {
      console.error('[Via_texto KB Upload] Error:', err);
      res.status(400).json({
        error: err?.message || 'Não foi possível extrair e indexar o conteúdo deste manual.',
      });
    }
  });
});

app.delete('/api/knowledge/documents/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const docId = String(req.params.id);
    const rows = await db
      .select({
        id: knowledgeDocuments.id,
        ownerUserId: knowledgeDocuments.ownerUserId,
      })
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.id, docId))
      .limit(1);

    const doc = rows[0];
    if (!doc) {
      res.status(404).json({ error: 'Documento não encontrado.' });
      return;
    }
    if (doc.ownerUserId !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({
        error: 'Apenas o proprietário deste manual ou um administrador pode removê-lo.',
      });
      return;
    }

    await db.delete(knowledgeDocuments).where(eq(knowledgeDocuments.id, docId));
    await logAdminEvent('kb_delete', `Documento removido da base (${docId})`, req.user!.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[Via_texto KB] DELETE document failed:', err);
    res.status(500).json({ error: 'Erro ao remover o documento.' });
  }
});

app.post('/api/knowledge/search', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const searchQuota = await checkUserQuota(req.user!, 'edit_script');
    if (!searchQuota.allowed) {
      res.status(402).json(searchQuota);
      return;
    }
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Digite uma consulta para a busca semântica.' });
      return;
    }
    const hits = await searchKnowledgeChunks(query, 8, req.user!.id);
    res.json({ hits });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erro na busca semântica.' });
  }
});

app.post('/api/knowledge/ask', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    if (!question) {
      res.status(400).json({ error: 'Escreva uma pergunta para consultar a Base de Conhecimento.' });
      return;
    }

    const settings = await getPlatformSettings();
    if (settings.maintenanceMode && req.user!.role !== 'admin') {
      res.status(503).json({
        code: 'MAINTENANCE_MODE',
        error: settings.maintenanceMessage,
      });
      return;
    }
    if (!settings.mentorAiEnabled && req.user!.role !== 'admin') {
      res.status(503).json({
        code: 'MENTOR_AI_DISABLED',
        error: 'A IA da Pesquisa está temporariamente desativada pela administração da plataforma.',
      });
      return;
    }

    const aiQuota = await checkUserQuota(req.user!, 'mentor_query');
    if (!aiQuota.allowed) {
      res.status(402).json(aiQuota);
      return;
    }

    const result = await runKnowledgeConversation({
      userId: req.user!.id,
      question,
      history,
    });
    res.json(result);
  } catch (err: unknown) {
    console.error('[Via_texto KB Ask] Error:', err);
    const statusCode = err instanceof GeminiServiceError ? err.statusCode : 500;
    const message =
      err instanceof Error ? err.message : 'Erro ao consultar a IA conversacional.';
    res.status(statusCode).json({
      error: message,
      ...(err instanceof GeminiServiceError ? { code: err.code } : {}),
    });
  }
});

app.post('/api/knowledge/sync-drive', requireAdminMfa, async (req: AuthedRequest, res) => {
  try {
    const summary = await syncGoogleDriveKnowledge(req.user!.id);
    res.json({ ok: true, summary });
  } catch (err: any) {
    res
      .status(400)
      .json({ error: err?.message || 'Erro ao sincronizar pasta global do Google Drive.' });
  }
});

// ============================================================================
// ADMIN PANEL METRICS, MAINTENANCE & CSV REPORT (MFA PROTECTED)
// ============================================================================
app.get('/api/admin/metrics', requireAdminMfa, async (_req, res) => {
  try {
    const [
      uCnt,
      sCnt,
      snCnt,
      cCnt,
      mCnt,
      kdCnt,
      kcCnt,
      alCnt,
      recentLogs,
      recentMentorQueries,
      driveStatus,
      genaiUsage,
    ] = await Promise.all([
      db.select({ cnt: count() }).from(users),
      db.select({ cnt: count() }).from(scripts),
      db.select({ cnt: count() }).from(snapshots),
      db.select({ cnt: count() }).from(comments),
      db.select({ cnt: count() }).from(mentorLogs),
      db.select({ cnt: count() }).from(knowledgeDocuments),
      db.select({ cnt: count() }).from(knowledgeChunks),
      db.select({ cnt: count() }).from(adminLogs),
      db
        .select({
          id: adminLogs.id,
          event_type: adminLogs.eventType,
          details: adminLogs.details,
          created_at: adminLogs.createdAt,
          user_name: users.name,
        })
        .from(adminLogs)
        .leftJoin(users, eq(users.id, adminLogs.userId))
        .orderBy(desc(adminLogs.createdAt))
        .limit(40),
      db
        .select({
          id: mentorLogs.id,
          action_type: mentorLogs.actionType,
          query_preview: mentorLogs.queryPreview,
          chunks_used: mentorLogs.chunksUsed,
          created_at: mentorLogs.createdAt,
          user_name: users.name,
        })
        .from(mentorLogs)
        .leftJoin(users, eq(users.id, mentorLogs.userId))
        .orderBy(desc(mentorLogs.createdAt))
        .limit(20),
      getGoogleDriveSyncStatus(),
      getGenAiUsageSummary(getEmbeddingCacheStats()),
    ]);

    const realtime = getRealtimeStats();

    res.json({
      metrics: {
        totalUsers: Number(uCnt[0]?.cnt ?? 0),
        totalScripts: Number(sCnt[0]?.cnt ?? 0),
        totalSnapshots: Number(snCnt[0]?.cnt ?? 0),
        totalComments: Number(cCnt[0]?.cnt ?? 0),
        totalMentorQueries: Number(mCnt[0]?.cnt ?? 0),
        totalKbDocuments: Number(kdCnt[0]?.cnt ?? 0),
        totalKbChunks: Number(kcCnt[0]?.cnt ?? 0),
        totalAdminLogs: Number(alCnt[0]?.cnt ?? 0),
        activeRooms: realtime.activeRooms,
        activeConnections: realtime.activeConnections,
        dbSizeBytes: 0,
        dbPath: 'Cloud SQL (PostgreSQL)',
      },
      driveStatus,
      genaiUsage,
      recentLogs,
      recentMentorQueries,
    });
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/metrics failed:', err);
    res.status(500).json({ error: 'Erro ao carregar métricas administrativas.' });
  }
});

app.get('/api/admin/token-audit', requireAdminMfa, async (req, res) => {
  try {
    const rawMonths = Number(req.query.months);
    const monthsWindow = Number.isFinite(rawMonths) ? rawMonths : 6;
    const report = await getTokenAuditReport(getEmbeddingCacheStats(), monthsWindow);
    res.json(report);
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/token-audit failed:', err);
    res.status(500).json({ error: 'Erro ao carregar auditoria de tokens.' });
  }
});

app.get('/api/admin/business-model', requireOwnerMfa, async (_req, res) => {
  try {
    const [uCnt, sCnt, mCnt] = await Promise.all([
      db.select({ cnt: count() }).from(users),
      db.select({ cnt: count() }).from(scripts),
      db.select({ cnt: count() }).from(mentorLogs),
    ]);

    const payload = buildBusinessModelData({
      registeredUsers: Number(uCnt[0]?.cnt ?? 0),
      totalScripts: Number(sCnt[0]?.cnt ?? 0),
      totalMentorQueries: Number(mCnt[0]?.cnt ?? 0),
    });

    res.json(payload);
  } catch (err) {
    console.error('[Via_texto Owner] GET /api/admin/business-model failed:', err);
    res.status(500).json({ error: 'Erro ao carregar dados do modelo de negócio.' });
  }
});

app.get('/api/owner/offline-bundle', requireOwnerMfa, async (req: AuthedRequest, res) => {
  try {
    const zipBuffer = await getOfflineFolderZipBuffer();
    await logAdminEvent(
      'OWNER_OFFLINE_BUNDLE_DOWNLOAD',
      'Download exclusivo do kit offline de pendrive (instância única) pela conta proprietária.',
      req.user?.id || null
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="Via_texto_Pendrive_Offline.zip"');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.send(zipBuffer);
  } catch (err) {
    console.error('[Via_texto Owner] GET /api/owner/offline-bundle failed:', err);
    res.status(500).json({ error: 'Erro ao gerar o pacote offline do proprietário.' });
  }
});

app.get('/api/admin/subscriptions', requireAdminMfa, async (_req, res) => {
  try {
    const report = await listAdminSubscriptions();
    res.json(report);
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/subscriptions failed:', err);
    res.status(500).json({ error: 'Erro ao carregar assinaturas e planos dos usuários.' });
  }
});

app.patch('/api/admin/subscriptions/:userId', requireAdminMfa, async (req: AuthedRequest, res) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      res.status(400).json({ error: 'Usuário inválido.' });
      return;
    }
    const planTier = normalizePlanTier(req.body?.planTier);
    const planStatus = normalizePlanStatus(req.body?.planStatus);
    const provider = req.body?.provider === 'admin' ? 'admin' : 'manual_pix';
    const periodDays = Number(req.body?.periodDays) || 30;

    const updated = await adminUpdateUserSubscription({
      actorUserId: req.user!.id,
      targetUserId,
      planTier,
      planStatus,
      provider,
      periodDays,
    });
    res.json({ ok: true, subscription: updated });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erro ao atualizar plano do usuário.' });
  }
});

app.post('/api/admin/logs/cleanup', requireAdminMfa, async (req: AuthedRequest, res) => {
  try {
    const days = Number(req.body?.olderThanDays);
    let removedAdmin = 0;
    let removedMentor = 0;

    if (Number.isFinite(days) && days > 0) {
      const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const delAdmin = await db
        .delete(adminLogs)
        .where(lt(adminLogs.createdAt, cutoff))
        .returning({ id: adminLogs.id });
      const delMentor = await db
        .delete(mentorLogs)
        .where(lt(mentorLogs.createdAt, cutoff))
        .returning({ id: mentorLogs.id });
      removedAdmin = delAdmin.length;
      removedMentor = delMentor.length;
    } else {
      const keepRows = await db
        .select({ id: adminLogs.id })
        .from(adminLogs)
        .orderBy(desc(adminLogs.createdAt))
        .limit(10);
      const keepIds = keepRows.map((r) => r.id);
      if (keepIds.length > 0) {
        const delAdmin = await db
          .delete(adminLogs)
          .where(notInArray(adminLogs.id, keepIds))
          .returning({ id: adminLogs.id });
        removedAdmin = delAdmin.length;
      }
    }

    await logAdminEvent(
      'logs_cleanup',
      `Limpeza executada: ${removedAdmin} logs admin e ${removedMentor} logs mentor removidos.`,
      req.user!.id
    );

    res.json({
      ok: true,
      removedAdmin,
      removedMentor,
      expiredSessions: 0,
    });
  } catch (err) {
    console.error('[Via_texto Admin] POST cleanup failed:', err);
    res.status(500).json({ error: 'Erro ao executar limpeza de logs.' });
  }
});

app.get('/api/admin/reports/csv', requireAdminMfa, async (_req, res) => {
  try {
    const rows = await db
      .select({
        created_at: adminLogs.createdAt,
        event_type: adminLogs.eventType,
        actor: users.name,
        details: adminLogs.details,
      })
      .from(adminLogs)
      .leftJoin(users, eq(users.id, adminLogs.userId))
      .orderBy(desc(adminLogs.createdAt))
      .limit(500);

    const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const lines = [
      ['Data/Hora (ISO)', 'Tipo de Evento', 'Usuário', 'Detalhes'].map(escapeCsv).join(','),
      ...rows.map((r) =>
        [r.created_at, r.event_type, r.actor || 'Sistema', r.details].map(escapeCsv).join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="via-texto-relatorio-${Date.now()}.csv"`
    );
    res.send('\uFEFF' + lines.join('\n'));
  } catch (err) {
    console.error('[Via_texto Admin] GET csv failed:', err);
    res.status(500).json({ error: 'Erro ao gerar relatório CSV.' });
  }
});

// ============================================================================
// OWNER & ADMIN FULL GOVERNANCE (USERS, SCRIPTS, KNOWLEDGE BASE, PLATFORM CONTROLS)
// ============================================================================
app.get('/api/admin/users', requireAdminMfa, async (_req, res) => {
  try {
    const directory = await listAdminUsers();
    res.json(directory);
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/users failed:', err);
    res.status(500).json({ error: 'Erro ao carregar o diretório de usuários.' });
  }
});

app.patch('/api/admin/users/:userId', requireOwnerMfa, async (req: AuthedRequest, res) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      res.status(400).json({ error: 'Identificador de usuário inválido.' });
      return;
    }

    const body = req.body ?? {};
    const role =
      body.role === 'admin' || body.role === 'writer'
        ? (body.role as 'admin' | 'writer')
        : undefined;
    const isSuspended = typeof body.isSuspended === 'boolean' ? body.isSuspended : undefined;
    const suspendedReason =
      typeof body.suspendedReason === 'string' ? body.suspendedReason : undefined;
    const resetMfa = body.resetMfa === true;
    const grantCourtesyDays =
      typeof body.grantCourtesyDays === 'number' && Number.isFinite(body.grantCourtesyDays)
        ? body.grantCourtesyDays
        : undefined;

    const updated = await ownerUpdateUser({
      actorUserId: req.user!.id,
      targetUserId,
      role,
      isSuspended,
      suspendedReason,
      resetMfa,
      grantCourtesyDays,
    });
    res.json({ ok: true, user: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar o usuário.';
    res.status(400).json({ error: msg });
  }
});

app.delete('/api/admin/users/:userId', requireOwnerMfa, async (req: AuthedRequest, res) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      res.status(400).json({ error: 'Identificador de usuário inválido.' });
      return;
    }
    const result = await ownerDeleteUser(req.user!.id, targetUserId);
    res.json({ ok: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir a conta do usuário.';
    res.status(400).json({ error: msg });
  }
});

app.get('/api/admin/scripts', requireAdminMfa, async (_req, res) => {
  try {
    const data = await listAdminScripts();
    res.json(data);
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/scripts failed:', err);
    res.status(500).json({ error: 'Erro ao listar os roteiros da plataforma.' });
  }
});

app.delete('/api/admin/scripts/:scriptId', requireOwnerMfa, async (req: AuthedRequest, res) => {
  try {
    const scriptId = String(req.params.scriptId || '').trim();
    if (!scriptId) {
      res.status(400).json({ error: 'Identificador de roteiro inválido.' });
      return;
    }
    const result = await ownerDeleteScript(req.user!.id, scriptId);
    res.json({ ok: true, ...result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao excluir o roteiro.';
    res.status(400).json({ error: msg });
  }
});

app.get('/api/admin/knowledge', requireAdminMfa, async (_req, res) => {
  try {
    const data = await listAdminKnowledge();
    res.json(data);
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/knowledge failed:', err);
    res.status(500).json({ error: 'Erro ao listar o acervo da plataforma.' });
  }
});

app.delete(
  '/api/admin/knowledge/documents/:docId',
  requireOwnerMfa,
  async (req: AuthedRequest, res) => {
    try {
      const docId = String(req.params.docId || '').trim();
      if (!docId) {
        res.status(400).json({ error: 'Identificador de documento inválido.' });
        return;
      }
      const result = await ownerDeleteKnowledgeDoc(req.user!.id, docId);
      res.json({ ok: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover o documento.';
      res.status(400).json({ error: msg });
    }
  }
);

app.delete(
  '/api/admin/knowledge/drives/:folderId',
  requireOwnerMfa,
  async (req: AuthedRequest, res) => {
    try {
      const folderId = String(req.params.folderId || '').trim();
      if (!folderId) {
        res.status(400).json({ error: 'Identificador de pasta inválido.' });
        return;
      }
      const removeDocs = req.query.removeDocs !== 'false';
      const result = await ownerDeleteKnowledgeDrive(req.user!.id, folderId, removeDocs);
      res.json({ ok: true, ...result });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao desvincular a pasta do Drive.';
      res.status(400).json({ error: msg });
    }
  }
);

app.get('/api/admin/settings', requireAdminMfa, async (_req, res) => {
  try {
    const [settings, ownerRows] = await Promise.all([
      getPlatformSettings(true),
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          mfaEnabled: users.mfaEnabled,
          createdAt: users.createdAt,
          lastSeenAt: users.lastSeenAt,
        })
        .from(users)
        .where(eq(users.email, OWNER_EMAIL))
        .limit(1),
    ]);

    res.json({
      settings,
      owner: {
        email: OWNER_EMAIL,
        name: ownerRows[0]?.name ?? 'Proprietário Via_texto',
        mfaEnabled: Boolean(ownerRows[0]?.mfaEnabled),
        createdAt: ownerRows[0]?.createdAt ?? null,
        lastSeenAt: ownerRows[0]?.lastSeenAt ?? null,
        provisioned: Boolean(ownerRows[0]),
      },
    });
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/settings failed:', err);
    res.status(500).json({ error: 'Erro ao carregar configurações globais da plataforma.' });
  }
});

app.put('/api/admin/settings', requireOwnerMfa, async (req: AuthedRequest, res) => {
  try {
    const body = req.body ?? {};
    const updated = await updatePlatformSettings(req.user!.id, {
      allowNewSignups:
        typeof body.allowNewSignups === 'boolean' ? body.allowNewSignups : undefined,
      mentorAiEnabled:
        typeof body.mentorAiEnabled === 'boolean' ? body.mentorAiEnabled : undefined,
      maintenanceMode:
        typeof body.maintenanceMode === 'boolean' ? body.maintenanceMode : undefined,
      maintenanceMessage:
        typeof body.maintenanceMessage === 'string' ? body.maintenanceMessage : undefined,
      announcementBanner:
        typeof body.announcementBanner === 'string' ? body.announcementBanner : undefined,
      announcementTone:
        body.announcementTone === 'info' ||
        body.announcementTone === 'warning' ||
        body.announcementTone === 'success'
          ? body.announcementTone
          : undefined,
      defaultFreeTrialDays:
        typeof body.defaultFreeTrialDays === 'number' ? body.defaultFreeTrialDays : undefined,
    });
    res.json({ ok: true, settings: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro ao atualizar configurações da plataforma.';
    res.status(400).json({ error: msg });
  }
});

app.get('/api/admin/logs', requireAdminMfa, async (req, res) => {
  try {
    const search = typeof req.query.q === 'string' ? req.query.q : '';
    const eventType = typeof req.query.type === 'string' ? req.query.type : 'all';
    const limit = Number(req.query.limit) || 80;
    const logs = await queryAdminLogs({ search, eventType, limit });
    res.json({ logs });
  } catch (err) {
    console.error('[Via_texto Admin] GET /api/admin/logs failed:', err);
    res.status(500).json({ error: 'Erro ao consultar os logs administrativos.' });
  }
});

// ============================================================================
// SERVER STARTUP (UNIFIED HTTP + WEBSOCKET + VITE/STATIC ON process.env.PORT)
// ============================================================================
async function startServer(): Promise<void> {
  const httpServer = http.createServer(app);

  // Attach Yjs CRDT + Live Room Events WebSocket on the same HTTP server port
  attachWebSocketServer(httpServer);

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const rootIndexPath = path.resolve(process.cwd(), 'index.html');
  const isProduction = process.env.NODE_ENV === 'production' && fs.existsSync(distIndexPath);

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(baseUrl));
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml(baseUrl));
  });

  if (isProduction) {
    const prodTemplateHtml = fs.readFileSync(distIndexPath, 'utf8');

    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use('/assets', (_req, res) => {
      res.status(404).end();
    });
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Rota não encontrada.' });
    });
    app.get('*', (req, res) => {
      const hasEditorQuery = Boolean(
        (typeof req.query.script === 'string' && req.query.script.trim()) ||
          (typeof req.query.share === 'string' && req.query.share.trim())
      );
      const baseUrl = resolvePublicBaseUrl(req);
      const html = renderSeoHtml(prodTemplateHtml, req.path, hasEditorQuery, baseUrl);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(html);
    });
    console.log('[Via_texto] Running in production static mode from dist/ (with landing SSR/SEO)');
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true as const },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'Rota não encontrada.' });
    });
    app.get('*', async (req, res, next) => {
      try {
        if (req.path.startsWith('/ws/')) {
          next();
          return;
        }
        const accept = req.headers.accept || '';
        const looksLikeAsset = /\.[a-zA-Z0-9]+$/.test(req.path) && !req.path.endsWith('.html');
        if (looksLikeAsset || (accept && !accept.includes('text/html') && !accept.includes('*/*'))) {
          next();
          return;
        }
        const rawTemplate = fs.readFileSync(rootIndexPath, 'utf8');
        const hasEditorQuery = Boolean(
          (typeof req.query.script === 'string' && req.query.script.trim()) ||
            (typeof req.query.share === 'string' && req.query.share.trim())
        );
        const baseUrl = resolvePublicBaseUrl(req);
        const seoHtml = renderSeoHtml(rawTemplate, req.path, hasEditorQuery, baseUrl);
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoHtml);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(transformed);
      } catch (err) {
        if (err instanceof Error) {
          vite.ssrFixStacktrace(err);
        }
        next(err);
      }
    });
    console.log('[Via_texto] Running in Vite middleware mode (with landing SSR/SEO)');
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`[Via_texto] Unified HTTP + WebSocket server running on http://0.0.0.0:${port}`);
  });

  // Graceful shutdown for Docker Compose / VPS restarts without abrupt dropped writes
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Via_texto] Received ${signal}, shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error('[Via_texto] Forced exit after shutdown timeout');
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    httpServer.close(() => {
      pool
        .end()
        .catch(() => {})
        .finally(() => {
          console.log('[Via_texto] HTTP server and PostgreSQL pool closed cleanly.');
          process.exit(0);
        });
    });
    if (typeof httpServer.closeIdleConnections === 'function') {
      httpServer.closeIdleConnections();
    }
    setTimeout(() => {
      if (typeof httpServer.closeAllConnections === 'function') {
        httpServer.closeAllConnections();
      }
    }, 500).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[Via_texto] Fatal startup error:', err);
  process.exit(1);
});
