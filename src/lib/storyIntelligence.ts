import {
  extractSceneNumber,
  isBlockSceneHeading,
  type ParsedScriptBlock,
} from './fountainUtils';
import type { ScreenplayBlockType } from '../types';

export type SceneSettingType = 'INT.' | 'EXT.' | 'INT./EXT.' | 'OUTRO';
export type SceneTimeOfDay = 'DIA' | 'NOITE' | 'MADRUGADA' | 'AMANHECER' | 'ENTARDECER' | 'OUTRO';

export interface SceneBreakdownCard {
  id: string;
  index: number;
  sceneNumber: string;
  heading: string;
  setting: SceneSettingType;
  location: string;
  timeOfDay: SceneTimeOfDay;
  synopsis: string;
  characters: string[];
  dialogueCount: number;
  wordCount: number;
  estimatedSeconds: number;
  page: number;
  pos: number;
  sceneText: string;
}

export interface CharacterDialogueReport {
  name: string;
  sceneCount: number;
  dialogueBlocks: number;
  wordCount: number;
  sharePercent: number;
  avgWordsPerBlock: number;
  partners: Array<{ name: string; sharedScenes: number }>;
  dialogues: Array<{ sceneNumber: string; sceneHeading: string; text: string; pos: number }>;
  firstPos: number;
}

export interface LocationBreakdownReport {
  location: string;
  setting: SceneSettingType;
  sceneCount: number;
  sceneNumbers: string[];
  estimatedSeconds: number;
  firstPos: number;
}

export interface CharacterRelationshipPair {
  characterA: string;
  characterB: string;
  sharedScenes: number;
}

export interface StoryIntelligenceReport {
  sceneCards: SceneBreakdownCard[];
  characterReports: CharacterDialogueReport[];
  locationReports: LocationBreakdownReport[];
  relationships: CharacterRelationshipPair[];
  summary: {
    totalScenes: number;
    totalPages: number;
    totalWords: number;
    totalSeconds: number;
    actionWords: number;
    dialogueWords: number;
    actionPercent: number;
    dialoguePercent: number;
    intCount: number;
    extCount: number;
    intExtCount: number;
    dayCount: number;
    nightCount: number;
    otherTimeCount: number;
    uniqueLocations: number;
    uniqueCharacters: number;
  };
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function parseSceneHeadingParts(rawHeading: string): {
  sceneNumber: string | null;
  cleanHeading: string;
  setting: SceneSettingType;
  location: string;
  timeOfDay: SceneTimeOfDay;
} {
  const { number, cleanHeading } = extractSceneNumber(rawHeading.toUpperCase());

  // Strip optional narrative prefixes like "PESADELO." or "FIM DO PESADELO."
  const stripped = cleanHeading
    .replace(/^(?:FIM\s+DO\s+)?(?:PESADELO|FLASHBACK|SONHO|MONTAGEM)\.?\s*/i, '')
    .trim();

  let setting: SceneSettingType = 'OUTRO';
  let rest = stripped;

  if (/^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?)/i.test(stripped)) {
    setting = 'INT./EXT.';
    rest = stripped.replace(/^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?)\s*/i, '');
  } else if (/^INT\.?/i.test(stripped)) {
    setting = 'INT.';
    rest = stripped.replace(/^INT\.?\s*/i, '');
  } else if (/^EXT\.?/i.test(stripped)) {
    setting = 'EXT.';
    rest = stripped.replace(/^EXT\.?\s*/i, '');
  }

  let timeOfDay: SceneTimeOfDay = 'OUTRO';
  let locationPart = rest;

  // Match trailing time of day separated by dash or dot (e.g. "- DIA", ". NOITE", "- MADRUGADA")
  const timeMatch = rest.match(/[\s.-]+(DIA|NOITE|MADRUGADA|AMANHECER|ENTARDECER|CREPÚSCULO|TARDE|DAY|NIGHT|DAWN|DUSK|CONTINUOUS|CONTÍNUO)\s*$/i);
  if (timeMatch) {
    const rawTime = timeMatch[1].toUpperCase();
    if (rawTime === 'DIA' || rawTime === 'DAY' || rawTime === 'TARDE') timeOfDay = 'DIA';
    else if (rawTime === 'NOITE' || rawTime === 'NIGHT') timeOfDay = 'NOITE';
    else if (rawTime === 'MADRUGADA') timeOfDay = 'MADRUGADA';
    else if (rawTime === 'AMANHECER' || rawTime === 'DAWN') timeOfDay = 'AMANHECER';
    else if (rawTime === 'ENTARDECER' || rawTime === 'CREPÚSCULO' || rawTime === 'DUSK')
      timeOfDay = 'ENTARDECER';
    else timeOfDay = 'OUTRO';

    locationPart = rest.slice(0, timeMatch.index).replace(/[\s.-]+$/, '').trim();
  }

  const location = locationPart || stripped || 'LOCAÇÃO NÃO ESPECIFICADA';
  return {
    sceneNumber: number,
    cleanHeading,
    setting,
    location,
    timeOfDay,
  };
}

function normalizeCharacterName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clean-room Story Intelligence analyzer inspired by Story Architect's
 * Scene Breakdown, Character Dialogue Report, Location Report, and Co-Appearance analytics.
 */
export function buildStoryIntelligence(
  blocks: Array<ParsedScriptBlock & { pos: number }>
): StoryIntelligenceReport {
  const sceneCards: SceneBreakdownCard[] = [];
  const charStats = new Map<
    string,
    {
      scenes: Set<string>;
      dialogueBlocks: number;
      wordCount: number;
      dialogues: Array<{ sceneNumber: string; sceneHeading: string; text: string; pos: number }>;
      firstPos: number;
    }
  >();
  const locationMap = new Map<
    string,
    {
      setting: SceneSettingType;
      sceneNumbers: string[];
      estimatedSeconds: number;
      firstPos: number;
    }
  >();
  const pairCounts = new Map<string, number>();

  let totalLineUnits = 0;
  let totalWords = 0;
  let actionWords = 0;
  let dialogueWords = 0;

  let currentScene: {
    id: string;
    index: number;
    sceneNumber: string;
    heading: string;
    setting: SceneSettingType;
    location: string;
    timeOfDay: SceneTimeOfDay;
    actionSnippets: string[];
    characters: Set<string>;
    dialogueCount: number;
    wordCount: number;
    lineUnits: number;
    page: number;
    pos: number;
    rawLines: string[];
  } | null = null;

  let activeCharacter: string | null = null;

  const flushScene = () => {
    if (!currentScene) return;
    // Industry rule of thumb: ~52 screenplay lines ≈ 1 page ≈ 60 seconds of screen time
    const estimatedSeconds = Math.max(10, Math.round((currentScene.lineUnits / 52) * 60));
    const sceneChars = Array.from(currentScene.characters);

    // Record character co-appearances within this scene
    for (let i = 0; i < sceneChars.length; i++) {
      for (let j = i + 1; j < sceneChars.length; j++) {
        const pair = [sceneChars[i], sceneChars[j]].sort().join('||');
        pairCounts.set(pair, (pairCounts.get(pair) || 0) + 1);
      }
    }

    const synopsis =
      currentScene.actionSnippets.join(' ').trim().slice(0, 210) ||
      'Cena sem descrição de ação registrada.';

    sceneCards.push({
      id: currentScene.id,
      index: currentScene.index,
      sceneNumber: currentScene.sceneNumber,
      heading: currentScene.heading,
      setting: currentScene.setting,
      location: currentScene.location,
      timeOfDay: currentScene.timeOfDay,
      synopsis,
      characters: sceneChars,
      dialogueCount: currentScene.dialogueCount,
      wordCount: currentScene.wordCount,
      estimatedSeconds,
      page: currentScene.page,
      pos: currentScene.pos,
      sceneText: currentScene.rawLines.join('\n'),
    });

    const locKey = currentScene.location;
    const prevLoc = locationMap.get(locKey);
    if (prevLoc) {
      prevLoc.sceneNumbers.push(currentScene.sceneNumber);
      prevLoc.estimatedSeconds += estimatedSeconds;
    } else {
      locationMap.set(locKey, {
        setting: currentScene.setting,
        sceneNumbers: [currentScene.sceneNumber],
        estimatedSeconds,
        firstPos: currentScene.pos,
      });
    }
  };

  for (const b of blocks) {
    const text = b.text.trim();
    if (!text) continue;

    const words = text.split(/\s+/).length;
    totalWords += words;

    const estLines = Math.max(1, Math.ceil(text.length / (b.blockType === 'dialogue' ? 35 : 58)));

    if (isBlockSceneHeading(b)) {
      flushScene();
      totalLineUnits += 2;
      const nextIndex = sceneCards.length + 1;
      const normalizedHeading = text.replace(/^\.\s*/, '').trim();
      const parts = parseSceneHeadingParts(normalizedHeading);
      const page = Math.max(1, Math.ceil(totalLineUnits / 52));

      currentScene = {
        id: `scene-${nextIndex}`,
        index: nextIndex,
        sceneNumber: parts.sceneNumber || String(nextIndex),
        heading: parts.cleanHeading,
        setting: parts.setting,
        location: parts.location,
        timeOfDay: parts.timeOfDay,
        actionSnippets: [],
        characters: new Set<string>(),
        dialogueCount: 0,
        wordCount: words,
        lineUnits: 2,
        page,
        pos: b.pos,
        rawLines: [normalizedHeading],
      };
      activeCharacter = null;
      continue;
    }

    // Ignore leading title/banner lines before the first scene heading so they don't create a duplicate scene #1
    if (!currentScene) {
      if (b.blockType === 'action') {
        actionWords += words;
        totalLineUnits += estLines + 1;
      } else {
        totalLineUnits += estLines;
      }
      continue;
    }

    currentScene.wordCount += words;
    currentScene.rawLines.push(text);

    if (b.blockType === 'action') {
      actionWords += words;
      totalLineUnits += estLines + 1;
      currentScene.lineUnits += estLines + 1;
      if (currentScene.actionSnippets.length < 2) {
        currentScene.actionSnippets.push(text);
      }
      activeCharacter = null;
    } else if (b.blockType === 'character') {
      totalLineUnits += 2;
      currentScene.lineUnits += 2;
      const cleanChar = normalizeCharacterName(text);
      if (cleanChar) {
        activeCharacter = cleanChar;
        currentScene.characters.add(cleanChar);
        const prev = charStats.get(cleanChar);
        if (prev) {
          prev.scenes.add(currentScene.id);
          prev.dialogueBlocks += 1;
        } else {
          charStats.set(cleanChar, {
            scenes: new Set([currentScene.id]),
            dialogueBlocks: 1,
            wordCount: 0,
            dialogues: [],
            firstPos: b.pos,
          });
        }
      }
    } else if (b.blockType === 'dialogue') {
      dialogueWords += words;
      totalLineUnits += estLines;
      currentScene.lineUnits += estLines;
      currentScene.dialogueCount += 1;
      if (activeCharacter) {
        const prev = charStats.get(activeCharacter);
        if (prev) {
          prev.wordCount += words;
          prev.dialogues.push({
            sceneNumber: currentScene.sceneNumber,
            sceneHeading: currentScene.heading,
            text,
            pos: b.pos,
          });
        }
      }
    } else {
      totalLineUnits += estLines;
      currentScene.lineUnits += estLines;
    }
  }

  flushScene();

  const totalDialogueWordsSafe = Math.max(1, dialogueWords);
  const characterReports: CharacterDialogueReport[] = Array.from(charStats.entries())
    .map(([name, stat]) => {
      const partners: Array<{ name: string; sharedScenes: number }> = [];
      pairCounts.forEach((sharedScenes, key) => {
        const [a, b] = key.split('||');
        if (a === name) partners.push({ name: b, sharedScenes });
        else if (b === name) partners.push({ name: a, sharedScenes });
      });
      partners.sort((a, b) => b.sharedScenes - a.sharedScenes);

      return {
        name,
        sceneCount: stat.scenes.size,
        dialogueBlocks: stat.dialogueBlocks,
        wordCount: stat.wordCount,
        sharePercent: Math.round((stat.wordCount / totalDialogueWordsSafe) * 100),
        avgWordsPerBlock:
          stat.dialogueBlocks > 0 ? Math.round(stat.wordCount / stat.dialogueBlocks) : 0,
        partners: partners.slice(0, 3),
        dialogues: stat.dialogues,
        firstPos: stat.firstPos,
      };
    })
    .sort((a, b) => b.wordCount - a.wordCount || b.dialogueBlocks - a.dialogueBlocks);

  const locationReports: LocationBreakdownReport[] = Array.from(locationMap.entries())
    .map(([location, info]) => ({
      location,
      setting: info.setting,
      sceneCount: info.sceneNumbers.length,
      sceneNumbers: info.sceneNumbers,
      estimatedSeconds: info.estimatedSeconds,
      firstPos: info.firstPos,
    }))
    .sort((a, b) => b.sceneCount - a.sceneCount || b.estimatedSeconds - a.estimatedSeconds);

  const relationships: CharacterRelationshipPair[] = Array.from(pairCounts.entries())
    .map(([key, sharedScenes]) => {
      const [characterA, characterB] = key.split('||');
      return { characterA, characterB, sharedScenes };
    })
    .sort((a, b) => b.sharedScenes - a.sharedScenes)
    .slice(0, 14);

  const intCount = sceneCards.filter((s) => s.setting === 'INT.').length;
  const extCount = sceneCards.filter((s) => s.setting === 'EXT.').length;
  const intExtCount = sceneCards.filter((s) => s.setting === 'INT./EXT.').length;

  const dayCount = sceneCards.filter(
    (s) => s.timeOfDay === 'DIA' || s.timeOfDay === 'AMANHECER' || s.timeOfDay === 'ENTARDECER'
  ).length;
  const nightCount = sceneCards.filter(
    (s) => s.timeOfDay === 'NOITE' || s.timeOfDay === 'MADRUGADA'
  ).length;
  const otherTimeCount = sceneCards.length - dayCount - nightCount;

  const totalActionDialogue = Math.max(1, actionWords + dialogueWords);
  const totalSeconds = sceneCards.reduce((sum, s) => sum + s.estimatedSeconds, 0);

  return {
    sceneCards,
    characterReports,
    locationReports,
    relationships,
    summary: {
      totalScenes: sceneCards.length,
      totalPages: Math.max(1, Math.ceil(totalLineUnits / 52)),
      totalWords,
      totalSeconds,
      actionWords,
      dialogueWords,
      actionPercent: Math.round((actionWords / totalActionDialogue) * 100),
      dialoguePercent: Math.round((dialogueWords / totalActionDialogue) * 100),
      intCount,
      extCount,
      intExtCount,
      dayCount,
      nightCount,
      otherTimeCount,
      uniqueLocations: locationReports.length,
      uniqueCharacters: characterReports.length,
    },
  };
}

// ============================================================================
// CLEAN-ROOM FINAL DRAFT (.FDX) XML IMPORTER & EXPORTER (100% Permissive)
// ============================================================================
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const FDX_TYPE_TO_BLOCK: Record<string, ScreenplayBlockType> = {
  'scene heading': 'sceneHeading',
  action: 'action',
  character: 'character',
  parenthetical: 'parenthetical',
  dialogue: 'dialogue',
  transition: 'transition',
  shot: 'sceneHeading',
};

const BLOCK_TO_FDX_TYPE: Record<ScreenplayBlockType, string> = {
  sceneHeading: 'Scene Heading',
  action: 'Action',
  character: 'Character',
  parenthetical: 'Parenthetical',
  dialogue: 'Dialogue',
  transition: 'Transition',
};

export function parseFdxToBlocks(xmlString: string): {
  title: string | null;
  blocks: ParsedScriptBlock[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('Arquivo .fdx inválido ou XML malformado.');
  }

  let title: string | null = null;
  const titlePageParagraphs = doc.querySelectorAll('TitlePage Content Paragraph');
  if (titlePageParagraphs.length > 0) {
    const candidate = (titlePageParagraphs[0].textContent || '').trim();
    if (candidate) title = candidate;
  }

  const contentParagraphs = doc.querySelectorAll('FinalDraft > Content > Paragraph');
  const fallbackParagraphs =
    contentParagraphs.length > 0 ? contentParagraphs : doc.querySelectorAll('Paragraph');

  const blocks: ParsedScriptBlock[] = [];
  fallbackParagraphs.forEach((p) => {
    const fdxType = (p.getAttribute('Type') || 'Action').toLowerCase();
    const blockType = FDX_TYPE_TO_BLOCK[fdxType] || 'action';
    const textNodes = p.querySelectorAll('Text');
    const text =
      textNodes.length > 0
        ? Array.from(textNodes)
            .map((n) => n.textContent || '')
            .join('')
            .trim()
        : (p.textContent || '').trim();

    if (text) {
      const sceneNum = p.getAttribute('Number');
      const finalText =
        blockType === 'sceneHeading' && sceneNum && !text.includes('#')
          ? `${text} #${sceneNum}#`
          : text;
      blocks.push({ blockType, text: finalText });
    }
  });

  if (blocks.length === 0) {
    throw new Error('Nenhum parágrafo de roteiro foi encontrado no arquivo .fdx.');
  }

  return { title, blocks };
}

export function serializeBlocksToFdx(
  title: string,
  authorName: string,
  blocks: ParsedScriptBlock[]
): string {
  const paragraphsXml = blocks
    .filter((b) => b.text.trim().length > 0)
    .map((b) => {
      const fdxType = BLOCK_TO_FDX_TYPE[b.blockType] || 'Action';
      if (b.blockType === 'sceneHeading') {
        const { number, cleanHeading } = extractSceneNumber(b.text.trim());
        const numAttr = number ? ` Number="${escapeXml(number)}"` : '';
        return `    <Paragraph Type="${fdxType}"${numAttr}>\n      <Text>${escapeXml(
          cleanHeading.toUpperCase()
        )}</Text>\n    </Paragraph>`;
      }
      const textVal =
        b.blockType === 'character' || b.blockType === 'transition'
          ? b.text.trim().toUpperCase()
          : b.text.trim();
      return `    <Paragraph Type="${fdxType}">\n      <Text>${escapeXml(textVal)}</Text>\n    </Paragraph>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <TitlePage>
    <Content>
      <Paragraph Alignment="Center" Type="General">
        <Text>${escapeXml(title.toUpperCase())}</Text>
      </Paragraph>
      <Paragraph Alignment="Center" Type="General">
        <Text>Escrito por ${escapeXml(authorName)}</Text>
      </Paragraph>
    </Content>
  </TitlePage>
  <Content>
${paragraphsXml}
  </Content>
</FinalDraft>
`;
}
