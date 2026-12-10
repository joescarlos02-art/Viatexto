import crypto from 'crypto';
import type { Server as HttpServer, IncomingMessage } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { Modality, ThinkingLevel, type LiveServerMessage } from '@google/genai';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { mentorLogs, scripts } from '../src/db/schema.ts';
import { getUserFromBearerToken, resolveScriptPermission } from './auth.ts';
import { checkUserQuota } from './billing.ts';
import {
  GEMINI_MODELS,
  getGeminiLiveClient,
  isGeminiConfigured,
  recordGenAiUsage,
} from './gemini.ts';
import { searchKnowledgeChunks } from './knowledge.ts';
import { INVISIBLE_MENTOR_SYSTEM_INSTRUCTION } from './mentor.ts';

const messageSync = 0;
const messageAwareness = 1;

interface YjsRoom {
  name: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  conns: Map<WebSocket, { controlledIds: Set<number>; readOnly: boolean; userName: string }>;
  saveTimer: NodeJS.Timeout | null;
}

const yjsRooms = new Map<string, YjsRoom>();
const eventRooms = new Map<string, Set<WebSocket>>();

function sendBinary(conn: WebSocket, buf: Uint8Array): void {
  if (conn.readyState === WebSocket.OPEN) {
    conn.send(buf, (err) => {
      if (err) {
        try {
          conn.close();
        } catch {
          // ignore
        }
      }
    });
  }
}

function sendJson(conn: WebSocket, payload: Record<string, unknown>): void {
  if (conn.readyState === WebSocket.OPEN) {
    conn.send(JSON.stringify(payload));
  }
}

function getYjsFragmentPlainText(doc: Y.Doc): string {
  try {
    const frag = doc.getXmlFragment('default');
    return frag
      .toString()
      .replace(/<[^>]+>/g, '')
      .trim();
  } catch {
    return '';
  }
}

async function persistRoomToDb(room: YjsRoom): Promise<void> {
  try {
    const plainText = getYjsFragmentPlainText(room.doc);
    if (!plainText) {
      const existing = await db
        .select({
          yjsState: scripts.yjsState,
          contentFountain: scripts.contentFountain,
        })
        .from(scripts)
        .where(eq(scripts.id, room.name))
        .limit(1);

      // Guard against overwriting an unhydrated script with an empty TipTap initialization node
      if (existing[0] && !existing[0].yjsState && existing[0].contentFountain?.trim()) {
        return;
      }
    }

    const stateBase64 = Buffer.from(Y.encodeStateAsUpdate(room.doc)).toString('base64');
    await db
      .update(scripts)
      .set({
        yjsState: stateBase64,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(scripts.id, room.name));
  } catch (err) {
    console.error(`[Via_texto WS] Failed to persist Yjs room ${room.name}:`, err);
  }
}

function schedulePersist(room: YjsRoom): void {
  if (room.saveTimer) clearTimeout(room.saveTimer);
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    void persistRoomToDb(room);
  }, 1200);
}

async function getOrCreateYjsRoom(roomName: string): Promise<YjsRoom> {
  const existing = yjsRooms.get(roomName);
  if (existing) return existing;

  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);

  try {
    const rows = await db
      .select({ yjsState: scripts.yjsState })
      .from(scripts)
      .where(eq(scripts.id, roomName))
      .limit(1);

    const savedBase64 = rows[0]?.yjsState;
    if (savedBase64 && savedBase64.length > 0) {
      const buf = Buffer.from(savedBase64, 'base64');
      if (buf.length > 0) {
        Y.applyUpdate(doc, new Uint8Array(buf));
      }
    }
  } catch (err) {
    console.error(`[Via_texto WS] Error loading Yjs state for ${roomName}:`, err);
  }

  const room: YjsRoom = {
    name: roomName,
    doc,
    awareness,
    conns: new Map(),
    saveTimer: null,
  };

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, messageSync);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);

    room.conns.forEach((_meta, conn) => {
      if (conn !== origin) {
        sendBinary(conn, message);
      }
    });
    schedulePersist(room);
  });

  awareness.on(
    'update',
    (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      const changedClients = added.concat(updated, removed);
      if (origin instanceof WebSocket) {
        const meta = room.conns.get(origin);
        if (meta) {
          added.forEach((id) => meta.controlledIds.add(id));
          removed.forEach((id) => meta.controlledIds.delete(id));
        }
      }
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, messageAwareness);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
      );
      const buff = encoding.toUint8Array(encoder);
      room.conns.forEach((_meta, conn) => {
        sendBinary(conn, buff);
      });
    }
  );

  yjsRooms.set(roomName, room);
  return room;
}

export function broadcastRoomEvent(
  scriptId: string,
  event: {
    type: string;
    actorName: string;
    message: string;
    payload?: Record<string, unknown>;
  }
): void {
  const clients = eventRooms.get(scriptId);
  if (!clients || clients.size === 0) return;

  const serialized = JSON.stringify({
    ...event,
    timestamp: new Date().toISOString(),
  });

  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function resetRoomYjsState(scriptId: string): void {
  const room = yjsRooms.get(scriptId);
  if (room) {
    if (room.saveTimer) {
      clearTimeout(room.saveTimer);
      room.saveTimer = null;
    }
    room.conns.forEach((_meta, conn) => {
      try {
        conn.close(4001, 'snapshot-restored');
      } catch {
        // ignore
      }
    });
    room.awareness.destroy();
    room.doc.destroy();
    yjsRooms.delete(scriptId);
  }
}

export function getRealtimeStats(): {
  activeRooms: number;
  activeConnections: number;
  roomDetails: Array<{ scriptId: string; participants: number }>;
} {
  let activeConnections = 0;
  const roomDetails: Array<{ scriptId: string; participants: number }> = [];

  yjsRooms.forEach((room, scriptId) => {
    const count = room.conns.size;
    if (count > 0) {
      activeConnections += count;
      roomDetails.push({ scriptId, participants: count });
    }
  });

  return {
    activeRooms: roomDetails.length,
    activeConnections,
    roomDetails,
  };
}

const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);
const LIVE_IDLE_TIMEOUT_MS = 3 * 60 * 1000; // 3 min inactivity guard to prevent runaway audio billing
const LIVE_MAX_DURATION_MS = 15 * 60 * 1000; // 15 min max continuous voice session

export function attachWebSocketServer(httpServer: HttpServer): void {
  const yjsWss = new WebSocketServer({ noServer: true });
  const eventsWss = new WebSocketServer({ noServer: true });
  const liveMentorWss = new WebSocketServer({ noServer: true });

  // 1. Collaborative Yjs CRDT Room WebSocket
  yjsWss.on('connection', async (conn: WebSocket, req: IncomingMessage) => {
    conn.binaryType = 'arraybuffer';
    const url = new URL(req.url || '/', 'http://localhost');
    const segments = url.pathname.replace(/^\/ws\/yjs\/?/, '').split('/').filter(Boolean);
    const roomName = decodeURIComponent(segments[0] || '');
    const token = url.searchParams.get('token');
    const shareToken = url.searchParams.get('share');
    const guestName = url.searchParams.get('name') || 'Colaborador';

    const auth = await getUserFromBearerToken(token);
    const { permission } = await resolveScriptPermission(roomName, auth?.user, shareToken);

    if (!roomName || !permission) {
      conn.close(4403, 'Sem permissão para acessar esta sala.');
      return;
    }

    const readOnly = permission === 'view' || Boolean(auth?.user?.freeTrialExpired);
    const userName = auth?.user.name || guestName;
    const room = await getOrCreateYjsRoom(roomName);
    room.conns.set(conn, { controlledIds: new Set(), readOnly, userName });

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, messageSync);
    syncProtocol.writeSyncStep1(encoder, room.doc);
    sendBinary(conn, encoding.toUint8Array(encoder));

    const awarenessStates = room.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awEncoder = encoding.createEncoder();
      encoding.writeVarUint(awEncoder, messageAwareness);
      encoding.writeVarUint8Array(
        awEncoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(awarenessStates.keys()))
      );
      sendBinary(conn, encoding.toUint8Array(awEncoder));
    }

    conn.on('message', (raw: ArrayBuffer | Buffer) => {
      try {
        const message = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw);
        const decoder = decoding.createDecoder(message);
        const messageType = decoding.readVarUint(decoder);

        if (messageType === messageSync) {
          const syncType = decoding.peekVarUint(decoder);
          if (
            readOnly &&
            (syncType === syncProtocol.messageYjsUpdate ||
              syncType === syncProtocol.messageYjsSyncStep2)
          ) {
            return;
          }
          const replyEncoder = encoding.createEncoder();
          encoding.writeVarUint(replyEncoder, messageSync);
          syncProtocol.readSyncMessage(decoder, replyEncoder, room.doc, conn);
          if (encoding.length(replyEncoder) > 1) {
            sendBinary(conn, encoding.toUint8Array(replyEncoder));
          }
        } else if (messageType === messageAwareness) {
          awarenessProtocol.applyAwarenessUpdate(
            room.awareness,
            decoding.readVarUint8Array(decoder),
            conn
          );
        }
      } catch (err) {
        console.error('[Via_texto WS] Message error:', err);
      }
    });

    conn.on('close', () => {
      const meta = room.conns.get(conn);
      room.conns.delete(conn);
      if (meta && meta.controlledIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(
          room.awareness,
          Array.from(meta.controlledIds),
          null
        );
      }
      if (room.conns.size === 0) {
        if (room.saveTimer) {
          clearTimeout(room.saveTimer);
          room.saveTimer = null;
        }
        void persistRoomToDb(room).finally(() => {
          room.awareness.destroy();
          room.doc.destroy();
          yjsRooms.delete(roomName);
        });
      }
    });
  });

  // 2. Live Room Events WebSocket
  eventsWss.on('connection', async (conn: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const scriptId = decodeURIComponent(
      url.pathname.replace(/^\/ws\/events\/?/, '').split('/').filter(Boolean)[0] || ''
    );
    const token = url.searchParams.get('token');
    const shareToken = url.searchParams.get('share');
    const auth = await getUserFromBearerToken(token);
    const { permission } = await resolveScriptPermission(scriptId, auth?.user, shareToken);

    if (!scriptId || !permission) {
      conn.close(4403, 'Sem permissão.');
      return;
    }

    const actorName = auth?.user.name || url.searchParams.get('name') || 'Convidado';
    let set = eventRooms.get(scriptId);
    if (!set) {
      set = new Set();
      eventRooms.set(scriptId, set);
    }
    set.add(conn);

    broadcastRoomEvent(scriptId, {
      type: 'member:joined',
      actorName,
      message: `${actorName} entrou na sala de roteiro.`,
    });

    conn.on('close', () => {
      const current = eventRooms.get(scriptId);
      if (current) {
        current.delete(conn);
        if (current.size === 0) {
          eventRooms.delete(scriptId);
        }
      }
    });
  });

  // 3. Gemini Live API (gemini-4-live via v1beta) Real-Time Voice Mentor Bridge
  liveMentorWss.on('connection', async (clientWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const token = url.searchParams.get('token');
    const auth = await getUserFromBearerToken(token);

    if (!auth?.user) {
      sendJson(clientWs, {
        type: 'error',
        message: 'Faça login com sua conta Google para usar o Mentor por Voz.',
      });
      clientWs.close(4401, 'Não autenticado');
      return;
    }

    const voiceQuota = await checkUserQuota(auth.user, 'voice_mentor');
    if (!voiceQuota.allowed) {
      sendJson(clientWs, {
        type: 'error',
        message: voiceQuota.error,
        code: voiceQuota.code,
      });
      clientWs.close(4402, 'Plano Pro necessário');
      return;
    }

    if (!isGeminiConfigured()) {
      sendJson(clientWs, {
        type: 'error',
        message: 'Serviço de voz indisponível: GEMINI_API_KEY não configurada no servidor.',
      });
      clientWs.close(1011, 'Gemini não configurado');
      return;
    }

    let liveSession: Awaited<
      ReturnType<ReturnType<typeof getGeminiLiveClient>['live']['connect']>
    > | null = null;
    let isClosing = false;
    let sessionStartedAt: number | null = null;
    let idleTimer: NodeJS.Timeout | null = null;
    let maxDurationTimer: NodeJS.Timeout | null = null;
    let latestPromptTokens = 0;
    let latestOutputTokens = 0;
    let latestThinkingTokens = 0;
    let latestTotalTokens = 0;

    const clearSessionTimers = () => {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (maxDurationTimer) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      clearSessionTimers();

      if (sessionStartedAt !== null) {
        const durationSec = Math.max(1, Math.round((Date.now() - sessionStartedAt) / 1000));
        sessionStartedAt = null;
        void recordGenAiUsage({
          model: GEMINI_MODELS.LIVE_VOICE,
          operation: 'live_voice',
          userId: auth.user.id,
          promptTokens: latestPromptTokens,
          outputTokens: latestOutputTokens,
          thinkingTokens: latestThinkingTokens,
          totalTokens: latestTotalTokens,
          thinkingLevel: 'MINIMAL',
          durationSec,
        });
      }

      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        sendJson(clientWs, {
          type: 'error',
          message:
            'Sessão de voz encerrada automaticamente após 3 minutos de inatividade para economizar consumo.',
        });
        cleanup();
        try {
          clientWs.close(1000, 'idle-timeout');
        } catch {
          // ignore
        }
      }, LIVE_IDLE_TIMEOUT_MS);
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          scriptId?: string;
          scriptTitle?: string;
          sceneHeading?: string;
          sceneText?: string;
          voiceName?: string;
        };

        if (msg.type === 'init' && !liveSession) {
          const voiceName =
            msg.voiceName && ALLOWED_LIVE_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';
          const scriptTitle = (msg.scriptTitle || 'Projeto atual').slice(0, 140);
          const sceneHeading = (msg.sceneHeading || 'Cena ativa').slice(0, 140);
          const sceneSnippet = (msg.sceneText || '').slice(0, 2200);

          const kbQuery = `${sceneHeading} ${sceneSnippet.slice(0, 400)} dramaturgia diálogo ritmo subtexto`;
          const hits = await searchKnowledgeChunks(kbQuery, 3, auth.user.id);
          const silentPrinciples =
            hits.length > 0
              ? `\n\n[FUNDAMENTOS INTERNOS — USO SILENCIOSO, NÃO CITAR FONTES]\n` +
                hits.map((h, idx) => `• Princípio ${idx + 1}: ${h.excerpt.slice(0, 600)}`).join('\n')
              : '';

          const voiceSystemInstruction = `${INVISIBLE_MENTOR_SYSTEM_INSTRUCTION}

MODO CONVERSA POR VOZ AO VIVO:
- Você está conversando por voz em tempo real na sala de roteiro com ${auth.user.name}.
- Fale em Português do Brasil com naturalidade, ritmo conciso e tom de roteirista parceiro (respostas objetivas de 2 a 4 frases por turno, sem listas extensas lidas mecanicamente).
- Projeto atual: "${scriptTitle}".
- Cena ativa: "${sceneHeading}".
${sceneSnippet ? `Trecho da cena ativa:\n"""\n${sceneSnippet}\n"""` : ''}${silentPrinciples}`;

          const liveAi = getGeminiLiveClient();
          sessionStartedAt = Date.now();
          resetIdleTimer();
          maxDurationTimer = setTimeout(() => {
            sendJson(clientWs, {
              type: 'error',
              message:
                'Sessão de voz atingiu o limite contínuo de 15 minutos e foi encerrada para controle de custos. Você pode iniciar uma nova sessão quando precisar.',
            });
            cleanup();
            try {
              clientWs.close(1000, 'max-duration');
            } catch {
              // ignore
            }
          }, LIVE_MAX_DURATION_MS);

          liveSession = await liveAi.live.connect({
            model: GEMINI_MODELS.LIVE_VOICE,
            config: {
              responseModalities: [Modality.AUDIO],
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction: voiceSystemInstruction,
            },
            callbacks: {
              onopen: () => {
                sendJson(clientWs, {
                  type: 'ready',
                  voiceName,
                  model: GEMINI_MODELS.LIVE_VOICE,
                });
              },
              onmessage: (message: LiveServerMessage) => {
                if (message.usageMetadata) {
                  latestPromptTokens = Math.max(
                    latestPromptTokens,
                    message.usageMetadata.promptTokenCount || 0
                  );
                  latestOutputTokens = Math.max(
                    latestOutputTokens,
                    message.usageMetadata.responseTokenCount || 0
                  );
                  latestThinkingTokens = Math.max(
                    latestThinkingTokens,
                    message.usageMetadata.thoughtsTokenCount || 0
                  );
                  latestTotalTokens = Math.max(
                    latestTotalTokens,
                    message.usageMetadata.totalTokenCount || 0
                  );
                }

                const content = message.serverContent;
                if (!content) return;

                if (content.interrupted) {
                  sendJson(clientWs, { type: 'interrupted' });
                }
                if (content.inputTranscription?.text) {
                  resetIdleTimer();
                  sendJson(clientWs, {
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content.outputTranscription?.text) {
                  resetIdleTimer();
                  sendJson(clientWs, {
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson(clientWs, {
                      type: 'audio',
                      audio: part.inlineData.data,
                    });
                  }
                }
                if (content.turnComplete) {
                  resetIdleTimer();
                  sendJson(clientWs, { type: 'turnComplete' });
                }
              },
              onerror: (err: unknown) => {
                console.error('[Via_texto Live Voice] Session error:', err);
                sendJson(clientWs, {
                  type: 'error',
                  message: 'Erro na sessão de voz em tempo real. Tente reconectar.',
                });
              },
              onclose: () => {
                cleanup();
                sendJson(clientWs, { type: 'closed' });
              },
            },
          });

          // Log live voice mentor session
          try {
            await db.insert(mentorLogs).values({
              id: crypto.randomUUID(),
              userId: auth.user.id,
              scriptId: msg.scriptId ?? null,
              actionType: 'live_voice',
              queryPreview: `Sessão de voz ao vivo: ${sceneHeading}`.slice(0, 140),
              chunksUsed: hits.length,
              createdAt: new Date().toISOString(),
            });
          } catch {
            // non-fatal
          }
          return;
        }

        if (msg.type === 'audio' && msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
          return;
        }

        if (msg.type === 'text' && msg.text && liveSession) {
          resetIdleTimer();
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      } catch (err: any) {
        console.error('[Via_texto Live Voice] Bridge error:', err);
        cleanup();
        sendJson(clientWs, {
          type: 'error',
          message: err?.message || 'Não foi possível iniciar a conversa por voz.',
        });
      }
    });
  });

  // Single HTTP server upgrade router — full Cloud Run compatibility on process.env.PORT
  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;

    if (pathname.startsWith('/ws/yjs')) {
      yjsWss.handleUpgrade(req, socket, head, (ws) => {
        yjsWss.emit('connection', ws, req);
      });
    } else if (pathname.startsWith('/ws/events')) {
      eventsWss.handleUpgrade(req, socket, head, (ws) => {
        eventsWss.emit('connection', ws, req);
      });
    } else if (pathname.startsWith('/ws/live-mentor')) {
      liveMentorWss.handleUpgrade(req, socket, head, (ws) => {
        liveMentorWss.emit('connection', ws, req);
      });
    }
  });
}
