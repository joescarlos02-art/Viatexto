import { Node, mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import type { ScreenplayBlockType } from '../types';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    screenplayBlock: {
      setScreenplayBlockType: (blockType: ScreenplayBlockType) => ReturnType;
      cycleScreenplayBlockType: (reverse?: boolean) => ReturnType;
    };
  }
}

export const BLOCK_TYPE_META: Record<
  ScreenplayBlockType,
  { label: string; shortLabel: string; shortcut: string; placeholder: string }
> = {
  sceneHeading: {
    label: 'Cabeçalho de Cena',
    shortLabel: 'Cena',
    shortcut: 'Ctrl+1',
    placeholder: 'INT. LOCAÇÃO - DIA',
  },
  action: {
    label: 'Ação',
    shortLabel: 'Ação',
    shortcut: 'Ctrl+2',
    placeholder: 'Descreva a ação visual da cena...',
  },
  character: {
    label: 'Personagem',
    shortLabel: 'Personagem',
    shortcut: 'Ctrl+3',
    placeholder: 'NOME DO PERSONAGEM',
  },
  parenthetical: {
    label: 'Parênteses',
    shortLabel: 'Parênteses',
    shortcut: 'Ctrl+4',
    placeholder: '(rubrica breve)',
  },
  dialogue: {
    label: 'Diálogo',
    shortLabel: 'Diálogo',
    shortcut: 'Ctrl+5',
    placeholder: 'Fala do personagem...',
  },
  transition: {
    label: 'Transição',
    shortLabel: 'Transição',
    shortcut: 'Ctrl+6',
    placeholder: 'CORTE PARA:',
  },
};

const TAB_NEXT: Record<ScreenplayBlockType, ScreenplayBlockType> = {
  sceneHeading: 'action',
  action: 'character',
  character: 'parenthetical',
  parenthetical: 'dialogue',
  dialogue: 'parenthetical',
  transition: 'sceneHeading',
};

const TAB_PREV: Record<ScreenplayBlockType, ScreenplayBlockType> = {
  sceneHeading: 'transition',
  action: 'sceneHeading',
  character: 'action',
  parenthetical: 'character',
  dialogue: 'character',
  transition: 'action',
};

const ENTER_NEXT: Record<ScreenplayBlockType, ScreenplayBlockType> = {
  sceneHeading: 'action',
  action: 'action',
  character: 'dialogue',
  parenthetical: 'dialogue',
  dialogue: 'action',
  transition: 'sceneHeading',
};

const AUTO_SCENE_REGEX = /^(INT\.|EXT\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.)/i;
const AUTO_TRANSITION_REGEX = /^(FADE IN:|FADE OUT\.|CUT TO:|CORTE PARA:|CORTE SECO:|FUSÃO PARA:)$/i;

/**
 * WriterDuet-inspired fluid TipTap screenplay block node.
 * Handles dynamic Tab/Enter element cycling, smart auto-formatting on Enter,
 * and Ctrl/Cmd+1..6 instant element switching while syncing seamlessly over Yjs.
 */
export const ScreenplayBlock = Node.create({
  name: 'screenplayBlock',
  group: 'block',
  content: 'inline*',
  priority: 1000,

  addAttributes() {
    return {
      blockType: {
        default: 'action' as ScreenplayBlockType,
        parseHTML: (el) => (el.getAttribute('data-script-type') as ScreenplayBlockType) || 'action',
        renderHTML: (attrs) => ({
          'data-script-type': attrs.blockType || 'action',
        }),
      },
      isBold: {
        default: true,
        parseHTML: (el) => el.getAttribute('data-character-bold') !== 'false',
        renderHTML: (attrs) => ({
          'data-character-bold': attrs.isBold !== false ? 'true' : 'false',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'p[data-script-type]' }, { tag: 'p' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['p', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setScreenplayBlockType:
        (blockType: ScreenplayBlockType) =>
        ({ commands }) => {
          return commands.updateAttributes('screenplayBlock', { blockType });
        },

      cycleScreenplayBlockType:
        (reverse = false) =>
        ({ state, commands }) => {
          const { $from } = state.selection;
          const current = ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action';
          const next = reverse ? TAB_PREV[current] : TAB_NEXT[current];
          return commands.updateAttributes('screenplayBlock', { blockType: next });
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'screenplayBlock') return false;
        const current = ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action';
        const text = $from.parent.textContent.trim();

        // WriterDuet-style smart Tab: if empty action -> character; if empty character -> transition;
        // if character with text -> move to next line as parenthetical or cycle current if empty
        if (current === 'character' && text.length > 0) {
          return editor
            .chain()
            .splitBlock()
            .updateAttributes('screenplayBlock', { blockType: 'parenthetical' })
            .insertContent('()')
            .command(({ tr, dispatch }) => {
              const pos = Math.max(1, tr.selection.from - 1);
              if (dispatch) {
                tr.setSelection(TextSelection.create(tr.doc, pos));
              }
              return true;
            })
            .run();
        }
        if (current === 'dialogue' && text.length === 0) {
          return editor.commands.setScreenplayBlockType('parenthetical');
        }
        if (current === 'parenthetical' && text.length === 0) {
          return editor.commands.setScreenplayBlockType('action');
        }
        if (current === 'character' && text.length === 0) {
          return editor.commands.setScreenplayBlockType('transition');
        }
        return editor.commands.cycleScreenplayBlockType(false);
      },

      'Shift-Tab': ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'screenplayBlock') return false;
        return editor.commands.cycleScreenplayBlockType(true);
      },

      Enter: ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'screenplayBlock') return false;

        const current = ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action';
        const text = $from.parent.textContent.trim();

        // Double-Enter on empty non-action block gracefully resets back to Action (or Character from empty Dialogue)
        if (!text) {
          if (current === 'dialogue') {
            return editor.commands.setScreenplayBlockType('action');
          }
          if (current === 'action') {
            return editor.commands.setScreenplayBlockType('character');
          }
          if (current !== 'sceneHeading') {
            return editor.commands.setScreenplayBlockType('action');
          }
        }

        // Auto-promote Action lines starting with INT./EXT. or known Transitions
        let effectiveCurrent = current;
        if (current === 'action' && AUTO_SCENE_REGEX.test(text)) {
          editor.commands.setScreenplayBlockType('sceneHeading');
          effectiveCurrent = 'sceneHeading';
        } else if (current === 'action' && AUTO_TRANSITION_REGEX.test(text)) {
          editor.commands.setScreenplayBlockType('transition');
          effectiveCurrent = 'transition';
        }

        const nextType = ENTER_NEXT[effectiveCurrent];
        return editor
          .chain()
          .splitBlock()
          .updateAttributes('screenplayBlock', { blockType: nextType })
          .run();
      },

      Space: ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'screenplayBlock') return false;
        const current = ($from.parent.attrs.blockType as ScreenplayBlockType) || 'action';
        if (current === 'action') {
          const text = $from.parent.textContent.trim();
          if (AUTO_SCENE_REGEX.test(text)) {
            editor.commands.setScreenplayBlockType('sceneHeading');
          }
        }
        return false;
      },

      'Mod-1': ({ editor }) => editor.commands.setScreenplayBlockType('sceneHeading'),
      'Mod-2': ({ editor }) => editor.commands.setScreenplayBlockType('action'),
      'Mod-3': ({ editor }) => editor.commands.setScreenplayBlockType('character'),
      'Mod-4': ({ editor }) => editor.commands.setScreenplayBlockType('parenthetical'),
      'Mod-5': ({ editor }) => editor.commands.setScreenplayBlockType('dialogue'),
      'Mod-6': ({ editor }) => editor.commands.setScreenplayBlockType('transition'),
      'Alt-b': ({ editor }) => {
        const { $from } = editor.state.selection;
        if ($from.parent.type.name !== 'screenplayBlock') return false;
        const current = ($from.parent.attrs.blockType as ScreenplayBlockType);
        if (current === 'character') {
          const currentBold = $from.parent.attrs.isBold ?? true;
          return editor.commands.updateAttributes('screenplayBlock', { isBold: !currentBold });
        }
        return false;
      },
    };
  },
});
