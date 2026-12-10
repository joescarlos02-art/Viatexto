import { Fountain } from 'fountain-js';
import type { Editor } from '@tiptap/react';
import type {
  ScreenplayBlockType,
  SceneItem,
  CharacterItem,
  SearchMatch,
} from '../types';

export interface ParsedScriptBlock {
  blockType: ScreenplayBlockType;
  text: string;
}

const SCENE_PREFIX_REGEX = /^(INT\.?|EXT\.?|INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?)(?:\s+|(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ]))/i;
const FORCED_SCENE_REGEX = /^\.\s*(?!\.)(.+)/;
const TRANSITION_REGEX =
  /^(FADE IN:|FADE OUT\.|FADE TO BLACK\.|CUT TO:|CORTE PARA:|CORTE SECO:|FUSÃO PARA:|DISSOLVE TO:|SMASH CUT TO:|MATCH CUT TO:|>\s*.+\s*<)$/i;
const METADATA_LINE_REGEX = /^(Título|Title|Crédito|Credit|Autor|Author|Fonte|Source|Data|Draft date|Contato|Contact)\s*:/i;

function normalizeRawLine(line: string): string {
  return line.replace(/\u00A0/g, ' ').trim();
}

export function isSceneHeadingLine(line: string): boolean {
  const trimmed = normalizeRawLine(line);
  if (!trimmed) return false;
  if (FORCED_SCENE_REGEX.test(trimmed)) return true;
  return SCENE_PREFIX_REGEX.test(trimmed);
}

export function isBlockSceneHeading(block: { blockType: ScreenplayBlockType; text: string }): boolean {
  if (block.blockType === 'sceneHeading') return Boolean(block.text.trim());
  if (block.blockType === 'action') return isSceneHeadingLine(block.text);
  return false;
}

function cleanSceneHeadingText(line: string): string {
  return line.replace(/^\.\s*/, '').trim().toUpperCase();
}

export function extractSceneNumber(heading: string): { number: string | null; cleanHeading: string } {
  const match = heading.match(/#([^#]+)#\s*$/);
  if (!match) {
    return { number: null, cleanHeading: heading.trim() };
  }
  return {
    number: match[1].trim(),
    cleanHeading: heading.replace(/#[^#]+#\s*$/, '').trim(),
  };
}

/**
 * Parses open-source Fountain syntax via fountain-js + Portuguese screenplay extensions
 * (supports Título/Autor metadata, #1# scene numbers, INT.LOCAÇÃO without space,
 * .FORCED scene headings, >CENTERED< banners, and accented character names).
 */
export function parseFountainToBlocks(fountainText: string): ParsedScriptBlock[] {
  const rawLines = (fountainText || '').replace(/\r\n/g, '\n').split('\n');

  // Strip leading Portuguese/English title-page metadata block if present
  let startIdx = 0;
  while (startIdx < rawLines.length) {
    const line = normalizeRawLine(rawLines[startIdx]);
    if (!line || METADATA_LINE_REGEX.test(line)) {
      startIdx += 1;
    } else {
      break;
    }
  }

  const bodyLines = rawLines.slice(startIdx).map((l) => l.replace(/\u00A0/g, ' '));
  const bodyText = bodyLines.join('\n').trim();
  if (!bodyText) {
    return [{ blockType: 'sceneHeading', text: 'INT. NOVA CENA - DIA' }];
  }

  // Pre-normalize compact scene headings like "INT.TENDA" -> "INT. TENDA" for fountain-js
  const normalizedForFountain = bodyLines
    .map((l) => {
      const trimmed = normalizeRawLine(l);
      if (/^(INT\.|EXT\.)(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/i.test(trimmed)) {
        return trimmed.replace(/^(INT\.|EXT\.)/i, '$1 ');
      }
      if (/^\.\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/i.test(trimmed)) {
        return '.' + trimmed.replace(/^\.\s+/, '');
      }
      return trimmed;
    })
    .join('\n');

  try {
    const fountain = new Fountain();
    const parsed = fountain.parse(normalizedForFountain, true);
    const tokens = parsed?.tokens || [];

    if (tokens.length > 0) {
      const blocks: ParsedScriptBlock[] = [];
      for (const token of tokens) {
        const cleanText = normalizeRawLine((token.text || '').replace(/<[^>]+>/g, ''));
        if (!cleanText) continue;

        switch (token.type) {
          case 'scene_heading': {
            const num = token.scene_number ? ` #${token.scene_number}#` : '';
            const full = cleanText.includes('#') ? cleanText.toUpperCase() : `${cleanText.toUpperCase()}${num}`;
            blocks.push({ blockType: 'sceneHeading', text: full });
            break;
          }
          case 'character':
            blocks.push({ blockType: 'character', text: cleanText.toUpperCase() });
            break;
          case 'parenthetical':
            blocks.push({ blockType: 'parenthetical', text: cleanText });
            break;
          case 'dialogue':
            blocks.push({ blockType: 'dialogue', text: cleanText });
            break;
          case 'transition':
            blocks.push({ blockType: 'transition', text: cleanText.toUpperCase() });
            break;
          case 'centered':
            blocks.push({ blockType: 'action', text: cleanText.replace(/^>\s*|\s*<$/g, '') });
            break;
          case 'action':
          case 'lyrics':
            if (isSceneHeadingLine(cleanText)) {
              blocks.push({ blockType: 'sceneHeading', text: cleanSceneHeadingText(cleanText) });
            } else if (
              TRANSITION_REGEX.test(cleanText) ||
              (cleanText === cleanText.toUpperCase() && (cleanText.endsWith('TO:') || cleanText.endsWith('PARA:')))
            ) {
              blocks.push({ blockType: 'transition', text: cleanText.toUpperCase() });
            } else {
              blocks.push({ blockType: 'action', text: cleanText });
            }
            break;
          default:
            break;
        }
      }
      if (blocks.length > 0) return blocks;
    }
  } catch (err) {
    console.warn('[Via_texto] Fountain parser fallback triggered:', err);
  }

  // Fallback line-based parser
  const blocks: ParsedScriptBlock[] = [];
  let prevType: ScreenplayBlockType = 'action';

  for (const rawLine of bodyLines) {
    const line = normalizeRawLine(rawLine);
    if (!line) {
      prevType = 'action';
      continue;
    }
    if (isSceneHeadingLine(line)) {
      blocks.push({ blockType: 'sceneHeading', text: cleanSceneHeadingText(line) });
      prevType = 'sceneHeading';
    } else if (TRANSITION_REGEX.test(line)) {
      blocks.push({ blockType: 'transition', text: line.toUpperCase() });
      prevType = 'transition';
    } else if (/^\(.*\)$/.test(line) && (prevType === 'character' || prevType === 'dialogue')) {
      blocks.push({ blockType: 'parenthetical', text: line });
      prevType = 'parenthetical';
    } else if (
      prevType === 'action' &&
      line === line.toUpperCase() &&
      line.length <= 36 &&
      /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(line) &&
      !line.endsWith('.')
    ) {
      blocks.push({ blockType: 'character', text: line });
      prevType = 'character';
    } else if (prevType === 'character' || prevType === 'parenthetical' || prevType === 'dialogue') {
      blocks.push({ blockType: 'dialogue', text: line });
      prevType = 'dialogue';
    } else {
      blocks.push({ blockType: 'action', text: line });
      prevType = 'action';
    }
  }

  return blocks.length > 0 ? blocks : [{ blockType: 'action', text: bodyText }];
}

export function blocksToTipTapDoc(blocks: ParsedScriptBlock[]) {
  return {
    type: 'doc',
    content: blocks.map((b) => ({
      type: 'screenplayBlock',
      attrs: { blockType: b.blockType },
      content: b.text ? [{ type: 'text', text: b.text }] : undefined,
    })),
  };
}

export function extractBlocksFromEditor(editor: Editor): Array<ParsedScriptBlock & { pos: number }> {
  const result: Array<ParsedScriptBlock & { pos: number }> = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'screenplayBlock') {
      const blockType = (node.attrs.blockType as ScreenplayBlockType) || 'action';
      result.push({
        blockType,
        text: node.textContent || '',
        pos,
      });
      return false;
    }
    return true;
  });
  return result;
}

export function serializeBlocksToFountain(blocks: ParsedScriptBlock[]): string {
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const prev = i > 0 ? blocks[i - 1] : null;
    const text = b.text.trim();
    if (!text) continue;

    if (b.blockType === 'sceneHeading') {
      if (out.length > 0) out.push('');
      const upper = text.toUpperCase();
      out.push(SCENE_PREFIX_REGEX.test(upper) ? upper : `.${upper}`);
      out.push('');
    } else if (b.blockType === 'action') {
      if (prev && (prev.blockType === 'dialogue' || prev.blockType === 'transition' || prev.blockType === 'action')) {
        out.push('');
      }
      out.push(text);
    } else if (b.blockType === 'character') {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      out.push(text.toUpperCase());
    } else if (b.blockType === 'parenthetical') {
      const wrapped = text.startsWith('(') ? text : `(${text})`;
      out.push(wrapped.endsWith(')') ? wrapped : `${wrapped})`);
    } else if (b.blockType === 'dialogue') {
      out.push(text);
    } else if (b.blockType === 'transition') {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      out.push(text.toUpperCase());
      out.push('');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function analyzeScreenplayStructure(editor: Editor): {
  scenes: SceneItem[];
  characters: CharacterItem[];
  estimatedPages: number;
  wordCount: number;
} {
  const blocks = extractBlocksFromEditor(editor);
  const scenes: SceneItem[] = [];
  const charMap = new Map<string, { count: number; firstPos: number }>();

  let lineUnits = 0;
  let wordCount = 0;

  for (const block of blocks) {
    const trimmed = block.text.trim();
    if (!trimmed) continue;

    wordCount += trimmed.split(/\s+/).length;
    const estLines = Math.max(1, Math.ceil(trimmed.length / (block.blockType === 'dialogue' ? 35 : 58)));

    if (isBlockSceneHeading(block)) {
      lineUnits += 2;
      const page = Math.max(1, Math.ceil(lineUnits / 52));
      const { cleanHeading } = extractSceneNumber(cleanSceneHeadingText(trimmed));
      scenes.push({
        id: `scene-${scenes.length + 1}`,
        index: scenes.length + 1,
        heading: cleanHeading,
        pos: block.pos,
        page,
      });
    } else if (block.blockType === 'character') {
      lineUnits += 2;
      const cleanName = trimmed
        .toUpperCase()
        .replace(/\s*\([^)]*\)\s*/g, '')
        .trim();
      if (cleanName) {
        const prev = charMap.get(cleanName);
        if (prev) {
          prev.count += 1;
        } else {
          charMap.set(cleanName, { count: 1, firstPos: block.pos });
        }
      }
    } else {
      lineUnits += estLines + (block.blockType === 'action' ? 1 : 0);
    }
  }

  const characters: CharacterItem[] = Array.from(charMap.entries())
    .map(([name, meta]) => ({ name, count: meta.count, firstPos: meta.firstPos }))
    .sort((a, b) => b.count - a.count);

  return {
    scenes,
    characters,
    estimatedPages: Math.max(1, Math.ceil(lineUnits / 52)),
    wordCount,
  };
}

export function searchScreenplayBlocks(editor: Editor, query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const blocks = extractBlocksFromEditor(editor);
  const matches: SearchMatch[] = [];
  let currentScene = 'Abertura';

  for (const b of blocks) {
    if (isBlockSceneHeading(b)) {
      currentScene = extractSceneNumber(cleanSceneHeadingText(b.text)).cleanHeading;
    }
    if (b.text.toLowerCase().includes(q)) {
      matches.push({
        pos: b.pos,
        blockType: b.blockType,
        snippet: b.text.trim().slice(0, 120),
        sceneHeading: currentScene,
      });
    }
  }
  return matches.slice(0, 60);
}

/**
 * Extracts the exact screenplay scene where the user's cursor is currently placed,
 * used by the Mentor IA "Analisar Cena Atual" quick action and scene-linked comments.
 */
export function getActiveSceneContext(editor: Editor): {
  sceneId: string;
  sceneHeading: string;
  sceneText: string;
} {
  const blocks = extractBlocksFromEditor(editor);
  if (blocks.length === 0) {
    return { sceneId: 'scene-1', sceneHeading: 'Cena Atual', sceneText: '' };
  }

  const cursorPos = editor.state.selection.from;

  let activeBlockIdx = 0;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].pos <= cursorPos) {
      activeBlockIdx = i;
    } else {
      break;
    }
  }

  let startIdx = 0;
  let sceneNumber = 0;
  for (let i = 0; i <= activeBlockIdx; i++) {
    if (isBlockSceneHeading(blocks[i])) {
      startIdx = i;
      sceneNumber += 1;
    }
  }

  let endIdx = blocks.length;
  for (let i = startIdx + 1; i < blocks.length; i++) {
    if (isBlockSceneHeading(blocks[i])) {
      endIdx = i;
      break;
    }
  }

  const slice = blocks.slice(startIdx, endIdx);
  const rawHeading =
    slice[0] && isBlockSceneHeading(slice[0])
      ? cleanSceneHeadingText(slice[0].text)
      : 'Cena Inicial';

  return {
    sceneId: `scene-${Math.max(1, sceneNumber)}`,
    sceneHeading: extractSceneNumber(rawHeading).cleanHeading,
    sceneText: serializeBlocksToFountain(slice),
  };
}
