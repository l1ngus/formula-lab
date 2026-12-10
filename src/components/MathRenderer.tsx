import React, { useState } from 'react';
import {
  DifficultyMode,
  FormulaToken,
  PoolCard,
  SlotValidationStatus,
} from '../types/formula';
import {
  createSqrtOperatorToken,
  formatTokenLabel,
  isLeafTokenSlot,
  isPrefixFunctionToken,
} from '../utils/formulaEngine';
import {
  getFormulaDensity,
  groupFormulaForLayout,
} from '../utils/formulaLayout';

interface TokenGlyphProps {
  token: FormulaToken;
  size?: 'sm' | 'md' | 'lg';
  compact?: boolean;
  dense?: boolean;
}

const FUNCTION_PREFIXES = ['cos ', 'sin ', 'tg ', 'ctg ', 'ln ', 'lg ', 'log '];

/**
 * Renders an individual mathematical symbol with proper typographic levels
 * for subscripts, superscripts, Greek symbols, Δ prefixes, custom symbols, and operators.
 */
export const TokenGlyph: React.FC<TokenGlyphProps> = ({
  token,
  size = 'lg',
  compact = false,
  dense = false,
}) => {
  const sizeClasses =
    size === 'lg'
      ? dense
        ? 'text-sm sm:text-xl'
        : compact
          ? 'text-base sm:text-2xl'
          : 'text-lg sm:text-[26px]'
      : size === 'md'
        ? dense
          ? 'text-xs sm:text-base'
          : compact
            ? 'text-sm sm:text-lg'
            : 'text-base sm:text-xl'
        : 'text-xs sm:text-base';

  if (token.type === 'operator') {
    const raw = (token.value || '').trim();
    const displayOp = raw === '-' ? '−' : raw === '*' ? '·' : raw;
    return (
      <span
        className={`${sizeClasses} font-medium select-none leading-none tracking-tight whitespace-nowrap`}
      >
        {displayOp}
      </span>
    );
  }

  if (token.type === 'number') {
    return (
      <span
        className={`${sizeClasses} font-mono-tabular font-semibold select-none leading-none whitespace-nowrap`}
      >
        {token.value}
      </span>
    );
  }

  // Variable, subscript, or power
  const rawVal = token.value || '';
  const renderBase = () => {
    if (isPrefixFunctionToken(token)) {
      return <span className="not-italic font-sans font-semibold">{rawVal}</span>;
    }
    const matchedPrefix = FUNCTION_PREFIXES.find((pref) =>
      rawVal.startsWith(pref)
    );
    if (matchedPrefix) {
      const fnName = matchedPrefix.trim();
      const rest = rawVal.slice(matchedPrefix.length);
      return (
        <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
          <span className="not-italic font-sans font-medium">{fnName}</span>
          <span className="font-math italic font-medium">{rest}</span>
        </span>
      );
    }
    if (rawVal.startsWith('Δ') && rawVal.length > 1) {
      return (
        <span className="inline-flex items-baseline whitespace-nowrap">
          <span className="not-italic font-sans font-semibold mr-[1px]">Δ</span>
          <span className="font-math italic font-semibold">{rawVal.slice(1)}</span>
        </span>
      );
    }
    return <span className="font-math italic font-semibold">{rawVal}</span>;
  };

  const hasBothScripts = Boolean(token.sub && token.exp);

  return (
    <span
      className={`${sizeClasses} inline-flex ${
        hasBothScripts ? 'items-center' : 'items-baseline'
      } select-none leading-none whitespace-nowrap`}
    >
      {renderBase()}
      {hasBothScripts ? (
        <span className="inline-flex flex-col items-start justify-between ml-[0.07em] leading-none gap-[0.06em] translate-y-[0.04em]">
          <sup className="static text-[0.56em] not-italic font-mono-tabular font-bold leading-none pl-[0.06em]">
            {token.exp}
          </sup>
          <sub className="static text-[0.56em] not-italic font-sans font-semibold leading-none opacity-90">
            {token.sub}
          </sub>
        </span>
      ) : (
        <>
          {token.sub && (
            <sub className="text-[0.62em] not-italic font-sans font-semibold ml-[1.5px] leading-none relative -bottom-[0.22em] opacity-90">
              {token.sub}
            </sub>
          )}
          {token.exp && (
            <sup className="text-[0.60em] not-italic font-mono-tabular font-bold leading-none relative -top-[0.45em] ml-[1.5px]">
              {token.exp}
            </sup>
          )}
        </>
      )}
    </span>
  );
};

interface InteractiveFormulaCanvasProps {
  tokens: FormulaToken[];
  mode: DifficultyMode;
  placedCards: Record<string, PoolCard | undefined>;
  slotStatuses: Record<string, SlotValidationStatus | undefined>;
  activeEmptySlotId: string | null;
  onDropCardToSlot: (slotId: string, cardId: string, fromSlotId?: string) => void;
  onRemoveSlotCard: (slotId: string) => void;
  onSelectEmptySlot?: (slotId: string) => void;
  /** When true, renders in constructor/dashboard preview mode (shows slots with their expected tokens inside) */
  previewMode?: boolean;
  /** When true (e.g. Flashcard back face), renders tokens as a clean mathematical formula without dashed slot borders */
  cleanFormula?: boolean;
}

export const InteractiveFormulaCanvas: React.FC<InteractiveFormulaCanvasProps> = ({
  tokens,
  mode,
  placedCards,
  slotStatuses,
  activeEmptySlotId,
  onDropCardToSlot,
  onRemoveSlotCard,
  onSelectEmptySlot,
  previewMode = false,
  cleanFormula = false,
}) => {
  const [dragOverSlotId, setDragOverSlotId] = useState<string | null>(null);

  const density = getFormulaDensity(tokens, previewMode, cleanFormula);
  const isDense = density === 'dense' && !cleanFormula;
  const isCompactMobile = density !== 'normal';

  const handleDragOver = (e: React.DragEvent, slotId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverSlotId !== slotId) {
      setDragOverSlotId(slotId);
    }
  };

  const handleDragLeave = (slotId: string) => {
    if (dragOverSlotId === slotId) {
      setDragOverSlotId(null);
    }
  };

  const handleDrop = (e: React.DragEvent, targetSlotId: string) => {
    e.preventDefault();
    setDragOverSlotId(null);
    const cardId = e.dataTransfer.getData('text/plain');
    const fromSlotId = e.dataTransfer.getData('application/x-from-slot') || undefined;
    if (cardId) {
      onDropCardToSlot(targetSlotId, cardId, fromSlotId);
    }
  };

  const renderSlot = (
    slotId: string,
    expectedToken: FormulaToken,
    insideNested = false
  ) => {
    const isOperatorSlot = expectedToken.type === 'operator';
    const compactSlot = isCompactMobile || insideNested;
    const slotRadius = compactSlot ? 'rounded-[6px]' : 'rounded-[8px]';

    if (cleanFormula) {
      return (
        <span
          key={slotId}
          className="inline-flex items-center justify-center shrink-0 px-0.5 sm:px-1 text-[#141413] dark:text-[#F2F0E8]"
        >
          <TokenGlyph token={expectedToken} size="lg" compact={compactSlot} />
        </span>
      );
    }

    if (previewMode) {
      return (
        <span
          key={slotId}
          title={`Интерактивный слот (${
            isOperatorSlot ? 'знак' : 'символ'
          }: ${formatTokenLabel(expectedToken)})`}
          className={`inline-flex items-center justify-center shrink-0 ${
            isDense
              ? 'min-w-[28px] sm:min-w-[36px] h-[32px] sm:h-[38px] px-1 sm:px-1.5 mx-[1px] sm:mx-0.5'
              : compactSlot
                ? 'min-w-[32px] sm:min-w-[42px] h-[34px] sm:h-[42px] px-1.5 sm:px-2 mx-[1.5px] sm:mx-1'
                : 'min-w-[38px] sm:min-w-[46px] h-[38px] sm:h-[46px] px-2 sm:px-2.5 mx-0.5 sm:mx-1'
          } ${slotRadius} border border-dashed transition-[background-color,border-color] duration-140 ${
            isOperatorSlot
              ? 'border-amber-500/45 bg-amber-500/10 text-[#D97706] dark:text-[#F59E0B]'
              : 'border-[#2563EB]/45 dark:border-[#3B82F6]/45 bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA]'
          }`}
        >
          <TokenGlyph
            token={expectedToken}
            size="md"
            compact={compactSlot}
            dense={isDense}
          />
        </span>
      );
    }

    const placed = placedCards[slotId];
    const status: SlotValidationStatus = slotStatuses[slotId] || 'idle';
    const isTargetNext = activeEmptySlotId === slotId && !placed;
    const isDragOver = dragOverSlotId === slotId;

    // Default empty slot: Recessed Well
    let slotStyle = isOperatorSlot
      ? 'bg-amber-500/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] border border-dashed border-amber-500/35 text-[#D97706] dark:text-[#F59E0B] hover:border-amber-500/70'
      : 'recessed-slot text-[#9C9A92] dark:text-[#5E5D58] hover:border-[#2563EB]/50 dark:hover:border-[#3B82F6]/50';

    if (isDragOver) {
      slotStyle =
        'border border-[#2563EB] dark:border-[#3B82F6] bg-blue-500/15 ring-2 ring-blue-500/30 scale-[1.04]';
    } else if (placed) {
      const placedIsOp = placed.token.type === 'operator';
      if (status === 'correct') {
        slotStyle =
          'border border-[#059669] dark:border-[#10B981] bg-emerald-500/15 text-[#059669] dark:text-[#34D399] shadow-[0_1px_2px_rgba(0,0,0,0.05)]';
      } else if (status === 'wrong') {
        slotStyle =
          'border border-[#E11D48] dark:border-[#F43F5E] bg-rose-500/15 text-[#E11D48] dark:text-[#FB7185] animate-shake shadow-[0_1px_2px_rgba(0,0,0,0.05)]';
      } else if (placedIsOp) {
        slotStyle =
          'border border-amber-500/35 bg-amber-500/10 dark:bg-amber-500/12 text-[#B45309] dark:text-[#FBBF24] shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:border-amber-500/60 animate-slot-pop';
      } else {
        // Placed variable/number (Cobalt Precision accent + tactile surface)
        slotStyle =
          'border border-[#2563EB]/45 dark:border-[#3B82F6]/50 bg-blue-500/10 dark:bg-blue-500/14 text-[#141413] dark:text-[#F2F0E8] shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:border-[#2563EB] dark:hover:border-[#3B82F6] animate-slot-pop';
      }
    } else if (isTargetNext) {
      slotStyle =
        'bg-blue-500/10 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] border border-blue-500 ring-2 ring-blue-500/30 text-[#2563EB] dark:text-[#3B82F6]';
    }

    const sizeDimensions = isOperatorSlot
      ? isDense
        ? 'min-w-[23px] sm:min-w-[32px] h-[32px] sm:h-[38px] px-0.5 sm:px-1.5'
        : compactSlot
          ? 'min-w-[25px] sm:min-w-[42px] h-[34px] sm:h-[46px] px-1 sm:px-2'
          : 'min-w-[32px] sm:min-w-[44px] h-[38px] sm:h-[48px] px-1.5 sm:px-2'
      : isDense
        ? 'min-w-[28px] sm:min-w-[40px] h-[34px] sm:h-[42px] px-1 sm:px-2'
        : compactSlot
          ? 'min-w-[30px] sm:min-w-[50px] h-[34px] sm:h-[50px] px-1 sm:px-2.5'
          : 'min-w-[38px] sm:min-w-[54px] h-[40px] sm:h-[52px] px-2 sm:px-3';

    const slotMargin = isDense ? 'mx-[1px] sm:mx-[2px]' : 'mx-[1px] sm:mx-1';

    return (
      <button
        key={slotId}
        type="button"
        data-testid={`formula-slot-${slotId}`}
        aria-label={
          placed
            ? `Слот заполнен: ${formatTokenLabel(placed.token)}. Нажмите, чтобы убрать`
            : isOperatorSlot
              ? 'Пустой слот для знака операции'
              : 'Пустой слот для символа'
        }
        draggable={Boolean(placed && status === 'idle')}
        onDragStart={(e) => {
          if (!placed) return;
          e.dataTransfer.setData('text/plain', placed.cardId);
          e.dataTransfer.setData('application/x-from-slot', slotId);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => handleDragOver(e, slotId)}
        onDragLeave={() => handleDragLeave(slotId)}
        onDrop={(e) => handleDrop(e, slotId)}
        onClick={() => {
          if (placed) {
            if (status !== 'correct') {
              onRemoveSlotCard(slotId);
            }
          } else if (onSelectEmptySlot) {
            onSelectEmptySlot(slotId);
          }
        }}
        className={`relative inline-flex items-center justify-center shrink-0 ${sizeDimensions} ${slotMargin} my-0.5 ${slotRadius} transition-[transform,opacity,background-color,border-color,box-shadow] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] ${slotStyle}`}
      >
        {placed ? (
          <TokenGlyph
            token={placed.token}
            size="lg"
            compact={compactSlot}
            dense={isDense}
          />
        ) : (
          <span className="text-[11px] sm:text-xs font-mono-tabular opacity-65 select-none">
            {isOperatorSlot ? '◦' : '?'}
          </span>
        )}
      </button>
    );
  };

  const renderTokenNode = (
    token: FormulaToken,
    insideNested = false
  ): React.ReactNode => {
    if (token.type === 'fraction') {
      return (
        <div
          key={token.id}
          className={`inline-flex flex-col items-center justify-center align-middle ${
            isDense ? 'mx-0.5 sm:mx-1' : 'mx-0.5 sm:mx-2'
          } my-0.5 shrink-0`}
        >
          {/* Numerator: always single-row flex-nowrap so fraction never breaks internally */}
          <div
            className={`flex flex-nowrap items-center justify-center gap-0.5 ${
              isDense
                ? 'px-0.5 sm:px-1.5 pb-1 min-h-[34px] sm:min-h-[44px]'
                : 'px-1 sm:px-2 pb-1 sm:pb-1.5 min-h-[38px] sm:min-h-[52px]'
            }`}
          >
            {(token.numerator || []).map((child) =>
              renderTokenNode(child, true)
            )}
          </div>
          <div className="w-full h-[2px] sm:h-[2.5px] bg-[#141413] dark:bg-[#F2F0E8] rounded-full" />
          {/* Denominator: always single-row flex-nowrap */}
          <div
            className={`flex flex-nowrap items-center justify-center gap-0.5 ${
              isDense
                ? 'px-0.5 sm:px-1.5 pt-1 min-h-[34px] sm:min-h-[44px]'
                : 'px-1 sm:px-2 pt-1 sm:pt-1.5 min-h-[38px] sm:min-h-[52px]'
            }`}
          >
            {(token.denominator || []).map((child) =>
              renderTokenNode(child, true)
            )}
          </div>
        </div>
      );
    }

    if (token.type === 'sqrt') {
      const sqrtOpToken = createSqrtOperatorToken(token.id);
      return (
        <div
          key={token.id}
          className={`inline-flex items-stretch align-middle ${
            isDense ? 'mx-0.5 sm:mx-1' : 'mx-0.5 sm:mx-1.5'
          } my-0.5 shrink-0`}
        >
          {mode === 'hard' ? (
            <div className="inline-flex items-center mr-0.5 sm:mr-1">
              {renderSlot(sqrtOpToken.id, sqrtOpToken, true)}
            </div>
          ) : (
            <span
              className="inline-flex items-center select-none text-[#141413] dark:text-[#F2F0E8] -mr-[1px]"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 22 54"
                className={`${
                  isDense
                    ? 'w-3.5 sm:w-4 h-[34px] sm:h-[44px]'
                    : 'w-4 sm:w-5 h-[38px] sm:h-[52px]'
                } stroke-current fill-none`}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 2 32 L 7 32 L 13 48 L 21 2" />
              </svg>
            </span>
          )}
          <div
            className={`inline-flex flex-nowrap items-center gap-0.5 border-t-[2px] sm:border-t-[2.5px] border-[#141413] dark:border-[#F2F0E8] ${
              isDense
                ? 'pt-1 px-1 sm:px-1.5 min-h-[34px] sm:min-h-[44px]'
                : 'pt-1 sm:pt-1.5 px-1 sm:px-2.5 min-h-[38px] sm:min-h-[52px]'
            }`}
          >
            {(token.radicand || []).map((child) =>
              renderTokenNode(child, true)
            )}
          </div>
        </div>
      );
    }

    if (isLeafTokenSlot(token, mode)) {
      return renderSlot(token.id, token, insideNested);
    }

    // Static visible operator in Basic mode (or parentheses in either mode)
    const raw = (token.value || '').trim();
    const displayOp = raw === '-' ? '−' : raw === '*' ? '·' : raw;
    return (
      <span
        key={token.id}
        className={`inline-flex items-center justify-center shrink-0 ${
          isDense
            ? 'px-0.5 sm:px-1 text-sm sm:text-xl'
            : isCompactMobile || insideNested
              ? 'px-0.5 sm:px-1.5 text-base sm:text-2xl'
              : 'px-1 sm:px-2 text-xl sm:text-3xl'
        } font-medium text-[#63625E] dark:text-[#9E9C94] select-none`}
      >
        {displayOp}
      </span>
    );
  };

  const sideGroups = groupFormulaForLayout(tokens);

  return (
    <div
      data-formula-scroll="true"
      className="w-full overflow-x-auto touch-pan-x custom-scrollbar py-2 sm:py-4 px-1 sm:px-2"
      role="region"
      aria-label="Интерактивное полотно формулы"
    >
      <div className="min-w-min w-full flex flex-wrap items-center justify-center gap-x-1 gap-y-2.5 sm:gap-y-3">
        {sideGroups.map((sideSegments, sideIdx) => (
          <div
            key={`side-${sideIdx}`}
            className="inline-flex flex-wrap items-center justify-center gap-x-0.5 gap-y-2"
          >
            {sideSegments.map((seg, segIdx) => (
              <div
                key={`seg-${sideIdx}-${segIdx}`}
                className="inline-flex flex-nowrap items-center justify-center shrink-0"
              >
                {seg.map((t) => renderTokenNode(t, false))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
