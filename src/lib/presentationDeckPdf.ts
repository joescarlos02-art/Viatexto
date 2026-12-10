import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import COVER_CINEMA_IMG from '../assets/images/deck_cover_cinema_studio_1796587883309.jpg';
import COLLAB_ROOM_IMG from '../assets/images/deck_collaboration_room_1796587883923.jpg';
import PRODUCTION_SET_IMG from '../assets/images/deck_production_set_1796587884768.jpg';
import STORY_CARDS_IMG from '../assets/images/home_story_cards_desk_1795894964128.jpg';
import WRITERS_HERO_IMG from '../assets/images/home_writers_room_hero_1795894961658.jpg';
import BRAND_LOGO_LIGHT_BRONZE from '../assets/images/viatexto_brand_light_bronze.png';
import BRAND_LOGO_DARK_GOLD from '../assets/images/viatexto_brand_dark_gold.png';
import BRAND_LOGO_SWISS_LIGHT from '../assets/images/viatexto_brand_swiss_light.png';
import BRAND_LOGO_SWISS_DARK from '../assets/images/viatexto_brand_swiss_dark.png';

// Ensure pdfmake virtual filesystem is initialized (works 100% offline)
const vfs = (pdfFonts as any)?.pdfMake?.vfs || (pdfFonts as any)?.vfs || pdfFonts;
if (vfs) {
  (pdfMake as any).vfs = vfs;
}

export type DeckThemeId = 'obsidian' | 'alabaster' | 'swiss';

export interface DeckThemeSpec {
  id: DeckThemeId;
  name: string;
  subtitle: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentText: string;
  hairline: string;
  darkSlideBg: string;
  darkSlideInk: string;
  darkSlideMuted: string;
  darkSlideAccent: string;
}

export const DECK_THEMES: Record<DeckThemeId, DeckThemeSpec> = {
  obsidian: {
    id: 'obsidian',
    name: 'Cinema Obsidiana',
    subtitle: 'Editorial escuro de alto contraste com detalhes em bronze',
    bg: '#0E0E12',
    surface: '#16161D',
    surfaceAlt: '#1D1D26',
    ink: '#F4F1EA',
    inkMuted: '#AEAAA0',
    accent: '#D4A862',
    accentText: '#111114',
    hairline: '#2A2A34',
    darkSlideBg: '#09090C',
    darkSlideInk: '#F4F1EA',
    darkSlideMuted: '#AEAAA0',
    darkSlideAccent: '#D4A862',
  },
  alabaster: {
    id: 'alabaster',
    name: 'Ateliê Alabastro',
    subtitle: 'Papel editorial claro inspirado em roteiros encadernados',
    bg: '#F5F2EB',
    surface: '#FFFFFF',
    surfaceAlt: '#ECE7DC',
    ink: '#141413',
    inkMuted: '#58544C',
    accent: '#9A6B2F',
    accentText: '#FFFFFF',
    hairline: '#DDD6C7',
    darkSlideBg: '#121216',
    darkSlideInk: '#F5F2EB',
    darkSlideMuted: '#B8B3A8',
    darkSlideAccent: '#D4A862',
  },
  swiss: {
    id: 'swiss',
    name: 'Estúdio Suíço',
    subtitle: 'Grid arquitetônico limpo com contraste em cobalto',
    bg: '#FAF9F6',
    surface: '#FFFFFF',
    surfaceAlt: '#EFECE6',
    ink: '#111318',
    inkMuted: '#525866',
    accent: '#1E40AF',
    accentText: '#FFFFFF',
    hairline: '#DCD9D0',
    darkSlideBg: '#0F172A',
    darkSlideInk: '#F8FAFC',
    darkSlideMuted: '#94A3B8',
    darkSlideAccent: '#60A5FA',
  },
};

export interface DeckExportOptions {
  themeId: DeckThemeId;
  preparedFor?: string;
  presenterName?: string;
  contactEmail?: string;
  website?: string;
  editionLabel?: string;
}

export const DECK_ASSETS = {
  coverCinema: COVER_CINEMA_IMG,
  collabRoom: COLLAB_ROOM_IMG,
  productionSet: PRODUCTION_SET_IMG,
  storyCards: STORY_CARDS_IMG,
  writersHero: WRITERS_HERO_IMG,
};

export function getDeckBrandLogo(themeId: DeckThemeId, isDarkSurface: boolean): string {
  if (themeId === 'swiss') {
    return isDarkSurface ? BRAND_LOGO_SWISS_DARK : BRAND_LOGO_SWISS_LIGHT;
  }
  if (themeId === 'obsidian') {
    return BRAND_LOGO_DARK_GOLD;
  }
  return isDarkSurface ? BRAND_LOGO_DARK_GOLD : BRAND_LOGO_LIGHT_BRONZE;
}

export const DECK_PLANS = [
  {
    name: 'Livre',
    price: 'R$ 0,00',
    cadence: 'Grátis por 30 dias',
    target: 'Teste gratuito sem cartão de crédito',
    highlight: false,
    bullets: [
      'Uso gratuito limitado a 30 dias corridos',
      'Até 3 roteiros ativos na nuvem',
      'Editor US Letter (Courier Prime 12pt)',
      'Exportação em PDF e Fountain garantida',
    ],
  },
  {
    name: 'Roteirista',
    price: 'R$ 25,00',
    cadence: 'por mês · sem fidelidade',
    target: 'Autores independentes e freelancers',
    highlight: false,
    bullets: [
      'Roteiros ilimitados na nuvem e offline',
      'Cartões de escaleta e linha do tempo',
      'Mentor IA textual ancorado na cena',
      'Google Drive pessoal sincronizado',
    ],
  },
  {
    name: 'Pro',
    price: 'R$ 45,00',
    cadence: 'por mês · mais escolhido',
    target: 'Showrunners e roteiristas profissionais',
    highlight: true,
    bullets: [
      'Mentor Dramatúrgico por Voz ao Vivo',
      'Base de Conhecimento RAG no Drive',
      'Breakdown automático de elenco e locações',
      'Histórico completo de snapshots e revisões',
    ],
  },
  {
    name: 'Estúdio',
    price: 'R$ 85,00',
    cadence: 'por mês · até 5 assentos',
    target: 'Salas de roteiro e produtoras audiovisuais',
    highlight: false,
    bullets: [
      '5 assentos inclusos com colaboração CRDT',
      'Pastas compartilhadas da produtora no Drive',
      'Governança administrativa e 2FA (TOTP)',
      'Suporte prioritário para equipe criativa',
    ],
  },
];

export const DECK_COMPARISON_ROWS = [
  {
    criterion: 'Formatação padrão indústria (.fdx, .fountain, PDF, DOCX)',
    viaTexto: 'Nativo',
    legacy: 'Nativo',
    generic: 'Manual',
  },
  {
    criterion: 'Colaboração simultânea em tempo real (Yjs CRDT)',
    viaTexto: 'Tempo real',
    legacy: 'Limitado',
    generic: 'Sem paginação',
  },
  {
    criterion: 'Arquitetura Offline-First + Pasta Local (.zip)',
    viaTexto: '100% incluso',
    legacy: 'Apenas desktop',
    generic: 'Dependente de rede',
  },
  {
    criterion: 'Mentor Dramatúrgico por Voz ao Vivo + RAG Google Drive',
    viaTexto: 'Integrado',
    legacy: 'Inexistente',
    generic: 'Genérico',
  },
  {
    criterion: 'Escaleta visual, Linha do Tempo e Breakdown automático',
    viaTexto: 'Em tempo real',
    legacy: 'Módulo pago à parte',
    generic: 'Inexistente',
  },
  {
    criterion: 'Assinatura mensal acessível em reais (sem fidelidade)',
    viaTexto: 'R$ 25 a R$ 85/mês',
    legacy: 'Licença em dólar',
    generic: 'Planos genéricos',
  },
];

/**
 * Loads an image URL and renders a crisp center-cropped ("object-cover") JPEG Data URL
 * tailored to the exact target aspect ratio for pdfmake slide embeds.
 */
async function loadCroppedDataUrl(
  src: string,
  targetWidthPx: number,
  targetHeightPx: number
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidthPx;
        canvas.height = targetHeightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }

        const srcRatio = img.naturalWidth / img.naturalHeight;
        const dstRatio = targetWidthPx / targetHeightPx;

        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;

        if (srcRatio > dstRatio) {
          sw = img.naturalHeight * dstRatio;
          sx = (img.naturalWidth - sw) / 2;
        } else {
          sh = img.naturalWidth / dstRatio;
          sy = (img.naturalHeight - sh) / 2;
        }

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidthPx, targetHeightPx);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadTransparentPngDataUrl(src: string): Promise<string | null> {
  if (src.startsWith('data:image/png')) return src;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function sanitizeFilename(input: string): string {
  return (
    (input || 'viatexto')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'viatexto'
  );
}

/**
 * Generates and downloads a 10-slide 16:9 widescreen editorial presentation PDF
 * (960x540 pt) with full-bleed canvases, cropped photography, comparison matrix,
 * and current monthly BRL pricing.
 */
export async function exportProductPresentationPdf(options: DeckExportOptions): Promise<void> {
  const theme = DECK_THEMES[options.themeId] || DECK_THEMES.obsidian;
  const preparedFor = options.preparedFor?.trim();
  const presenterName = options.presenterName?.trim() || 'Equipe Via_texto';
  const contactEmail = options.contactEmail?.trim() || 'contato@viatexto.app.br';
  const website = options.website?.trim() || 'viatexto.app.br';
  const editionLabel = options.editionLabel?.trim() || 'APRESENTAÇÃO INSTITUCIONAL DO PRODUTO';
  const formattedDate = new Date().toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  // Pre-crop photographs to exact pdfmake slot aspect ratios for crisp full-bleed slides
  const [
    coverImg,
    collabImg,
    storyCardsImg,
    productionImg,
    closingImg,
    brandLogoNormal,
    brandLogoDark,
  ] = await Promise.all([
    loadCroppedDataUrl(DECK_ASSETS.coverCinema, 840, 1080),
    loadCroppedDataUrl(DECK_ASSETS.collabRoom, 780, 620),
    loadCroppedDataUrl(DECK_ASSETS.storyCards, 760, 560),
    loadCroppedDataUrl(DECK_ASSETS.productionSet, 760, 560),
    loadCroppedDataUrl(DECK_ASSETS.writersHero, 840, 1080),
    loadTransparentPngDataUrl(getDeckBrandLogo(theme.id, theme.id === 'obsidian')),
    loadTransparentPngDataUrl(getDeckBrandLogo(theme.id, true)),
  ]);

  const SLIDE_W = 960;
  const SLIDE_H = 540;
  const TOTAL_SLIDES = 10;

  const slideFooter = (slideNum: number, dark = false) => {
    const logoImg = dark ? brandLogoDark : brandLogoNormal;
    return {
      columns: [
        logoImg
          ? {
              width: '34%',
              columns: [
                { image: logoImg, width: 42, margin: [0, -2, 0, 0] },
                {
                  text: `·  ${website.toUpperCase()}`,
                  fontSize: 7.5,
                  bold: true,
                  color: dark ? theme.darkSlideMuted : theme.inkMuted,
                  margin: [6, 3, 0, 0],
                },
              ],
            }
          : {
              text: `VIA_TEXTO  ·  ${website.toUpperCase()}`,
              fontSize: 8,
              bold: true,
              color: dark ? theme.darkSlideMuted : theme.inkMuted,
            },
        {
          text: preparedFor ? `Preparado para ${preparedFor}` : 'Estúdio Colaborativo de Roteiros',
          fontSize: 8,
          alignment: 'center',
          color: dark ? theme.darkSlideMuted : theme.inkMuted,
          margin: [0, 3, 0, 0],
        },
        {
          text: `${String(slideNum).padStart(2, '0')} / ${String(TOTAL_SLIDES).padStart(2, '0')}`,
          fontSize: 8.5,
          bold: true,
          alignment: 'right',
          color: dark ? theme.darkSlideAccent : theme.accent,
          margin: [0, 3, 0, 0],
        },
      ],
      margin: [48, 0, 48, 0],
      absolutePosition: { x: 0, y: SLIDE_H - 32 },
    };
  };

  const slideHeader = (num: string, kicker: string, title: string, dark = false) => {
    const logoImg = dark ? brandLogoDark : brandLogoNormal;
    return {
      stack: [
        {
          columns: [
            {
              text: `${num}  ·  ${kicker.toUpperCase()}`,
              fontSize: 8.5,
              bold: true,
              color: dark ? theme.darkSlideAccent : theme.accent,
              margin: [0, 5, 0, 0],
            },
            logoImg
              ? {
                  image: logoImg,
                  width: 58,
                  alignment: 'right',
                }
              : {
                  text: 'VIA_TEXTO',
                  fontSize: 9,
                  bold: true,
                  alignment: 'right',
                  color: dark ? theme.darkSlideMuted : theme.inkMuted,
                },
          ],
          margin: [0, 0, 0, 8],
        },
      {
        text: title,
        fontSize: 24,
        bold: true,
        color: dark ? theme.darkSlideInk : theme.ink,
        lineHeight: 1.15,
        margin: [0, 0, 0, 10],
      },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: 864,
            y2: 0,
            lineWidth: 0.75,
            lineColor: dark ? '#2A2A34' : theme.hairline,
          },
        ],
        margin: [0, 0, 0, 16],
      },
      ],
    };
  };

  const fullCanvasBg = (color: string) => ({
    canvas: [
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: SLIDE_W,
        h: SLIDE_H,
        color,
      },
    ],
    absolutePosition: { x: 0, y: 0 },
  });

  const content: any[] = [
    // =========================================================================
    // SLIDE 01: COVER (HERO ASYMMETRIC SPLIT)
    // =========================================================================
    fullCanvasBg(theme.darkSlideBg),
    ...(coverImg
      ? [
          {
            image: coverImg,
            width: 420,
            height: SLIDE_H,
            absolutePosition: { x: SLIDE_W - 420, y: 0 },
          },
        ]
      : []),
    {
      canvas: [
        {
          type: 'rect',
          x: 48,
          y: 52,
          w: 44,
          h: 3,
          color: theme.darkSlideAccent,
        },
      ],
      absolutePosition: { x: 0, y: 0 },
    },
    {
      stack: [
        {
          text: editionLabel.toUpperCase(),
          fontSize: 9,
          bold: true,
          color: theme.darkSlideAccent,
          margin: [0, 0, 0, 20],
        },
        brandLogoDark
          ? {
              image: brandLogoDark,
              width: 220,
              margin: [0, 0, 0, 18],
            }
          : {
              text: 'Via_texto',
              fontSize: 48,
              bold: true,
              color: theme.darkSlideInk,
              margin: [0, 0, 0, 14],
            },
        {
          text: 'O estúdio colaborativo de roteiros feito para salas de criação, showrunners e produtoras.',
          fontSize: 16,
          color: theme.darkSlideInk,
          lineHeight: 1.38,
          margin: [0, 0, 0, 20],
        },
        {
          text: 'Formatação cinematográfica automática em padrão US Letter, colaboração em tempo real offline-first, mentoria dramatúrgica por voz e base conectada ao Google Drive.',
          fontSize: 10.5,
          color: theme.darkSlideMuted,
          lineHeight: 1.55,
          margin: [0, 0, 0, 48],
        },
        {
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: 430,
              y2: 0,
              lineWidth: 0.75,
              lineColor: '#2B2B36',
            },
          ],
          margin: [0, 0, 0, 16],
        },
        {
          columns: [
            {
              width: '55%',
              stack: [
                {
                  text: preparedFor ? 'PREPARADO PARA' : 'APRESENTADO POR',
                  fontSize: 7.5,
                  bold: true,
                  color: theme.darkSlideAccent,
                },
                {
                  text: preparedFor || presenterName,
                  fontSize: 10.5,
                  bold: true,
                  color: theme.darkSlideInk,
                  margin: [0, 3, 0, 0],
                },
              ],
            },
            {
              width: '45%',
              stack: [
                {
                  text: 'EDIÇÃO & DOMÍNIO',
                  fontSize: 7.5,
                  bold: true,
                  color: theme.darkSlideAccent,
                },
                {
                  text: `${formattedDate} · ${website}`,
                  fontSize: 10,
                  color: theme.darkSlideMuted,
                  margin: [0, 3, 0, 0],
                },
              ],
            },
          ],
        },
      ],
      margin: [48, 72, 468, 0],
    },
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 02: THE PROBLEM / INDUSTRY FRICTION
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '01',
          'O Cenário das Salas de Roteiro',
          'Por que o fluxo atual trava a escrita audiovisual'
        ),
        {
          columns: [
            {
              width: '38%',
              stack: [
                {
                  text: 'Toda obra nasce no roteiro — mas o processo criativo ainda é fragmentado em cinco ferramentas desconectadas.',
                  fontSize: 14,
                  bold: true,
                  color: theme.ink,
                  lineHeight: 1.4,
                  margin: [0, 6, 0, 14],
                },
                {
                  text: 'Entre softwares desktop legados da década de 1990 e editores genéricos na nuvem, equipes perdem horas reconciliando versões, reformatando páginas e procurando bíblias de série fora do texto.',
                  fontSize: 10,
                  color: theme.inkMuted,
                  lineHeight: 1.55,
                  margin: [0, 0, 0, 20],
                },
                {
                  table: {
                    widths: ['*'],
                    body: [
                      [
                        {
                          fillColor: theme.surfaceAlt,
                          margin: [14, 14, 14, 14],
                          stack: [
                            {
                              text: '5 ferramentas dispersas',
                              fontSize: 18,
                              bold: true,
                              color: theme.accent,
                            },
                            {
                              text: 'Editor local, envio de arquivos por e-mail, planilhas de breakdown, pastas soltas de pesquisa e revisões fora de contexto.',
                              fontSize: 9,
                              color: theme.inkMuted,
                              lineHeight: 1.45,
                              margin: [0, 4, 0, 0],
                            },
                          ],
                        },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.6,
                    vLineWidth: () => 0.6,
                    hLineColor: () => theme.hairline,
                    vLineColor: () => theme.hairline,
                  },
                },
              ],
            },
            { width: '4%', text: '' },
            {
              width: '58%',
              table: {
                widths: ['*', '*'],
                body: [
                  [
                    {
                      fillColor: theme.surface,
                      margin: [14, 14, 14, 16],
                      stack: [
                        { text: '01', fontSize: 11, bold: true, color: theme.accent, margin: [0, 0, 0, 6] },
                        {
                          text: 'Conflito de versões em sala',
                          fontSize: 12,
                          bold: true,
                          color: theme.ink,
                          margin: [0, 0, 0, 5],
                        },
                        {
                          text: 'Arquivos "Roteiro_Final_v7_REV2.fdx" circulando por e-mail geram retrabalho e perda de diálogos aprovados.',
                          fontSize: 9.2,
                          color: theme.inkMuted,
                          lineHeight: 1.45,
                        },
                      ],
                    },
                    {
                      fillColor: theme.surface,
                      margin: [14, 14, 14, 16],
                      stack: [
                        { text: '02', fontSize: 11, bold: true, color: theme.accent, margin: [0, 0, 0, 6] },
                        {
                          text: 'Paginação cinematográfica frágil',
                          fontSize: 12,
                          bold: true,
                          color: theme.ink,
                          margin: [0, 0, 0, 5],
                        },
                        {
                          text: 'Docs genéricos destroem a métrica 1 página = 1 minuto, margens US Letter e exportação fiel no padrão .FDX.',
                          fontSize: 9.2,
                          color: theme.inkMuted,
                          lineHeight: 1.45,
                        },
                      ],
                    },
                  ],
                  [
                    {
                      fillColor: theme.surface,
                      margin: [14, 14, 14, 16],
                      stack: [
                        { text: '03', fontSize: 11, bold: true, color: theme.accent, margin: [0, 0, 0, 6] },
                        {
                          text: 'Pesquisa separada da escrita',
                          fontSize: 12,
                          bold: true,
                          color: theme.ink,
                          margin: [0, 0, 0, 5],
                        },
                        {
                          text: 'Bíblias de série, contratos de personagens e PDFs históricos ficam isolados em pastas sem consulta inteligente.',
                          fontSize: 9.2,
                          color: theme.inkMuted,
                          lineHeight: 1.45,
                        },
                      ],
                    },
                    {
                      fillColor: theme.surface,
                      margin: [14, 14, 14, 16],
                      stack: [
                        { text: '04', fontSize: 11, bold: true, color: theme.accent, margin: [0, 0, 0, 6] },
                        {
                          text: 'Custo em dólar e dependência online',
                          fontSize: 12,
                          bold: true,
                          color: theme.ink,
                          margin: [0, 0, 0, 5],
                        },
                        {
                          text: 'Softwares internacionais cobram caro em USD e falham quando o autor escreve em sets, voos ou locações sem rede.',
                          fontSize: 9.2,
                          color: theme.inkMuted,
                          lineHeight: 1.45,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => theme.hairline,
                vLineColor: () => theme.hairline,
              },
            },
          ],
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(2),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 03: THE SOLUTION — 4 PILLARS + EDITORIAL PHOTO
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '02',
          'A Arquitetura Via_texto',
          'Um único ateliê digital da premissa ao roteiro de produção'
        ),
        {
          columns: [
            {
              width: '52%',
              stack: [
                {
                  text: 'Projetado como instrumento de precisão para roteiristas — sem substituir a voz autoral, amplificando rigor técnico e velocidade criativa.',
                  fontSize: 10.5,
                  color: theme.inkMuted,
                  lineHeight: 1.5,
                  margin: [0, 0, 0, 14],
                },
                ...[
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
                ].map((item) => ({
                  columns: [
                    {
                      width: 28,
                      text: item.n,
                      fontSize: 11,
                      bold: true,
                      color: theme.accent,
                      margin: [0, 2, 0, 0],
                    },
                    {
                      width: '*',
                      stack: [
                        {
                          text: item.t,
                          fontSize: 11.5,
                          bold: true,
                          color: theme.ink,
                          margin: [0, 0, 0, 2],
                        },
                        {
                          text: item.d,
                          fontSize: 9.2,
                          color: theme.inkMuted,
                          lineHeight: 1.4,
                        },
                      ],
                    },
                  ],
                  margin: [0, 0, 0, 12],
                })),
              ],
            },
            { width: '4%', text: '' },
            {
              width: '44%',
              stack: [
                ...(collabImg
                  ? [
                      {
                        image: collabImg,
                        width: 378,
                        height: 300,
                        margin: [0, 4, 0, 10],
                      },
                    ]
                  : []),
                {
                  table: {
                    widths: ['*'],
                    body: [
                      [
                        {
                          fillColor: theme.surface,
                          margin: [12, 10, 12, 10],
                          stack: [
                            {
                              text: 'ESTÚDIO COMPLETO EM NAVEGADOR OU PASTA LOCAL',
                              fontSize: 7.5,
                              bold: true,
                              color: theme.accent,
                            },
                            {
                              text: 'Projeto exemplo pronto ao entrar + importação instantânea de acervos .fdx e .fountain.',
                              fontSize: 9,
                              color: theme.inkMuted,
                              margin: [0, 3, 0, 0],
                            },
                          ],
                        },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.6,
                    vLineWidth: () => 0.6,
                    hLineColor: () => theme.hairline,
                    vLineColor: () => theme.hairline,
                  },
                },
              ],
            },
          ],
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(3),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 04: MODULAR STUDIO & STORY INTELLIGENCE
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '03',
          'Experiência do Editor & Estrutura Narrativa',
          'Painéis modulares inspirados em suítes criativas profissionais'
        ),
        {
          columns: [
            {
              width: '45%',
              stack: [
                ...(storyCardsImg
                  ? [
                      {
                        image: storyCardsImg,
                        width: 386,
                        height: 284,
                        margin: [0, 4, 0, 12],
                      },
                    ]
                  : []),
                {
                  text: 'Organização tátil de sala de roteiro traduzida para o digital: alterne entre página cinematográfica, cartões de escaleta e breakdown com um clique.',
                  fontSize: 9.5,
                  color: theme.inkMuted,
                  lineHeight: 1.5,
                },
              ],
            },
            { width: '4%', text: '' },
            {
              width: '51%',
              stack: [
                {
                  table: {
                    widths: ['*'],
                    body: [
                      [
                        {
                          fillColor: theme.surface,
                          margin: [14, 11, 14, 11],
                          stack: [
                            { text: 'Sumário Dinâmico & Navegação por Cena', fontSize: 11, bold: true, color: theme.ink },
                            {
                              text: 'Salte instantaneamente entre cenas, atos e locações com contagem de páginas e estimativa de tempo de tela (1 pág. = 1 min).',
                              fontSize: 9.2,
                              color: theme.inkMuted,
                              margin: [0, 3, 0, 0],
                              lineHeight: 1.4,
                            },
                          ],
                        },
                      ],
                      [
                        {
                          fillColor: theme.surface,
                          margin: [14, 11, 14, 11],
                          stack: [
                            { text: 'Cartões de Escaleta & Linha do Tempo Proporcional', fontSize: 11, bold: true, color: theme.ink },
                            {
                              text: 'Visualize o ritmo da narrativa em blocos proporcionais, identifique quedas de tensão e reorganize sequências com clareza visual.',
                              fontSize: 9.2,
                              color: theme.inkMuted,
                              margin: [0, 3, 0, 0],
                              lineHeight: 1.4,
                            },
                          ],
                        },
                      ],
                      [
                        {
                          fillColor: theme.surface,
                          margin: [14, 11, 14, 11],
                          stack: [
                            { text: 'Breakdown Automático de Elenco e Locações', fontSize: 11, bold: true, color: theme.ink },
                            {
                              text: 'Extração contínua de personagens, falas, locações INT./EXT. e turnos DIA/NOITE para acelerar a transição para a pré-produção.',
                              fontSize: 9.2,
                              color: theme.inkMuted,
                              margin: [0, 3, 0, 0],
                              lineHeight: 1.4,
                            },
                          ],
                        },
                      ],
                      [
                        {
                          fillColor: theme.surface,
                          margin: [14, 11, 14, 11],
                          stack: [
                            { text: 'Divisão de Tela & Temas Claro/Escuro', fontSize: 11, bold: true, color: theme.ink },
                            {
                              text: 'Painéis redimensionáveis com presets de estúdio (Foco, Sala, Revisão) e alternância entre Ateliê Alabastro e Sala Obsidiana.',
                              fontSize: 9.2,
                              color: theme.inkMuted,
                              margin: [0, 3, 0, 0],
                              lineHeight: 1.4,
                            },
                          ],
                        },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.7,
                    vLineWidth: () => 0.7,
                    hLineColor: () => theme.hairline,
                    vLineColor: () => theme.hairline,
                  },
                },
              ],
            },
          ],
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(4),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 05: REAL-TIME COLLABORATION & OFFLINE-FIRST (DARK FEATURE SLIDE)
    // =========================================================================
    fullCanvasBg(theme.darkSlideBg),
    {
      stack: [
        slideHeader(
          '04',
          'Colaboração & Engenharia Resiliente',
          'Escreva junto em tempo real — ou 100% offline em qualquer locação',
          true
        ),
        {
          columns: [
            {
              width: '32%',
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      fillColor: '#16161E',
                      margin: [16, 18, 16, 18],
                      stack: [
                        { text: 'Yjs CRDT', fontSize: 22, bold: true, color: theme.darkSlideAccent },
                        {
                          text: 'Edição simultânea sem conflitos',
                          fontSize: 11,
                          bold: true,
                          color: theme.darkSlideInk,
                          margin: [0, 6, 0, 8],
                        },
                        {
                          text: 'Cursores nomeados em tempo real via WebSocket. Vários roteiristas ajustam a mesma cena simultaneamente sem sobrescrever o trabalho do colega.',
                          fontSize: 9.3,
                          color: theme.darkSlideMuted,
                          lineHeight: 1.5,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => '#292935',
                vLineColor: () => '#292935',
              },
            },
            { width: '2%', text: '' },
            {
              width: '32%',
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      fillColor: '#16161E',
                      margin: [16, 18, 16, 18],
                      stack: [
                        { text: 'Offline-First', fontSize: 22, bold: true, color: theme.darkSlideAccent },
                        {
                          text: 'IndexedDB + Pasta Local (.zip)',
                          fontSize: 11,
                          bold: true,
                          color: theme.darkSlideInk,
                          margin: [0, 6, 0, 8],
                        },
                        {
                          text: 'Continue escrevendo em voos, viagens ou sets sem sinal. Tudo é salvo localmente e sincronizado automaticamente assim que a internet voltar.',
                          fontSize: 9.3,
                          color: theme.darkSlideMuted,
                          lineHeight: 1.5,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => '#292935',
                vLineColor: () => '#292935',
              },
            },
            { width: '2%', text: '' },
            {
              width: '32%',
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      fillColor: '#16161E',
                      margin: [16, 18, 16, 18],
                      stack: [
                        { text: 'Snapshots', fontSize: 22, bold: true, color: theme.darkSlideAccent },
                        {
                          text: 'Versionamento e notas por cena',
                          fontSize: 11,
                          bold: true,
                          color: theme.darkSlideInk,
                          margin: [0, 6, 0, 8],
                        },
                        {
                          text: 'Congele tratamentos inteiros antes de rodadas de revisão, compare etapas e compartilhe links com permissão granular de leitura ou edição.',
                          fontSize: 9.3,
                          color: theme.darkSlideMuted,
                          lineHeight: 1.5,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => '#292935',
                vLineColor: () => '#292935',
              },
            },
          ],
          margin: [0, 8, 0, 22],
        },
        {
          table: {
            widths: ['*', '*', '*', '*'],
            body: [
              [
                {
                  fillColor: '#131319',
                  margin: [14, 14, 14, 14],
                  stack: [
                    { text: '0 ms', fontSize: 17, bold: true, color: theme.darkSlideInk },
                    { text: 'Latência local de digitação no editor', fontSize: 8.5, color: theme.darkSlideMuted, margin: [0, 3, 0, 0] },
                  ],
                },
                {
                  fillColor: '#131319',
                  margin: [14, 14, 14, 14],
                  stack: [
                    { text: '100% Local', fontSize: 17, bold: true, color: theme.darkSlideInk },
                    { text: 'Executável em Windows, Mac e Linux', fontSize: 8.5, color: theme.darkSlideMuted, margin: [0, 3, 0, 0] },
                  ],
                },
                {
                  fillColor: '#131319',
                  margin: [14, 14, 14, 14],
                  stack: [
                    { text: 'Backup .json', fontSize: 17, bold: true, color: theme.darkSlideInk },
                    { text: 'Portabilidade total do acervo do autor', fontSize: 8.5, color: theme.darkSlideMuted, margin: [0, 3, 0, 0] },
                  ],
                },
                {
                  fillColor: '#131319',
                  margin: [14, 14, 14, 14],
                  stack: [
                    { text: 'Links Seguros', fontSize: 17, bold: true, color: theme.darkSlideInk },
                    { text: 'Permissão de edição ou apenas leitura', fontSize: 8.5, color: theme.darkSlideMuted, margin: [0, 3, 0, 0] },
                  ],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.6,
            vLineWidth: () => 0.6,
            hLineColor: () => '#292935',
            vLineColor: () => '#292935',
          },
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(5, true),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 06: AI DRAMATURGICAL MENTOR + GOOGLE DRIVE KNOWLEDGE BASE
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '05',
          'Mentoria Dramatúrgica & Base de Conhecimento',
          'Inteligência ancorada no seu acervo, sem substituir o autor'
        ),
        {
          columns: [
            {
              width: '48%',
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      fillColor: theme.surface,
                      margin: [18, 18, 18, 18],
                      stack: [
                        { text: 'MENTOR DRAMATÚRGICO AO VIVO', fontSize: 8.5, bold: true, color: theme.accent, margin: [0, 0, 0, 8] },
                        { text: 'Conversa por Voz e Análise Textual na Cena Ativa', fontSize: 15, bold: true, color: theme.ink, margin: [0, 0, 0, 10] },
                        {
                          text: 'Em vez de gerar textos genéricos, o Mentor lê a cena que você está escrevendo e atua como um script doctor experiente:',
                          fontSize: 9.5,
                          color: theme.inkMuted,
                          lineHeight: 1.5,
                          margin: [0, 0, 0, 10],
                        },
                        {
                          ul: [
                            'Diálogo por voz bidirecional em tempo real durante o brainstorming.',
                            'Diagnóstico de conflito dramático, objetivo de cena, virada e subtexto.',
                            'Sugestões de corte de ritmo e economia de falas sem alterar o estilo do autor.',
                            'Citações diretas dos seus manuais e bíblias indexados.',
                          ],
                          fontSize: 9.3,
                          color: theme.ink,
                          lineHeight: 1.55,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => theme.hairline,
                vLineColor: () => theme.hairline,
              },
            },
            { width: '4%', text: '' },
            {
              width: '48%',
              table: {
                widths: ['*'],
                body: [
                  [
                    {
                      fillColor: theme.surface,
                      margin: [18, 18, 18, 18],
                      stack: [
                        { text: 'GOOGLE DRIVE + BUSCA SEMÂNTICA (RAG)', fontSize: 8.5, bold: true, color: theme.accent, margin: [0, 0, 0, 8] },
                        { text: 'Sua Bíblia de Série e Pesquisa Sempre ao Alcance', fontSize: 15, bold: true, color: theme.ink, margin: [0, 0, 0, 10] },
                        {
                          text: 'Conecte pastas pessoais ou compartilhadas do Google Drive diretamente na Base de Conhecimento da sala:',
                          fontSize: 9.5,
                          color: theme.inkMuted,
                          lineHeight: 1.5,
                          margin: [0, 0, 0, 10],
                        },
                        {
                          ul: [
                            'Indexação automática de PDFs, DOCX e Google Docs da produtora.',
                            'Segregação rigorosa entre pastas privadas do autor e pastas da equipe.',
                            'Busca semântica e perguntas diretas sobre cronologia, personagens e regras de universo.',
                            'Propriedade intelectual preservada: seu material permanece sob seu controle.',
                          ],
                          fontSize: 9.3,
                          color: theme.ink,
                          lineHeight: 1.55,
                        },
                      ],
                    },
                  ],
                ],
              },
              layout: {
                hLineWidth: () => 0.75,
                vLineWidth: () => 0.75,
                hLineColor: () => theme.hairline,
                vLineColor: () => theme.hairline,
              },
            },
          ],
          margin: [0, 6, 0, 18],
        },
        {
          table: {
            widths: ['*'],
            body: [
              [
                {
                  fillColor: theme.surfaceAlt,
                  margin: [16, 12, 16, 12],
                  columns: [
                    {
                      width: '24%',
                      text: 'AUTORIA PROTEGIDA',
                      fontSize: 9,
                      bold: true,
                      color: theme.accent,
                      margin: [0, 2, 0, 0],
                    },
                    {
                      width: '76%',
                      text: 'O Via_texto utiliza IA apenas como ferramenta de consultoria dramatúrgica e organização do acervo — cada palavra do roteiro pertence integralmente ao autor e à produtora.',
                      fontSize: 9.3,
                      color: theme.inkMuted,
                      lineHeight: 1.45,
                    },
                  ],
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.6,
            vLineWidth: () => 0.6,
            hLineColor: () => theme.hairline,
            vLineColor: () => theme.hairline,
          },
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(6),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 07: INTEROPERABILITY, SECURITY & PRODUCTION HANDOFF
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '06',
          'Interoperabilidade & Governança',
          'Pronto para o pipeline de grandes produtoras e canais'
        ),
        {
          columns: [
            {
              width: '51%',
              stack: [
                { text: 'Formatos Padrão Indústria (Entrada e Saída)', fontSize: 12.5, bold: true, color: theme.ink, margin: [0, 4, 0, 10] },
                {
                  table: {
                    widths: [128, '*'],
                    body: [
                      [
                        { text: 'Formato .FDX (indústria)', bold: true, fontSize: 9.5, color: theme.accent, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                        { text: 'Importação e exportação XML compatíveis com software de pré-produção e filmagem.', fontSize: 9, color: theme.inkMuted, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                      ],
                      [
                        { text: 'PDF US Letter', bold: true, fontSize: 9.5, color: theme.accent, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                        { text: 'Folha de rosto, numeração automática e recuos oficiais de cinema e TV.', fontSize: 9, color: theme.inkMuted, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                      ],
                      [
                        { text: 'Fountain (.fountain)', bold: true, fontSize: 9.5, color: theme.accent, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                        { text: 'Formato aberto em texto puro para longevidade e controle de versão universal.', fontSize: 9, color: theme.inkMuted, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                      ],
                      [
                        { text: 'Documento .DOCX', bold: true, fontSize: 9.5, color: theme.accent, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                        { text: 'Exportação pronta para editais, leis de incentivo, bancas e produtoras.', fontSize: 9, color: theme.inkMuted, fillColor: theme.surface, margin: [8, 7, 8, 7] },
                      ],
                    ],
                  },
                  layout: {
                    hLineWidth: () => 0.6,
                    vLineWidth: () => 0.6,
                    hLineColor: () => theme.hairline,
                    vLineColor: () => theme.hairline,
                  },
                  margin: [0, 0, 0, 16],
                },
                { text: 'Segurança & Controle Administrativo', fontSize: 12.5, bold: true, color: theme.ink, margin: [0, 0, 0, 6] },
                {
                  ul: [
                    'Login autenticado com Google e controle de permissões por obra.',
                    'Painel administrativo protegido por 2FA (TOTP) com registro de auditoria.',
                    'Exportação de relatórios de uso e controle de custos operacionais em tempo real.',
                  ],
                  fontSize: 9.3,
                  color: theme.inkMuted,
                  lineHeight: 1.5,
                },
              ],
            },
            { width: '4%', text: '' },
            {
              width: '45%',
              stack: [
                ...(productionImg
                  ? [
                      {
                        image: productionImg,
                        width: 386,
                        height: 284,
                        margin: [0, 4, 0, 12],
                      },
                    ]
                  : []),
                {
                  text: 'Do primeiro rascunho até a pasta de filmagem: zero atrito ao enviar roteiros para direção, assistência de direção, elenco e editais.',
                  fontSize: 9.5,
                  color: theme.inkMuted,
                  lineHeight: 1.5,
                },
              ],
            },
          ],
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(7),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 08: COMPETITIVE POSITIONING MATRIX
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '07',
          'Posicionamento Competitivo',
          'Comparativo direto com alternativas do mercado'
        ),
        {
          table: {
            headerRows: 1,
            widths: ['*', 140, 140, 140],
            body: [
              [
                {
                  text: 'Capacidade Estratégica',
                  bold: true,
                  fontSize: 10,
                  color: theme.ink,
                  fillColor: theme.surfaceAlt,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: 'Via_texto',
                  bold: true,
                  fontSize: 10.5,
                  alignment: 'center',
                  color: theme.accentText,
                  fillColor: theme.accent,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: 'Desktop Legado',
                  bold: true,
                  fontSize: 10,
                  alignment: 'center',
                  color: theme.ink,
                  fillColor: theme.surfaceAlt,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: 'Docs Genéricos',
                  bold: true,
                  fontSize: 10,
                  alignment: 'center',
                  color: theme.ink,
                  fillColor: theme.surfaceAlt,
                  margin: [10, 10, 10, 10],
                },
              ],
              ...DECK_COMPARISON_ROWS.map((row) => [
                {
                  text: row.criterion,
                  fontSize: 9.5,
                  color: theme.ink,
                  fillColor: theme.surface,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: row.viaTexto,
                  bold: true,
                  fontSize: 9.5,
                  alignment: 'center',
                  color: theme.accent,
                  fillColor: theme.surface,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: row.legacy,
                  fontSize: 9.3,
                  alignment: 'center',
                  color: theme.inkMuted,
                  fillColor: theme.surface,
                  margin: [10, 10, 10, 10],
                },
                {
                  text: row.generic,
                  fontSize: 9.3,
                  alignment: 'center',
                  color: theme.inkMuted,
                  fillColor: theme.surface,
                  margin: [10, 10, 10, 10],
                },
              ]),
            ],
          },
          layout: {
            hLineWidth: () => 0.7,
            vLineWidth: () => 0.7,
            hLineColor: () => theme.hairline,
            vLineColor: () => theme.hairline,
          },
          margin: [0, 8, 0, 18],
        },
        {
          text: 'Diferencial central: o Via_texto reúne em um único plano mensal em reais o que hoje exige licenças caras em dólar, ferramentas separadas de breakdown e consultorias fora do fluxo de escrita.',
          fontSize: 10,
          color: theme.inkMuted,
          lineHeight: 1.45,
          margin: [0, 0, 0, 6],
        },
        {
          text: 'Marcas de terceiros eventualmente mencionadas pertencem aos respectivos titulares e são citadas apenas para fins de compatibilidade técnica e referência de mercado.',
          fontSize: 7.8,
          color: theme.inkMuted,
          lineHeight: 1.35,
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(8),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 09: MONTHLY PLANS & PRICING (EXACT FIXED BRL PRICES)
    // =========================================================================
    fullCanvasBg(theme.bg),
    {
      stack: [
        slideHeader(
          '08',
          'Planos Mensais em Reais',
          'Preços diretos, transparentes e sem fidelidade'
        ),
        {
          table: {
            widths: ['*', '*', '*', '*'],
            body: [
              DECK_PLANS.map((plan) => {
                const isFeatured = plan.highlight;
                const cardBg = isFeatured ? theme.darkSlideBg : theme.surface;
                const titleColor = isFeatured ? theme.darkSlideInk : theme.ink;
                const priceColor = isFeatured ? theme.darkSlideAccent : theme.accent;
                const mutedColor = isFeatured ? theme.darkSlideMuted : theme.inkMuted;
                const bulletColor = isFeatured ? theme.darkSlideInk : theme.ink;
                return {
                  fillColor: cardBg,
                  margin: [14, 16, 14, 16],
                  stack: [
                    {
                      text: isFeatured ? 'MAIS ESCOLHIDO' : 'PLANO MENSAL',
                      fontSize: 7.5,
                      bold: true,
                      color: priceColor,
                      margin: [0, 0, 0, 6],
                    },
                    {
                      text: plan.name,
                      fontSize: 15,
                      bold: true,
                      color: titleColor,
                      margin: [0, 0, 0, 6],
                    },
                    {
                      text: plan.price,
                      fontSize: 22,
                      bold: true,
                      color: priceColor,
                      margin: [0, 0, 0, 2],
                    },
                    {
                      text: plan.cadence,
                      fontSize: 8.5,
                      color: mutedColor,
                      margin: [0, 0, 0, 10],
                    },
                    {
                      text: plan.target,
                      fontSize: 8.8,
                      color: mutedColor,
                      lineHeight: 1.35,
                      margin: [0, 0, 0, 12],
                    },
                    {
                      canvas: [
                        {
                          type: 'line',
                          x1: 0,
                          y1: 0,
                          x2: 170,
                          y2: 0,
                          lineWidth: 0.6,
                          lineColor: isFeatured ? '#2E2E3A' : theme.hairline,
                        },
                      ],
                      margin: [0, 0, 0, 10],
                    },
                    {
                      ul: plan.bullets,
                      fontSize: 8.6,
                      color: bulletColor,
                      lineHeight: 1.45,
                    },
                  ],
                };
              }),
            ],
          },
          layout: {
            hLineWidth: () => 0.75,
            vLineWidth: () => 0.75,
            hLineColor: () => theme.hairline,
            vLineColor: () => theme.hairline,
          },
          margin: [0, 6, 0, 16],
        },
        {
          columns: [
            {
              width: '70%',
              text: 'Cobrança exclusivamente mensal, sem taxas ocultas, sem licença vitalícia ou contratos anuais obrigatórios. Troque de plano ou cancele quando precisar.',
              fontSize: 9.2,
              color: theme.inkMuted,
            },
            {
              width: '30%',
              text: `Mais detalhes em ${website}/planos`,
              fontSize: 9.2,
              bold: true,
              alignment: 'right',
              color: theme.accent,
            },
          ],
        },
      ],
      margin: [48, 36, 48, 0],
    },
    slideFooter(9),
    { text: '', pageBreak: 'after' },

    // =========================================================================
    // SLIDE 10: CLOSING & CALL TO ACTION (DARK EDITORIAL FINALE)
    // =========================================================================
    fullCanvasBg(theme.darkSlideBg),
    ...(closingImg
      ? [
          {
            image: closingImg,
            width: 400,
            height: SLIDE_H,
            absolutePosition: { x: SLIDE_W - 400, y: 0 },
          },
        ]
      : []),
    {
      stack: [
        ...(brandLogoDark
          ? [
              {
                image: brandLogoDark,
                width: 112,
                margin: [0, 0, 0, 14],
              },
            ]
          : []),
        {
          text: '09  ·  PRÓXIMOS PASSOS',
          fontSize: 9,
          bold: true,
          color: theme.darkSlideAccent,
          margin: [0, 0, 0, 12],
        },
        {
          text: 'Comece sua próxima sala de roteiro hoje.',
          fontSize: 32,
          bold: true,
          color: theme.darkSlideInk,
          lineHeight: 1.12,
          margin: [0, 0, 0, 18],
        },
        {
          text: 'Em poucos minutos sua equipe importa projetos existentes, conecta a biblioteca do Google Drive e escreve em tempo real.',
          fontSize: 11,
          color: theme.darkSlideMuted,
          lineHeight: 1.55,
          margin: [0, 0, 0, 26],
        },
        ...[
          '01.  Acesse viatexto.app.br e entre com Google ou no Modo Local Offline.',
          '02.  Importe seus roteiros em .fdx / .fountain ou abra o projeto exemplo.',
          '03.  Compartilhe o link com sua equipe e ative a Base de Conhecimento no Drive.',
        ].map((step) => ({
          text: step,
          fontSize: 10.2,
          color: theme.darkSlideInk,
          margin: [0, 0, 0, 10],
        })),
        {
          canvas: [
            {
              type: 'line',
              x1: 0,
              y1: 0,
              x2: 450,
              y2: 0,
              lineWidth: 0.75,
              lineColor: '#2B2B36',
            },
          ],
          margin: [0, 20, 0, 18],
        },
        {
          columns: [
            {
              width: '50%',
              stack: [
                { text: 'ACESSO DIRETO', fontSize: 8, bold: true, color: theme.darkSlideAccent },
                { text: `https://${website}`, fontSize: 12, bold: true, color: theme.darkSlideInk, margin: [0, 3, 0, 0] },
              ],
            },
            {
              width: '50%',
              stack: [
                { text: 'CONTATO COMERCIAL & DEMONSTRAÇÕES', fontSize: 8, bold: true, color: theme.darkSlideAccent },
                { text: contactEmail, fontSize: 11.5, bold: true, color: theme.darkSlideInk, margin: [0, 3, 0, 0] },
              ],
            },
          ],
        },
      ],
      margin: [48, 66, 448, 0],
    },
    slideFooter(10, true),
  ];

  const docDefinition: any = {
    pageSize: { width: SLIDE_W, height: SLIDE_H },
    pageMargins: [0, 0, 0, 0],
    info: {
      title: preparedFor
        ? `Via_texto — Apresentação do Produto (${preparedFor})`
        : 'Via_texto — Apresentação do Produto',
      author: presenterName,
      subject: 'Apresentação Institucional do Produto Via_texto (16:9)',
      creator: 'Via_texto Estúdio',
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: 10,
      color: theme.ink,
    },
    content,
  };

  const suffix = preparedFor ? `_${sanitizeFilename(preparedFor)}` : '';
  const filename = `viatexto_apresentacao_${theme.id}${suffix}.pdf`;
  pdfMake.createPdf(docDefinition).download(filename);
}
