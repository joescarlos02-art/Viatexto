import React, { useEffect, useState, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Moon,
  Sun,
  Printer,
  LayoutGrid,
  Monitor,
  Check,
} from 'lucide-react';
import {
  DECK_ASSETS,
  DECK_COMPARISON_ROWS,
  DECK_PLANS,
  DECK_THEMES,
  exportProductPresentationPdf,
  getDeckBrandLogo,
  type DeckThemeId,
  type DeckThemeSpec,
} from '../lib/presentationDeckPdf';
import { BrandLogo } from './BrandLogo';
import type { AuthUser } from '../types';

export type AppNavTarget = 'dashboard' | 'knowledge' | 'admin' | 'pricing' | 'presentation';

interface PresentationDeckViewProps {
  user: AuthUser | null;
  standaloneLocal?: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
  onNavigate: (view: AppNavTarget) => void;
  onRequestAuth?: () => void;
}

interface SlideMeta {
  id: number;
  code: string;
  shortTitle: string;
}

const SLIDES_META: SlideMeta[] = [
  { id: 1, code: '01', shortTitle: 'Capa' },
  { id: 2, code: '02', shortTitle: 'O Cenário' },
  { id: 3, code: '03', shortTitle: 'A Proposta' },
  { id: 4, code: '04', shortTitle: 'Editor Modular' },
  { id: 5, code: '05', shortTitle: 'CRDT & Offline' },
  { id: 6, code: '06', shortTitle: 'Mentor IA & Drive' },
  { id: 7, code: '07', shortTitle: 'Formatos & 2FA' },
  { id: 8, code: '08', shortTitle: 'Comparativo' },
  { id: 9, code: '09', shortTitle: 'Planos Mensais' },
  { id: 10, code: '10', shortTitle: 'Próximos Passos' },
];

interface SlideCanvasProps {
  slideNumber: number;
  theme: DeckThemeSpec;
  preparedFor: string;
  presenterName: string;
  editionLabel: string;
  formattedDate: string;
}

function SlideImage({
  src,
  alt,
  fallbackLabel,
  className = '',
}: {
  src: string;
  alt: string;
  fallbackLabel: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center bg-[#18181F] text-[#B0ABA1] text-xs font-medium px-4 text-center ${className}`}
      >
        {fallbackLabel}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

function SlideFooterBar({
  slideNumber,
  theme,
  preparedFor,
  dark = false,
}: {
  slideNumber: number;
  theme: DeckThemeSpec;
  preparedFor: string;
  dark?: boolean;
}) {
  const muted = dark ? theme.darkSlideMuted : theme.inkMuted;
  const accent = dark ? theme.darkSlideAccent : theme.accent;
  const border = dark ? '#262632' : theme.hairline;
  const isDarkSurface = dark || theme.id === 'obsidian';

  return (
    <div
      className="px-8 lg:px-12 py-3 flex items-center justify-between text-[10px] sm:text-[11px] shrink-0"
      style={{ borderTop: `1px solid ${border}`, color: muted }}
    >
      <span className="inline-flex items-center gap-2 font-semibold tracking-wider uppercase whitespace-nowrap">
        <img
          src={getDeckBrandLogo(theme.id, isDarkSurface)}
          alt="Via_texto"
          className="h-4 w-auto object-contain block opacity-90"
        />
        <span>· viatexto.app.br</span>
      </span>
      <span className="hidden sm:inline truncate px-4">
        {preparedFor ? `Preparado para ${preparedFor}` : 'Estúdio Colaborativo de Roteiros'}
      </span>
      <span className="font-mono font-semibold tabular-nums whitespace-nowrap" style={{ color: accent }}>
        {String(slideNumber).padStart(2, '0')} / 10
      </span>
    </div>
  );
}

function SlideHeaderBar({
  sectionCode,
  kicker,
  title,
  theme,
  dark = false,
}: {
  sectionCode: string;
  kicker: string;
  title: string;
  theme: DeckThemeSpec;
  dark?: boolean;
}) {
  const ink = dark ? theme.darkSlideInk : theme.ink;
  const accent = dark ? theme.darkSlideAccent : theme.accent;
  const border = dark ? '#262632' : theme.hairline;
  const isDarkSurface = dark || theme.id === 'obsidian';

  return (
    <div className="pb-3.5 mb-5 shrink-0" style={{ borderBottom: `1px solid ${border}` }}>
      <div className="flex items-center justify-between gap-4 text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase mb-1.5">
        <span style={{ color: accent }}>
          {sectionCode} · {kicker}
        </span>
        <img
          src={getDeckBrandLogo(theme.id, isDarkSurface)}
          alt="Via_texto"
          className="h-5 sm:h-6 w-auto object-contain block"
        />
      </div>
      <h2
        className="font-display text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight leading-[1.12] [text-wrap:balance]"
        style={{ color: ink }}
      >
        {title}
      </h2>
    </div>
  );
}

function SlideCanvas({
  slideNumber,
  theme,
  preparedFor,
  presenterName,
  editionLabel,
  formattedDate,
}: SlideCanvasProps) {
  const isDarkSlide = slideNumber === 1 || slideNumber === 5 || slideNumber === 10;
  const bg = isDarkSlide ? theme.darkSlideBg : theme.bg;
  const ink = isDarkSlide ? theme.darkSlideInk : theme.ink;

  return (
    <div
      className="deck-slide-page relative w-full aspect-[16/9] overflow-hidden flex flex-col justify-between select-text"
      style={{ backgroundColor: bg, color: ink }}
    >
      {/* SLIDE 01: COVER */}
      {slideNumber === 1 && (
        <div className="flex-1 grid grid-cols-12 h-full">
          <div className="col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="w-11 h-[3px]" style={{ backgroundColor: theme.darkSlideAccent }} />
              <p
                className="text-[10px] sm:text-xs font-semibold tracking-[0.14em] uppercase"
                style={{ color: theme.darkSlideAccent }}
              >
                {editionLabel || 'Apresentação Institucional do Produto'}
              </p>
              <div className="pt-1 pb-1">
                <img
                  src={getDeckBrandLogo(theme.id, true)}
                  alt="Via_texto — Plataforma de Roteiro"
                  className="h-16 sm:h-20 lg:h-24 w-auto object-contain block"
                />
              </div>
              <p
                className="text-sm sm:text-base lg:text-lg font-medium leading-snug max-w-lg [text-wrap:balance]"
                style={{ color: theme.darkSlideInk }}
              >
                O estúdio colaborativo de roteiros feito para salas de criação, showrunners e
                produtoras.
              </p>
              <p
                className="text-xs sm:text-sm leading-relaxed max-w-md"
                style={{ color: theme.darkSlideMuted }}
              >
                Formatação cinematográfica automática em padrão US Letter, colaboração em tempo real
                offline-first, mentoria dramatúrgica por voz e base conectada ao Google Drive.
              </p>
            </div>

            <div
              className="pt-4 grid grid-cols-2 gap-4 text-xs"
              style={{ borderTop: '1px solid #262632' }}
            >
              <div>
                <p
                  className="text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: theme.darkSlideAccent }}
                >
                  {preparedFor ? 'Preparado para' : 'Apresentado por'}
                </p>
                <p className="font-semibold mt-1 truncate" style={{ color: theme.darkSlideInk }}>
                  {preparedFor || presenterName || 'Equipe Via_texto'}
                </p>
              </div>
              <div>
                <p
                  className="text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: theme.darkSlideAccent }}
                >
                  Edição & Domínio
                </p>
                <p className="mt-1 truncate" style={{ color: theme.darkSlideMuted }}>
                  {formattedDate} · viatexto.app.br
                </p>
              </div>
            </div>
          </div>

          <div className="col-span-5 relative h-full">
            <SlideImage
              src={DECK_ASSETS.coverCinema}
              alt="Sala de roteiro cinematográfica ao pôr do sol com roteiro encadernado sobre mesa de carvalho"
              fallbackLabel="Via_texto · Sala de Roteiro"
            />
          </div>
        </div>
      )}

      {/* SLIDE 02: THE PROBLEM */}
      {slideNumber === 2 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col">
            <SlideHeaderBar
              sectionCode="01"
              kicker="O Cenário das Salas de Roteiro"
              title="Por que o fluxo atual trava a escrita audiovisual"
              theme={theme}
            />
            <div className="flex-1 grid grid-cols-12 gap-6 items-stretch">
              <div className="col-span-5 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <p className="text-sm sm:text-base font-semibold leading-snug" style={{ color: theme.ink }}>
                    Toda obra nasce no roteiro — mas o processo criativo ainda é fragmentado em cinco
                    ferramentas desconectadas.
                  </p>
                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: theme.inkMuted }}>
                    Entre softwares desktop legados da década de 1990 e editores genéricos na nuvem,
                    equipes perdem horas reconciliando versões, reformatando páginas e procurando
                    bíblias de série fora do texto.
                  </p>
                </div>

                <div
                  className="p-4 rounded-md"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    border: `1px solid ${theme.hairline}`,
                  }}
                >
                  <p className="font-display text-2xl font-semibold" style={{ color: theme.accent }}>
                    5 ferramentas dispersas
                  </p>
                  <p className="text-[11px] sm:text-xs mt-1 leading-relaxed" style={{ color: theme.inkMuted }}>
                    Editor local, arquivos por e-mail, planilhas de breakdown, pastas soltas de
                    pesquisa e revisões fora de contexto.
                  </p>
                </div>
              </div>

              <div className="col-span-7 grid grid-cols-2 gap-3.5">
                {[
                  {
                    n: '01',
                    title: 'Conflito de versões em sala',
                    body: 'Arquivos "Roteiro_Final_v7_REV2.fdx" circulando por e-mail geram retrabalho e perda de diálogos aprovados.',
                  },
                  {
                    n: '02',
                    title: 'Paginação cinematográfica frágil',
                    body: 'Docs genéricos destroem a métrica 1 página = 1 minuto, margens US Letter e exportação fiel no padrão .FDX.',
                  },
                  {
                    n: '03',
                    title: 'Pesquisa separada da escrita',
                    body: 'Bíblias de série, contratos de personagens e PDFs históricos ficam isolados em pastas sem consulta inteligente.',
                  },
                  {
                    n: '04',
                    title: 'Custo em dólar e dependência online',
                    body: 'Softwares internacionais cobram caro em USD e falham quando o autor escreve em sets, voos ou locações sem rede.',
                  },
                ].map((card) => (
                  <div
                    key={card.n}
                    className="p-4 rounded-md flex flex-col justify-between"
                    style={{
                      backgroundColor: theme.surface,
                      border: `1px solid ${theme.hairline}`,
                    }}
                  >
                    <span className="font-mono text-xs font-semibold" style={{ color: theme.accent }}>
                      {card.n}
                    </span>
                    <div className="mt-2 space-y-1">
                      <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.ink }}>
                        {card.title}
                      </h3>
                      <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                        {card.body}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <SlideFooterBar slideNumber={2} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 03: THE SOLUTION */}
      {slideNumber === 3 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col">
            <SlideHeaderBar
              sectionCode="02"
              kicker="A Arquitetura Via_texto"
              title="Um único ateliê digital da premissa ao roteiro de produção"
              theme={theme}
            />
            <div className="flex-1 grid grid-cols-12 gap-7 items-stretch">
              <div className="col-span-7 flex flex-col justify-between">
                <p className="text-xs sm:text-sm leading-relaxed mb-3" style={{ color: theme.inkMuted }}>
                  Projetado como instrumento de precisão para roteiristas — sem substituir a voz
                  autoral, amplificando rigor técnico e velocidade criativa.
                </p>
                <div className="space-y-3">
                  {[
                    {
                      n: '01',
                      t: 'Escrita Cinematográfica Nativa',
                      d: 'Formatação automática US Letter em Courier Prime 12pt com atalhos Tab/Enter para cabeçalhos INT./EXT., ação, personagem e diálogo.',
                    },
                    {
                      n: '02',
                      t: 'Colaboração CRDT & Modo Offline-First',
                      d: 'Edição simultânea sem conflitos (Yjs), cursores ao vivo, comentários por cena e continuidade total sem internet.',
                    },
                    {
                      n: '03',
                      t: 'Mentoria Dramatúrgica por Voz e Texto',
                      d: 'Debata conflito, subtexto e curva dramática ao vivo sobre a cena ativa com base na biblioteca privada da sua produtora.',
                    },
                    {
                      n: '04',
                      t: 'Inteligência de Pré-Produção Instantânea',
                      d: 'Linha do tempo proporcional, cartões de escaleta, breakdown automático de elenco/locações e exportação .fdx/.pdf/.docx.',
                    },
                  ].map((item) => (
                    <div key={item.n} className="flex items-start gap-3">
                      <span
                        className="font-mono text-xs font-semibold pt-0.5 shrink-0"
                        style={{ color: theme.accent }}
                      >
                        {item.n}
                      </span>
                      <div>
                        <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.ink }}>
                          {item.t}
                        </h3>
                        <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                          {item.d}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="col-span-5 flex flex-col justify-between gap-3">
                <div
                  className="flex-1 rounded-md overflow-hidden min-h-0"
                  style={{ border: `1px solid ${theme.hairline}` }}
                >
                  <SlideImage
                    src={DECK_ASSETS.collabRoom}
                    alt="Mesa de trabalho de roteirista com notebook e quadro de cartões de cena em linho"
                    fallbackLabel="Sala de Criação Via_texto"
                  />
                </div>
                <div
                  className="p-3 rounded-md"
                  style={{
                    backgroundColor: theme.surface,
                    border: `1px solid ${theme.hairline}`,
                  }}
                >
                  <p
                    className="text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: theme.accent }}
                  >
                    Estúdio em Navegador ou Pasta Local
                  </p>
                  <p className="text-[11px] mt-0.5" style={{ color: theme.inkMuted }}>
                    Projeto exemplo pronto ao entrar + importação instantânea de acervos .fdx e
                    .fountain.
                  </p>
                </div>
              </div>
            </div>
          </div>
          <SlideFooterBar slideNumber={3} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 04: MODULAR STUDIO & STORY INTELLIGENCE */}
      {slideNumber === 4 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col">
            <SlideHeaderBar
              sectionCode="03"
              kicker="Experiência do Editor & Estrutura Narrativa"
              title="Painéis modulares inspirados em suítes criativas profissionais"
              theme={theme}
            />
            <div className="flex-1 grid grid-cols-12 gap-7 items-stretch">
              <div className="col-span-5 flex flex-col justify-between gap-3">
                <div
                  className="flex-1 rounded-md overflow-hidden min-h-0"
                  style={{ border: `1px solid ${theme.hairline}` }}
                >
                  <SlideImage
                    src={DECK_ASSETS.storyCards}
                    alt="Cartões de escaleta organizados ao lado de pasta de roteiro encadernada"
                    fallbackLabel="Cartões de Escaleta e Breakdown"
                  />
                </div>
                <p className="text-[11px] sm:text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                  Organização tátil de sala de roteiro traduzida para o digital: alterne entre
                  página cinematográfica, cartões de escaleta e breakdown com um clique.
                </p>
              </div>

              <div className="col-span-7 flex flex-col justify-between gap-2.5">
                {[
                  {
                    t: 'Sumário Dinâmico & Navegação por Cena',
                    d: 'Salte instantaneamente entre cenas, atos e locações com contagem de páginas e estimativa de tempo de tela (1 pág. = 1 min).',
                  },
                  {
                    t: 'Cartões de Escaleta & Linha do Tempo Proporcional',
                    d: 'Visualize o ritmo da narrativa em blocos proporcionais, identifique quedas de tensão e reorganize sequências com clareza visual.',
                  },
                  {
                    t: 'Breakdown Automático de Elenco e Locações',
                    d: 'Extração contínua de personagens, falas, locações INT./EXT. e turnos DIA/NOITE para acelerar a transição para a pré-produção.',
                  },
                  {
                    t: 'Divisão de Tela & Temas Claro/Escuro',
                    d: 'Painéis redimensionáveis com presets de estúdio (Foco, Sala, Revisão) e alternância entre Ateliê Alabastro e Sala Obsidiana.',
                  },
                ].map((block) => (
                  <div
                    key={block.t}
                    className="px-4 py-3 rounded-md"
                    style={{
                      backgroundColor: theme.surface,
                      border: `1px solid ${theme.hairline}`,
                    }}
                  >
                    <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.ink }}>
                      {block.t}
                    </h3>
                    <p className="text-[11px] leading-relaxed mt-0.5" style={{ color: theme.inkMuted }}>
                      {block.d}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <SlideFooterBar slideNumber={4} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 05: REAL-TIME COLLABORATION & OFFLINE-FIRST */}
      {slideNumber === 5 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col justify-between">
            <SlideHeaderBar
              sectionCode="04"
              kicker="Colaboração & Engenharia Resiliente"
              title="Escreva junto em tempo real — ou 100% offline em qualquer locação"
              theme={theme}
              dark
            />

            <div className="grid grid-cols-3 gap-4 my-auto">
              {[
                {
                  metric: 'Yjs CRDT',
                  title: 'Edição simultânea sem conflitos',
                  body: 'Cursores nomeados em tempo real via WebSocket. Vários roteiristas ajustam a mesma cena simultaneamente sem sobrescrever o trabalho do colega.',
                },
                {
                  metric: 'Offline-First',
                  title: 'IndexedDB + Pasta Local (.zip)',
                  body: 'Continue escrevendo em voos, viagens ou sets sem sinal. Tudo é salvo localmente e sincronizado automaticamente assim que a internet voltar.',
                },
                {
                  metric: 'Snapshots',
                  title: 'Versionamento e notas por cena',
                  body: 'Congele tratamentos inteiros antes de rodadas de revisão, compare etapas e compartilhe links com permissão granular de leitura ou edição.',
                },
              ].map((item) => (
                <div
                  key={item.metric}
                  className="p-5 rounded-md flex flex-col justify-between"
                  style={{ backgroundColor: '#16161E', border: '1px solid #292935' }}
                >
                  <p
                    className="font-display text-2xl sm:text-3xl font-semibold"
                    style={{ color: theme.darkSlideAccent }}
                  >
                    {item.metric}
                  </p>
                  <div className="mt-3 space-y-1.5">
                    <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.darkSlideInk }}>
                      {item.title}
                    </h3>
                    <p className="text-[11px] leading-relaxed" style={{ color: theme.darkSlideMuted }}>
                      {item.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-3 pt-4">
              {[
                { k: '0 ms', v: 'Latência local de digitação no editor' },
                { k: '100% Local', v: 'Executável em Windows, Mac e Linux' },
                { k: 'Backup .json', v: 'Portabilidade total do acervo do autor' },
                { k: 'Links Seguros', v: 'Permissão de edição ou apenas leitura' },
              ].map((stat) => (
                <div
                  key={stat.k}
                  className="px-4 py-3 rounded-md"
                  style={{ backgroundColor: '#131319', border: '1px solid #262632' }}
                >
                  <p
                    className="font-mono text-sm sm:text-base font-semibold tabular-nums"
                    style={{ color: theme.darkSlideInk }}
                  >
                    {stat.k}
                  </p>
                  <p className="text-[10px] sm:text-[11px] mt-0.5" style={{ color: theme.darkSlideMuted }}>
                    {stat.v}
                  </p>
                </div>
              ))}
            </div>
          </div>
          <SlideFooterBar slideNumber={5} theme={theme} preparedFor={preparedFor} dark />
        </>
      )}

      {/* SLIDE 06: AI MENTOR & GOOGLE DRIVE RAG */}
      {slideNumber === 6 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col justify-between">
            <SlideHeaderBar
              sectionCode="05"
              kicker="Mentoria Dramatúrgica & Base de Conhecimento"
              title="Inteligência ancorada no seu acervo, sem substituir o autor"
              theme={theme}
            />

            <div className="grid grid-cols-2 gap-5 flex-1">
              <div
                className="p-5 rounded-md flex flex-col justify-between"
                style={{ backgroundColor: theme.surface, border: `1px solid ${theme.hairline}` }}
              >
                <div className="space-y-2.5">
                  <p
                    className="text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: theme.accent }}
                  >
                    Mentor Dramatúrgico ao Vivo
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold leading-tight" style={{ color: theme.ink }}>
                    Conversa por Voz e Análise Textual na Cena Ativa
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                    Em vez de gerar textos genéricos, o Mentor lê a cena ativa e atua como um script
                    doctor experiente:
                  </p>
                </div>
                <ul className="space-y-2 text-[11px] sm:text-xs pt-3" style={{ color: theme.ink }}>
                  <li>· Diálogo por voz bidirecional em tempo real durante o brainstorming.</li>
                  <li>· Diagnóstico de conflito dramático, objetivo de cena, virada e subtexto.</li>
                  <li>· Sugestões de ritmo e economia de falas preservando sua voz autoral.</li>
                  <li>· Citações diretas dos manuais e bíblias indexados na sua sala.</li>
                </ul>
              </div>

              <div
                className="p-5 rounded-md flex flex-col justify-between"
                style={{ backgroundColor: theme.surface, border: `1px solid ${theme.hairline}` }}
              >
                <div className="space-y-2.5">
                  <p
                    className="text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: theme.accent }}
                  >
                    Google Drive + Busca Semântica (RAG)
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold leading-tight" style={{ color: theme.ink }}>
                    Sua Bíblia de Série e Pesquisa Sempre ao Alcance
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                    Conecte pastas pessoais ou compartilhadas do Google Drive diretamente na Base de
                    Conhecimento da sala:
                  </p>
                </div>
                <ul className="space-y-2 text-[11px] sm:text-xs pt-3" style={{ color: theme.ink }}>
                  <li>· Indexação automática de PDFs, DOCX e Google Docs da produtora.</li>
                  <li>· Segregação rigorosa entre pastas privadas do autor e pastas da equipe.</li>
                  <li>· Perguntas diretas sobre cronologia, personagens e regras do universo.</li>
                  <li>· Propriedade intelectual preservada sob controle exclusivo do estúdio.</li>
                </ul>
              </div>
            </div>

            <div
              className="mt-4 px-5 py-3 rounded-md flex items-center gap-6"
              style={{ backgroundColor: theme.surfaceAlt, border: `1px solid ${theme.hairline}` }}
            >
              <span
                className="text-[10px] font-semibold tracking-wider uppercase whitespace-nowrap shrink-0"
                style={{ color: theme.accent }}
              >
                Autoria Protegida
              </span>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                A IA atua como consultoria dramatúrgica e organização do acervo — cada palavra do
                roteiro pertence integralmente ao autor e à produtora.
              </p>
            </div>
          </div>
          <SlideFooterBar slideNumber={6} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 07: INTEROPERABILITY & GOVERNANCE */}
      {slideNumber === 7 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col">
            <SlideHeaderBar
              sectionCode="06"
              kicker="Interoperabilidade & Governança"
              title="Pronto para o pipeline de grandes produtoras e canais"
              theme={theme}
            />
            <div className="flex-1 grid grid-cols-12 gap-7 items-stretch">
              <div className="col-span-7 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.ink }}>
                    Formatos Padrão Indústria (Entrada e Saída)
                  </h3>
                  <div
                    className="rounded-md overflow-hidden divide-y"
                    style={{
                      backgroundColor: theme.surface,
                      border: `1px solid ${theme.hairline}`,
                      borderColor: theme.hairline,
                    }}
                  >
                    {[
                      {
                        fmt: 'Formato .FDX (padrão indústria)',
                        desc: 'Importação e exportação XML compatíveis com software de pré-produção e filmagem.',
                      },
                      {
                        fmt: 'PDF US Letter',
                        desc: 'Folha de rosto, numeração automática e recuos oficiais de cinema e TV.',
                      },
                      {
                        fmt: 'Fountain (.fountain)',
                        desc: 'Formato aberto em texto puro para longevidade e controle de versão universal.',
                      },
                      {
                        fmt: 'Documento .DOCX',
                        desc: 'Exportação pronta para editais, leis de incentivo, bancas e produtoras.',
                      },
                    ].map((row) => (
                      <div
                        key={row.fmt}
                        className="px-4 py-2.5 grid grid-cols-12 gap-3 text-[11px] items-center"
                        style={{ borderColor: theme.hairline }}
                      >
                        <span className="col-span-4 font-semibold" style={{ color: theme.accent }}>
                          {row.fmt}
                        </span>
                        <span className="col-span-8" style={{ color: theme.inkMuted }}>
                          {row.desc}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs sm:text-sm font-semibold" style={{ color: theme.ink }}>
                    Segurança & Controle Administrativo
                  </h3>
                  <ul className="space-y-1 text-[11px]" style={{ color: theme.inkMuted }}>
                    <li>· Login autenticado com Google e controle granular de permissões por obra.</li>
                    <li>· Painel administrativo protegido por 2FA (TOTP) com registro de auditoria.</li>
                    <li>· Relatórios de uso e transparência de consumo de IA em tempo real.</li>
                  </ul>
                </div>
              </div>

              <div className="col-span-5 flex flex-col justify-between gap-3">
                <div
                  className="flex-1 rounded-md overflow-hidden min-h-0"
                  style={{ border: `1px solid ${theme.hairline}` }}
                >
                  <SlideImage
                    src={DECK_ASSETS.productionSet}
                    alt="Mesa de pré-produção cinematográfica com lente de cinema, claquete e roteiro técnico"
                    fallbackLabel="Pipeline de Produção"
                  />
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                  Do primeiro rascunho até a pasta de filmagem: zero atrito ao enviar roteiros para
                  direção, assistência de direção, elenco e editais.
                </p>
              </div>
            </div>
          </div>
          <SlideFooterBar slideNumber={7} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 08: COMPETITIVE MATRIX */}
      {slideNumber === 8 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col justify-between">
            <SlideHeaderBar
              sectionCode="07"
              kicker="Posicionamento Competitivo"
              title="Comparativo direto com alternativas do mercado"
              theme={theme}
            />

            <div
              className="rounded-md overflow-hidden"
              style={{ border: `1px solid ${theme.hairline}` }}
            >
              <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
                <thead>
                  <tr style={{ backgroundColor: theme.surfaceAlt, borderBottom: `1px solid ${theme.hairline}` }}>
                    <th className="py-2.5 px-4 font-semibold" style={{ color: theme.ink }}>
                      Capacidade Estratégica
                    </th>
                    <th
                      className="py-2.5 px-4 font-semibold text-center whitespace-nowrap"
                      style={{ backgroundColor: theme.accent, color: theme.accentText }}
                    >
                      Via_texto
                    </th>
                    <th className="py-2.5 px-4 font-semibold text-center whitespace-nowrap" style={{ color: theme.ink }}>
                      Desktop Legado
                    </th>
                    <th className="py-2.5 px-4 font-semibold text-center whitespace-nowrap" style={{ color: theme.ink }}>
                      Docs Genéricos
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {DECK_COMPARISON_ROWS.map((row, idx) => (
                    <tr
                      key={row.criterion}
                      style={{
                        backgroundColor: theme.surface,
                        borderTop: idx > 0 ? `1px solid ${theme.hairline}` : undefined,
                      }}
                    >
                      <td className="py-2.5 px-4" style={{ color: theme.ink }}>
                        {row.criterion}
                      </td>
                      <td
                        className="py-2.5 px-4 text-center font-semibold tabular-nums whitespace-nowrap"
                        style={{ color: theme.accent }}
                      >
                        {row.viaTexto}
                      </td>
                      <td className="py-2.5 px-4 text-center whitespace-nowrap" style={{ color: theme.inkMuted }}>
                        {row.legacy}
                      </td>
                      <td className="py-2.5 px-4 text-center whitespace-nowrap" style={{ color: theme.inkMuted }}>
                        {row.generic}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-3 space-y-1.5">
              <p className="text-xs leading-relaxed" style={{ color: theme.inkMuted }}>
                Diferencial central: o Via_texto reúne em uma assinatura mensal em reais o que hoje
                exige licenças caras em dólar, ferramentas separadas de breakdown e consultorias fora
                do fluxo de escrita.
              </p>
              <p className="text-[10px] leading-snug opacity-80" style={{ color: theme.inkMuted }}>
                Marcas de terceiros eventualmente mencionadas pertencem aos respectivos titulares e
                são citadas apenas para fins de compatibilidade técnica e referência de mercado.
              </p>
            </div>
          </div>
          <SlideFooterBar slideNumber={8} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 09: MONTHLY PLANS & PRICING */}
      {slideNumber === 9 && (
        <>
          <div className="flex-1 px-8 lg:px-12 pt-7 pb-4 flex flex-col justify-between">
            <SlideHeaderBar
              sectionCode="08"
              kicker="Planos Mensais em Reais"
              title="Preços diretos, transparentes e sem fidelidade"
              theme={theme}
            />

            <div className="grid grid-cols-4 gap-3.5 flex-1">
              {DECK_PLANS.map((plan) => {
                const featured = plan.highlight;
                const cardBg = featured ? theme.darkSlideBg : theme.surface;
                const titleColor = featured ? theme.darkSlideInk : theme.ink;
                const priceColor = featured ? theme.darkSlideAccent : theme.accent;
                const mutedColor = featured ? theme.darkSlideMuted : theme.inkMuted;
                const dividerColor = featured ? '#2B2B36' : theme.hairline;

                return (
                  <div
                    key={plan.name}
                    className="p-4 rounded-md flex flex-col justify-between"
                    style={{
                      backgroundColor: cardBg,
                      border: `1px solid ${featured ? priceColor : theme.hairline}`,
                    }}
                  >
                    <div>
                      <p
                        className="text-[9px] font-semibold tracking-wider uppercase"
                        style={{ color: priceColor }}
                      >
                        {featured ? 'Mais escolhido' : 'Plano mensal'}
                      </p>
                      <h3 className="font-display text-xl font-semibold mt-1" style={{ color: titleColor }}>
                        {plan.name}
                      </h3>
                      <p
                        className="font-mono text-xl sm:text-2xl font-bold tabular-nums mt-2"
                        style={{ color: priceColor }}
                      >
                        {plan.price}
                      </p>
                      <p className="text-[10px] mt-0.5" style={{ color: mutedColor }}>
                        {plan.cadence}
                      </p>
                      <p className="text-[10px] mt-2 leading-snug" style={{ color: mutedColor }}>
                        {plan.target}
                      </p>
                    </div>

                    <ul
                      className="mt-3 pt-3 space-y-1.5 text-[10px] sm:text-[11px] leading-snug"
                      style={{ borderTop: `1px solid ${dividerColor}`, color: titleColor }}
                    >
                      {plan.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-1.5">
                          <Check className="w-3 h-3 shrink-0 mt-0.5" style={{ color: priceColor }} />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 flex items-center justify-between gap-4 text-[11px]">
              <span style={{ color: theme.inkMuted }}>
                Cobrança exclusivamente mensal, sem taxas ocultas ou contratos anuais obrigatórios.
              </span>
              <span className="font-semibold whitespace-nowrap" style={{ color: theme.accent }}>
                viatexto.app.br/planos
              </span>
            </div>
          </div>
          <SlideFooterBar slideNumber={9} theme={theme} preparedFor={preparedFor} />
        </>
      )}

      {/* SLIDE 10: CLOSING */}
      {slideNumber === 10 && (
        <div className="flex-1 flex flex-col justify-between h-full">
          <div className="flex-1 grid grid-cols-12 min-h-0">
            <div className="col-span-7 px-8 lg:px-12 py-8 flex flex-col justify-between">
              <div className="space-y-3.5">
                <img
                  src={getDeckBrandLogo(theme.id, true)}
                  alt="Via_texto — Plataforma de Roteiro"
                  className="h-10 sm:h-12 w-auto object-contain block"
                />
                <p
                  className="text-[10px] sm:text-xs font-semibold tracking-[0.14em] uppercase"
                  style={{ color: theme.darkSlideAccent }}
                >
                  09 · Próximos Passos
                </p>
                <h2
                  className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight leading-[1.08] [text-wrap:balance]"
                  style={{ color: theme.darkSlideInk }}
                >
                  Comece sua próxima sala de roteiro hoje.
                </h2>
                <p className="text-xs sm:text-sm leading-relaxed max-w-md" style={{ color: theme.darkSlideMuted }}>
                  Em poucos minutos sua equipe importa projetos existentes, conecta a biblioteca do
                  Google Drive e escreve em tempo real.
                </p>

                <ol className="space-y-2.5 pt-2 text-xs sm:text-sm" style={{ color: theme.darkSlideInk }}>
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-semibold" style={{ color: theme.darkSlideAccent }}>
                      01
                    </span>
                    <span>Acesse viatexto.app.br e entre com Google ou no Modo Local Offline.</span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-semibold" style={{ color: theme.darkSlideAccent }}>
                      02
                    </span>
                    <span>Importe seus roteiros em .fdx / .fountain ou abra o projeto exemplo.</span>
                  </li>
                  <li className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-semibold" style={{ color: theme.darkSlideAccent }}>
                      03
                    </span>
                    <span>Compartilhe o link com sua equipe e conecte sua pasta no Google Drive.</span>
                  </li>
                </ol>
              </div>

              <div
                className="pt-4 grid grid-cols-2 gap-4 text-xs"
                style={{ borderTop: '1px solid #262632' }}
              >
                <div>
                  <p
                    className="text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: theme.darkSlideAccent }}
                  >
                    Acesso Direto
                  </p>
                  <p className="font-semibold text-sm mt-1" style={{ color: theme.darkSlideInk }}>
                    https://viatexto.app.br
                  </p>
                </div>
                <div>
                  <p
                    className="text-[10px] font-semibold tracking-wider uppercase"
                    style={{ color: theme.darkSlideAccent }}
                  >
                    Contato Comercial
                  </p>
                  <p className="font-semibold text-sm mt-1" style={{ color: theme.darkSlideInk }}>
                    contato@viatexto.app.br
                  </p>
                </div>
              </div>
            </div>

            <div className="col-span-5 relative h-full">
              <SlideImage
                src={DECK_ASSETS.writersHero}
                alt="Mesa iluminada de roteirista com pasta de linho aberta contendo páginas de roteiro"
                fallbackLabel="Via_texto · Contato"
              />
            </div>
          </div>
          <SlideFooterBar slideNumber={10} theme={theme} preparedFor={preparedFor} dark />
        </div>
      )}
    </div>
  );
}

export function PresentationDeckView({
  user,
  standaloneLocal = false,
  darkMode,
  onToggleTheme,
  onNavigate,
  onRequestAuth,
}: PresentationDeckViewProps) {
  const [themeId, setThemeId] = useState<DeckThemeId>('obsidian');
  const [currentSlide, setCurrentSlide] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');
  const [preparedFor, setPreparedFor] = useState('');
  const [presenterName, setPresenterName] = useState(user?.name || 'Equipe Via_texto');
  const [editionLabel, setEditionLabel] = useState('Apresentação Institucional do Produto');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activeTheme = DECK_THEMES[themeId];
  const formattedDate = new Date().toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const goPrev = useCallback(() => {
    setCurrentSlide((prev) => (prev > 1 ? prev - 1 : 10));
  }, []);

  const goNext = useCallback(() => {
    setCurrentSlide((prev) => (prev < 10 ? prev + 1 : 1));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext]);

  const handleDownloadPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setExportNotice(null);
    try {
      await exportProductPresentationPdf({
        themeId,
        preparedFor,
        presenterName,
        editionLabel,
        contactEmail: 'contato@viatexto.app.br',
        website: 'viatexto.app.br',
      });
      setExportNotice(`PDF 16:9 gerado no tema ${activeTheme.name} (10 slides).`);
      window.setTimeout(() => setExportNotice(null), 5000);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleVisualPrint = () => {
    setViewMode('all');
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2EB] dark:bg-[#0B0B0D] text-[#141413] dark:text-[#F2EFE9] transition-colors">
      {/* Strict 3-zone Architectural Top Bar */}
      <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-8 px-6 lg:px-14 py-[18.5px] border-b border-[#DFD9CC] dark:border-[#24242B] bg-[#F5F2EB]/92 dark:bg-[#0B0B0D]/92 backdrop-blur-md">
        <button
          type="button"
          onClick={() => (user ? onNavigate('dashboard') : onRequestAuth?.())}
          aria-label="Via_texto — Início"
          className="inline-flex items-center shrink-0 cursor-pointer"
        >
          <BrandLogo className="h-12 sm:h-14 w-auto object-contain" />
        </button>

        <nav className="flex items-center gap-7 text-[12pt] font-medium">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Roteiros
              </button>
              {!standaloneLocal && (
                <button
                  type="button"
                  onClick={() => onNavigate('knowledge')}
                  className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Base de Conhecimento
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Planos
              </button>
              <button
                type="button"
                onClick={() => onNavigate('presentation')}
                className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Apresentação
              </button>
              {!standaloneLocal && user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Painel Admin
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onRequestAuth?.()}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Estúdio
              </button>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Planos
              </button>
              <button
                type="button"
                onClick={() => onNavigate('presentation')}
                className="text-[#9A6B2F] dark:text-[#D4A862] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Apresentação
              </button>
            </>
          )}
        </nav>

        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={exportingPdf}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#141413] hover:bg-[#2A2926] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:hover:bg-white dark:text-[#111110] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {exportingPdf ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          <span>{exportingPdf ? 'Gerando PDF...' : 'Baixar PDF (16:9)'}</span>
        </button>
      </header>

      {/* Presentation Studio Controls Bar */}
      <section className="no-print max-w-6xl w-full mx-auto px-6 lg:px-14 pt-9 pb-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DFD9CC] dark:border-[#24242B]">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#9A6B2F] dark:text-[#D4A862]">
              Deck Editorial Widescreen · 10 Slides em 16:9
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance]">
              Apresentação do Produto em PDF
            </h1>
            <p className="text-xs sm:text-sm text-[#54514A] dark:text-[#B0ABA1] max-w-2xl">
              Escolha o tema editorial, personalize o destinatário e exporte a apresentação
              widescreen pronta para enviar a produtoras, clientes e parceiros.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 rounded-md border border-[#DFD9CC] dark:border-[#26262D] bg-white dark:bg-[#131316]">
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'single'
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110]'
                    : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Slide único</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'all'
                    ? 'bg-[#141413] text-[#F5F2EB] dark:bg-[#F2EFE9] dark:text-[#111110]'
                    : 'text-[#54514A] dark:text-[#B0ABA1] hover:text-[#141413] dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Todos os 10 slides</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleVisualPrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir / PDF Visual</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors whitespace-nowrap cursor-pointer"
              title="Alternar tema da interface"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Claro' : 'Escuro'}</span>
            </button>
          </div>
        </div>

        {/* Theme selector + Personalization row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-5 space-y-2">
            <label className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]">
              Estilo editorial da apresentação
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(DECK_THEMES) as DeckThemeId[]).map((id) => {
                const t = DECK_THEMES[id];
                const selected = themeId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setThemeId(id)}
                    className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-white dark:bg-[#18181F]'
                        : 'border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#121216] hover:border-[#9A6B2F]/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <span
                        className="w-3.5 h-3.5 rounded-xs border border-black/15 shrink-0"
                        style={{ backgroundColor: t.bg }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-xs shrink-0"
                        style={{ backgroundColor: t.accent }}
                      />
                    </div>
                    <p className="text-xs font-semibold truncate">{t.name}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="deck-prepared-for"
                className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]"
              >
                Preparado para (opcional)
              </label>
              <input
                id="deck-prepared-for"
                type="text"
                value={preparedFor}
                onChange={(e) => setPreparedFor(e.target.value)}
                placeholder="Ex.: Produtora O2 / Equipe"
                className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="deck-presenter"
                className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]"
              >
                Apresentado por
              </label>
              <input
                id="deck-presenter"
                type="text"
                value={presenterName}
                onChange={(e) => setPresenterName(e.target.value)}
                placeholder="Equipe Via_texto"
                className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="deck-edition"
                className="block text-xs font-medium text-[#54514A] dark:text-[#B0ABA1]"
              >
                Subtítulo da capa
              </label>
              <input
                id="deck-edition"
                type="text"
                value={editionLabel}
                onChange={(e) => setEditionLabel(e.target.value)}
                placeholder="Apresentação do Produto"
                className="w-full px-3 py-2 text-xs rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] focus:outline-none focus:border-[#9A6B2F] dark:focus:border-[#D4A862]"
              />
            </div>
          </div>
        </div>

        {exportNotice && (
          <div className="px-4 py-2.5 rounded-md border border-emerald-700/30 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300">
            {exportNotice}
          </div>
        )}
      </section>

      {/* Main Slide Stage */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-14 pb-16 print:max-w-none print:p-0">
        {viewMode === 'single' ? (
          <div className="no-print space-y-5">
            {/* Active 16:9 Slide Frame */}
            <div className="rounded-lg overflow-hidden border border-[#CDC6B6] dark:border-[#2A2A34] shadow-lg">
              <SlideCanvas
                slideNumber={currentSlide}
                theme={activeTheme}
                preparedFor={preparedFor}
                presenterName={presenterName}
                editionLabel={editionLabel}
                formattedDate={formattedDate}
              />
            </div>

            {/* Navigation Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-[#78746A] dark:text-[#847F75]">
                Slide{' '}
                <span className="font-mono font-semibold text-[#141413] dark:text-[#F2EFE9] tabular-nums">
                  {String(currentSlide).padStart(2, '0')} / 10
                </span>{' '}
                · {SLIDES_META[currentSlide - 1]?.shortTitle} · Use as setas ← → do teclado
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goPrev}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-[#CDC6B6] dark:border-[#2E2E37] bg-white dark:bg-[#131316] hover:border-[#9A6B2F] dark:hover:border-[#D4A862] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Próximo</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 10-Slide Filmstrip Index */}
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 pt-2">
              {SLIDES_META.map((slide) => {
                const active = currentSlide === slide.id;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setCurrentSlide(slide.id)}
                    className={`px-2.5 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#9A6B2F] dark:border-[#D4A862] bg-white dark:bg-[#18181F]'
                        : 'border-[#DFD9CC] dark:border-[#26262D] bg-[#FAF8F4] dark:bg-[#121216] hover:border-[#9A6B2F]/60'
                    }`}
                  >
                    <span
                      className={`block font-mono text-[10px] font-semibold tabular-nums ${
                        active
                          ? 'text-[#9A6B2F] dark:text-[#D4A862]'
                          : 'text-[#78746A] dark:text-[#847F75]'
                      }`}
                    >
                      {slide.code}
                    </span>
                    <span className="block text-[11px] font-medium truncate mt-0.5">
                      {slide.shortTitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* All 10 slides stacked — also powers crisp @media print output */
          <div className="space-y-8 print:space-y-0">
            {SLIDES_META.map((slide) => (
              <div
                key={slide.id}
                className="rounded-lg overflow-hidden border border-[#CDC6B6] dark:border-[#2A2A34] shadow-md print:rounded-none print:border-0 print:shadow-none"
              >
                <SlideCanvas
                  slideNumber={slide.id}
                  theme={activeTheme}
                  preparedFor={preparedFor}
                  presenterName={presenterName}
                  editionLabel={editionLabel}
                  formattedDate={formattedDate}
                />
              </div>
            ))}
          </div>
        )}

        {/* Hidden print-only complete deck when printing from single slide mode */}
        {viewMode === 'single' && (
          <div className="hidden print:block">
            {SLIDES_META.map((slide) => (
              <SlideCanvas
                key={slide.id}
                slideNumber={slide.id}
                theme={activeTheme}
                preparedFor={preparedFor}
                presenterName={presenterName}
                editionLabel={editionLabel}
                formattedDate={formattedDate}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
