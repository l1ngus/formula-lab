import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { FormulaModule } from '../types/formula';
import {
  SrsCardState,
  SrsRating,
  SrsSettings,
  SrsStoreState,
} from '../types/srs';
import {
  previewSrsRatings,
  resolveSrsCardItem,
  ResolvedSrsCardItem,
} from '../utils/fsrs';
import {
  activateSrsSessionCard,
  advanceSrsSessionCursor,
  buildSrsSessionQueue,
  createSrsSessionCursor,
  flipSrsSessionCard,
  SrsSessionCursor,
  SrsSessionQueueOptions,
} from '../utils/srsSession';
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

export interface SrsRateCardResult {
  record: SrsUndoRecord;
  nextStore: SrsStoreState;
}

interface SrsSessionViewProps {
  modules: FormulaModule[];
  scopeModuleId?: string;
  scopeModuleIds?: string[];
  initialExtraReviewQuota?: number;
  srsStore: SrsStoreState;
  onRateCard: (
    moduleId: string,
    formulaId: string,
    rating: SrsRating,
    nowMs: number
  ) => SrsRateCardResult;
  onUndoRating: (record: SrsUndoRecord) => SrsStoreState;
  onUpdateSettings: (next: SrsSettings) => void;
  onResetProgress: (moduleIds?: string | string[]) => SrsStoreState;
  onBackToModules: () => void;
  onOpenOverview: () => void;
}

const FLIP_SPRING = {
  stiffness: 265,
  damping: 24,
  mass: 0.88,
};

const FAST_EASE_OUT = [0.23, 1, 0.32, 1] as const;

function formatWaitingDurationRu(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} с`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes} мин ${seconds} с` : `${minutes} мин`;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes > 0 ? `${hours} ч ${restMinutes} мин` : `${hours} ч`;
}

interface SrsFlipCardProps {
  item: ResolvedSrsCardItem;
  isFlipped: boolean;
  onToggleFlip: () => void;
  prefersReducedMotion: boolean;
  remainingCount: number;
}

const SrsFlipCard: React.FC<SrsFlipCardProps> = ({
  item,
  isFlipped,
  onToggleFlip,
  prefersReducedMotion,
  remainingCount,
}) => {
  const cardCounter = `Осталось: ${remainingCount}`;
  const counterClassName =
    'font-mono-tabular tabular-nums text-[10px] sm:text-[11px] tracking-wide text-[#9C9A92] dark:text-[#6B6965] select-none pointer-events-none';
  const flipTarget = useMotionValue(isFlipped ? 180 : 0);
  const flipRotateY = useSpring(flipTarget, FLIP_SPRING);
  const flipScale = useTransform(flipRotateY, [0, 90, 180], [1, 1.032, 1]);
  const flipLiftY = useTransform(flipRotateY, [0, 90, 180], [0, -6, 0]);
  const frontSheenOpacity = useTransform(flipRotateY, [0, 24, 65, 92], [0, 0.24, 0.38, 0]);
  const frontSheenX = useTransform(flipRotateY, [0, 90], ['-65%', '65%']);
  const backSheenOpacity = useTransform(flipRotateY, [88, 118, 158, 180], [0, 0.38, 0.22, 0]);
  const backSheenX = useTransform(flipRotateY, [90, 180], ['-65%', '65%']);

  useEffect(() => {
    if (prefersReducedMotion) {
      flipTarget.jump(isFlipped ? 180 : 0);
      flipRotateY.jump(isFlipped ? 180 : 0);
    } else {
      flipTarget.set(isFlipped ? 180 : 0);
    }
  }, [isFlipped, prefersReducedMotion, flipTarget, flipRotateY]);

  return (
    <motion.div
      initial={
        prefersReducedMotion
          ? { opacity: 0 }
          : { opacity: 0, y: 6, scale: 0.985 }
      }
      animate={
        prefersReducedMotion
          ? { opacity: 1 }
          : { opacity: 1, y: 0, scale: 1 }
      }
      exit={
        prefersReducedMotion
          ? { opacity: 0, pointerEvents: 'none' as const }
          : { opacity: 0, x: -20, scale: 0.975, pointerEvents: 'none' as const }
      }
      transition={{
        duration: prefersReducedMotion ? 0.08 : 0.14,
        ease: FAST_EASE_OUT,
      }}
      className="col-start-1 row-start-1 w-full"
    >
      <motion.button
        type="button"
        data-testid="srs-card-surface"
        data-flipped={isFlipped ? 'true' : 'false'}
        aria-expanded={isFlipped}
        aria-label={
          isFlipped
            ? `Ответ: ${item.formula.name}`
            : `Вспомните формулу: ${item.formula.name}`
        }
        onClick={() => {
          if (!isFlipped) onToggleFlip();
        }}
        tabIndex={isFlipped ? -1 : 0}
        style={{
          transformStyle: prefersReducedMotion ? 'flat' : 'preserve-3d',
          rotateY: prefersReducedMotion ? 0 : flipRotateY,
          scale: prefersReducedMotion ? 1 : flipScale,
          y: prefersReducedMotion ? 0 : flipLiftY,
        }}
        className="relative w-full grid grid-cols-1 rounded-[14px] cursor-pointer focus:outline-none will-change-transform text-left"
      >
        {/* FRONT FACE */}
        <motion.div
          data-testid="srs-card-front"
          aria-hidden={isFlipped}
          animate={
            prefersReducedMotion
              ? { opacity: isFlipped ? 0 : 1 }
              : undefined
          }
          transition={prefersReducedMotion ? { duration: 0.1 } : undefined}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: prefersReducedMotion ? undefined : 'translateZ(1px)',
            pointerEvents: isFlipped ? 'none' : 'auto',
          }}
          className="relative col-start-1 row-start-1 w-full min-h-[300px] sm:min-h-[340px] rounded-[14px] studio-surface p-6 sm:p-10 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          {!prefersReducedMotion && (
            <motion.div
              aria-hidden="true"
              style={{ opacity: frontSheenOpacity, x: frontSheenX }}
              className="pointer-events-none absolute inset-0 flashcard-sheen will-change-transform"
            />
          )}

          <span
            data-testid="srs-card-counter-front"
            aria-hidden="true"
            className={`absolute top-3 right-3 sm:top-4 sm:right-4 z-10 ${counterClassName}`}
          >
            {cardCounter}
          </span>

          <div className="relative z-10 py-4 flex flex-col items-center justify-center gap-2">
            <h2 className="text-xl sm:text-2xl font-bold text-[#141413] dark:text-[#F2F0E8] max-w-xl mx-auto leading-snug break-words [text-wrap:balance]">
              {item.formula.name}
            </h2>
          </div>
        </motion.div>

        {/* BACK FACE */}
        <motion.div
          data-testid="srs-card-back"
          aria-hidden={!isFlipped}
          animate={
            prefersReducedMotion
              ? { opacity: isFlipped ? 1 : 0 }
              : undefined
          }
          transition={prefersReducedMotion ? { duration: 0.1 } : undefined}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: prefersReducedMotion
              ? undefined
              : 'rotateY(180deg) translateZ(1px)',
            pointerEvents: isFlipped ? 'auto' : 'none',
          }}
          className="relative col-start-1 row-start-1 w-full min-h-[300px] sm:min-h-[340px] rounded-[14px] studio-surface p-3 sm:p-5 flex flex-col gap-3"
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
              {item.formula.name}
            </span>
            <span
              data-testid="srs-card-counter-back"
              aria-hidden="true"
              className={`shrink-0 ${counterClassName}`}
            >
              {cardCounter}
            </span>
          </div>

          <div className="relative z-10 flex-1 w-full rounded-[10px] border border-black/[0.08] dark:border-white/[0.09] bg-dot-grid px-3 sm:px-6 py-4 flex flex-col items-center justify-center">
            <div
              data-formula-scroll="true"
              className="w-full max-w-full max-h-[48vh] overflow-auto overscroll-contain py-1 px-1"
            >
              <InteractiveFormulaCanvas
                tokens={item.formula.tokens}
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

            {item.formula.description && (
              <p className="mt-2 text-xs text-center text-[#63625E] dark:text-[#9E9C94] max-w-lg leading-relaxed">
                {item.formula.description}
              </p>
            )}
          </div>
        </motion.div>
      </motion.button>
    </motion.div>
  );
};

export const SrsSessionView: React.FC<SrsSessionViewProps> = ({
  modules,
  scopeModuleId,
  scopeModuleIds,
  initialExtraReviewQuota = 0,
  srsStore,
  onRateCard,
  onUndoRating,
  onUpdateSettings,
  onResetProgress,
  onBackToModules,
  onOpenOverview,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [extraNewQuota, setExtraNewQuota] = useState(0);
  const [extraReviewQuota, setExtraReviewQuota] = useState(
    () => Math.max(0, initialExtraReviewQuota)
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [cursor, setCursor] = useState<SrsSessionCursor>(() =>
    createSrsSessionCursor(
      modules,
      srsStore,
      {
        moduleId: scopeModuleId,
        moduleIds: scopeModuleId ? undefined : scopeModuleIds,
        extraNewQuota: 0,
        extraReviewQuota: Math.max(0, initialExtraReviewQuota),
      },
      Date.now()
    )
  );
  const [undoStack, setUndoStack] = useState<SrsUndoRecord[]>([]);
  const [sessionStats, setSessionStats] = useState<Record<SrsRating, number>>({
    1: 0,
    2: 0,
    3: 0,
    4: 0,
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [cardRenderNonce, setCardRenderNonce] = useState(0);

  const scopedModule = useMemo(
    () => (scopeModuleId ? modules.find((m) => m.id === scopeModuleId) : undefined),
    [modules, scopeModuleId]
  );

  const queueScopeOptions = useMemo<
    Pick<SrsSessionQueueOptions, 'moduleId' | 'moduleIds'>
  >(
    () => ({
      moduleId: scopeModuleId,
      moduleIds: scopeModuleId ? undefined : scopeModuleIds,
    }),
    [scopeModuleId, scopeModuleIds]
  );

  const queueOptions = useMemo<SrsSessionQueueOptions>(
    () => ({
      ...queueScopeOptions,
      extraNewQuota,
      extraReviewQuota,
    }),
    [queueScopeOptions, extraNewQuota, extraReviewQuota]
  );

  const builtQueue = useMemo(
    () => buildSrsSessionQueue(modules, srsStore, queueOptions, nowMs),
    [modules, srsStore, queueOptions, nowMs]
  );

  // The cursor pins the card on screen. Queue ticks/reordering never replace
  // it; only explicit transitions (grade, undo, reset, or activating an idle
  // cursor) move the session to another card.
  const activeRef = cursor.activeRef;
  const isFlipped = cursor.isFlipped;

  const hasDueNow = builtQueue.dueNow.length > 0;
  const hasWaitingLearning = builtQueue.waitingLearning.length > 0;

  // While waiting for an intra-day learning step, tick every second so the
  // countdown stays live and the card appears as soon as it becomes due.
  useEffect(() => {
    const intervalMs =
      !hasDueNow && hasWaitingLearning && !activeRef ? 1_000 : 15_000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [hasDueNow, hasWaitingLearning, activeRef]);

  // An idle cursor (waiting/complete screen) picks up a due card as soon as it
  // appears and pins it before paint so it cannot swap under the user.
  const idleDueRef = activeRef ? null : builtQueue.dueNow[0] ?? null;
  useLayoutEffect(() => {
    if (idleDueRef) {
      setCursor((prev) => activateSrsSessionCard(prev, idleDueRef));
    }
  }, [idleDueRef]);

  const remainingQueueCount =
    builtQueue.dueNow.length +
    builtQueue.waitingLearning.length +
    (activeRef &&
    !builtQueue.dueNow.some((ref) => ref.key === activeRef.key) &&
    !builtQueue.waitingLearning.some((ref) => ref.key === activeRef.key)
      ? 1
      : 0);

  const activeItem = useMemo(() => {
    if (!activeRef) return null;
    return resolveSrsCardItem(activeRef, modules, srsStore, nowMs);
  }, [activeRef, modules, srsStore, nowMs]);

  const ratingPreviews = useMemo(() => {
    if (!activeItem) return null;
    return previewSrsRatings(activeItem.state, srsStore.settings, nowMs);
  }, [activeItem, srsStore.settings, nowMs]);

  const waitingRef = activeRef ? null : builtQueue.waitingLearning[0] || null;
  const waitingItem = useMemo(() => {
    if (!waitingRef) return null;
    return resolveSrsCardItem(waitingRef, modules, srsStore, nowMs);
  }, [waitingRef, modules, srsStore, nowMs]);
  const nextLearningDueAt = builtQueue.summary.nextLearningDueAt;
  const waitingRemainingMs =
    nextLearningDueAt !== null ? Math.max(0, nextLearningDueAt - nowMs) : 0;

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

  const handleFlip = () => {
    if (!activeRef) return;
    setCursor((prev) => flipSrsSessionCard(prev));
  };

  const handleGrade = (rating: SrsRating) => {
    if (!cursor.activeRef || !cursor.isFlipped || !activeItem) return;
    const actionNow = Date.now();
    const { record, nextStore } = onRateCard(
      cursor.activeRef.moduleId,
      cursor.activeRef.formulaId,
      rating,
      actionNow
    );
    setUndoStack((prev) => [...prev, record]);
    setSessionStats((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
    setCursor((prev) =>
      advanceSrsSessionCursor(prev, modules, nextStore, queueOptions, actionNow)
    );
    setNowMs(actionNow);
    setCardRenderNonce((n) => n + 1);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    const actionNow = Date.now();
    const nextStore = onUndoRating(last);
    setUndoStack((prev) => prev.slice(0, -1));
    setSessionStats((prev) => ({
      ...prev,
      [last.rating]: Math.max(0, prev[last.rating] - 1),
    }));
    setCursor((prev) =>
      advanceSrsSessionCursor(prev, modules, nextStore, queueOptions, actionNow)
    );
    setNowMs(actionNow);
    setCardRenderNonce((n) => n + 1);
  };

  const handleResetProgressInSession = (moduleIds?: string | string[]) => {
    const actionNow = Date.now();
    setUndoStack([]);
    setSessionStats({ 1: 0, 2: 0, 3: 0, 4: 0 });
    setExtraNewQuota(0);
    setExtraReviewQuota(0);
    const nextStore = onResetProgress(moduleIds);
    setCursor((prev) =>
      advanceSrsSessionCursor(
        prev,
        modules,
        nextStore,
        { ...queueScopeOptions, extraNewQuota: 0, extraReviewQuota: 0 },
        actionNow
      )
    );
    setNowMs(actionNow);
    setCardRenderNonce((n) => n + 1);
  };

  // Keyboard shortcuts (Space/Enter to flip, 1-4 to grade, Ctrl/Cmd+Z to undo)
  const latestRef = useRef({
    isFlipped,
    isSettingsOpen,
    hasActiveItem: Boolean(activeItem),
    canUndo: undoStack.length > 0,
    handleFlip,
    handleGrade,
    handleUndo,
  });
  latestRef.current = {
    isFlipped,
    isSettingsOpen,
    hasActiveItem: Boolean(activeItem),
    canUndo: undoStack.length > 0,
    handleFlip,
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
            target.getAttribute('data-testid') !== 'srs-card-surface';
          if (isOtherBtn) return;
          e.preventDefault();
          latestRef.current.handleFlip();
        }
      } else {
        if (e.key === '1') {
          e.preventDefault();
          latestRef.current.handleGrade(1);
        } else if (e.key === '2') {
          e.preventDefault();
          latestRef.current.handleGrade(2);
        } else if (
          e.key === '3' ||
          e.key === 'Enter' ||
          e.code === 'Space' ||
          e.key === ' '
        ) {
          const isOtherBtn =
            target &&
            target.tagName === 'BUTTON' &&
            target.getAttribute('data-testid') !== 'srs-card-surface';
          if (isOtherBtn) return;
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
        waitingRef ? (
          <div className="flex-1 flex items-center justify-center py-6">
            <div
              data-testid="srs-session-waiting"
              className="w-full max-w-lg rounded-[14px] studio-surface p-6 sm:p-8 text-center"
            >
              <div className="w-11 h-11 rounded-[10px] bg-sky-500/10 text-[#2563EB] dark:text-[#3B82F6] flex items-center justify-center mx-auto mb-4">
                <Clock className="w-6 h-6" />
              </div>

              <h2 className="text-xl font-bold text-[#141413] dark:text-[#F2F0E8] mb-1 [text-wrap:balance]">
                Следующая карточка скоро
              </h2>

              <p className="text-xs text-[#63625E] dark:text-[#9E9C94] leading-relaxed">
                {waitingItem
                  ? `«${waitingItem.formula.name}» на шаге обучения.`
                  : 'Карточка на шаге обучения вернётся по расписанию.'}
              </p>

              <p
                data-testid="srs-waiting-countdown"
                className="mt-2 text-sm font-semibold font-mono-tabular text-[#2563EB] dark:text-[#3B82F6]"
              >
                Через {formatWaitingDurationRu(waitingRemainingMs)}
              </p>

              <p className="mt-2 text-[11px] text-[#9C9A92] dark:text-[#6B6965]">
                Карточка появится автоматически, когда истечёт шаг обучения.
              </p>

              <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                <button
                  type="button"
                  data-testid="srs-learn-ahead-btn"
                  onClick={() => {
                    if (!waitingRef) return;
                    setCursor((prev) =>
                      activateSrsSessionCard(prev, waitingRef)
                    );
                    setNowMs(Date.now());
                  }}
                  className="btn-ink min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
                  <span>Показать сейчас</span>
                </button>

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

            {builtQueue.summary.deferredReviewCount > 0 && (
              <p
                data-testid="srs-deferred-review-note"
                className="mb-4 text-xs leading-relaxed text-[#D97706] dark:text-[#F59E0B]"
              >
                Дневной лимит повторений достигнут. Просрочено ещё{' '}
                {builtQueue.summary.deferredReviewCount}.
              </p>
            )}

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
              {builtQueue.summary.deferredReviewCount > 0 && (
                <button
                  type="button"
                  data-testid="srs-extra-review-btn"
                  onClick={() => {
                    const deferred = builtQueue.summary.deferredReviewCount;
                    setExtraReviewQuota((q) => q + deferred);
                    setNowMs(Date.now());
                  }}
                  className="btn-ink min-h-[42px] px-4 py-2 text-xs font-semibold rounded-[10px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Повторить сверх лимита ({builtQueue.summary.deferredReviewCount})
                  </span>
                </button>
              )}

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
        )
      ) : (
        <div className="flex-1 flex flex-col justify-center md:block space-y-4 w-full min-w-0">

          {/* 3D Flip Card Stage */}
          <div
            className="relative w-full select-none grid grid-cols-1"
            style={{ perspective: '1300px' }}
          >
            <AnimatePresence initial={false}>
              <SrsFlipCard
                key={`${activeItem.ref.key}-${cardRenderNonce}`}
                item={activeItem}
                isFlipped={isFlipped}
                onToggleFlip={handleFlip}
                prefersReducedMotion={prefersReducedMotion}
                remainingCount={remainingQueueCount}
              />
            </AnimatePresence>
          </div>

          {/* Anki FSRS Controls */}
          <div className="pt-1 min-h-[120px] sm:min-h-[60px]">
            <AnimatePresence initial={false}>
              {isFlipped && (
                <motion.div
                  key="srs-rating-bar"
                  data-testid="srs-rating-bar"
                  initial={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 8, scale: 0.97 }
                  }
                  animate={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 1, y: 0, scale: 1 }
                  }
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 4, scale: 0.98 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0.08 : 0.14,
                    ease: FAST_EASE_OUT,
                  }}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2 will-change-transform"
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
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      <SrsSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={srsStore.settings}
        onUpdateSettings={onUpdateSettings}
        onResetProgress={() =>
          handleResetProgressInSession(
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
