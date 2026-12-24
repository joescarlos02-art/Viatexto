import crypto from 'crypto';
import { createRequire } from 'module';
import mammoth from 'mammoth';
import AdmZip from 'adm-zip';
import { google } from 'googleapis';
import { and, count, eq, isNull, or } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  knowledgeChunks,
  knowledgeDocuments,
  userKnowledgeDrives,
} from '../src/db/schema.ts';
import { logAdminEvent } from './db.ts';
import {
  GEMINI_MODELS,
  getGeminiClient,
  isGeminiConfigured,
  isGeminiQuotaExhaustedPermanently,
  recordGenAiUsage,
  withGeminiRetry,
} from './gemini.ts';

const require = createRequire(import.meta.url);

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
    dataBuffer: Buffer
  ) => Promise<{ text: string }>;
  const data = await pdfParse(buffer);
  return data.text || '';
}

export async function extractDocxText(buffer: Buffer): Promise<string> {
  const result = await mammoth.extractRawText({ buffer });
  return result.value || '';
}

export function extractWdzText(buffer: Buffer): { title: string; contentFountain: string } {
  try {
    const zip = new AdmZip(buffer);
    const zipEntries = zip.getEntries();
    let screenplayText = '';
    let foundTitle = 'Roteiro WriterDuet';

    for (const entry of zipEntries) {
      if (entry.isDirectory) continue;
      const name = entry.entryName.toLowerCase();
      const content = entry.getData().toString('utf8');

      if (name.endsWith('.fountain') || name.endsWith('.txt')) {
        if (!screenplayText || content.length > screenplayText.length) {
          screenplayText = content;
        }
      } else if (name.endsWith('.json')) {
        try {
          const json = JSON.parse(content);
          if (json.title && typeof json.title === 'string') {
            foundTitle = json.title;
          }
          if (json.text && typeof json.text === 'string') {
            screenplayText = json.text;
          }
        } catch {
          // ignore
        }
      }
    }

    if (!screenplayText) {
      screenplayText = `INT. LOCAÇÃO - DIA\n\nRoteiro importado de arquivo WriterDuet (.WDZ).`;
    }

    return {
      title: foundTitle,
      contentFountain: screenplayText,
    };
  } catch (err) {
    console.error('[WDZ Extraction] Error:', err);
    throw new Error('Não foi possível ler o arquivo WriterDuet (.WDZ). O arquivo pode estar corrompido.');
  }
}

function sanitizeTechnicalText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/ISBN[\s:-]*[\dXx-]{10,17}/gi, '')
    .replace(/(?:©|copyright)\s*\d{4}[^\n]*/gi, '')
    .replace(/all rights reserved[^\n]*/gi, '')
    .replace(/todos os direitos reservados[^\n]*/gi, '')
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function chunkText(text: string, chunkSize = 1000, overlap = 160): string[] {
  const clean = sanitizeTechnicalText(text);
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + chunkSize, clean.length);
    if (end < clean.length) {
      const paraBreak = clean.lastIndexOf('\n\n', end);
      const sentenceBreak = clean.lastIndexOf('. ', end);
      if (paraBreak > start + chunkSize * 0.55) {
        end = paraBreak + 2;
      } else if (sentenceBreak > start + chunkSize * 0.55) {
        end = sentenceBreak + 2;
      }
    }
    const piece = clean.slice(start, end).trim();
    if (piece.length >= 40) {
      chunks.push(piece);
    }
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

const EMBEDDING_CACHE_MAX = 200;
const EMBEDDING_CACHE_TTL_MS = 30 * 60 * 1000;
const queryEmbeddingCache = new Map<string, { vector: number[]; expiresAt: number }>();
let embeddingCacheHits = 0;
let embeddingCacheMisses = 0;

export function getEmbeddingCacheStats(): { hits: number; misses: number; size: number } {
  return {
    hits: embeddingCacheHits,
    misses: embeddingCacheMisses,
    size: queryEmbeddingCache.size,
  };
}

function normalizeEmbeddingCacheKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 600);
}

async function embedTexts(
  texts: string[],
  userId?: string | null
): Promise<(number[] | null)[]> {
  if (!isGeminiConfigured() || texts.length === 0) {
    return texts.map(() => null);
  }

  const ai = getGeminiClient();
  const results: (number[] | null)[] = new Array(texts.length).fill(null);

  const BATCH = 16;
  const BATCH_PAUSE_MS = 150;
  let totalCharsEmbedded = 0;
  let successfulBatches = 0;

  for (let i = 0; i < texts.length; i += BATCH) {
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_PAUSE_MS));
    }
    const slice = texts.slice(i, i + BATCH);
    try {
      const response = await withGeminiRetry(
        () =>
          ai.models.embedContent({
            model: GEMINI_MODELS.EMBEDDING,
            contents: slice,
          }),
        {
          maxRetries: 2,
          baseDelayMs: 1000,
          maxDelayMs: 5000,
          contextLabel: 'Embedding',
        }
      );
      const embeddings = response.embeddings || [];
      for (let j = 0; j < slice.length; j++) {
        const vals = embeddings[j]?.values;
        if (Array.isArray(vals) && vals.length > 0) {
          results[i + j] = vals;
          totalCharsEmbedded += slice[j].length;
        }
      }
      successfulBatches += 1;
    } catch (err: unknown) {
      console.warn('[Via_texto] Embedding batch skipped, falling back to lexical search:', err);
      if (isGeminiQuotaExhaustedPermanently(err)) {
        console.warn(
          '[Via_texto] Permanent embedding quota reached; aborting remaining batches and using lexical search.'
        );
        break;
      }
    }
  }

  if (successfulBatches > 0 && totalCharsEmbedded > 0) {
    const estTokens = Math.max(1, Math.ceil(totalCharsEmbedded / 4));
    void recordGenAiUsage({
      model: GEMINI_MODELS.EMBEDDING,
      operation: 'embedding',
      userId: userId ?? null,
      promptTokens: estTokens,
      outputTokens: 0,
      thinkingTokens: 0,
      totalTokens: estTokens,
    });
  }

  return results;
}

async function embedQueryWithCache(
  query: string,
  userId?: string | null
): Promise<number[] | null> {
  const key = normalizeEmbeddingCacheKey(query);
  if (!key) return null;

  const now = Date.now();
  const cached = queryEmbeddingCache.get(key);
  if (cached && cached.expiresAt > now) {
    // Refresh LRU order
    queryEmbeddingCache.delete(key);
    queryEmbeddingCache.set(key, cached);
    embeddingCacheHits += 1;
    return cached.vector;
  }
  if (cached) {
    queryEmbeddingCache.delete(key);
  }

  embeddingCacheMisses += 1;
  const [emb] = await embedTexts([query.slice(0, 600)], userId);
  if (emb && emb.length > 0) {
    if (queryEmbeddingCache.size >= EMBEDDING_CACHE_MAX) {
      const oldestKey = queryEmbeddingCache.keys().next().value;
      if (oldestKey) queryEmbeddingCache.delete(oldestKey);
    }
    queryEmbeddingCache.set(key, {
      vector: emb,
      expiresAt: now + EMBEDDING_CACHE_TTL_MS,
    });
  }
  return emb;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

function lexicalScore(queryTokens: string[], chunkContent: string): number {
  if (queryTokens.length === 0) return 0;
  const normalizedChunk = chunkContent
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  let hits = 0;
  for (const token of queryTokens) {
    if (normalizedChunk.includes(token)) {
      hits += 1;
    }
  }
  return hits / queryTokens.length;
}

export interface IngestResult {
  documentId: string;
  chunkCount: number;
  charCount: number;
  embeddedChunks: number;
}

export async function ingestDocumentText(params: {
  rawText: string;
  fileType: 'pdf' | 'docx';
  internalTitle: string;
  source: 'gdrive' | 'upload';
  externalId?: string | null;
  modifiedTime?: string;
  ownerUserId?: string | null;
  visibility?: 'private' | 'shared';
  folderLinkId?: string | null;
}): Promise<IngestResult> {
  const chunks = chunkText(params.rawText);
  if (chunks.length === 0) {
    throw new Error('Não foi possível extrair texto legível deste documento.');
  }

  const embeddings = await embedTexts(chunks, params.ownerUserId);
  const embeddedChunks = embeddings.filter((e) => e !== null).length;
  const now = new Date().toISOString();
  const modifiedTime = params.modifiedTime || now;
  const charCount = chunks.reduce((acc, c) => acc + c.length, 0);
  const visibility: 'private' | 'shared' =
    params.visibility || (params.ownerUserId ? 'private' : 'shared');

  let documentId: string = crypto.randomUUID();

  try {
    await db.transaction(async (tx) => {
      if (params.externalId) {
        const existingRows = await tx
          .select({ id: knowledgeDocuments.id })
          .from(knowledgeDocuments)
          .where(eq(knowledgeDocuments.externalId, params.externalId))
          .limit(1);

        if (existingRows.length > 0) {
          documentId = existingRows[0].id;
          await tx.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, documentId));
          await tx
            .update(knowledgeDocuments)
            .set({
              internalTitle: params.internalTitle,
              modifiedTime,
              chunkCount: chunks.length,
              charCount,
              indexedAt: now,
              visibility,
              folderLinkId: params.folderLinkId ?? null,
            })
            .where(eq(knowledgeDocuments.id, documentId));
        } else {
          await tx.insert(knowledgeDocuments).values({
            id: documentId,
            source: params.source,
            externalId: params.externalId,
            fileType: params.fileType,
            internalTitle: params.internalTitle,
            modifiedTime,
            chunkCount: chunks.length,
            charCount,
            indexedAt: now,
            ownerUserId: params.ownerUserId ?? null,
            visibility,
            folderLinkId: params.folderLinkId ?? null,
          });
        }
      } else {
        await tx.insert(knowledgeDocuments).values({
          id: documentId,
          source: params.source,
          externalId: null,
          fileType: params.fileType,
          internalTitle: params.internalTitle,
          modifiedTime,
          chunkCount: chunks.length,
          charCount,
          indexedAt: now,
          ownerUserId: params.ownerUserId ?? null,
          visibility,
          folderLinkId: params.folderLinkId ?? null,
        });
      }

      if (chunks.length > 0) {
        const chunkValues = chunks.map((content, idx) => ({
          id: crypto.randomUUID(),
          documentId,
          chunkIndex: idx,
          content,
          embeddingJson: embeddings[idx] ? JSON.stringify(embeddings[idx]) : null,
          createdAt: now,
        }));
        await tx.insert(knowledgeChunks).values(chunkValues);
      }
    });
  } catch (error) {
    console.error('[Via_texto KB] Failed to ingest document:', error);
    throw new Error('Não foi possível salvar o documento na base de conhecimento.', {
      cause: error,
    });
  }

  return {
    documentId,
    chunkCount: chunks.length,
    charCount,
    embeddedChunks,
  };
}

export async function ingestDocumentBuffer(params: {
  buffer: Buffer;
  fileType: 'pdf' | 'docx';
  internalTitle: string;
  source: 'gdrive' | 'upload';
  externalId?: string | null;
  modifiedTime?: string;
  ownerUserId?: string | null;
  visibility?: 'private' | 'shared';
  folderLinkId?: string | null;
}): Promise<IngestResult> {
  const rawText =
    params.fileType === 'pdf'
      ? await extractPdfText(params.buffer)
      : await extractDocxText(params.buffer);

  return ingestDocumentText({
    rawText,
    fileType: params.fileType,
    internalTitle: params.internalTitle,
    source: params.source,
    externalId: params.externalId,
    modifiedTime: params.modifiedTime,
    ownerUserId: params.ownerUserId,
    visibility: params.visibility,
    folderLinkId: params.folderLinkId,
  });
}

export interface SemanticSearchHit {
  chunkId: string;
  excerpt: string;
  score: number;
  sourceType: 'gdrive' | 'upload';
  fileType: 'pdf' | 'docx';
}

export async function searchKnowledgeChunks(
  query: string,
  topK = 5,
  userId?: string | null
): Promise<SemanticSearchHit[]> {
  let rows: Array<{
    id: string;
    content: string;
    embeddingJson: string | null;
    source: string;
    fileType: string;
  }> = [];

  try {
    const scopeFilter = userId
      ? or(
          isNull(knowledgeDocuments.ownerUserId),
          eq(knowledgeDocuments.visibility, 'shared'),
          eq(knowledgeDocuments.ownerUserId, userId)
        )
      : or(
          isNull(knowledgeDocuments.ownerUserId),
          eq(knowledgeDocuments.visibility, 'shared')
        );

    rows = await db
      .select({
        id: knowledgeChunks.id,
        content: knowledgeChunks.content,
        embeddingJson: knowledgeChunks.embeddingJson,
        source: knowledgeDocuments.source,
        fileType: knowledgeDocuments.fileType,
      })
      .from(knowledgeChunks)
      .innerJoin(knowledgeDocuments, eq(knowledgeDocuments.id, knowledgeChunks.documentId))
      .where(scopeFilter);
  } catch (error) {
    console.error('[Via_texto KB] Search query failed:', error);
    return [];
  }

  if (rows.length === 0) return [];

  const hasStoredEmbeddings = rows.some((r) => Boolean(r.embeddingJson));
  let queryEmbedding: number[] | null = null;
  if (hasStoredEmbeddings && isGeminiConfigured()) {
    try {
      queryEmbedding = await embedQueryWithCache(query, userId);
    } catch {
      queryEmbedding = null;
    }
  }

  const queryTokens = normalizeTokens(query);

  const scored = rows.map((row) => {
    const lex = lexicalScore(queryTokens, row.content);
    let sem = 0;
    let hasSem = false;

    if (queryEmbedding && row.embeddingJson) {
      try {
        const vec = JSON.parse(row.embeddingJson) as number[];
        sem = Math.max(0, cosineSimilarity(queryEmbedding, vec));
        hasSem = true;
      } catch {
        hasSem = false;
      }
    }

    const score = hasSem ? sem * 0.78 + lex * 0.22 : lex;
    return {
      chunkId: row.id,
      excerpt: row.content,
      score,
      sourceType: (row.source === 'gdrive' ? 'gdrive' : 'upload') as 'gdrive' | 'upload',
      fileType: (row.fileType === 'docx' ? 'docx' : 'pdf') as 'pdf' | 'docx',
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.filter((item) => item.score > 0.05).slice(0, topK);
}

export async function getGoogleDriveSyncStatus(userId?: string | null): Promise<{
  configured: boolean;
  hasApiKey: boolean;
  hasFolderId: boolean;
  driveDocuments: number;
  uploadDocuments: number;
  totalChunks: number;
  lastSyncedAt: string | null;
}> {
  const hasApiKey = Boolean(process.env.GDRIVE_API_KEY && process.env.GDRIVE_API_KEY.trim());
  const hasFolderId = Boolean(
    process.env.GDRIVE_KNOWLEDGE_FOLDER_ID && process.env.GDRIVE_KNOWLEDGE_FOLDER_ID.trim()
  );

  try {
    const scopeFilter = userId
      ? or(
          isNull(knowledgeDocuments.ownerUserId),
          eq(knowledgeDocuments.visibility, 'shared'),
          eq(knowledgeDocuments.ownerUserId, userId)
        )
      : undefined;

    const docs = scopeFilter
      ? await db
          .select({
            source: knowledgeDocuments.source,
            indexedAt: knowledgeDocuments.indexedAt,
            chunkCount: knowledgeDocuments.chunkCount,
          })
          .from(knowledgeDocuments)
          .where(scopeFilter)
      : await db
          .select({
            source: knowledgeDocuments.source,
            indexedAt: knowledgeDocuments.indexedAt,
            chunkCount: knowledgeDocuments.chunkCount,
          })
          .from(knowledgeDocuments);

    let driveDocuments = 0;
    let uploadDocuments = 0;
    let totalChunks = 0;
    let lastSyncedAt: string | null = null;

    for (const d of docs) {
      totalChunks += Number(d.chunkCount || 0);
      if (d.source === 'gdrive') {
        driveDocuments += 1;
        if (!lastSyncedAt || d.indexedAt > lastSyncedAt) {
          lastSyncedAt = d.indexedAt;
        }
      } else {
        uploadDocuments += 1;
      }
    }

    return {
      configured: hasApiKey && hasFolderId,
      hasApiKey,
      hasFolderId,
      driveDocuments,
      uploadDocuments,
      totalChunks,
      lastSyncedAt,
    };
  } catch (error) {
    console.error('[Via_texto KB] Failed to compute Drive sync status:', error);
    return {
      configured: hasApiKey && hasFolderId,
      hasApiKey,
      hasFolderId,
      driveDocuments: 0,
      uploadDocuments: 0,
      totalChunks: 0,
      lastSyncedAt: null,
    };
  }
}

export function extractFolderIdFromInput(rawInput: string): string | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  const urlFolderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (urlFolderMatch) return urlFolderMatch[1];

  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryIdMatch) return queryIdMatch[1];

  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export type DriveSyncAuthErrorCode = 'DRIVE_REAUTH_REQUIRED' | 'DRIVE_SCOPE_INSUFFICIENT';

export class DriveSyncAuthError extends Error {
  code: DriveSyncAuthErrorCode;
  constructor(code: DriveSyncAuthErrorCode, message: string) {
    super(message);
    this.name = 'DriveSyncAuthError';
    this.code = code;
  }
}

export async function syncUserGoogleDriveFolder(params: {
  userId: string;
  folderLinkId: string;
  folderId: string;
  visibility: 'private' | 'shared';
  googleAccessToken: string;
}): Promise<{
  scanned: number;
  indexed: number;
  skipped: number;
  errors: string[];
}> {
  const token = params.googleAccessToken.trim();
  if (!token) {
    throw new DriveSyncAuthError(
      'DRIVE_REAUTH_REQUIRED',
      'Conecte sua conta Google Drive primeiro para autorizar a leitura desta pasta.'
    );
  }

  const visitedFolders = new Set<string>();
  const queue: string[] = [params.folderId];
  const MAX_FOLDERS = 100;
  const MAX_FILES = 150;

  let scanned = 0;
  let indexed = 0;
  let skipped = 0;
  const errors: string[] = [];

  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const GDOC_MIME = 'application/vnd.google-apps.document';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';

  while (queue.length > 0 && visitedFolders.size < MAX_FOLDERS && scanned < MAX_FILES) {
    const currentFolderId = queue.shift()!;
    if (visitedFolders.has(currentFolderId)) continue;
    visitedFolders.add(currentFolderId);

    let pageToken: string | undefined;
    do {
      const q = `'${currentFolderId.replace(/'/g, "\\'")}' in parents and trashed = false`;
      const qs = new URLSearchParams({
        q,
        fields: 'nextPageToken, files(id, name, mimeType, modifiedTime, size)',
        pageSize: '100',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) qs.set('pageToken', pageToken);

      const listRes = await fetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (listRes.status === 401) {
        throw new DriveSyncAuthError(
          'DRIVE_REAUTH_REQUIRED',
          'Sua sessão do Google Drive expirou. Clique em "Reautorizar Google Drive" para renovar a permissão.'
        );
      }
      if (listRes.status === 403) {
        const errBody = await listRes.text();
        if (/ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes|insufficientPermissions/i.test(errBody)) {
          throw new DriveSyncAuthError(
            'DRIVE_SCOPE_INSUFFICIENT',
            'Permissão de leitura do Google Drive não concedida. Clique em "Reautorizar Google Drive" e marque a permissão de leitura na janela do Google.'
          );
        }
        throw new Error(
          'Não foi possível acessar esta pasta no Google Drive (403). Verifique se sua conta Google tem acesso de leitura.'
        );
      }
      if (listRes.status === 404) {
        throw new Error(
          'Pasta não encontrada no Google Drive. Verifique se o link ou ID está correto e se sua conta tem acesso.'
        );
      }
      if (!listRes.ok) {
        throw new Error(`Erro ao listar pasta do Google Drive (código ${listRes.status}).`);
      }

      const data = (await listRes.json()) as {
        nextPageToken?: string;
        files?: Array<{
          id?: string;
          name?: string;
          mimeType?: string;
          modifiedTime?: string;
          size?: string;
        }>;
      };

      const files = data.files || [];
      for (const file of files) {
        if (!file.id || !file.mimeType) continue;
        if (scanned >= MAX_FILES) break;

        if (file.mimeType === FOLDER_MIME) {
          if (visitedFolders.size + queue.length < MAX_FOLDERS) {
            queue.push(file.id);
          }
          continue;
        }

        const isPdf = file.mimeType === 'application/pdf';
        const isDocx = file.mimeType === DOCX_MIME;
        const isGdoc = file.mimeType === GDOC_MIME;
        if (!isPdf && !isDocx && !isGdoc) continue;

        scanned += 1;
        const modTime = file.modifiedTime || new Date().toISOString();
        const namespacedExternalId = `user:${params.userId}:${file.id}`;

        const existingRows = await db
          .select({
            modifiedTime: knowledgeDocuments.modifiedTime,
            visibility: knowledgeDocuments.visibility,
          })
          .from(knowledgeDocuments)
          .where(eq(knowledgeDocuments.externalId, namespacedExternalId))
          .limit(1);

        const existing = existingRows[0];
        if (
          existing &&
          existing.modifiedTime === modTime &&
          existing.visibility === params.visibility
        ) {
          skipped += 1;
          continue;
        }

        try {
          if (isGdoc) {
            const exportRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
                file.id
              )}/export?mimeType=text%2Fplain`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (exportRes.status === 401) {
              throw new DriveSyncAuthError(
                'DRIVE_REAUTH_REQUIRED',
                'Sua sessão do Google Drive expirou durante a indexação. Reautorize para concluir.'
              );
            }
            if (!exportRes.ok) {
              throw new Error(`Falha ao exportar Google Doc (${exportRes.status})`);
            }
            const plainText = await exportRes.text();
            await ingestDocumentText({
              rawText: plainText,
              fileType: 'docx',
              internalTitle: `Documento Drive #${file.id.slice(0, 8)}`,
              source: 'gdrive',
              externalId: namespacedExternalId,
              modifiedTime: modTime,
              ownerUserId: params.userId,
              visibility: params.visibility,
              folderLinkId: params.folderLinkId,
            });
            indexed += 1;
          } else {
            const byteSize = Number(file.size || 0);
            if (byteSize > 20 * 1024 * 1024) {
              errors.push(`Arquivo ${file.id.slice(0, 8)} ignorado (acima de 20MB).`);
              continue;
            }
            const mediaRes = await fetch(
              `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
                file.id
              )}?alt=media&supportsAllDrives=true`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (mediaRes.status === 401) {
              throw new DriveSyncAuthError(
                'DRIVE_REAUTH_REQUIRED',
                'Sua sessão do Google Drive expirou durante a indexação. Reautorize para concluir.'
              );
            }
            if (!mediaRes.ok) {
              throw new Error(`Falha ao baixar arquivo (${mediaRes.status})`);
            }
            const arrayBuf = await mediaRes.arrayBuffer();
            await ingestDocumentBuffer({
              buffer: Buffer.from(arrayBuf),
              fileType: isPdf ? 'pdf' : 'docx',
              internalTitle: `Documento Drive #${file.id.slice(0, 8)}`,
              source: 'gdrive',
              externalId: namespacedExternalId,
              modifiedTime: modTime,
              ownerUserId: params.userId,
              visibility: params.visibility,
              folderLinkId: params.folderLinkId,
            });
            indexed += 1;
          }
        } catch (err: unknown) {
          if (err instanceof DriveSyncAuthError) {
            throw err;
          }
          const msg = err instanceof Error ? err.message : 'erro ao processar';
          errors.push(`Item ${file.id.slice(0, 8)}: ${msg}`);
        }
      }

      pageToken = data.nextPageToken || undefined;
    } while (pageToken && scanned < MAX_FILES);
  }

  const now = new Date().toISOString();
  const summaryText = `${scanned} analisados · ${indexed} indexados · ${skipped} inalterados`;

  await db
    .update(userKnowledgeDrives)
    .set({ lastSyncedAt: now, lastSummary: summaryText })
    .where(
      and(
        eq(userKnowledgeDrives.id, params.folderLinkId),
        eq(userKnowledgeDrives.userId, params.userId)
      )
    );

  await logAdminEvent(
    'user_gdrive_sync',
    `Base pessoal/colaborativa sincronizada (${params.visibility}): ${summaryText} (${errors.length} erros).`,
    params.userId
  );

  return { scanned, indexed, skipped, errors };
}

export async function syncGoogleDriveKnowledge(triggeredByUserId?: string): Promise<{
  scanned: number;
  indexed: number;
  skipped: number;
  errors: string[];
  totalDocuments: number;
  totalChunks: number;
}> {
  const apiKey = process.env.GDRIVE_API_KEY?.trim();
  const rootFolderId = process.env.GDRIVE_KNOWLEDGE_FOLDER_ID?.trim();

  if (!apiKey || !rootFolderId) {
    throw new Error(
      'Configure as variáveis GDRIVE_API_KEY e GDRIVE_KNOWLEDGE_FOLDER_ID no servidor para sincronizar a pasta global do Google Drive, ou vincule sua pasta pessoal/colaborativa na aba Base de Conhecimento.'
    );
  }

  const drive = google.drive({ version: 'v3', auth: apiKey });
  const visitedFolders = new Set<string>();
  const queue: string[] = [rootFolderId];

  let scanned = 0;
  let indexed = 0;
  let skipped = 0;
  const errors: string[] = [];

  while (queue.length > 0) {
    const folderId = queue.shift()!;
    if (visitedFolders.has(folderId)) continue;
    visitedFolders.add(folderId);

    let pageToken: string | undefined;
    do {
      const res = await drive.files.list({
        q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
        fields: 'nextPageToken, files(id, name, mimeType, modifiedTime)',
        pageSize: 100,
        pageToken,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      const files = res.data.files || [];
      for (const file of files) {
        if (!file.id || !file.mimeType) continue;

        if (file.mimeType === 'application/vnd.google-apps.folder') {
          queue.push(file.id);
          continue;
        }

        if (file.mimeType !== 'application/pdf') continue;
        scanned += 1;

        const modTime = file.modifiedTime || new Date().toISOString();
        const existingRows = await db
          .select({ modifiedTime: knowledgeDocuments.modifiedTime })
          .from(knowledgeDocuments)
          .where(eq(knowledgeDocuments.externalId, file.id))
          .limit(1);

        if (existingRows[0] && existingRows[0].modifiedTime === modTime) {
          skipped += 1;
          continue;
        }

        try {
          const mediaRes = await drive.files.get(
            { fileId: file.id, alt: 'media', supportsAllDrives: true },
            { responseType: 'arraybuffer' }
          );
          const buffer = Buffer.from(mediaRes.data as ArrayBuffer);

          await ingestDocumentBuffer({
            buffer,
            fileType: 'pdf',
            internalTitle: `Documento Drive #${file.id.slice(0, 8)}`,
            source: 'gdrive',
            externalId: file.id,
            modifiedTime: modTime,
            ownerUserId: null,
            visibility: 'shared',
          });
          indexed += 1;
        } catch (err: any) {
          errors.push(
            `Falha ao processar item ${file.id.slice(0, 8)}: ${err?.message || 'erro desconhecido'}`
          );
        }
      }

      pageToken = res.data.nextPageToken || undefined;
    } while (pageToken);
  }

  const [docTotalRows, chunkTotalRows] = await Promise.all([
    db.select({ cnt: count() }).from(knowledgeDocuments),
    db.select({ cnt: count() }).from(knowledgeChunks),
  ]);

  await logAdminEvent(
    'gdrive_sync',
    `Varredura global concluída: ${scanned} analisados, ${indexed} indexados, ${skipped} inalterados, ${errors.length} erros.`,
    triggeredByUserId
  );

  return {
    scanned,
    indexed,
    skipped,
    errors,
    totalDocuments: Number(docTotalRows[0]?.cnt ?? 0),
    totalChunks: Number(chunkTotalRows[0]?.cnt ?? 0),
  };
}
