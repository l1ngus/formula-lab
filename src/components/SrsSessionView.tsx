import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { FormulaModule } from '../types/formula';
import {
  SrsCardPhase,
  SrsCardState,
  SrsRating,
  SrsSettings,
  SrsStoreState,
} from '../types/srs';
import {
  buildSrsQueue,
  formatSrsIntervalRu,
  previewSrsRatings,
  resolveSrsCardItem,
} from '../utils/fsrs';
import { InteractiveFormulaCanvas } from './MathRenderer';
import { SrsSettingsModal } from './SrsSettingsModal';

export interface SrsUndoRecord {
  key: string;
  previousCard: SrsCardState | undefined;
  wasNewCard: boolean;
  wasReviewCard: boolean;
  rating: SrsRating;
  ratedAtMs: number;
}

interface SrsSessionViewProps {
  modules: FormulaModule[];
  scopeModuleId?: string;
  scopeModuleIds?: string[];
  srsStore: SrsStoreState;
  onRateCard: (moduleId: string, formulaId: string, rating: SrsRating, nowMs: number) => SrsUndoRecord;
  onUndoRating: (record: SrsUndoRecord) => void;
  onUpdateSettings: (next: SrsSettings) => void;
  onResetProgress: (moduleIds?: string | string[]) => void;
  onBackToModules: () => void;
  onOpenOverview: () => void;
}

const PHASE_LABEL_RU: Record<SrsCardPhase, string> = {
  new: 'Новая',
  learning: 'Изучение',
  review: 'Повторение',
  relearning: 'Переучивание',
};

const FLIP_SPRING = {
  stiffness: 265,
  damping: 24,
  mass: 0.88,
};

const CARD_ENTER_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const SrsSessionView: React.FC<SrsSessionViewProps> = ({
  modules,
  scopeModuleId,
  scopeModuleIds,
  srsStore,
  onRateCard,
  onUndoRating,
  onUpdateSettings,
  onResetProgress,
  onBackToModules,
  onOpenOverview,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [isFlipped, setIsFlipped] = useState(false);
  const [extraNewQuota, setExtraNewQuota] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [undoStack, setUndoStack] = useState<SrsUndoRecord[]>([]);
  const [sessionStats, setSessionStats] = useState<Record<SrsRating, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [cardRenderNonce, setCardRenderNonce] = useState(0);

  // Periodically refresh nowMs so timed intra-day learning steps advance naturally
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const scopedModule = useMemo(
    () => (scopeModuleId ? modules.find((m) => m.id === scopeModuleId) : undefined),
    [modules, scopeModuleId]
  );

  const builtQueue = useMemo(
    () =>
      buildSrsQueue(modules, srsStore, {
        moduleId: scopeModuleId,
        moduleIds: scopeModuleId ? undefined : scopeModuleIds,
        nowMs,
        extraNewQuota,
      }),
    [modules, srsStore, scopeModuleId, scopeModuleIds, nowMs, extraNewQuota]
  );

  // Use dueNow first; if empty, serve waiting intra-day learning cards (Anki learn-ahead)
  const activeRef = builtQueue.dueNow[0] || builtQueue.waitingLearning[0] || null;
  const isLearnAhead =
    builtQueue.dueNow.length === 0 && builtQueue.waitingLearning.length > 0;

  const activeItem = useMemo(() => {
    if (!activeRef) return null;
    return resolveSrsCardItem(activeRef, modules, srsStore, nowMs);
  }, [activeRef, modules, srsStore, nowMs]);

  const ratingPreviews = useMemo(() => {
    if (!activeItem) return null;
    return previewSrsRatings(activeItem.state, srsStore.settings, nowMs);
  }, [activeItem, srsStore.settings, nowMs]);

  // Check if there are still unseen 'new' cards in scope beyond daily cap
  const remainingUnseenNewCount = useMemo(() => {
    const selectedSet =
      !scopeModuleId && scopeModuleIds !== undefined
        ? new Set(scopeModuleIds)
        : null;
    const targetModules = scopeModuleId
      ? modules.filter((m) => m.id === scopeModuleId)
      : selectedSet !== null
        ? modules.filter((m) => selectedSet.has(m.id))
        : modules;
    let count = 0;
    for (const mod of targetModules) {
      for (const f of mod.formulas) {
        const key = `${mod.id}::${f.id}`;
        const c = srsStore.cards[key];
        if (!c || c.phase === 'new') count += 1;
      }
    }
    return Math.max(0, count - builtQueue.summary.availableNewCount);
  }, [modules, scopeModuleId, scopeModuleIds, srsStore.cards, builtQueue.summary.availableNewCount]);

  // Volumetric 3D flip spring
  const flipTarget = useMotionValue(isFlipped ? 180 : 0);
  const flipRotateY = useSpring(flipTarget, FLIP_SPRING);
  const flipScale = useTransform(flipRotateY, [0, 90, 180], [1, 1.032, 1]);
  const flipLiftY = useTransform(flipRotateY, [0, 90, 180], [0, -6, 0]);
  const frontSheenOpacity = useTransform(flipRotateY, [0, 24, 65, 92], [0, 0.5, 0.8, 0]);
  const frontSheenX = useTransform(flipRotateY, [0, 90], ['-65%', '65%']);
  const backSheenOpacity = useTransform(flipRotateY, [88, 118, 158, 180], [0, 0.8, 0.5, 0]);
  const backSheenX = useTransform(flipRotateY, [90, 180], ['-65%', '65%']);

  useEffect(() => {
    if (prefersReducedMotion) {
      flipTarget.jump(isFlipped ? 180 : 0);
      flipRotateY.jump(isFlipped ? 180 : 0);
    } else {
      flipTarget.set(isFlipped ? 180 : 0);
    }
  }, [isFlipped, prefersReducedMotion, flipTarget, flipRotateY]);

  const handleGrade = (rating: SrsRating) => {
    if (!activeItem || !isFlipped) return;
    const actionNow = Date.now();
    const record = onRateCard(
      activeItem.module.id,
      activeItem.formula.id,
      rating,
      actionNow
    );
    setUndoStack((prev) => [...prev, record]);
    setSessionStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
    setIsFlipped(false);
    setNowMs(actionNow);
    setCardRenderNonce((n) => n + 1);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setSessionStats((prev) => ({
      ...prev,
      [last.rating]: Math.max(0, prev[last.rating] - 1),
    }));
    onUndoRating(last);
    setIsFlipped(false);
    setNowMs(Date.now());
    setCardRenderNonce((n) => n + 1);
  };

  // Keyboard shortcuts (Space/Enter to flip, 1-4 to grade, Ctrl/Cmd+Z to undo)
  const latestRef = useRef({
    isFlipped,
    isSettingsOpen,
    hasActiveItem: Boolean(activeItem),
    canUndo: undoStack.length > 0,
    handleGrade,
    handleUndo,
  });
  latestRef.current = {
    isFlipped,
    isSettingsOpen,
    hasActiveItem: Boolean(activeItem),
    canUndo: undoStack.length > 0,
    handleGrade,
    handleUndo,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (latestRef.current.isSettingsOpen) return;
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

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (latestRef.current.canUndo) {
          e.preventDefault();
          latestRef.current.handleUndo();
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!latestRef.current.hasActiveItem) return;

      if (!latestRef.current.isFlipped) {
        if (
          e.code === 'Space' ||
          e.key === ' ' ||
          e.key === 'Enter' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown'
        ) {
          const isOtherBtn =
            target &&
            target.tagName === 'BUTTON' &&
            target.getAttribute('data-testid') !== 'srs-card-surface' &&
            target.getAttribute('data-testid') !== 'srs-show-answer-btn';
          if (isOtherBtn) return;
          e.preventDefault();
          setIsFlipped(true);
        }
      } else {
        if (e.key === '1') {
          e.preventDefault();
          latestRef.current.handleGrade(1);
        } else if (e.key === '2') {
          e.preventDefault();
          latestRef.current.handleGrade(2);
        } else if (e.key === '3' || e.code === 'Space' || e.key === ' ') {
          const isOtherBtn =
            target &&
            target.tagName === 'BUTTON' &&
            target.getAttribute('data-testid') !== 'srs-card-surface';
          if (isOtherBtn && e.code === 'Space') return;
          e.preventDefault();
          latestRef.current.handleGrade(3);
        } else if (e.key === '4') {
          e.preventDefault();
          latestRef.current.handleGrade(4);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const totalSessionReviewed =
    sessionStats[1] + sessionStats[2] + sessionStats[3] + sessionStats[4];

  const learningQueueCount =
    builtQueue.summary.dueLearningCount + builtQueue.summary.waitingLearningCount;
  const headerTitle = scopedModule
    ? scopedModule.title
    : scopeModuleIds && scopeModuleIds.length < modules.length
      ? `Выбранные модули (${scopeModuleIds.length})`
      : 'Общая очередь SRS';

  return (
    <div
      data-testid="srs-session-view"
      className="max-w-3xl mx-auto py-2.5 sm:py-7 px-3 sm:px-6 w-full min-w-0 min-h-[calc(100dvh-var(--safe-top)-max(16px,var(--safe-bottom)))] flex flex-col md:min-h-0"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 mb-3 sm:mb-4 shrink-0">
        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#141413] dark:text-[#F2F0E8] truncate select-text">
            {headerTitle}
          </h1>
          <div
            data-testid="srs-queue-counters"
            className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] mt-0.5"
          >
            <span className="text-[#2563EB] dark:text-[#3B82F6] font-medium whitespace-nowrap">
              Новые: {builtQueue.summary.availableNewCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#D97706] dark:text-[#F59E0B] font-medium whitespace-nowrap">
              В работе: {learningQueueCount}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#059669] dark:text-[#10B981] font-medium whitespace-nowrap">
              Повтор: {builtQueue.summary.dueReviewCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            data-testid="srs-undo-btn"
            aria-label="Отменить последний ответ"
            title="Отменить (Ctrl+Z)"
            className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] px-2.5 rounded-[10px] text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Отменить</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSettingsOpen(true)}
            data-testid="srs-settings-btn"
            aria-label="Настройки FSRS"
            title="Настройки FSRS"
            className="tactile-key inline-flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-[10px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onBackToModules}
            data-testid="srs-back-btn"
            aria-label="Вернуться к модулям"
            title="Назад"
            className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] px-2.5 sm:px-3 rounded-[10px] text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Назад</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      {!activeItem || !ratingPreviews ? (
        <div className="flex-1 flex items-center justify-center py-6">
          <div
            data-testid="srs-session-complete"
            className="w-full max-w-lg rounded-[14px] studio-surface p-6 sm:p-8 text-center"
          >
            <div className="w-11 h-11 rounded-[10px] bg-emerald-500/10 text-[#059669] dark:text-[#10B981] flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <h2 className="text-xl font-bold text-[#141413] dark:text-[#F2F0E8] mb-1 [text-wrap:balance]">
              {builtQueue.summary.totalCards === 0
                ? 'Нет формул для повторения'
                : 'Очередь на сегодня выполнена'}
            </h2>

            <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mb-5 leading-relaxed">
              {builtQueue.summary.totalCards === 0
                ? 'Добавьте формулы в модуль через конструктор или библиотеку.'
                : totalSessionReviewed > 0
                  ? `Повторено за сессию: ${totalSessionReviewed}`
                  : `Все карточки в «${headerTitle}» уже пройдены.`}
            </p>

            {totalSessionReviewed > 0 && (
              <div className="mb-6 py-3 px-4 rounded-[10px] recessed-well grid grid-cols-4 gap-2 text-center">
                <div>
                  <div className="text-[11px] text-[#E11D48] dark:text-[#F43F5E] font-medium">
                    Снова
                  </div>
                  <div className="text-sm font-bold font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
                    {sessionStats[1]}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#D97706] dark:text-[#F59E0B] font-medium">
                    Трудно
                  </div>
                  <div className="text-sm font-bold font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
                    {sessionStats[2]}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#2563EB] dark:text-[#3B82F6] font-medium">
                    Хорошо
                  </div>
                  <div className="text-sm font-bold font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
                    {sessionStats[3]}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#059669] dark:text-[#10B981] font-medium">
                    Легко
                  </div>
                  <div className="text-sm font-bold font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
                    {sessionStats[4]}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              {remainingUnseenNewCount > 0 && (
                <button
                  type="button"
                  data-testid="srs-extra-new-btn"
                  onClick={() => setExtraNewQuota((q) => q + 5)}
                  className="btn-ink min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Учить ещё +{Math.min(5, remainingUnseenNewCount)} новых
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenOverview}
                className="tactile-key min-h-[42px] px-4 py-2 text-xs font-medium rounded-[10px] cursor-pointer"
              >
                Обзор SRS
              </button>

              <button
                type="button"
                onClick={onBackToModules}
                className="tactile-key min-h-[42px] px-4 py-2 text-xs font-medium rounded-[10px] cursor-pointer"
              >
                К модулям
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-center md:block space-y-4 w-full min-w-0">
          {isLearnAhead && (
            <div className="text-center text-[11px] font-mono-tabular text-[#D97706] dark:text-[#F59E0B]">
              Закрепление шага обучения · досрочный повтор в рамках сессии
            </div>
          )}

          {/* 3D Flip Card Stage */}
          <div
            className="relative w-full select-none"
            style={{ perspective: '1300px' }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${activeItem.ref.key}-${cardRenderNonce}`}
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 8, scale: 0.985 }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, y: 0, scale: 1 }
                }
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, x: -24, scale: 0.98 }
                }
                transition={
                  prefersReducedMotion ? { duration: 0.12 } : CARD_ENTER_SPRING
                }
                className="w-full"
              >
                <motion.button
                  type="button"
                  data-testid="srs-card-surface"
                  data-flipped={isFlipped ? 'true' : 'false'}
                  aria-label={
                    isFlipped
                      ? `Ответ: ${activeItem.formula.name}`
                      : `Вспомните формулу: ${activeItem.formula.name}`
                  }
                  onClick={() => setIsFlipped((prev) => !prev)}
                  style={{
                    transformStyle: prefersReducedMotion ? 'flat' : 'preserve-3d',
                    rotateY: prefersReducedMotion ? 0 : flipRotateY,
                    scale: prefersReducedMotion ? 1 : flipScale,
                    y: prefersReducedMotion ? 0 : flipLiftY,
                  }}
                  className="relative w-full min-h-[300px] sm:min-h-[340px] rounded-[14px] cursor-pointer focus:outline-none will-change-transform block text-left"
                >
                  {/* FRONT FACE */}
                  <motion.div
                    data-testid="srs-card-front"
                    animate={
                      prefersReducedMotion
                        ? { opacity: isFlipped ? 0 : 1 }
                        : undefined
                    }
                    transition={prefersReducedMotion ? { duration: 0.12 } : undefined}
                    style={{
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                      transform: prefersReducedMotion ? undefined : 'translateZ(1px)',
                      pointerEvents: isFlipped ? 'none' : 'auto',
                    }}
                    className="absolute inset-0 w-full h-full rounded-[14px] studio-surface p-6 sm:p-10 flex flex-col justify-between text-center overflow-hidden"
                  >
                    {!prefersReducedMotion && (
                      <motion.div
                        aria-hidden="true"
                        style={{ opacity: frontSheenOpacity, x: frontSheenX }}
                        className="pointer-events-none absolute inset-0 flashcard-sheen will-change-transform"
                      />
                    )}

                    <div className="relative z-10 flex items-center justify-between gap-3 text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                      <span className="truncate uppercase tracking-wider">
                        {activeItem.module.title}
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5">
                        <span>{PHASE_LABEL_RU[activeItem.state.phase]}</span>
                        {activeItem.formula.unit && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeItem.formula.unit}</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="relative z-10 my-auto py-4 flex flex-col items-center justify-center gap-2">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#141413] dark:text-[#F2F0E8] max-w-xl mx-auto leading-snug break-words [text-wrap:balance]">
                        {activeItem.formula.name}
                      </h2>
                    </div>

                    <div className="relative z-10 text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                      <span className="sm:hidden">Нажмите, чтобы проверить себя</span>
                      <span className="hidden sm:inline">
                        Нажмите на карточку или Пробел, чтобы увидеть формулу
                      </span>
                    </div>
                  </motion.div>

                  {/* BACK FACE */}
                  <motion.div
                    data-testid="srs-card-back"
                    animate={
                      prefersReducedMotion
                        ? { opacity: isFlipped ? 1 : 0 }
                        : undefined
                    }
                    transition={prefersReducedMotion ? { duration: 0.12 } : undefined}
                    style={{
                      backfaceVisibility: 'hidden',
                      WebkitBackfaceVisibility: 'hidden',
                      transform: prefersReducedMotion
                        ? undefined
                        : 'rotateY(180deg) translateZ(1px)',
                      pointerEvents: isFlipped ? 'auto' : 'none',
                    }}
                    className="absolute inset-0 w-full h-full rounded-[14px] studio-surface p-3 sm:p-5 flex flex-col gap-3 overflow-hidden"
                  >
                    {!prefersReducedMotion && (
                      <motion.div
                        aria-hidden="true"
                        style={{ opacity: backSheenOpacity, x: backSheenX }}
                        className="pointer-events-none absolute inset-0 z-20 flashcard-sheen will-change-transform"
                      />
                    )}

                    <div className="relative z-10 flex items-center justify-between gap-2 px-1 text-xs">
                      <span className="font-semibold text-[#141413] dark:text-[#F2F0E8] truncate">
                        {activeItem.formula.name}
                      </span>
                      {activeItem.state.reps > 0 && (
                        <span className="font-mono-tabular text-[11px] text-[#9C9A92] dark:text-[#5E5D58] shrink-0">
                          {activeItem.state.reps} повт.
                        </span>
                      )}
                    </div>

                    <div className="relative z-10 flex-1 w-full rounded-[10px] border border-black/[0.08] dark:border-white/[0.09] bg-dot-grid px-3 sm:px-6 py-4 flex flex-col items-center justify-center overflow-hidden">
                      <div
                        data-formula-scroll="true"
                        className="w-full max-w-full py-1 px-1"
                      >
                        <InteractiveFormulaCanvas
                          tokens={activeItem.formula.tokens}
                          mode="basic"
                          placedCards={{}}
                          slotStatuses={{}}
                          activeEmptySlotId={null}
                          onDropCardToSlot={() => {}}
                          onRemoveSlotCard={() => {}}
                          previewMode={true}
                          cleanFormula={true}
                        />
                      </div>

                      {activeItem.formula.description && (
                        <p className="mt-2 text-xs text-center text-[#63625E] dark:text-[#9E9C94] max-w-lg leading-relaxed line-clamp-2">
                          {activeItem.formula.description}
                        </p>
                      )}
                    </div>
                  </motion.div>
                </motion.button>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Anki FSRS Controls */}
          <div className="pt-1">
            {!isFlipped ? (
              <div className="flex flex-col items-center gap-2.5">
                <button
                  type="button"
                  data-testid="srs-show-answer-btn"
                  onClick={() => setIsFlipped(true)}
                  className="btn-ink w-full sm:w-auto sm:min-w-[240px] min-h-[48px] px-6 py-2.5 rounded-[10px] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>Показать ответ</span>
                </button>
                <div className="hidden sm:block text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                  Пробел или Enter — перевернуть карточку
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div
                  data-testid="srs-rating-bar"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  <button
                    type="button"
                    data-testid="srs-rate-1"
                    onClick={() => handleGrade(1)}
                    className="tactile-key min-h-[56px] px-3 py-2 rounded-[10px] flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:ring-1 hover:ring-[#E11D48]/50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E11D48] dark:text-[#F43F5E]">
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Снова</span>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                      {ratingPreviews[1].label}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="srs-rate-2"
                    onClick={() => handleGrade(2)}
                    className="tactile-key min-h-[56px] px-3 py-2 rounded-[10px] flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:ring-1 hover:ring-[#D97706]/50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D97706] dark:text-[#F59E0B]">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Трудно</span>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                      {ratingPreviews[2].label}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="srs-rate-3"
                    onClick={() => handleGrade(3)}
                    className="tactile-key min-h-[56px] px-3 py-2 rounded-[10px] flex flex-col items-center justify-center gap-0.5 cursor-pointer ring-1 ring-[#2563EB]/30 dark:ring-[#3B82F6]/35"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#3B82F6]">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>Хорошо</span>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                      {ratingPreviews[3].label}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="srs-rate-4"
                    onClick={() => handleGrade(4)}
                    className="tactile-key min-h-[56px] px-3 py-2 rounded-[10px] flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:ring-1 hover:ring-[#059669]/50"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] dark:text-[#10B981]">
                      <Zap className="w-3.5 h-3.5 shrink-0" />
                      <span>Легко</span>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                      {ratingPreviews[4].label}
                    </span>
                  </button>
                </div>

                <div className="hidden sm:flex items-center justify-center gap-2 text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                  <span>1 Снова</span>
                  <span aria-hidden="true">·</span>
                  <span>2 Трудно</span>
                  <span aria-hidden="true">·</span>
                  <span>3 / Пробел Хорошо</span>
                  <span aria-hidden="true">·</span>
                  <span>4 Легко</span>
                  {activeItem.state.stability > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Стабильность:{' '}
                        {formatSrsIntervalRu(activeItem.state.stability * 86_400_000)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <SrsSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={srsStore.settings}
        onUpdateSettings={onUpdateSettings}
        onResetProgress={() =>
          onResetProgress(
            scopeModuleId
              ? scopeModuleId
              : scopeModuleIds && scopeModuleIds.length < modules.length
                ? scopeModuleIds
                : undefined
          )
        }
        resetLabel={
          scopedModule
            ? `Сбросить прогресс модуля «${scopedModule.title}»`
            : scopeModuleIds && scopeModuleIds.length < modules.length
              ? `Сбросить прогресс выбранных (${scopeModuleIds.length})`
              : 'Сбросить весь прогресс SRS'
        }
      />
    </div>
  );
};
