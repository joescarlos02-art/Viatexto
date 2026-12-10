import React, { useRef, useState } from 'react';

interface PanelSplitterProps {
  orientation: 'vertical' | 'horizontal';
  onResizeDelta: (deltaPx: number) => void;
  onReset: () => void;
  ariaLabel: string;
  currentValue?: number;
  minValue?: number;
  maxValue?: number;
}

/**
 * Adobe-style docked panel splitter with generous 8px hit zone, crisp 2px active blue highlight,
 * pointer capture for zero-lag dragging, double-click reset, and keyboard arrow support.
 */
export function PanelSplitter({
  orientation,
  onResizeDelta,
  onReset,
  ariaLabel,
  currentValue,
  minValue,
  maxValue,
}: PanelSplitterProps) {
  const [dragging, setDragging] = useState(false);
  const lastPosRef = useRef<number>(0);

  const isVertical = orientation === 'vertical';

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    lastPosRef.current = isVertical ? e.clientX : e.clientY;
    setDragging(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = isVertical ? 'col-resize' : 'row-resize';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const current = isVertical ? e.clientX : e.clientY;
    const delta = current - lastPosRef.current;
    if (delta !== 0) {
      lastPosRef.current = current;
      onResizeDelta(delta);
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 16;
    if (isVertical) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onResizeDelta(-step);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onResizeDelta(step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        onReset();
      }
    } else {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        onResizeDelta(-step);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        onResizeDelta(step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        onReset();
      }
    }
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={ariaLabel}
      aria-valuenow={currentValue}
      aria-valuemin={minValue}
      aria-valuemax={maxValue}
      tabIndex={0}
      title={`${ariaLabel} (arraste para redimensionar · clique duplo para restaurar)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className={`group relative shrink-0 select-none touch-none outline-none focus-visible:z-30 ${
        isVertical
          ? 'w-[5px] cursor-col-resize bg-[#DFD9CC] dark:bg-[#1E1E24]'
          : 'h-[5px] cursor-row-resize bg-[#DFD9CC] dark:bg-[#1E1E24]'
      }`}
    >
      {/* Expanded invisible hit area for effortless grabbing like Premiere Pro / After Effects */}
      <div
        className={`absolute z-20 ${
          isVertical ? 'inset-y-0 -left-1 -right-1' : 'inset-x-0 -top-1 -bottom-1'
        }`}
      />

      {/* Crisp center line that lights up in editorial bronze/gold on hover, focus, or active drag */}
      <div
        className={`absolute transition-colors duration-150 ${
          isVertical ? 'inset-y-0 left-[1.5px] w-[2px]' : 'inset-x-0 top-[1.5px] h-[2px]'
        } ${
          dragging
            ? 'bg-[#9A6B2F] dark:bg-[#D4A862]'
            : 'bg-transparent group-hover:bg-[#9A6B2F]/80 group-focus-visible:bg-[#9A6B2F] dark:group-hover:bg-[#D4A862]/80 dark:group-focus-visible:bg-[#D4A862]'
        }`}
      />

      {/* Subtle central grip dots */}
      <div
        className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center gap-[3px] transition-opacity duration-150 ${
          isVertical ? 'flex-col' : 'flex-row'
        } ${dragging ? 'opacity-100' : 'opacity-45 group-hover:opacity-100'}`}
      >
        <span
          className={`w-[3px] h-[3px] rounded-full ${
            dragging ? 'bg-white dark:bg-[#0B0B0D]' : 'bg-[#78746A] dark:bg-[#6E6A62] group-hover:bg-white dark:group-hover:bg-[#0B0B0D]'
          }`}
        />
        <span
          className={`w-[3px] h-[3px] rounded-full ${
            dragging ? 'bg-white dark:bg-[#0B0B0D]' : 'bg-[#78746A] dark:bg-[#6E6A62] group-hover:bg-white dark:group-hover:bg-[#0B0B0D]'
          }`}
        />
        <span
          className={`w-[3px] h-[3px] rounded-full ${
            dragging ? 'bg-white dark:bg-[#0B0B0D]' : 'bg-[#78746A] dark:bg-[#6E6A62] group-hover:bg-white dark:group-hover:bg-[#0B0B0D]'
          }`}
        />
      </div>
    </div>
  );
}

export type WorkspacePresetId = 'studio' | 'writing' | 'writers-room' | 'review';

export interface WorkspaceDockLayout {
  preset: WorkspacePresetId;
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  rightSplit: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  rightTopRatio: number; // 0.25 to 0.75
}

export const DEFAULT_DOCK_LAYOUT: WorkspaceDockLayout = {
  preset: 'studio',
  leftOpen: true,
  rightOpen: true,
  bottomOpen: false,
  rightSplit: false,
  leftWidth: 288,
  rightWidth: 356,
  bottomHeight: 168,
  rightTopRatio: 0.56,
};

export const WORKSPACE_PRESETS: Record<
  WorkspacePresetId,
  { label: string; description: string; layout: WorkspaceDockLayout }
> = {
  studio: {
    label: 'Estúdio Padrão',
    description: 'Sumário à esquerda, roteiro ao centro e Mentor à direita.',
    layout: { ...DEFAULT_DOCK_LAYOUT, preset: 'studio' },
  },
  writing: {
    label: 'Escrita Focada',
    description: 'Folha central em tela cheia sem distrações laterais.',
    layout: {
      ...DEFAULT_DOCK_LAYOUT,
      preset: 'writing',
      leftOpen: false,
      rightOpen: false,
      bottomOpen: false,
      rightSplit: false,
    },
  },
  'writers-room': {
    label: 'Sala de Roteiro',
    description: 'Sumário, Linha do Tempo inferior e painel direito dividido (Mentor + Notas).',
    layout: {
      preset: 'writers-room',
      leftOpen: true,
      rightOpen: true,
      bottomOpen: true,
      rightSplit: true,
      leftWidth: 268,
      rightWidth: 372,
      bottomHeight: 164,
      rightTopRatio: 0.55,
    },
  },
  review: {
    label: 'Revisão & Mentor',
    description: 'Painel do Mentor expandido com linha do tempo de cenas na base.',
    layout: {
      preset: 'review',
      leftOpen: true,
      rightOpen: true,
      bottomOpen: true,
      rightSplit: false,
      leftWidth: 248,
      rightWidth: 440,
      bottomHeight: 156,
      rightTopRatio: 0.56,
    },
  },
};

const LAYOUT_STORAGE_KEY = 'via_texto_adobe_dock_layout_v1';

export function loadSavedDockLayout(): WorkspaceDockLayout {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return DEFAULT_DOCK_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<WorkspaceDockLayout>;
    return {
      preset:
        parsed.preset && parsed.preset in WORKSPACE_PRESETS ? parsed.preset : 'studio',
      leftOpen: typeof parsed.leftOpen === 'boolean' ? parsed.leftOpen : true,
      rightOpen: typeof parsed.rightOpen === 'boolean' ? parsed.rightOpen : true,
      bottomOpen: typeof parsed.bottomOpen === 'boolean' ? parsed.bottomOpen : false,
      rightSplit: typeof parsed.rightSplit === 'boolean' ? parsed.rightSplit : false,
      leftWidth:
        typeof parsed.leftWidth === 'number'
          ? Math.min(480, Math.max(210, parsed.leftWidth))
          : DEFAULT_DOCK_LAYOUT.leftWidth,
      rightWidth:
        typeof parsed.rightWidth === 'number'
          ? Math.min(580, Math.max(260, parsed.rightWidth))
          : DEFAULT_DOCK_LAYOUT.rightWidth,
      bottomHeight:
        typeof parsed.bottomHeight === 'number'
          ? Math.min(360, Math.max(112, parsed.bottomHeight))
          : DEFAULT_DOCK_LAYOUT.bottomHeight,
      rightTopRatio:
        typeof parsed.rightTopRatio === 'number'
          ? Math.min(0.75, Math.max(0.25, parsed.rightTopRatio))
          : DEFAULT_DOCK_LAYOUT.rightTopRatio,
    };
  } catch {
    return DEFAULT_DOCK_LAYOUT;
  }
}

export function saveDockLayout(layout: WorkspaceDockLayout): void {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota errors
  }
}
