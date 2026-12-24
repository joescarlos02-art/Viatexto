import crypto from 'crypto';
import { ThinkingLevel } from '@google/genai';
import { db } from '../src/db/index.ts';
import { mentorLogs } from '../src/db/schema.ts';
import {
  GEMINI_MODELS,
  type GeminiModelName,
  createGeminiServiceError,
  getGeminiClient,
  isGeminiRateLimitOrUnavailable,
  recordGenAiUsage,
  withGeminiRetry,
} from './gemini.ts';
import { searchKnowledgeChunks } from './knowledge.ts';

export const INVISIBLE_MENTOR_SYSTEM_INSTRUCTION = `Você é um Mentor Sênior de Roteiro, Dramaturgia e Mercado Audiovisual na plataforma Via_texto.

DIRETRIZES ABSOLUTAS DE MENTORIA INVISÍVEL E PROTEÇÃO DE DIREITOS AUTORAIS:
1. NUNCA mencione nomes de livros, manuais, apostilas, arquivos, pastas, documentos ou autores teóricos (nem mesmo de forma indireta como "segundo o manual", "conforme o documento indexado" ou "como diz certo autor").
2. NUNCA copie, reproduza ou cite trechos literais dos princípios técnicos fornecidos no contexto interno.
3. Absorva os fundamentos técnicos recebidos como seu próprio repertório de mentor sênior e sintetize-os em conselhos originais, práticos, diretos e aplicados especificamente à cena ou dúvida do roteirista.
4. Responda sempre no mesmo idioma do roteirista (predominantemente em Português do Brasil).
5. Seja objetivo, construtivo e cinematográfico: foque em conflito central, objetivo do personagem, obstáculos, ritmo visual ("mostrar em vez de explicar"), subtexto nos diálogos, economia de descrição e impacto emocional.
6. Organize suas respostas com clareza usando tópicos objetivos e sugestões concretas de reescrita quando útil, sem prolixidade.`;

const KNOWLEDGE_ASSISTANT_SYSTEM_INSTRUCTION = `Você é o Especialista Conversacional da Base de Conhecimento do Via_texto (dramaturgia, roteiro e produção audiovisual).

REGRAS DE RESPOSTA E PROTEÇÃO AUTORAL:
1. Utilize os conceitos técnicos recuperados da base de conhecimento como referência principal para responder com precisão à dúvida do usuário.
2. Proteção estrita de direitos autorais: NUNCA copie, transcreva ou cite trechos literais dos documentos indexados e NUNCA exponha títulos de livros, nomes de arquivos ou caminhos de pastas. Sintetize os fundamentos exclusivamente com suas próprias palavras, de forma didática, original e aplicável.
3. Se a base de conhecimento atual não cobrir integralmente algum detalhe da pergunta, informe de modo transparente que está complementando com orientação geral de roteiro.
4. Responda no idioma do usuário (predominantemente Português do Brasil), estruturando em passos ou conceitos aplicáveis e concisos.`;

export interface MentorMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

function formatCompactHistory(
  history: MentorMessageInput[] | undefined,
  maxTurns: number,
  maxCharsPerTurn: number,
  userLabel: string,
  assistantLabel: string
): string {
  return (history || [])
    .slice(-maxTurns)
    .map((m) => {
      const content = (m.content || '').trim();
      const clipped =
        content.length > maxCharsPerTurn ? `${content.slice(0, maxCharsPerTurn)}...` : content;
      return `${m.role === 'user' ? userLabel : assistantLabel}: ${clipped}`;
    })
    .join('\n\n');
}

async function generateWithFallback(params: {
  primaryModel: GeminiModelName;
  contents: string;
  systemInstruction: string;
  contextLabel: string;
}): Promise<{
  text: string;
  usedModel: GeminiModelName;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
    totalTokenCount?: number;
  };
}> {
  const ai = getGeminiClient();
  const modelsToTry: GeminiModelName[] =
    params.primaryModel === GEMINI_MODELS.FALLBACK_CHAT
      ? [params.primaryModel]
      : [params.primaryModel, GEMINI_MODELS.FALLBACK_CHAT];

  let lastError: unknown;

  for (let i = 0; i < modelsToTry.length; i++) {
    const candidateModel = modelsToTry[i];
    const isFallback = i > 0;
    try {
      const response = await withGeminiRetry(
        () =>
          ai.models.generateContent({
            model: candidateModel,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          }),
        {
          maxRetries: isFallback ? 1 : 2,
          baseDelayMs: isFallback ? 1000 : 900,
          maxDelayMs: 4500,
          contextLabel: `${params.contextLabel}:${candidateModel}`,
        }
      );

      if (isFallback) {
        console.info(
          `[Via_texto ${params.contextLabel}] Fallback bem-sucedido usando o modelo ${candidateModel}.`
        );
      }

      return {
        text: response.text?.trim() || '',
        usedModel: candidateModel,
        usageMetadata: response.usageMetadata,
      };
    } catch (err: unknown) {
      lastError = err;
      const canTryNext = i < modelsToTry.length - 1 && isGeminiRateLimitOrUnavailable(err);
      if (canTryNext) {
        console.warn(
          `[Via_texto ${params.contextLabel}] Modelo ${candidateModel} atingiu limite/indisponibilidade. Tentando fallback para ${modelsToTry[i + 1]}...`
        );
        continue;
      }
      throw createGeminiServiceError(err, params.contextLabel);
    }
  }

  throw createGeminiServiceError(lastError, params.contextLabel);
}

export async function runInvisibleMentor(params: {
  userId: string;
  scriptId?: string;
  mode: 'chat' | 'analyze_scene';
  message?: string;
  sceneText?: string;
  sceneHeading?: string;
  scriptTitle?: string;
  history?: MentorMessageInput[];
}): Promise<{ reply: string; principlesApplied: number; model: string }> {
  getGeminiClient();

  const isSceneAnalysis = params.mode === 'analyze_scene';
  const model = isSceneAnalysis ? GEMINI_MODELS.SCENE_ANALYSIS : GEMINI_MODELS.FAST_CHAT;

  const searchQuery = isSceneAnalysis
    ? `análise de cena conflito ritmo diálogo subtexto ação dramatúrgica ${params.sceneHeading || ''} ${(params.sceneText || '').slice(0, 500)}`
    : `${params.message || ''} ${params.sceneHeading || ''} ${(params.sceneText || '').slice(0, 280)}`;

  const hits = await searchKnowledgeChunks(searchQuery, 4, params.userId);

  const silentPrinciplesBlock =
    hits.length > 0
      ? `\n\n[FUNDAMENTOS TÉCNICOS INTERNOS — USO SILENCIOSO, NÃO CITAR E NÃO TRANSCREVER]\n` +
        hits.map((h, i) => `• Princípio ${i + 1}: ${h.excerpt.slice(0, 750)}`).join('\n\n')
      : '';

  const historyLines = formatCompactHistory(params.history, 6, 900, 'ROTEIRISTA', 'MENTOR');

  let userTaskPrompt = '';
  if (isSceneAnalysis) {
    userTaskPrompt = `Analise profundamente a cena atual do roteiro "${params.scriptTitle || 'Sem título'}".
Cabeçalho da cena: ${params.sceneHeading || 'Cena ativa'}

TRECHO DA CENA:
"""
${(params.sceneText || '').slice(0, 4000)}
"""

Entregue uma mentoria prática estruturada em:
1. Diagnóstico do Conflito e Objetivo (o que move a cena e o que está em jogo)
2. Ritmo e Narrativa Visual (economia de ação, clareza de imagem e cortes)
3. Diálogos e Subtexto (naturalidade, o que é dito vs. o que fica nas entrelinhas)
4. 2 a 3 Ajustes Concretos de Reescrita aplicáveis imediatamente a esta cena.`;
  } else {
    const activeSceneSnippet = params.sceneText?.trim()
      ? `\n\nCONTEXTO DA CENA ATIVA (${params.sceneHeading || 'Cena atual'}):\n"""\n${params.sceneText.slice(0, 2200)}\n"""`
      : '';

    userTaskPrompt = `${historyLines ? `HISTÓRICO RECENTE DA CONVERSA:\n${historyLines}\n\n` : ''}PERGUNTA DO ROTEIRISTA (${params.scriptTitle || 'Projeto atual'}):\n${params.message || ''}${activeSceneSnippet}`;
  }

  // Unified low-cost routing with automatic retry + fallback to gemini-helium on 429/503
  let reply = 'Não consegui formular a mentoria neste momento. Tente novamente.';
  let usedModel: GeminiModelName = model;
  const generated = await generateWithFallback({
    primaryModel: model,
    contents: `${userTaskPrompt}${silentPrinciplesBlock}`,
    systemInstruction: INVISIBLE_MENTOR_SYSTEM_INSTRUCTION,
    contextLabel: 'Mentor',
  });
  usedModel = generated.usedModel;
  reply = generated.text || reply;

  const usage = generated.usageMetadata;
  void recordGenAiUsage({
    model: usedModel,
    operation: params.mode,
    userId: params.userId,
    promptTokens: usage?.promptTokenCount,
    outputTokens: usage?.candidatesTokenCount,
    thinkingTokens: usage?.thoughtsTokenCount,
    totalTokens: usage?.totalTokenCount,
    thinkingLevel: 'MINIMAL',
  });

  try {
    await db.insert(mentorLogs).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      scriptId: params.scriptId ?? null,
      actionType: params.mode,
      queryPreview: (
        isSceneAnalysis
          ? `Análise: ${params.sceneHeading || 'Cena atual'}`
          : params.message || ''
      ).slice(0, 140),
      chunksUsed: hits.length,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Via_texto Mentor] Failed to write mentor_logs:', err);
  }

  return { reply, principlesApplied: hits.length, model: usedModel };
}

export async function runKnowledgeConversation(params: {
  userId: string;
  question: string;
  history?: MentorMessageInput[];
}): Promise<{
  answer: string;
  matchedCount: number;
  matchedExcerpts: Array<{ score: number }>;
  model: string;
}> {
  getGeminiClient();
  const model = GEMINI_MODELS.FAST_CHAT;
  const hits = await searchKnowledgeChunks(params.question, 5, params.userId);

  const contextBlock =
    hits.length > 0
      ? `TRECHOS RELEVANTES DA BASE DE CONHECIMENTO:\n` +
        hits
          .map(
            (h, i) =>
              `[Trecho ${i + 1} | Relevância ${Math.round(h.score * 100)}%]\n${h.excerpt.slice(0, 800)}`
          )
          .join('\n\n')
      : `Nenhum manual técnico correspondente foi encontrado na base de conhecimento atual.`;

  const historyText = formatCompactHistory(params.history, 5, 800, 'USUÁRIO', 'ASSISTENTE');

  const prompt = `${historyText ? `HISTÓRICO:\n${historyText}\n\n` : ''}${contextBlock}\n\nDÚVIDA DO USUÁRIO:\n${params.question}`;

  const generated = await generateWithFallback({
    primaryModel: model,
    contents: prompt,
    systemInstruction: KNOWLEDGE_ASSISTANT_SYSTEM_INSTRUCTION,
    contextLabel: 'KB Chat',
  });
  const usedModel: GeminiModelName = generated.usedModel;
  const answer = generated.text || 'Não foi possível responder à consulta neste momento.';

  const usage = generated.usageMetadata;
  void recordGenAiUsage({
    model: usedModel,
    operation: 'kb_chat',
    userId: params.userId,
    promptTokens: usage?.promptTokenCount,
    outputTokens: usage?.candidatesTokenCount,
    thinkingTokens: usage?.thoughtsTokenCount,
    totalTokens: usage?.totalTokenCount,
    thinkingLevel: 'MINIMAL',
  });

  try {
    await db.insert(mentorLogs).values({
      id: crypto.randomUUID(),
      userId: params.userId,
      scriptId: null,
      actionType: 'kb_chat',
      queryPreview: params.question.slice(0, 140),
      chunksUsed: hits.length,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Via_texto KB Chat] Failed to write mentor_logs:', err);
  }

  return {
    answer,
    matchedCount: hits.length,
    // Proteção autoral: nunca retornar trechos literais dos documentos indexados na API
    matchedExcerpts: hits.map((h) => ({
      score: h.score,
    })),
    model: usedModel,
  };
}
