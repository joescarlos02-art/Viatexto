import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  Header,
  PageNumber,
  PageBreak,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  convertInchesToTwip,
} from 'docx';
import type { ParsedScriptBlock } from './fountainUtils';
import { serializeBlocksToFdx } from './storyIntelligence';
import type { AdminMetricsResponse } from '../types';

// Initialize pdfmake virtual filesystem cleanly (100% offline-compatible)
const vfs = (pdfFonts as any)?.pdfMake?.vfs || (pdfFonts as any)?.vfs || pdfFonts;
if (vfs) {
  (pdfMake as any).vfs = vfs;
}

// Register built-in PDF Standard 14 Courier (industry-standard 12pt monospaced screenplay font)
// alongside Roboto (used by Admin reports). Works 100% offline and supports all Portuguese accents.
(pdfMake as any).fonts = {
  ...((pdfMake as any).fonts || {}),
  Roboto: {
    normal: 'Roboto-Regular.ttf',
    bold: 'Roboto-Medium.ttf',
    italics: 'Roboto-Italic.ttf',
    bolditalics: 'Roboto-MediumItalic.ttf',
  },
  Courier: {
    normal: 'Courier',
    bold: 'Courier-Bold',
    italics: 'Courier-Oblique',
    bolditalics: 'Courier-BoldOblique',
  },
};

function sanitizeFilename(name: string): string {
  return (
    (name || 'roteiro')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toLowerCase() || 'roteiro'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface DialogueSpeechGroup {
  character: string;
  items: Array<{ blockType: 'parenthetical' | 'dialogue'; text: string }>;
}

type ExportUnit =
  | { kind: 'block'; block: ParsedScriptBlock }
  | { kind: 'speech'; speech: DialogueSpeechGroup }
  | { kind: 'dual'; left: DialogueSpeechGroup; right: DialogueSpeechGroup };

function isDualDialogueCharacter(text: string): boolean {
  return /\^\s*$/.test(text.trim());
}

function stripDualMarker(text: string): string {
  return text.trim().replace(/\s*\^\s*$/, '').trim();
}

function wrapParenthetical(text: string): string {
  const t = text.trim();
  const withStart = t.startsWith('(') ? t : `(${t}`;
  return withStart.endsWith(')') ? withStart : `${withStart})`;
}

/**
 * Groups consecutive character/parenthetical/dialogue blocks into cohesive speech units
 * and pairs Fountain dual-dialogue cues (second character ending with "^") side-by-side.
 */
function buildExportUnits(blocks: ParsedScriptBlock[]): ExportUnit[] {
  const clean = blocks.filter((b) => b.text.trim().length > 0);
  const units: ExportUnit[] = [];
  let i = 0;

  while (i < clean.length) {
    const b = clean[i];
    if (b.blockType !== 'character') {
      units.push({ kind: 'block', block: b });
      i += 1;
      continue;
    }

    const speech: DialogueSpeechGroup = {
      character: stripDualMarker(b.text),
      items: [],
    };
    i += 1;

    while (
      i < clean.length &&
      (clean[i].blockType === 'parenthetical' || clean[i].blockType === 'dialogue')
    ) {
      speech.items.push({
        blockType: clean[i].blockType as 'parenthetical' | 'dialogue',
        text: clean[i].text.trim(),
      });
      i += 1;
    }

    const prev = units[units.length - 1];
    if (isDualDialogueCharacter(b.text) && prev && prev.kind === 'speech') {
      units[units.length - 1] = {
        kind: 'dual',
        left: prev.speech,
        right: speech,
      };
    } else {
      units.push({ kind: 'speech', speech });
    }
  }

  return units;
}

/**
 * Exports formatted screenplay to US Letter PDF in authentic Courier 12pt with
 * industry margins, orphan/widow speech protection, and side-by-side dual dialogue.
 */
export function exportScreenplayToPdf(params: {
  title: string;
  authorName: string;
  logline?: string;
  blocks: ParsedScriptBlock[];
}): void {
  const content: any[] = [
    // Title page
    { text: '\n\n\n\n\n\n\n\n\n', fontSize: 12 },
    {
      text: params.title.toUpperCase(),
      alignment: 'center',
      bold: true,
      fontSize: 14,
      margin: [0, 0, 0, 14],
    },
    { text: 'Escrito por', alignment: 'center', fontSize: 12, margin: [0, 0, 0, 6] },
    { text: params.authorName, alignment: 'center', fontSize: 12, margin: [0, 0, 0, 24] },
    ...(params.logline
      ? [
          {
            text: params.logline,
            alignment: 'center',
            italics: true,
            fontSize: 11,
            margin: [48, 12, 48, 0],
            color: '#444444',
          },
        ]
      : []),
    { text: '', pageBreak: 'after' },
  ];

  const renderSpeechNodes = (speech: DialogueSpeechGroup, isDualColumn: boolean) => {
    const nodes: any[] = [
      {
        text: speech.character.toUpperCase(),
        bold: true,
        alignment: isDualColumn ? 'center' : 'left',
        margin: isDualColumn ? [0, 0, 0, 0] : [144, 10, 0, 0],
        keepWithNext: true,
      },
    ];
    for (const item of speech.items) {
      if (item.blockType === 'parenthetical') {
        nodes.push({
          text: wrapParenthetical(item.text),
          italics: true,
          margin: isDualColumn ? [12, 0, 12, 0] : [108, 0, 96, 0],
          keepWithNext: true,
        });
      } else {
        nodes.push({
          text: item.text,
          margin: isDualColumn ? [0, 0, 0, 4] : [72, 0, 72, 6],
        });
      }
    }
    return nodes;
  };

  // US Letter: 612pt wide. Left 108pt (1.5"), Right/Top/Bottom 72pt (1.0")
  const units = buildExportUnits(params.blocks);
  for (const unit of units) {
    if (unit.kind === 'block') {
      const text = unit.block.text.trim();
      if (!text) continue;
      if (unit.block.blockType === 'sceneHeading') {
        content.push({
          text: text.toUpperCase(),
          bold: true,
          margin: [0, 16, 0, 8],
          keepWithNext: true,
        });
      } else if (unit.block.blockType === 'action') {
        content.push({
          text,
          margin: [0, 0, 0, 10],
        });
      } else if (unit.block.blockType === 'transition') {
        content.push({
          text: text.toUpperCase(),
          alignment: 'right',
          bold: true,
          margin: [220, 10, 0, 12],
        });
      } else if (unit.block.blockType === 'parenthetical') {
        content.push({
          text: wrapParenthetical(text),
          italics: true,
          margin: [108, 0, 96, 0],
          keepWithNext: true,
        });
      } else if (unit.block.blockType === 'dialogue') {
        content.push({
          text,
          margin: [72, 0, 72, 6],
        });
      }
    } else if (unit.kind === 'speech') {
      const nodes = renderSpeechNodes(unit.speech, false);
      const totalChars = unit.speech.items.reduce((acc, it) => acc + it.text.length, 0);
      // Keep short/medium speeches intact on a single page (never orphan character cue or split short speech)
      if (totalChars <= 520) {
        content.push({ stack: nodes, unbreakable: true });
      } else {
        content.push(...nodes);
      }
    } else {
      content.push({
        columns: [
          { width: '48%', stack: renderSpeechNodes(unit.left, true) },
          { width: '4%', text: '' },
          { width: '48%', stack: renderSpeechNodes(unit.right, true) },
        ],
        margin: [0, 10, 0, 10],
        unbreakable: true,
      });
    }
  }

  const docDefinition: any = {
    pageSize: 'LETTER',
    pageMargins: [108, 72, 72, 72],
    defaultStyle: {
      font: 'Courier',
      fontSize: 12,
      lineHeight: 1.0,
      color: '#111111',
    },
    header: (currentPage: number) => {
      if (currentPage <= 1) return null;
      return {
        text: `${currentPage - 1}.`,
        font: 'Courier',
        alignment: 'right',
        margin: [0, 36, 72, 0],
        fontSize: 12,
        color: '#222222',
      };
    },
    content,
  };

  pdfMake.createPdf(docDefinition).download(`${sanitizeFilename(params.title)}.pdf`);
}

/**
 * Exports formatted screenplay to Word .docx (Courier Prime 12pt, industry indents,
 * header page numbering from page 2, keepNext orphan protection, and dual dialogue).
 */
export async function exportScreenplayToDocx(params: {
  title: string;
  authorName: string;
  blocks: ParsedScriptBlock[];
}): Promise<void> {
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
    insideHorizontal: noBorder,
    insideVertical: noBorder,
  };

  const bodyElements: Array<Paragraph | Table> = [
    // Title page
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 3200, after: 280 },
      children: [
        new TextRun({
          text: params.title.toUpperCase(),
          font: 'Courier Prime',
          size: 28,
          bold: true,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: 'Escrito por',
          font: 'Courier Prime',
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
      children: [
        new TextRun({
          text: params.authorName,
          font: 'Courier Prime',
          size: 24,
        }),
      ],
    }),
    new Paragraph({
      children: [new PageBreak()],
    }),
  ];

  const makeSpeechParagraphs = (speech: DialogueSpeechGroup, isDualColumn: boolean): Paragraph[] => {
    const out: Paragraph[] = [
      new Paragraph({
        alignment: isDualColumn ? AlignmentType.CENTER : AlignmentType.LEFT,
        indent: isDualColumn ? undefined : { left: convertInchesToTwip(2.2) },
        spacing: { before: isDualColumn ? 60 : 180, after: 0 },
        keepNext: true,
        children: [
          new TextRun({
            text: speech.character.toUpperCase(),
            font: 'Courier Prime',
            size: 24,
            bold: true,
          }),
        ],
      }),
    ];

    for (let idx = 0; idx < speech.items.length; idx++) {
      const item = speech.items[idx];
      const isLast = idx === speech.items.length - 1;
      if (item.blockType === 'parenthetical') {
        out.push(
          new Paragraph({
            indent: isDualColumn
              ? { left: convertInchesToTwip(0.25), right: convertInchesToTwip(0.2) }
              : { left: convertInchesToTwip(1.6), right: convertInchesToTwip(1.4) },
            spacing: { before: 0, after: 0 },
            keepNext: true,
            children: [
              new TextRun({
                text: wrapParenthetical(item.text),
                font: 'Courier Prime',
                size: 24,
                italics: true,
              }),
            ],
          })
        );
      } else {
        out.push(
          new Paragraph({
            indent: isDualColumn
              ? { left: convertInchesToTwip(0.05), right: convertInchesToTwip(0.1) }
              : { left: convertInchesToTwip(1.0), right: convertInchesToTwip(1.0) },
            spacing: { before: 0, after: isLast ? 120 : 60 },
            keepLines: true,
            children: [new TextRun({ text: item.text, font: 'Courier Prime', size: 24 })],
          })
        );
      }
    }

    return out;
  };

  const units = buildExportUnits(params.blocks);
  for (const unit of units) {
    if (unit.kind === 'block') {
      const text = unit.block.text.trim();
      if (!text) continue;
      if (unit.block.blockType === 'sceneHeading') {
        bodyElements.push(
          new Paragraph({
            spacing: { before: 240, after: 120 },
            keepNext: true,
            children: [
              new TextRun({
                text: text.toUpperCase(),
                font: 'Courier Prime',
                size: 24,
                bold: true,
              }),
            ],
          })
        );
      } else if (unit.block.blockType === 'action') {
        bodyElements.push(
          new Paragraph({
            spacing: { after: 140 },
            children: [new TextRun({ text, font: 'Courier Prime', size: 24 })],
          })
        );
      } else if (unit.block.blockType === 'transition') {
        bodyElements.push(
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { before: 180, after: 180 },
            children: [
              new TextRun({
                text: text.toUpperCase(),
                font: 'Courier Prime',
                size: 24,
                bold: true,
              }),
            ],
          })
        );
      } else if (unit.block.blockType === 'parenthetical') {
        bodyElements.push(
          new Paragraph({
            indent: { left: convertInchesToTwip(1.6), right: convertInchesToTwip(1.4) },
            spacing: { before: 0, after: 0 },
            keepNext: true,
            children: [
              new TextRun({
                text: wrapParenthetical(text),
                font: 'Courier Prime',
                size: 24,
                italics: true,
              }),
            ],
          })
        );
      } else if (unit.block.blockType === 'dialogue') {
        bodyElements.push(
          new Paragraph({
            indent: { left: convertInchesToTwip(1.0), right: convertInchesToTwip(1.0) },
            spacing: { before: 0, after: 120 },
            keepLines: true,
            children: [new TextRun({ text, font: 'Courier Prime', size: 24 })],
          })
        );
      }
    } else if (unit.kind === 'speech') {
      bodyElements.push(...makeSpeechParagraphs(unit.speech, false));
    } else {
      bodyElements.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders,
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  children: makeSpeechParagraphs(unit.left, true),
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  children: makeSpeechParagraphs(unit.right, true),
                }),
              ],
            }),
          ],
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: {
              width: convertInchesToTwip(8.5),
              height: convertInchesToTwip(11),
            },
            margin: {
              top: convertInchesToTwip(1),
              bottom: convertInchesToTwip(1),
              left: convertInchesToTwip(1.5),
              right: convertInchesToTwip(1),
              header: convertInchesToTwip(0.5),
            },
            pageNumbers: {
              start: 0,
            },
          },
        },
        headers: {
          first: new Header({ children: [] }),
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: [PageNumber.CURRENT, '.'],
                    font: 'Courier Prime',
                    size: 24,
                  }),
                ],
              }),
            ],
          }),
        },
        children: bodyElements,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `${sanitizeFilename(params.title)}.docx`);
}

/**
 * Exports screenplay as standard open-format .fountain file.
 */
export function exportScreenplayToFountain(
  title: string,
  authorName: string,
  fountainContent: string
): void {
  const header = `Título: ${title}\nCrédito: escrito por\nAutor: ${authorName}\n\n`;
  const blob = new Blob([header + fountainContent], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(title)}.fountain`);
}

/**
 * Exports screenplay as Final Draft (.fdx) XML compatible with industry tools.
 */
export function exportScreenplayToFdx(
  title: string,
  authorName: string,
  blocks: ParsedScriptBlock[]
): void {
  const xml = serializeBlocksToFdx(title, authorName, blocks);
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(title)}.fdx`);
}

/**
 * Exports Admin Performance & Usage Report as PDF via pdfmake.
 */
export function exportAdminReportPdf(data: AdminMetricsResponse): void {
  const { metrics, driveStatus, recentLogs } = data;
  const generatedAt = new Date().toLocaleString('pt-BR');

  const docDefinition: any = {
    pageSize: 'A4',
    pageMargins: [44, 48, 44, 48],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 10,
      color: '#18181B',
    },
    content: [
      {
        text: 'Via_texto — Relatório de Desempenho e Auditoria',
        fontSize: 16,
        bold: true,
        margin: [0, 0, 0, 4],
      },
      { text: `Gerado em ${generatedAt}`, fontSize: 9, color: '#64748B', margin: [0, 0, 0, 18] },

      { text: 'Indicadores da Plataforma', fontSize: 12, bold: true, margin: [0, 0, 0, 8] },
      {
        table: {
          widths: ['*', 'auto', '*', 'auto'],
          body: [
            [
              'Usuários cadastrados',
              String(metrics.totalUsers),
              'Roteiros criados',
              String(metrics.totalScripts),
            ],
            [
              'Salas WebSocket ativas',
              String(metrics.activeRooms),
              'Participantes conectados',
              String(metrics.activeConnections),
            ],
            [
              'Consultas ao Mentor IA',
              String(metrics.totalMentorQueries),
              'Versões (Snapshots)',
              String(metrics.totalSnapshots),
            ],
            [
              'Documentos na Base IA',
              String(metrics.totalKbDocuments),
              'Fragmentos indexados',
              String(metrics.totalKbChunks),
            ],
            [
              'Comentários registrados',
              String(metrics.totalComments),
              'Status Drive Conhecimento',
              driveStatus.configured ? 'Configurado' : 'Não configurado',
            ],
          ],
        },
        layout: 'lightHorizontalLines',
        margin: [0, 0, 0, 18],
      },

      { text: 'Eventos Recentes de Auditoria', fontSize: 12, bold: true, margin: [0, 0, 0, 8] },
      {
        table: {
          headerRows: 1,
          widths: [95, 85, 85, '*'],
          body: [
            [
              { text: 'Data/Hora', bold: true },
              { text: 'Evento', bold: true },
              { text: 'Usuário', bold: true },
              { text: 'Detalhes', bold: true },
            ],
            ...recentLogs.slice(0, 30).map((log) => [
              new Date(log.created_at).toLocaleString('pt-BR'),
              log.event_type,
              log.user_name || 'Sistema',
              log.details,
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
      },
    ],
  };

  pdfMake.createPdf(docDefinition).download(`via-texto-relatorio-${Date.now()}.pdf`);
}

/**
 * Exports a publication-grade multi-page Product Launch & Investor Memorandum PDF via pdfmake.
 */
export function exportInvestorLaunchPdf(options?: {
  recipientName?: string;
  contactEmail?: string;
}): void {
  const recipient = options?.recipientName?.trim();
  const contactEmail = options?.contactEmail?.trim() || 'contato@viatexto.app.br';
  const issueDate = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const INK = '#141413';
  const MUTED = '#5C5951';
  const BRONZE = '#9A6B2F';
  const PAPER_SOFT = '#F5F2EB';
  const HAIRLINE = '#DDD7C9';

  const sectionKicker = (num: string, label: string) => ({
    text: `${num}  ·  ${label}`,
    fontSize: 9,
    bold: true,
    color: BRONZE,
    margin: [0, 0, 0, 5],
  });

  const sectionTitle = (title: string) => ({
    text: title,
    fontSize: 20,
    bold: true,
    color: INK,
    margin: [0, 0, 0, 10],
  });

  const divider = (top = 12, bottom = 14) => ({
    canvas: [
      {
        type: 'line',
        x1: 0,
        y1: 0,
        x2: 507,
        y2: 0,
        lineWidth: 0.75,
        lineColor: HAIRLINE,
      },
    ],
    margin: [0, top, 0, bottom],
  });

  const docDefinition: any = {
    pageSize: 'A4',
    pageMargins: [44, 54, 44, 52],
    info: {
      title: 'Via_texto — Dossiê de Lançamento & Memorando para Investidores',
      author: 'Via_texto Studio',
      subject: 'Lançamento de Produto e Tese de Investimento',
    },
    defaultStyle: {
      font: 'Roboto',
      fontSize: 10,
      lineHeight: 1.45,
      color: INK,
    },
    header: (currentPage: number) => {
      if (currentPage === 1) return null;
      return {
        columns: [
          {
            text: 'VIA_TEXTO  ·  DOSSIÊ DE LANÇAMENTO PARA INVESTIDORES',
            fontSize: 8,
            color: MUTED,
            bold: true,
          },
          {
            text: recipient ? `Preparado para ${recipient}` : 'Confidencial · Rodada Seed / Pré-Série A',
            fontSize: 8,
            color: MUTED,
            alignment: 'right',
          },
        ],
        margin: [44, 24, 44, 0],
      };
    },
    footer: (currentPage: number, pageCount: number) => {
      if (currentPage === 1) return null;
      return {
        columns: [
          {
            text: `Via_texto · Estúdio Colaborativo de Roteiros · ${issueDate}`,
            fontSize: 8,
            color: MUTED,
          },
          {
            text: `Página ${currentPage} de ${pageCount}`,
            fontSize: 8,
            color: MUTED,
            alignment: 'right',
          },
        ],
        margin: [44, 16, 44, 0],
      };
    },
    content: [
      // =====================================================================
      // PAGE 1: EDITORIAL COVER PAGE
      // =====================================================================
      {
        table: {
          widths: ['*'],
          body: [
            [
              {
                fillColor: '#121215',
                margin: [28, 30, 28, 32],
                stack: [
                  {
                    text: 'EDIÇÃO DE LANÇAMENTO  ·  MEMORANDO PARA INVESTIDORES',
                    fontSize: 8.5,
                    bold: true,
                    color: '#D4A862',
                    margin: [0, 0, 0, 18],
                  },
                  {
                    text: 'Via_texto',
                    fontSize: 34,
                    bold: true,
                    color: '#F5F2EB',
                    margin: [0, 0, 0, 10],
                  },
                  {
                    text: 'A infraestrutura colaborativa de nova geração para salas de roteiro, produtoras audiovisuais e showrunners.',
                    fontSize: 14,
                    color: '#DCD7CC',
                    lineHeight: 1.4,
                    margin: [0, 0, 0, 22],
                  },
                  {
                    canvas: [
                      {
                        type: 'line',
                        x1: 0,
                        y1: 0,
                        x2: 110,
                        y2: 0,
                        lineWidth: 2,
                        lineColor: '#D4A862',
                      },
                    ],
                    margin: [0, 0, 0, 18],
                  },
                  {
                    text:
                      'Edição cinematográfica em tempo real com resiliência offline-first, mentoria dramatúrgica em texto, painéis modulares profissionais e base de conhecimento conectada ao Google Drive.',
                    fontSize: 10,
                    color: '#B5B0A6',
                    lineHeight: 1.5,
                  },
                ],
              },
            ],
          ],
        },
        layout: 'noBorders',
        margin: [0, 0, 0, 24],
      },

      // Cover KPI Highlights Strip
      {
        table: {
          widths: ['*', '*', '*'],
          body: [
            [
              {
                fillColor: PAPER_SOFT,
                margin: [12, 12, 12, 12],
                stack: [
                  { text: 'US$ 4,8 bi', fontSize: 18, bold: true, color: INK },
                  {
                    text: 'Mercado global endereçável de software de roteiro e pré-produção audiovisual (TAM)',
                    fontSize: 8.5,
                    color: MUTED,
                    margin: [0, 4, 0, 0],
                  },
                ],
              },
              {
                fillColor: PAPER_SOFT,
                margin: [12, 12, 12, 12],
                stack: [
                  { text: '100% Offline-First', fontSize: 18, bold: true, color: INK },
                  {
                    text: 'Arquitetura CRDT em tempo real com sincronização sem conflitos e backup nativo no Drive',
                    fontSize: 8.5,
                    color: MUTED,
                    margin: [0, 4, 0, 0],
                  },
                ],
              },
              {
                fillColor: PAPER_SOFT,
                margin: [12, 12, 12, 12],
                stack: [
                  { text: '82% Margem Bruta', fontSize: 18, bold: true, color: INK },
                  {
                    text: 'Modelo SaaS B2C + B2B com expansão orgânica impulsionada por salas colaborativas',
                    fontSize: 8.5,
                    color: MUTED,
                    margin: [0, 4, 0, 0],
                  },
                ],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.75,
          vLineWidth: () => 0.75,
        },
        margin: [0, 0, 0, 24],
      },

      {
        text: 'Tese Central de Investimento',
        fontSize: 12,
        bold: true,
        color: INK,
        margin: [0, 0, 0, 6],
      },
      {
        text:
          'A indústria global de séries, cinema e conteúdo original para streaming expandiu drasticamente o volume de salas de roteiro distribuídas. Contudo, a etapa mais estratégica de qualquer obra audiovisual — o roteiro — permanece presa entre softwares legados de desktop criados na década de 1990 (sem colaboração fluida nem inteligência narrativa) e editores genéricos na nuvem que destroem a paginação cinematográfica. O Via_texto inaugura uma categoria integrada: um estúdio de escrita padrão indústria, colaborativo em tempo real, ancorado na base documental privada de cada produtora e assistido por mentoria dramatúrgica em texto.',
        fontSize: 10,
        color: MUTED,
        lineHeight: 1.55,
        margin: [0, 0, 0, 26],
      },

      {
        table: {
          widths: ['*', '*'],
          body: [
            [
              {
                stack: [
                  { text: 'PREPARADO PARA', fontSize: 8, bold: true, color: BRONZE },
                  {
                    text: recipient || 'Investidores Institucionais & Parceiros Estratégicos',
                    fontSize: 10,
                    bold: true,
                    color: INK,
                    margin: [0, 3, 0, 0],
                  },
                ],
              },
              {
                alignment: 'right',
                stack: [
                  { text: 'DATA DE EMISSÃO & CONTATO', fontSize: 8, bold: true, color: BRONZE },
                  {
                    text: `${issueDate}  ·  ${contactEmail}`,
                    fontSize: 9.5,
                    color: MUTED,
                    margin: [0, 3, 0, 0],
                  },
                ],
              },
            ],
          ],
        },
        layout: 'noBorders',
      },

      { text: '', pageBreak: 'after' },

      // =====================================================================
      // PAGE 2: EXECUTIVE SUMMARY, PROBLEM & MARKET OPPORTUNITY
      // =====================================================================
      sectionKicker('01', 'SUMÁRIO EXECUTIVO & OPORTUNIDADE'),
      sectionTitle('O gargalo invisível na pré-produção audiovisual'),
      {
        text:
          'Cada minuto de filmagem em séries e longas-metragens nasce no roteiro. Ainda assim, produtoras independentes, showrunners e equipes de desenvolvimento operam com um fluxo fragmentado em cinco ferramentas desconectadas: um editor desktop local para formatação, envio manual de versões por e-mail, planilhas paralelas para breakdown de cenas e elenco, pastas dispersas de pesquisa no Google Drive e consultorias dramatúrgicas lentas.',
        color: MUTED,
        margin: [0, 0, 0, 14],
      },
      {
        columns: [
          {
            width: '48%',
            stack: [
              { text: 'As fricções do mercado atual', fontSize: 11, bold: true, margin: [0, 0, 0, 6] },
              {
                ul: [
                  'Softwares legados internacionais cobram licenças elevadas por assento e sofrem com conflitos de versão em salas remotas.',
                  'Editores de texto genéricos ignoram o padrão US Letter 1 min/página, cabeçalhos INT./EXT. e exportação no padrão .FDX.',
                  'Bíblias de série, escaletas e pesquisas ficam isoladas do ato da escrita, reduzindo a consistência narrativa.',
                  'Roteiristas em locação ou trânsito perdem produtividade sem modo offline-first confiável.',
                ],
                color: MUTED,
                fontSize: 9.5,
                margin: [0, 0, 0, 0],
              },
            ],
          },
          { width: '4%', text: '' },
          {
            width: '48%',
            stack: [
              { text: 'A resposta arquitetural do Via_texto', fontSize: 11, bold: true, margin: [0, 0, 0, 6] },
              {
                ul: [
                  'Colaboração simultânea em tempo real (Yjs CRDT) com cursores ao vivo, comentários por cena e snapshots versionados.',
                  'Formatação automática padrão indústria (Courier Prime 12pt) com interoperabilidade total em .fdx, .fountain, .pdf e .docx.',
                  'Base de Conhecimento própria conectada ao Google Drive pessoal ou da produtora, com proteção autoral rigorosa.',
                  'Mentor dramatúrgico em texto que analisa ritmo, conflito e subtexto diretamente na cena ativa.',
                ],
                color: MUTED,
                fontSize: 9.5,
              },
            ],
          },
        ],
        margin: [0, 0, 0, 16],
      },
      divider(6, 14),
      sectionKicker('02', 'DIMENSIONAMENTO DE MERCADO (TAM · SAM · SOM)'),
      sectionTitle('Expansão estrutural da economia de roteiros'),
      {
        table: {
          headerRows: 1,
          widths: [90, 90, '*'],
          body: [
            [
              { text: 'Camada', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Potencial Anual', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Escopo & Motores de Crescimento', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
            ],
            [
              { text: 'TAM Global', bold: true, margin: [6, 6, 6, 6] },
              { text: 'US$ 4,8 bilhões', bold: true, color: BRONZE, margin: [6, 6, 6, 6] },
              {
                text: 'Software de escrita criativa, colaboração de pré-produção, salas de roteiro de streaming, cinema, TV, games narrativos e vídeo corporativo.',
                color: MUTED,
                margin: [6, 6, 6, 6],
              },
            ],
            [
              { text: 'SAM Alvo', bold: true, margin: [6, 6, 6, 6] },
              { text: 'US$ 840 milhões', bold: true, color: BRONZE, margin: [6, 6, 6, 6] },
              {
                text: 'Produtoras independentes, showrunners, roteiristas profissionais e escolas de audiovisual na América Latina, Ibéria e América do Norte.',
                color: MUTED,
                margin: [6, 6, 6, 6],
              },
            ],
            [
              { text: 'SOM (36 meses)', bold: true, margin: [6, 6, 6, 6] },
              { text: 'US$ 18 milhões', bold: true, color: BRONZE, margin: [6, 6, 6, 6] },
              {
                text: 'Meta de penetração inicial em 2.400 salas de roteiro ativas B2B e 28.000 assinantes profissionais individuais (ARR recorrente).',
                color: MUTED,
                margin: [6, 6, 6, 6],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
      },

      { text: '', pageBreak: 'after' },

      // =====================================================================
      // PAGE 3: PRODUCT ARCHITECTURE & COMPETITIVE MOAT
      // =====================================================================
      sectionKicker('03', 'ARQUITETURA DO PRODUTO & DIFERENCIAIS'),
      sectionTitle('Um estúdio completo, modular e pronto para produção'),
      {
        text:
          'Diferentemente de aplicativos experimentais de IA que tentam substituir o autor, o Via_texto foi projetado como um instrumento de precisão para roteiristas profissionais. Sua arquitetura combina cinco pilares proprietários que ampliam o custo de troca (lock-in positivo) e criam efeitos de rede dentro de cada produtora:',
        color: MUTED,
        margin: [0, 0, 0, 12],
      },
      {
        stack: [
          {
            text: '01. Motor Colaborativo Offline-First (Yjs CRDT + IndexedDB)',
            bold: true,
            fontSize: 10.5,
            margin: [0, 4, 0, 2],
          },
          {
            text: 'Múltiplos roteiristas editam a mesma cena em milissegundos, com cursores nomeados e continuidade garantida mesmo sem internet — reconciliando alterações automaticamente ao reconectar.',
            color: MUTED,
            margin: [0, 0, 0, 8],
          },
          {
            text: '02. Painéis Modulares Dimensionáveis & Inteligência Narrativa',
            bold: true,
            fontSize: 10.5,
            margin: [0, 4, 0, 2],
          },
          {
            text: 'Interface acoplável inspirada em suítes criativas profissionais (presets de estúdio, divisão vertical/horizontal, Linha do Tempo proporcional de cenas, Cartões de Escaleta e Breakdown automático de elenco e locações).',
            color: MUTED,
            margin: [0, 0, 0, 8],
          },
          {
            text: '03. Mentoria Dramatúrgica Invisível em Texto',
            bold: true,
            fontSize: 10.5,
            margin: [0, 4, 0, 2],
          },
          {
            text: 'Chat dramatúrgico sob demanda e análise profunda ancorados na cena ativa para debater subtexto, curva dramática e ritmo sem tirar o escritor do fluxo.',
            color: MUTED,
            margin: [0, 0, 0, 8],
          },
          {
            text: '04. Base de Conhecimento Conectada ao Google Drive',
            bold: true,
            fontSize: 10.5,
            margin: [0, 4, 0, 2],
          },
          {
            text: 'Indexação vetorial de manuais, bíblias de série e pesquisas históricas diretamente de pastas pessoais ou compartilhadas no Drive, preservando a propriedade intelectual do estúdio.',
            color: MUTED,
            margin: [0, 0, 0, 8],
          },
          {
            text: '05. Governança Enterprise & Interoperabilidade Nativa',
            bold: true,
            fontSize: 10.5,
            margin: [0, 4, 0, 2],
          },
          {
            text: 'Autenticação Google, links de edição/leitura segregados, histórico de snapshots restauráveis, painel administrativo com 2FA (TOTP) e exportação fiel em .FDX (padrão cinema), Fountain, PDF e .DOCX.',
            color: MUTED,
            margin: [0, 0, 0, 14],
          },
        ],
      },
      divider(4, 12),
      { text: 'Matriz Comparativa de Posicionamento', fontSize: 11.5, bold: true, margin: [0, 0, 0, 8] },
      {
        table: {
          headerRows: 1,
          widths: ['*', 82, 82, 82],
          body: [
            [
              { text: 'Capacidade Estratégica', bold: true, fillColor: PAPER_SOFT, margin: [5, 5, 5, 5] },
              { text: 'Via_texto', bold: true, fillColor: '#121215', color: '#D4A862', alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Desktop Legado', bold: true, fillColor: PAPER_SOFT, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Docs Genéricos', bold: true, fillColor: PAPER_SOFT, alignment: 'center', margin: [5, 5, 5, 5] },
            ],
            [
              { text: 'Formatação Cinematográfica (.fdx / .fountain / PDF)', margin: [5, 5, 5, 5] },
              { text: 'Nativo', bold: true, color: BRONZE, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Nativo', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
              { text: 'Manual / Quebra', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
            ],
            [
              { text: 'Colaboração CRDT em Tempo Real + Offline-First', margin: [5, 5, 5, 5] },
              { text: 'Nativo', bold: true, color: BRONZE, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Limitado', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
              { text: 'Parcial', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
            ],
            [
              { text: 'Mentor Dramatúrgico IA + RAG Drive', margin: [5, 5, 5, 5] },
              { text: 'Integrado', bold: true, color: BRONZE, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Inexistente', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
              { text: 'Genérico', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
            ],
            [
              { text: 'Breakdown de Produção, Cartões e Linha do Tempo', margin: [5, 5, 5, 5] },
              { text: 'Tempo real', bold: true, color: BRONZE, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Add-on caro', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
              { text: 'Inexistente', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
            ],
            [
              { text: 'Painel Admin com 2FA TOTP e Auditoria de Acervo', margin: [5, 5, 5, 5] },
              { text: 'Incluso', bold: true, color: BRONZE, alignment: 'center', margin: [5, 5, 5, 5] },
              { text: 'Inexistente', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
              { text: 'Enterprise pago', alignment: 'center', color: MUTED, margin: [5, 5, 5, 5] },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
      },

      { text: '', pageBreak: 'after' },

      // =====================================================================
      // PAGE 4: BUSINESS MODEL, PRICING & SAAS UNIT ECONOMICS
      // =====================================================================
      sectionKicker('04', 'MODELO DE NEGÓCIO & MONETIZAÇÃO'),
      sectionTitle('Receita recorrente escalável com efeito viral de sala'),
      {
        text:
          'O Via_texto adota uma estratégia Product-Led Growth (PLG) combinada com venda consultiva para produtoras. Cada link compartilhado de roteiro convida diretores, co-roteiristas e produtores executivos para dentro da plataforma, reduzindo drasticamente o CAC e convertendo projetos individuais em contas multi-assento.',
        color: MUTED,
        margin: [0, 0, 0, 14],
      },
      {
        table: {
          headerRows: 1,
          widths: [110, 88, '*'],
          body: [
            [
              { text: 'Plano', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Preço Mensal', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Proposta de Valor & Público-Alvo', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
            ],
            [
              { text: 'Via_texto Roteirista', bold: true, margin: [6, 7, 6, 7] },
              { text: 'R$ 25,00 / mês', bold: true, color: BRONZE, margin: [6, 7, 6, 7] },
              {
                text: 'Roteiristas solo e freelancers. Roteiros ilimitados, offline-first, exportação FDX/PDF/DOCX, pasta pessoal Drive e Mentor IA textual.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Via_texto Pro\n(Carro-Chefe)', bold: true, fillColor: '#121215', color: '#F5F2EB', margin: [6, 7, 6, 7] },
              { text: 'R$ 45,00 / mês', bold: true, fillColor: '#121215', color: '#D4A862', margin: [6, 7, 6, 7] },
              {
                text: 'Showrunners e profissionais. Análise Profunda de Cena com Mentor IA, Base de Conhecimento RAG no Drive, snapshots ilimitados e inteligência narrativa completa.',
                fillColor: '#121215',
                color: '#DCD7CC',
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Via_texto Estúdio\n(5 assentos)', bold: true, margin: [6, 7, 6, 7] },
              { text: 'R$ 85,00 / mês', bold: true, color: BRONZE, margin: [6, 7, 6, 7] },
              {
                text: 'Salas de roteiro e produtoras audiovisuais. 5 assentos inclusos com colaboração CRDT, pastas compartilhadas no Drive e governança 2FA.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
        margin: [0, 0, 0, 18],
      },
      { text: 'Projeção de Unit Economics & Trajetória de Receita (36 Meses)', fontSize: 11.5, bold: true, margin: [0, 0, 0, 8] },
      {
        table: {
          headerRows: 1,
          widths: ['*', 85, 85, 85],
          body: [
            [
              { text: 'Indicador Financeiro / Operacional', bold: true, fillColor: PAPER_SOFT, margin: [6, 5, 6, 5] },
              { text: 'Ano 1 (Lançamento)', bold: true, fillColor: PAPER_SOFT, alignment: 'right', margin: [6, 5, 6, 5] },
              { text: 'Ano 2 (Escala)', bold: true, fillColor: PAPER_SOFT, alignment: 'right', margin: [6, 5, 6, 5] },
              { text: 'Ano 3 (Expansão)', bold: true, fillColor: PAPER_SOFT, alignment: 'right', margin: [6, 5, 6, 5] },
            ],
            [
              { text: 'Salas B2B & Estúdios Pagantes', margin: [6, 5, 6, 5] },
              { text: '140', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '680', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '2.400', alignment: 'right', bold: true, margin: [6, 5, 6, 5] },
            ],
            [
              { text: 'Assinantes Individuais Ativos', margin: [6, 5, 6, 5] },
              { text: '1.800', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '8.500', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '28.000', alignment: 'right', bold: true, margin: [6, 5, 6, 5] },
            ],
            [
              { text: 'ARR Projetado (R$)', bold: true, margin: [6, 5, 6, 5] },
              { text: 'R$ 1,9 mi', alignment: 'right', bold: true, color: BRONZE, margin: [6, 5, 6, 5] },
              { text: 'R$ 9,4 mi', alignment: 'right', bold: true, color: BRONZE, margin: [6, 5, 6, 5] },
              { text: 'R$ 32,6 mi', alignment: 'right', bold: true, color: BRONZE, margin: [6, 5, 6, 5] },
            ],
            [
              { text: 'Margem Bruta Estimada (após custos de IA/Cloud)', margin: [6, 5, 6, 5] },
              { text: '78%', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '82%', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '84%', alignment: 'right', margin: [6, 5, 6, 5] },
            ],
            [
              { text: 'Relação LTV / CAC Alvo', margin: [6, 5, 6, 5] },
              { text: '4,2x', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '5,8x', alignment: 'right', margin: [6, 5, 6, 5] },
              { text: '6,5x', alignment: 'right', margin: [6, 5, 6, 5] },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
      },

      { text: '', pageBreak: 'after' },

      // =====================================================================
      // PAGE 5: GO-TO-MARKET & 18-MONTH ROADMAP
      // =====================================================================
      sectionKicker('05', 'ESTRATÉGIA GO-TO-MARKET & ROADMAP'),
      sectionTitle('Adoção liderada por showrunners e produtoras'),
      {
        text:
          'A conquista do mercado audiovisual acontece por confiança editorial e demonstração de ganho imediato de qualidade. Nossa entrada combina aquisição orgânica de roteiristas com programas-piloto junto a produtoras de conteúdo original, laboratórios de roteiro e instituições de ensino cinematográfico.',
        color: MUTED,
        margin: [0, 0, 0, 14],
      },
      {
        columns: [
          {
            width: '31%',
            stack: [
              { text: 'Canal 01 · Comunidade & PLG', bold: true, fontSize: 10, color: BRONZE, margin: [0, 0, 0, 4] },
              {
                text: 'Onboarding instantâneo com projeto de demonstração pronto, importação direta de acervos .fdx/.fountain e compartilhamento de salas que trazem 3 a 6 novos usuários por roteiro.',
                fontSize: 9,
                color: MUTED,
              },
            ],
          },
          { width: '3.5%', text: '' },
          {
            width: '31%',
            stack: [
              { text: 'Canal 02 · Produtoras Piloto', bold: true, fontSize: 10, color: BRONZE, margin: [0, 0, 0, 4] },
              {
                text: 'Parcerias diretas com produtoras independentes no Brasil, México, Portugal e Espanha para migração de bíblias de série e salas ativas de streaming.',
                fontSize: 9,
                color: MUTED,
              },
            ],
          },
          { width: '3.5%', text: '' },
          {
            width: '31%',
            stack: [
              { text: 'Canal 03 · Escolas & Festivais', bold: true, fontSize: 10, color: BRONZE, margin: [0, 0, 0, 4] },
              {
                text: 'Licenciamento acadêmico para faculdades de cinema e laboratórios de dramaturgia, formando a próxima geração de roteiristas nativos no Via_texto.',
                fontSize: 9,
                color: MUTED,
              },
            ],
          },
        ],
        margin: [0, 0, 0, 18],
      },
      divider(4, 14),
      { text: 'Roadmap de Execução (18 Meses)', fontSize: 12, bold: true, margin: [0, 0, 0, 10] },
      {
        table: {
          headerRows: 1,
          widths: [95, 130, '*'],
          body: [
            [
              { text: 'Horizonte', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Fase', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Marcos de Produto & Mercado', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
            ],
            [
              { text: 'Meses 1 – 6', bold: true, color: BRONZE, margin: [6, 7, 6, 7] },
              { text: 'Lançamento Comercial & Pilotos', bold: true, margin: [6, 7, 6, 7] },
              {
                text: 'Lançamento público do estúdio redesenhado, onboarding de 30 produtoras-piloto no Brasil e Ibéria, faturamento recorrente (Stripe/NF) e biblioteca de templates de séries e longas.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Meses 7 – 12', bold: true, color: BRONZE, margin: [6, 7, 6, 7] },
              { text: 'Pré-Produção & Orçamentação', bold: true, margin: [6, 7, 6, 7] },
              {
                text: 'Módulo de decupagem de produção (plano de filmagem, ordem do dia, marcação de arte/figurino a partir do roteiro), revisão colorida padrão Hollywood (páginas azuis/rosas) e aplicativo móvel leitor offline.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Meses 13 – 18', bold: true, color: BRONZE, margin: [6, 7, 6, 7] },
              { text: 'Expansão Internacional & Enterprise', bold: true, margin: [6, 7, 6, 7] },
              {
                text: 'Localização completa em Inglês e Espanhol, certificações de segurança SOC 2 / ISO 27001 para grandes estúdios e API corporativa de acervo dramatúrgico.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
      },

      { text: '', pageBreak: 'after' },

      // =====================================================================
      // PAGE 6: CAPITAL ALLOCATION & CLOSING INVITATION
      // =====================================================================
      sectionKicker('06', 'ALOCAÇÃO DE CAPITAL & PRÓXIMOS PASSOS'),
      sectionTitle('Uso disciplinado de recursos para liderança de categoria'),
      {
        text:
          'A rodada de lançamento financia 18 meses de execução focada em três vetores: aprofundar a vantagem tecnológica em colaboração e IA dramatúrgica, acelerar a conversão B2B em produtoras audiovisuais e estabelecer o Via_texto como padrão de sala de roteiro na América Latina e Europa ibérica.',
        color: MUTED,
        margin: [0, 0, 0, 14],
      },
      {
        table: {
          headerRows: 1,
          widths: [145, 65, '*'],
          body: [
            [
              { text: 'Frente de Investimento', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
              { text: 'Alocação', bold: true, fillColor: PAPER_SOFT, alignment: 'right', margin: [6, 6, 6, 6] },
              { text: 'Entregas Principais', bold: true, fillColor: PAPER_SOFT, margin: [6, 6, 6, 6] },
            ],
            [
              { text: 'Engenharia, Produto & IA', bold: true, margin: [6, 7, 6, 7] },
              { text: '45%', bold: true, color: BRONZE, alignment: 'right', margin: [6, 7, 6, 7] },
              {
                text: 'Evolução do editor CRDT, suíte de pré-produção, aprimoramento do Mentor Dramatúrgico IA e apps nativos complementares.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Go-to-Market & Parcerias', bold: true, margin: [6, 7, 6, 7] },
              { text: '30%', bold: true, color: BRONZE, alignment: 'right', margin: [6, 7, 6, 7] },
              {
                text: 'Equipe comercial B2B para produtoras e canais, presença em festivais/mercados audiovisuais e comunidade de showrunners.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Infraestrutura & Segurança', bold: true, margin: [6, 7, 6, 7] },
              { text: '15%', bold: true, color: BRONZE, alignment: 'right', margin: [6, 7, 6, 7] },
              {
                text: 'Escalabilidade global WebSocket/Cloud SQL, governança de propriedade intelectual e preparação para auditoria SOC 2.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
            [
              { text: 'Operações & Jurídico', bold: true, margin: [6, 7, 6, 7] },
              { text: '10%', bold: true, color: BRONZE, alignment: 'right', margin: [6, 7, 6, 7] },
              {
                text: 'Estruturação societária, contratos enterprise, proteção de marca e conformidade LGPD/GDPR.',
                color: MUTED,
                margin: [6, 7, 6, 7],
              },
            ],
          ],
        },
        layout: {
          hLineColor: () => HAIRLINE,
          vLineColor: () => HAIRLINE,
          hLineWidth: () => 0.6,
          vLineWidth: () => 0.6,
        },
        margin: [0, 0, 0, 24],
      },
      {
        table: {
          widths: ['*'],
          body: [
            [
              {
                fillColor: '#121215',
                margin: [24, 22, 24, 22],
                stack: [
                  {
                    text: 'CONVITE PARA DEMONSTRAÇÃO EXECUTIVA',
                    fontSize: 8.5,
                    bold: true,
                    color: '#D4A862',
                    margin: [0, 0, 0, 8],
                  },
                  {
                    text: 'Experimente o Via_texto em tempo real.',
                    fontSize: 16,
                    bold: true,
                    color: '#F5F2EB',
                    margin: [0, 0, 0, 8],
                  },
                  {
                    text:
                      'O produto já está operacional com autenticação Google, colaboração simultânea CRDT, painéis dimensionáveis, Base de Conhecimento conectada ao Google Drive e Mentor Dramatúrgico IA em texto. Agende uma sessão com a equipe fundadora para acessar nosso data room completo e o plano financeiro detalhado.',
                    fontSize: 9.5,
                    color: '#C7C2B8',
                    lineHeight: 1.5,
                    margin: [0, 0, 0, 12],
                  },
                  {
                    text: `Contato para Investidores: ${contactEmail}  ·  Via_texto Studio`,
                    fontSize: 9.5,
                    bold: true,
                    color: '#D4A862',
                  },
                ],
              },
            ],
          ],
        },
        layout: 'noBorders',
      },
    ],
  };

  pdfMake
    .createPdf(docDefinition)
    .download(
      recipient
        ? `via-texto-lancamento-${sanitizeFilename(recipient)}.pdf`
        : 'via-texto-lancamento-investidores.pdf'
    );
}

