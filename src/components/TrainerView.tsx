import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  Sigma,
  Type,
  X,
  XCircle,
} from 'lucide-react';
import {
  DifficultyMode,
  FormulaModule,
  PoolCard,
  SlotValidationStatus,
  TrainingMode,
} from '../types/formula';
import {
  computeFlashcardExitVector,
  extractSlots,
  findBestHintCard,
  FlashcardExitVector,
  formatTokenLabel,
  generateCardPool,
  getFirstEmptySlotId,
  splitCardPool,
  stepFlashcardDeck,
  validatePlacement,
} from '../utils/formulaEngine';
import { shouldCompactDifficultyToggle } from '../utils/formulaLayout';
import { InteractiveFormulaCanvas, TokenGlyph } from './MathRenderer';
import { FlashcardDeck, FlashcardTransitionMeta } from './FlashcardDeck';

interface TrainerViewProps {
  module: FormulaModule;
  initialFormulaIndex?: number;
  trainingMode: TrainingMode;
  onChangeTrainingMode: (mode: TrainingMode) => void;
  difficulty: DifficultyMode;
  onChangeDifficulty: (mode: DifficultyMode) => void;
  onBackToModules: () => void;
  onOpenConstructorForModule: (moduleId: string) => void;
}

export const TrainerView: React.FC<TrainerViewProps> = ({
  module,
  initialFormulaIndex = 0,
  trainingMode,
  onChangeTrainingMode,
  difficulty,
  onChangeDifficulty,
  onBackToModules,
  onOpenConstructorForModule,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(initialFormulaIndex);
  const [placedCards, setPlacedCards] = useState<Record<string, PoolCard | undefined>>({});
  const [slotStatuses, setSlotStatuses] = useState<
    Record<string, SlotValidationStatus | undefined>
  >({});
  const [preferredEmptySlotId, setPreferredEmptySlotId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'idle' | 'success' | 'error' | 'incomplete';
    message: string;
  }>({ type: 'idle', message: '' });
  const [sessionCompletedCount, setSessionCompletedCount] = useState<number>(0);
  const [attemptsCount, setAttemptsCount] = useState<number>(0);
  const [isModuleFinished, setIsModuleFinished] = useState<boolean>(false);
  const [shuffleKey, setShuffleKey] = useState<number>(1);

  // Flashcard state
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [deckTransition, setDeckTransition] = useState<FlashcardTransitionMeta>({
    kind: 'next',
    exitVector: { x: -460, y: -18, rotate: -11 },
    promoteProgress: 0,
  });
  const [edgeBumpSeq, setEdgeBumpSeq] = useState<number>(0);
  const [activeKeyHint, setActiveKeyHint] = useState<'prev' | 'next' | null>(
    null
  );
  const keyHintTimerRef = useRef<number | null>(null);

  const timersRef = useRef<number[]>([]);

  // Space-aware compact mode for difficulty-toggle: hide text labels leaving only symbols when tight
  const topRowRef = useRef<HTMLDivElement | null>(null);
  const difficultyToggleRef = useRef<HTMLDivElement | null>(null);
  const topRowActionsRef = useRef<HTMLDivElement | null>(null);
  const fullToggleWidthRef = useRef<number>(0);
  const isDifficultyCompactRef = useRef<boolean>(false);
  const [isDifficultyCompact, setIsDifficultyCompact] = useState<boolean>(false);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearTimers();
      if (keyHintTimerRef.current !== null) {
        window.clearTimeout(keyHintTimerRef.current);
      }
    };
  }, []);

  const currentFormula = module.formulas[currentIndex] || module.formulas[0];

  const slots = useMemo(() => {
    if (!currentFormula) return [];
    return extractSlots(currentFormula.tokens, difficulty);
  }, [currentFormula, difficulty]);

  const poolCards = useMemo(() => {
    if (!currentFormula) return [];
    const seed =
      currentFormula.id
        .split('')
        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0) +
      shuffleKey * 17 +
      (difficulty === 'hard' ? 101 : 7);
    return generateCardPool(currentFormula.tokens, difficulty, seed);
  }, [currentFormula, difficulty, shuffleKey]);

  const { symbolCards, operatorCards } = useMemo(
    () => splitCardPool(poolCards),
    [poolCards]
  );

  useEffect(() => {
    clearTimers();
    setPlacedCards({});
    setSlotStatuses({});
    setPreferredEmptySlotId(null);
    setFeedback({ type: 'idle', message: '' });
    setIsFlipped(false);
  }, [currentIndex, difficulty, trainingMode, currentFormula?.id]);

  // Measure available width in the builder task top row and hide difficulty-toggle text when tight
  useLayoutEffect(() => {
    if (trainingMode !== 'builder' || isModuleFinished || !currentFormula) {
      return;
    }

    const rowEl = topRowRef.current;
    const toggleEl = difficultyToggleRef.current;
    const actionsEl = topRowActionsRef.current;
    if (!rowEl || !toggleEl || !actionsEl) return;

    let cancelled = false;

    const evaluateFit = () => {
      if (cancelled) return;
      if (!isDifficultyCompactRef.current) {
        const measuredFull = toggleEl.getBoundingClientRect().width;
        if (measuredFull > 0) {
          fullToggleWidthRef.current = measuredFull;
        }
      }

      const rowWidth = rowEl.getBoundingClientRect().width;
      const actionsWidth = actionsEl.getBoundingClientRect().width;
      const nextCompact = shouldCompactDifficultyToggle({
        rowWidth,
        actionsWidth,
        fullToggleWidth: fullToggleWidthRef.current,
        gapPx: 12,
      });

      if (nextCompact !== isDifficultyCompactRef.current) {
        isDifficultyCompactRef.current = nextCompact;
        setIsDifficultyCompact(nextCompact);
      }
    };

    evaluateFit();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            evaluateFit();
          })
        : null;

    if (ro) {
      ro.observe(rowEl);
      ro.observe(actionsEl);
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        evaluateFit();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [trainingMode, isModuleFinished, currentFormula?.id, currentFormula?.unit]);

  // Refresh full expanded width whenever toggle expands back to text+symbols
  useLayoutEffect(() => {
    if (isDifficultyCompact) return;
    const toggleEl = difficultyToggleRef.current;
    if (!toggleEl) return;
    const measuredFull = toggleEl.getBoundingClientRect().width;
    if (measuredFull > 0) {
      fullToggleWidthRef.current = measuredFull;
    }
  }, [isDifficultyCompact, difficulty]);

  const flashKeyHint = (key: 'prev' | 'next') => {
    if (keyHintTimerRef.current !== null) {
      window.clearTimeout(keyHintTimerRef.current);
    }
    setActiveKeyHint(key);
    keyHintTimerRef.current = window.setTimeout(() => {
      setActiveKeyHint(null);
      keyHintTimerRef.current = null;
    }, 150);
  };

  const handleFlashcardStep = (
    direction: 'next' | 'prev',
    customExitVector?: FlashcardExitVector,
    promoteProgress: number = 0
  ) => {
    clearTimers();
    if (direction === 'prev' && currentIndex === 0) {
      setEdgeBumpSeq((seq) => seq + 1);
      return;
    }

    const nextMeta: FlashcardTransitionMeta =
      direction === 'prev'
        ? {
            kind: 'prev',
            exitVector: { x: 0, y: 6, rotate: 0 },
            promoteProgress: 0,
          }
        : {
            kind: 'next',
            exitVector: customExitVector || computeFlashcardExitVector('left'),
            promoteProgress,
          };

    setDeckTransition(nextMeta);
    const res = stepFlashcardDeck(
      currentIndex,
      module.formulas.length,
      direction
    );
    setIsFlipped(res.isFlipped);
    if (res.isFinished) {
      setIsModuleFinished(true);
    } else {
      setCurrentIndex(res.nextIndex);
    }
  };

  const handleJumpToFormula = (targetIdx: number) => {
    if (targetIdx === currentIndex) return;
    clearTimers();
    setDeckTransition({
      kind: 'jump',
      exitVector: { x: 0, y: -8, rotate: 0 },
      promoteProgress: 0,
    });
    setCurrentIndex(targetIdx);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (preferredEmptySlotId) {
          setPreferredEmptySlotId(null);
        }
        return;
      }

      if (trainingMode === 'flashcards' && !isModuleFinished) {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target?.isContentEditable
        ) {
          return;
        }

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          flashKeyHint('next');
          handleFlashcardStep('next');
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          flashKeyHint('prev');
          handleFlashcardStep('prev');
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          setIsFlipped((prev) => !prev);
        } else if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
          const isOtherInteractive =
            target &&
            (target.tagName === 'BUTTON' || target.tagName === 'A') &&
            target.getAttribute('data-testid') !== 'flashcard-surface';
          if (isOtherInteractive) return;
          e.preventDefault();
          setIsFlipped((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!currentFormula) {
    return (
      <div className="max-w-3xl mx-auto py-3 sm:py-8 px-3 sm:px-6 w-full min-w-0">
        <div className="flex items-center justify-between gap-2 mb-6">
          <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#141413] dark:text-[#F2F0E8] truncate select-text">
            {module.title}
          </h1>
          <button
            type="button"
            onClick={onBackToModules}
            data-testid="trainer-back-btn"
            aria-label="Вернуться к модулям"
            title="Вернуться к модулям"
            className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] px-2.5 sm:px-3 rounded-[10px] text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Назад</span>
          </button>
        </div>

        <div className="max-w-xl mx-auto py-12 px-4 text-center">
          <p className="text-sm text-[#63625E] dark:text-[#9E9C94] mb-4">
            В модуле «{module.title}» пока нет формул.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onBackToModules}
              className="tactile-key min-h-[40px] px-4 py-2 text-xs font-medium rounded-[10px]"
            >
              Назад
            </button>
            <button
              type="button"
              onClick={() => onOpenConstructorForModule(module.id)}
              className="btn-ink min-h-[40px] px-4 py-2 text-xs font-semibold rounded-[10px]"
            >
              Добавить формулу
            </button>
          </div>
        </div>
      </div>
    );
  }

  const placedCardIds = new Set(
    Object.values(placedCards)
      .filter((c): c is PoolCard => Boolean(c))
      .map((c) => c.cardId)
  );

  const firstEmptySlotId = getFirstEmptySlotId(slots, placedCards);
  const activeEmptySlotId =
    preferredEmptySlotId && !placedCards[preferredEmptySlotId]
      ? preferredEmptySlotId
      : firstEmptySlotId;

  const handleCardClickFromPool = (card: PoolCard) => {
    if (feedback.type === 'success') return;
    if (placedCardIds.has(card.cardId)) return;

    const category = card.token.type === 'operator' ? 'operator' : 'symbol';
    const targetSlotId =
      preferredEmptySlotId && !placedCards[preferredEmptySlotId]
        ? preferredEmptySlotId
        : getFirstEmptySlotId(slots, placedCards, category);

    if (!targetSlotId) return;

    setPlacedCards((prev) => ({
      ...prev,
      [targetSlotId]: card,
    }));
    setSlotStatuses((prev) => ({
      ...prev,
      [targetSlotId]: 'idle',
    }));
    setPreferredEmptySlotId(null);
    if (feedback.type !== 'idle') {
      setFeedback({ type: 'idle', message: '' });
    }
  };

  const handleDropCardToSlot = (
    targetSlotId: string,
    cardId: string,
    fromSlotId?: string
  ) => {
    if (feedback.type === 'success') return;
    const card = poolCards.find((c) => c.cardId === cardId);
    if (!card) return;

    setPlacedCards((prev) => {
      const next = { ...prev };
      const existingAtTarget = next[targetSlotId];

      if (fromSlotId && fromSlotId !== targetSlotId) {
        next[fromSlotId] = existingAtTarget;
      } else if (!fromSlotId) {
        for (const [sId, c] of Object.entries(next)) {
          if (c?.cardId === cardId) {
            delete next[sId];
          }
        }
      }

      next[targetSlotId] = card;
      return next;
    });

    setSlotStatuses((prev) => ({
      ...prev,
      [targetSlotId]: 'idle',
      ...(fromSlotId ? { [fromSlotId]: 'idle' } : {}),
    }));
    setPreferredEmptySlotId(null);
    setFeedback({ type: 'idle', message: '' });
  };

  const handleRemoveSlotCard = (slotId: string) => {
    if (feedback.type === 'success') return;
    setPlacedCards((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setSlotStatuses((prev) => ({
      ...prev,
      [slotId]: 'idle',
    }));
    setPreferredEmptySlotId(slotId);
    setFeedback({ type: 'idle', message: '' });
  };

  const handleResetCurrent = () => {
    clearTimers();
    setPlacedCards({});
    setSlotStatuses({});
    setPreferredEmptySlotId(null);
    setFeedback({ type: 'idle', message: '' });
    setShuffleKey((k) => k + 1);
  };

  const handleHint = () => {
    if (feedback.type === 'success') return;
    const targetSlotId = activeEmptySlotId || slots[0]?.slotId;
    if (!targetSlotId) return;

    const availableCard = findBestHintCard(
      currentFormula.tokens,
      difficulty,
      slots,
      placedCards,
      poolCards,
      targetSlotId
    );

    if (availableCard) {
      handleDropCardToSlot(targetSlotId, availableCard.cardId);
    }
  };

  const goToNextFormula = () => {
    clearTimers();
    if (currentIndex + 1 < module.formulas.length) {
      setCurrentIndex((i) => i + 1);
    } else {
      setIsModuleFinished(true);
    }
  };

  const handleVerify = () => {
    if (feedback.type === 'success') {
      goToNextFormula();
      return;
    }

    const validation = validatePlacement(
      slots,
      placedCards,
      currentFormula.tokens,
      difficulty
    );

    if (!validation.isComplete) {
      setFeedback({
        type: 'incomplete',
        message: 'Заполните все пустые слоты',
      });
      return;
    }

    setAttemptsCount((a) => a + 1);

    if (validation.isAllCorrect) {
      const nextStatuses: Record<string, SlotValidationStatus> = {};
      for (const s of slots) {
        nextStatuses[s.slotId] = 'correct';
      }
      setSlotStatuses(nextStatuses);
      setFeedback({
        type: 'success',
        message: 'Верно!',
      });
      setSessionCompletedCount((c) => c + 1);

      const timerId = window.setTimeout(() => {
        if (currentIndex + 1 < module.formulas.length) {
          setCurrentIndex((i) => i + 1);
        } else {
          setIsModuleFinished(true);
        }
      }, 1050);
      timersRef.current.push(timerId);
    } else {
      const nextStatuses: Record<string, SlotValidationStatus> = {};
      for (const s of slots) {
        nextStatuses[s.slotId] =
          validation.slotResults[s.slotId] === 'correct' ? 'correct' : 'wrong';
      }
      setSlotStatuses(nextStatuses);
      setFeedback({
        type: 'error',
        message: 'Неверные элементы возвращены в пул',
      });

      const timerId = window.setTimeout(() => {
        setPlacedCards((prev) => {
          const cleaned = { ...prev };
          for (const wrongId of validation.wrongSlotIds) {
            delete cleaned[wrongId];
          }
          return cleaned;
        });
        setSlotStatuses((prev) => {
          const cleaned = { ...prev };
          for (const wrongId of validation.wrongSlotIds) {
            cleaned[wrongId] = 'idle';
          }
          return cleaned;
        });
      }, 700);
      timersRef.current.push(timerId);
    }
  };

  if (isModuleFinished) {
    return (
      <div className="max-w-3xl mx-auto py-3 sm:py-8 px-3 sm:px-6 w-full min-w-0">
        <div className="flex items-center justify-between gap-2 mb-6">
          <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#141413] dark:text-[#F2F0E8] truncate select-text">
            {module.title}
          </h1>
          <button
            type="button"
            onClick={onBackToModules}
            data-testid="trainer-back-btn"
            aria-label="Вернуться к модулям"
            title="Вернуться к модулям"
            className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] px-2.5 sm:px-3 rounded-[10px] text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Назад</span>
          </button>
        </div>

        <div className="max-w-lg mx-auto py-6 text-center">
          <div className="rounded-[14px] studio-surface p-8">
            <div className="w-11 h-11 rounded-[10px] bg-emerald-500/10 text-[#059669] dark:text-[#10B981] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" />
            </div>
          <h2 className="text-xl font-bold text-[#141413] dark:text-[#F2F0E8] mb-1">
            {module.title} — пройдено
          </h2>
          <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mb-6 font-mono-tabular">
            {trainingMode === 'flashcards'
              ? `Просмотрено карточек: ${module.formulas.length}`
              : `Точность: ${
                  attemptsCount > 0
                    ? `${Math.min(100, Math.round((sessionCompletedCount / attemptsCount) * 100))}%`
                    : '100%'
                }`}
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onBackToModules}
              className="tactile-key min-h-[42px] px-4 py-2 text-xs font-medium rounded-[10px]"
            >
              К модулям
            </button>
            <button
              type="button"
              onClick={() => {
                setIsModuleFinished(false);
                setCurrentIndex(0);
                setSessionCompletedCount(0);
                setAttemptsCount(0);
                setIsFlipped(false);
              }}
              className="tactile-key min-h-[42px] px-4 py-2 text-xs font-medium rounded-[10px]"
            >
              Повторить
            </button>
            {trainingMode === 'flashcards' ? (
              <button
                type="button"
                onClick={() => {
                  onChangeTrainingMode('builder');
                  setIsModuleFinished(false);
                  setCurrentIndex(0);
                  setSessionCompletedCount(0);
                  setAttemptsCount(0);
                }}
                className="btn-ink min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px]"
              >
                Проверить по ячейкам
              </button>
            ) : (
              difficulty === 'basic' && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeDifficulty('hard');
                    setIsModuleFinished(false);
                    setCurrentIndex(0);
                    setSessionCompletedCount(0);
                    setAttemptsCount(0);
                  }}
                  className="btn-ink min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px]"
                >
                  Сложный режим (+ Знаки)
                </button>
              )
            )}
          </div>
        </div>
        </div>
      </div>
    );
  }

  const renderPoolCardButton = (card: PoolCard) => {
    const isPlaced = placedCardIds.has(card.cardId);
    const isOp = card.token.type === 'operator';
    return (
      <button
        key={card.cardId}
        type="button"
        disabled={isPlaced}
        draggable={!isPlaced}
        data-testid={`pool-card-${card.cardId}`}
        aria-label={`Карточка ${isOp ? 'знака' : 'символа'} ${formatTokenLabel(
          card.token
        )}`}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', card.cardId);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onClick={() => handleCardClickFromPool(card)}
        className={`inline-flex items-center justify-center min-w-[48px] sm:min-w-[54px] min-h-[46px] sm:min-h-[50px] px-3 rounded-[8px] text-center select-none ${
          isPlaced
            ? 'opacity-30 scale-[0.96] recessed-slot cursor-default pointer-events-none'
            : isOp
              ? 'tactile-key-op cursor-grab active:cursor-grabbing'
              : 'tactile-key cursor-grab active:cursor-grabbing'
        }`}
      >
        <TokenGlyph token={card.token} size="md" />
      </button>
    );
  };

  const formattedCardCounter = `${String(currentIndex + 1).padStart(2, '0')} / ${String(
    module.formulas.length
  ).padStart(2, '0')}`;

  return (
    <div
      className={`max-w-3xl mx-auto py-3 sm:py-8 px-3 sm:px-6 w-full min-w-0 ${
        trainingMode === 'flashcards'
          ? 'overflow-visible min-h-[calc(100dvh-var(--safe-top)-max(16px,var(--safe-bottom)))] flex flex-col md:min-h-0 md:block'
          : 'overflow-x-clip'
      }`}
    >
      {/* Clean Top Bar: Module Title + Counter | Step Dots | Top-Right Back Button */}
      <div className="flex items-center justify-between gap-2 mb-4 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#141413] dark:text-[#F2F0E8] truncate select-text">
            {module.title}
          </h1>
          <span className="px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#141413] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] shrink-0">
            {currentIndex + 1} / {module.formulas.length}
          </span>
        </div>

        {/* Formula Step Dots */}
        <div className="hidden md:flex items-center gap-1.5">
          {module.formulas.map((f, idx) => (
            <button
              key={f.id}
              type="button"
              onClick={() => handleJumpToFormula(idx)}
              aria-label={`Формула ${idx + 1}: ${f.name}`}
              className={`h-1.5 rounded-full transition-[background-color,width,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer ${
                idx === currentIndex
                  ? 'w-6 bg-[#181816] dark:bg-[#F2F0E8]'
                  : 'w-2 bg-[#ECEAE4] dark:bg-[#1D1D1B] hover:bg-[#9C9A92] dark:hover:bg-[#5E5D58]'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={onBackToModules}
          data-testid="trainer-back-btn"
          aria-label="Вернуться к модулям"
          title="Вернуться к модулям"
          className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] px-2.5 sm:px-3 rounded-[10px] text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Назад</span>
        </button>
      </div>

      {/* =====================================================================
          MODE 1: FLASHCARDS MODE
          - Live 3-layer physical deck stack with real next-card promotion
          - Elastic spring swipe in any direction & smooth top-return on Back
          - Volumetric 3D flip (Z-lift, dynamic shadow, specular sheen, press detent)
          - Full keyboard navigation (Space/Enter/↑/↓ flip, ←/→ navigate)
         ===================================================================== */}
      {trainingMode === 'flashcards' ? (
        <div className="flex-1 flex flex-col justify-center md:block space-y-4 w-full min-w-0">
          <FlashcardDeck
            formulas={module.formulas}
            currentIndex={currentIndex}
            moduleTitle={module.title}
            isFlipped={isFlipped}
            onToggleFlip={() => setIsFlipped((prev) => !prev)}
            onSwipeDismiss={(_dir, exitVector, promoteProgress) => {
              handleFlashcardStep('next', exitVector, promoteProgress);
            }}
            transitionMeta={deckTransition}
            edgeBumpSeq={edgeBumpSeq}
          />

          {/* Flashcard Controls: Centered tactile buttons with counter in between */}
          <div className="flex flex-col items-center gap-3 pt-1">
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => handleFlashcardStep('prev')}
                aria-label="Предыдущая карточка"
                title="Назад (←)"
                data-testid="prev-flashcard-btn"
                className={`tactile-key inline-flex items-center justify-center w-11 h-11 rounded-[10px] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer ${
                  activeKeyHint === 'prev' ? 'translate-y-[1px] scale-[0.96]' : ''
                }`}
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>

              <span className="px-2.5 py-1 rounded-[6px] bg-[#ECEAE4] dark:bg-[#141413] text-xs font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                {formattedCardCounter}
              </span>

              <button
                type="button"
                onClick={() => handleFlashcardStep('next')}
                aria-label={
                  currentIndex + 1 < module.formulas.length
                    ? 'Следующая карточка'
                    : 'Завершить'
                }
                title={
                  currentIndex + 1 < module.formulas.length
                    ? 'Следующая карточка (→)'
                    : 'Завершить (→)'
                }
                data-testid="next-flashcard-btn"
                className={`btn-ink inline-flex items-center justify-center w-11 h-11 rounded-[10px] shrink-0 cursor-pointer ${
                  activeKeyHint === 'next' ? 'scale-[0.95]' : ''
                }`}
              >
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Quiet unboxed desktop keyboard legend */}
            <div className="hidden sm:flex items-center justify-center gap-2 text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
              <span>← Назад</span>
              <span aria-hidden="true">·</span>
              <span>Пробел Перевернуть</span>
              <span aria-hidden="true">·</span>
              <span>→ Далее</span>
            </div>
          </div>
        </div>
      ) : (
        /* ===================================================================
           MODE 2: SLOT BUILDER MODE (Place each symbol/operator into its slot)
           =================================================================== */
        <div className="rounded-[14px] studio-surface p-4 sm:p-7">
          {/* Task Block Top Row: Segmented Control (Базовый / + Знаки) + Unit/Hint/Reset */}
          <div
            ref={topRowRef}
            className="flex flex-wrap items-center justify-between gap-2 mb-3.5"
          >
            <div
              ref={difficultyToggleRef}
              data-testid="difficulty-toggle"
              data-compact={isDifficultyCompact ? 'true' : 'false'}
              role="group"
              aria-label="Режим сложности: Базовый или + Знаки"
              className="inline-flex items-center p-1 rounded-[10px] recessed-well shrink-0"
            >
              <button
                type="button"
                data-testid="difficulty-btn-basic"
                onClick={() => onChangeDifficulty('basic')}
                title="Базовый (только символы)"
                aria-label="Базовый режим (только символы)"
                aria-pressed={difficulty === 'basic'}
                className={`inline-flex items-center justify-center whitespace-nowrap min-h-[36px] md:min-h-[28px] rounded-[7px] text-xs font-medium transition-[background-color,color,box-shadow] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer ${
                  isDifficultyCompact
                    ? 'min-w-[36px] md:min-w-[30px] px-2'
                    : 'gap-1.5 px-2.5'
                } ${
                  difficulty === 'basic'
                    ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                    : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                }`}
              >
                <Type className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {!isDifficultyCompact && <span>Базовый</span>}
              </button>
              <button
                type="button"
                data-testid="difficulty-btn-hard"
                onClick={() => onChangeDifficulty('hard')}
                title="+ Знаки (символы и знаки операций)"
                aria-label="Сложный режим (+ Знаки)"
                aria-pressed={difficulty === 'hard'}
                className={`inline-flex items-center justify-center whitespace-nowrap min-h-[36px] md:min-h-[28px] rounded-[7px] text-xs font-medium transition-[background-color,color,box-shadow] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer ${
                  isDifficultyCompact
                    ? 'min-w-[36px] md:min-w-[30px] px-2'
                    : 'gap-1.5 px-2.5'
                } ${
                  difficulty === 'hard'
                    ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white font-semibold shadow-sm'
                    : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                }`}
              >
                <Sigma className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {!isDifficultyCompact && <span>+ Знаки</span>}
              </button>
            </div>

            <div
              ref={topRowActionsRef}
              className="flex items-center gap-1.5 shrink-0"
            >
              {currentFormula.unit && (
                <span className="px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#080807] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] mr-0.5">
                  {currentFormula.unit}
                </span>
              )}
              <button
                type="button"
                onClick={handleHint}
                title="Подсказка (вставить один символ)"
                aria-label="Подсказка"
                className="tactile-key inline-flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-[8px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#2563EB] dark:hover:text-[#3B82F6] cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleResetCurrent}
                title="Сбросить слоты"
                aria-label="Сбросить"
                className="tactile-key inline-flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-[8px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Full-width Formula Title */}
          <div className="w-full text-base sm:text-xl font-bold text-[#141413] dark:text-[#F2F0E8] leading-snug break-words mb-4">
            {currentFormula.name}
          </div>

          {/* Formula Construction Canvas with Engineering Dot-Grid Pattern */}
          <div className="py-4 sm:py-7 px-2 sm:px-4 rounded-[10px] recessed-well bg-dot-grid min-h-[112px] sm:min-h-[156px] flex flex-col items-center justify-center mb-3">
            <InteractiveFormulaCanvas
              tokens={currentFormula.tokens}
              mode={difficulty}
              placedCards={placedCards}
              slotStatuses={slotStatuses}
              activeEmptySlotId={activeEmptySlotId}
              onDropCardToSlot={handleDropCardToSlot}
              onRemoveSlotCard={handleRemoveSlotCard}
              onSelectEmptySlot={(slotId) => setPreferredEmptySlotId(slotId)}
            />
          </div>

          {/* Status Toast or Quiet Contextual Hint */}
          {feedback.type !== 'idle' ? (
            <div
              role="status"
              aria-live="polite"
              className={`mb-4 px-3.5 py-2 rounded-[10px] text-xs font-medium flex items-center justify-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 text-[#059669] dark:text-[#10B981]'
                  : feedback.type === 'error'
                    ? 'bg-rose-500/10 text-[#E11D48] dark:text-[#F43F5E]'
                    : 'bg-amber-500/10 text-[#D97706] dark:text-[#F59E0B]'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-[#E11D48] dark:text-[#F43F5E] shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          ) : (
            <div className="mb-3.5 text-center text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
              {placedCardIds.size > 0
                ? 'Нажмите на символ в слоте, чтобы вернуть его в пул · Нажмите «Проверить», когда заполните все слоты'
                : 'Нажмите на клавишу ниже, чтобы подставить её в выделенный слот'}
            </div>
          )}

          {/* Separated Recessed Pools: Символы & Знаки */}
          <div
            className="space-y-3"
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => {
              e.preventDefault();
              const fromSlotId = e.dataTransfer.getData('application/x-from-slot');
              if (fromSlotId) {
                handleRemoveSlotCard(fromSlotId);
              }
            }}
          >
            {/* Symbol Pool */}
            <div
              data-testid="symbol-pool"
              className="p-3 sm:p-4 rounded-[10px] recessed-well"
            >
              <div className="text-[11px] font-medium text-[#63625E] dark:text-[#9E9C94] mb-2.5">
                Символы
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {symbolCards.map((card) => renderPoolCardButton(card))}
              </div>
            </div>

            {/* Operator Pool */}
            {difficulty === 'hard' && operatorCards.length > 0 && (
              <div
                data-testid="operator-pool"
                className="p-3 sm:p-4 rounded-[10px] recessed-well"
              >
                <div className="text-[11px] font-medium text-[#D97706] dark:text-[#F59E0B] mb-2.5">
                  Знаки операций
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {operatorCards.map((card) => renderPoolCardButton(card))}
                </div>
              </div>
            )}
          </div>

          {/* Minimal Bottom Action Bar */}
          <div className="mt-5 pt-4 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                aria-label="Предыдущая формула"
                className="tactile-key inline-flex items-center justify-center min-w-[40px] min-h-[42px] px-3 text-xs font-medium rounded-[8px] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => goToNextFormula()}
                aria-label="Следующая формула"
                className="tactile-key inline-flex items-center justify-center min-w-[40px] min-h-[42px] px-3 text-xs font-medium rounded-[8px] cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleVerify}
              data-testid="verify-formula-btn"
              className="btn-ink flex-1 sm:flex-initial min-h-[42px] px-6 py-2 text-xs sm:text-sm font-semibold rounded-[10px] cursor-pointer whitespace-nowrap"
            >
              {feedback.type === 'success' ? 'Дальше →' : 'Проверить'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
