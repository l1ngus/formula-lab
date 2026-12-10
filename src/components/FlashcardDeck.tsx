import React, { useEffect, useRef } from 'react';
import {
  animate,
  AnimatePresence,
  motion,
  MotionValue,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { FormulaItem } from '../types/formula';
import {
  computeFlashcardExitVector,
  detectFlashcardSwipe,
  FlashcardExitVector,
  SwipeDirection,
} from '../utils/formulaEngine';
import { InteractiveFormulaCanvas } from './MathRenderer';

export interface FlashcardTransitionMeta {
  kind: 'next' | 'prev' | 'jump';
  exitVector: FlashcardExitVector;
  promoteProgress: number;
}

interface FlashcardDeckProps {
  formulas: FormulaItem[];
  currentIndex: number;
  moduleTitle: string;
  isFlipped: boolean;
  onToggleFlip: () => void;
  onSwipeDismiss: (
    direction: Exclude<SwipeDirection, 'none'>,
    exitVector: FlashcardExitVector,
    promoteProgress: number
  ) => void;
  transitionMeta: FlashcardTransitionMeta;
  edgeBumpSeq: number;
}

interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

const DECK_SPRING = {
  type: 'spring' as const,
  stiffness: 430,
  damping: 31,
  mass: 0.78,
};

const PREV_RETURN_SPRING = {
  type: 'spring' as const,
  stiffness: 370,
  damping: 29,
  mass: 0.84,
};

const REBOUND_SPRING = {
  type: 'spring' as const,
  stiffness: 480,
  damping: 30,
  mass: 0.72,
};

const FLIP_SPRING = {
  stiffness: 265,
  damping: 24,
  mass: 0.88,
};

const PRESS_SPRING = {
  type: 'spring' as const,
  stiffness: 650,
  damping: 34,
  mass: 0.45,
};

function formatCounter(index: number, total: number): string {
  return `${String(index + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
}

interface ActiveFlashcardProps {
  formula: FormulaItem;
  index: number;
  totalCount: number;
  moduleTitle: string;
  isFlipped: boolean;
  onToggleFlip: () => void;
  onSwipeDismiss: (
    direction: Exclude<SwipeDirection, 'none'>,
    exitVector: FlashcardExitVector,
    promoteProgress: number
  ) => void;
  deckDragProgress: MotionValue<number>;
  transitionMeta: FlashcardTransitionMeta;
  edgeBumpSeq: number;
  reducedMotion: boolean;
}

const ActiveFlashcard: React.FC<ActiveFlashcardProps> = ({
  formula,
  index,
  totalCount,
  moduleTitle,
  isFlipped,
  onToggleFlip,
  onSwipeDismiss,
  deckDragProgress,
  transitionMeta,
  edgeBumpSeq,
  reducedMotion,
}) => {
  const cardX = useMotionValue(0);
  const cardY = useMotionValue(0);
  const cardRotate = useMotionValue(0);
  const pressScale = useMotionValue(1);
  const localDragProgress = useMotionValue(0);

  // Volumetric 3D flip spring (0 -> 180)
  const flipTarget = useMotionValue(isFlipped ? 180 : 0);
  const flipRotateY = useSpring(flipTarget, FLIP_SPRING);

  useEffect(() => {
    if (reducedMotion) {
      flipTarget.jump(isFlipped ? 180 : 0);
      flipRotateY.jump(isFlipped ? 180 : 0);
    } else {
      flipTarget.set(isFlipped ? 180 : 0);
    }
  }, [isFlipped, reducedMotion, flipTarget, flipRotateY]);

  // Mid-flip Z-lift, vertical arc, shadow expansion, and specular sheen
  const flipScale = useTransform(flipRotateY, [0, 90, 180], [1, 1.036, 1]);
  const flipLiftY = useTransform(flipRotateY, [0, 90, 180], [0, -8, 0]);
  const combinedScale = useTransform(
    [pressScale, flipScale],
    ([press, flip]: number[]) => (reducedMotion ? 1 : press * flip)
  );

  const flipShadowProgress = useTransform(
    flipRotateY,
    [0, 90, 180],
    [0, 1, 0]
  );
  const shadowOpacity = useTransform(
    [flipShadowProgress, localDragProgress],
    ([flipP, dragP]: number[]) =>
      reducedMotion ? 0 : Math.min(1, flipP * 0.9 + dragP * 0.75)
  );
  const shadowScale = useTransform(
    [flipShadowProgress, localDragProgress],
    ([flipP, dragP]: number[]) =>
      reducedMotion ? 1 : 0.94 + Math.max(flipP, dragP) * 0.1
  );

  // Directional specular sheen on front & back faces during flip
  const frontSheenOpacity = useTransform(
    flipRotateY,
    [0, 22, 65, 92],
    [0, 0.55, 0.85, 0]
  );
  const frontSheenX = useTransform(flipRotateY, [0, 90], ['-65%', '65%']);

  const backSheenOpacity = useTransform(
    flipRotateY,
    [88, 118, 158, 180],
    [0, 0.85, 0.5, 0]
  );
  const backSheenX = useTransform(flipRotateY, [90, 180], ['-65%', '65%']);

  // Subtle drag opacity taper on card wrapper
  const dragOpacity = useTransform(localDragProgress, [0, 1], [1, 0.82]);

  // Edge-of-deck bump when pressing ArrowLeft on card #1
  const lastBumpSeqRef = useRef<number>(edgeBumpSeq);
  useEffect(() => {
    if (edgeBumpSeq === lastBumpSeqRef.current) return;
    lastBumpSeqRef.current = edgeBumpSeq;
    if (reducedMotion) return;

    animate(cardX, [0, 12, -5, 2, 0], {
      duration: 0.3,
      ease: [0.22, 1, 0.36, 1],
    });
    animate(cardRotate, [0, 1.4, -0.6, 0], {
      duration: 0.3,
      ease: [0.22, 1, 0.36, 1],
    });
  }, [edgeBumpSeq, reducedMotion, cardX, cardRotate]);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    grabYRatio: number;
    hasDragged: boolean;
    captured: boolean;
    scrollContainer: HTMLElement | null;
    samples: VelocitySample[];
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    grabYRatio: 0,
    hasDragged: false,
    captured: false,
    scrollContainer: null,
    samples: [],
  });
  const suppressClickRef = useRef<boolean>(false);

  const computeVelocity = (samples: VelocitySample[]): { vx: number; vy: number } => {
    if (samples.length < 2) return { vx: 0, vy: 0 };
    const latest = samples[samples.length - 1];
    let earliest = samples[0];
    for (let i = samples.length - 2; i >= 0; i--) {
      earliest = samples[i];
      if (latest.t - earliest.t >= 45) break;
    }
    const dtSec = Math.max(0.012, (latest.t - earliest.t) / 1000);
    return {
      vx: (latest.x - earliest.x) / dtSec,
      vy: (latest.y - earliest.y) / dtSec,
    };
  };

  const resetDragWithSpring = () => {
    if (reducedMotion) {
      cardX.jump(0);
      cardY.jump(0);
      cardRotate.jump(0);
      localDragProgress.jump(0);
      deckDragProgress.jump(0);
      pressScale.jump(1);
      return;
    }
    animate(cardX, 0, REBOUND_SPRING);
    animate(cardY, 0, REBOUND_SPRING);
    animate(cardRotate, 0, REBOUND_SPRING);
    animate(localDragProgress, 0, REBOUND_SPRING);
    animate(deckDragProgress, 0, REBOUND_SPRING);
    animate(pressScale, 1, PRESS_SPRING);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // Stop any in-flight rebound so gesture is immediately interruptible
    cardX.stop();
    cardY.stop();
    cardRotate.stop();
    localDragProgress.stop();
    deckDragProgress.stop();
    pressScale.stop();

    const rect = wrapperRef.current?.getBoundingClientRect();
    const grabYRatio = rect
      ? Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1))
      : 0;

    const targetEl = e.target as HTMLElement | null;
    const scrollEl = targetEl?.closest(
      '[data-formula-scroll="true"]'
    ) as HTMLElement | null;
    const hasHorizontalOverflow = Boolean(
      scrollEl && scrollEl.scrollWidth > scrollEl.clientWidth + 2
    );

    const now = performance.now();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      grabYRatio,
      hasDragged: false,
      captured: false,
      scrollContainer: hasHorizontalOverflow ? scrollEl : null,
      samples: [{ x: e.clientX, y: e.clientY, t: now }],
    };
    suppressClickRef.current = false;

    if (!reducedMotion) {
      animate(pressScale, 0.985, PRESS_SPRING);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const dist = Math.hypot(dx, dy);

    // Arbitrate horizontal scroll on wide formulas on the back face
    if (!st.hasDragged && dist > 6 && st.scrollContainer) {
      const isHorizontalIntent = Math.abs(dx) > Math.abs(dy) * 1.15;
      if (isHorizontalIntent) {
        const el = st.scrollContainer;
        const canScrollRight =
          dx < 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
        const canScrollLeft = dx > 0 && el.scrollLeft > 2;
        if (canScrollRight || canScrollLeft) {
          st.active = false;
          if (!reducedMotion) {
            animate(pressScale, 1, PRESS_SPRING);
          }
          return;
        }
      }
    }

    if (!st.hasDragged && dist > 8) {
      st.hasDragged = true;
      suppressClickRef.current = true;
      if (!st.captured && wrapperRef.current) {
        try {
          wrapperRef.current.setPointerCapture(e.pointerId);
          st.captured = true;
        } catch {
          // ignore synthetic pointer events without active pointerId
        }
      }
      if (!reducedMotion) {
        animate(pressScale, 1, PRESS_SPRING);
      }
    }

    if (st.hasDragged) {
      const now = performance.now();
      st.samples.push({ x: e.clientX, y: e.clientY, t: now });
      if (st.samples.length > 8) {
        st.samples.shift();
      }

      cardX.set(dx);
      cardY.set(dy);

      const pivotFactor = 1 - 0.32 * st.grabYRatio;
      const tilt = Math.max(-14, Math.min(14, dx * 0.042 * pivotFactor));
      cardRotate.set(reducedMotion ? 0 : tilt);

      const progress = Math.min(1, dist / 140);
      localDragProgress.set(progress);
      deckDragProgress.set(progress);
    }
  };

  const finishPointer = (
    e: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean
  ) => {
    const st = dragStateRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

    const wasDragged = st.hasDragged;
    const grabYRatio = st.grabYRatio;
    const samples = st.samples;
    st.active = false;

    if (st.captured && wrapperRef.current) {
      try {
        wrapperRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      st.captured = false;
    }

    if (!wasDragged || cancelled) {
      resetDragWithSpring();
      return;
    }

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    const { vx, vy } = computeVelocity(samples);
    const swipeDir = detectFlashcardSwipe(dx, dy, undefined, vx, vy);

    if (swipeDir !== 'none') {
      const exitVector = computeFlashcardExitVector(
        swipeDir,
        dx,
        dy,
        vx,
        vy,
        grabYRatio
      );
      const promoteProgress = Math.min(1, Math.hypot(dx, dy) / 140);
      suppressClickRef.current = true;
      deckDragProgress.jump(0);
      onSwipeDismiss(swipeDir, exitVector, promoteProgress);
    } else {
      resetDragWithSpring();
    }
  };

  const formattedCounter = formatCounter(index, totalCount);

  return (
    <motion.div
      ref={wrapperRef}
      custom={transitionMeta}
      variants={{
        initial: (meta: FlashcardTransitionMeta) => {
          if (reducedMotion) {
            return { opacity: 0, x: 0, y: 0, scale: 1, rotate: 0, zIndex: 25 };
          }
          if (meta.kind === 'prev') {
            return {
              x: -240,
              y: -22,
              rotate: -9,
              scale: 0.96,
              opacity: 0,
              zIndex: 35,
            };
          }
          if (meta.kind === 'jump') {
            return {
              x: 0,
              y: 10,
              rotate: 0,
              scale: 0.97,
              opacity: 0,
              zIndex: 25,
            };
          }
          const p = Math.max(0, Math.min(1, meta.promoteProgress));
          return {
            x: 0,
            y: Number((6 * (1 - p)).toFixed(2)),
            rotate: 0,
            scale: Number((0.965 + 0.035 * p).toFixed(4)),
            opacity: Number((0.88 + 0.12 * p).toFixed(3)),
            zIndex: 25,
          };
        },
        animate: {
          x: 0,
          y: 0,
          rotate: 0,
          scale: 1,
          opacity: 1,
          zIndex: 25,
          pointerEvents: 'auto' as const,
          transition: reducedMotion
            ? { duration: 0.14 }
            : transitionMeta.kind === 'prev'
              ? PREV_RETURN_SPRING
              : DECK_SPRING,
        },
        exit: (meta: FlashcardTransitionMeta) => {
          if (reducedMotion) {
            return {
              opacity: 0,
              zIndex: 15,
              pointerEvents: 'none' as const,
              transition: { duration: 0.12 },
            };
          }
          if (meta.kind === 'prev') {
            return {
              x: 0,
              y: 6,
              rotate: 0,
              scale: 0.965,
              opacity: 0,
              zIndex: 15,
              pointerEvents: 'none' as const,
              transition: {
                duration: 0.24,
                ease: [0.22, 1, 0.36, 1],
              },
            };
          }
          if (meta.kind === 'jump') {
            return {
              x: 0,
              y: -8,
              scale: 0.97,
              opacity: 0,
              zIndex: 15,
              pointerEvents: 'none' as const,
              transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
            };
          }
          return {
            x: meta.exitVector.x,
            y: meta.exitVector.y,
            rotate: meta.exitVector.rotate,
            scale: 0.94,
            opacity: 0,
            zIndex: 35,
            pointerEvents: 'none' as const,
            transition: {
              duration: 0.28,
              ease: [0.22, 1, 0.36, 1],
            },
          };
        },
      }}
      initial="initial"
      animate="animate"
      exit="exit"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      style={{
        x: cardX,
        y: cardY,
        rotate: cardRotate,
      }}
      className="col-start-1 row-start-1 relative w-full touch-none will-change-transform"
    >
      <motion.div
        style={{ opacity: dragOpacity }}
        className="relative w-full"
      >
        {/* Dynamic Lift Shadow under Active Card during 3D flip & drag */}
        <motion.div
          aria-hidden="true"
          style={{
            opacity: shadowOpacity,
            scale: shadowScale,
          }}
          className="pointer-events-none absolute -inset-x-3 -bottom-5 top-4 rounded-[20px] flashcard-lift-shadow blur-md will-change-transform"
        />

        {/* Inner 3D Volumetric Flip Button */}
        <motion.button
          type="button"
          data-testid="flashcard-surface"
          data-flipped={isFlipped ? 'true' : 'false'}
          aria-label={
            isFlipped
              ? `Формула: ${formula.name}`
              : `Карточка: ${formula.name}`
          }
          onClick={() => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            onToggleFlip();
          }}
          style={{
            transformStyle: reducedMotion ? 'flat' : 'preserve-3d',
            rotateY: reducedMotion ? 0 : flipRotateY,
            scale: combinedScale,
            y: reducedMotion ? 0 : flipLiftY,
          }}
          className="relative w-full min-h-[270px] sm:min-h-[340px] rounded-[14px] cursor-pointer focus:outline-none will-change-transform"
        >
        {/* FRONT FACE: Top monospace metadata + Centered formula name */}
        <motion.div
          data-testid="flashcard-formula-front"
          animate={
            reducedMotion
              ? { opacity: isFlipped ? 0 : 1 }
              : undefined
          }
          transition={reducedMotion ? { duration: 0.14 } : undefined}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: reducedMotion ? undefined : 'translateZ(1px)',
            pointerEvents: isFlipped ? 'none' : 'auto',
          }}
          className="absolute inset-0 w-full h-full rounded-[14px] studio-surface p-6 sm:p-10 flex flex-col justify-between text-center overflow-hidden"
        >
          {/* Specular sheen sweep during front-to-back flip */}
          {!reducedMotion && (
            <motion.div
              aria-hidden="true"
              style={{
                opacity: frontSheenOpacity,
                x: frontSheenX,
              }}
              className="pointer-events-none absolute inset-0 flashcard-sheen will-change-transform"
            />
          )}

          <div className="relative z-10 flex items-center justify-between gap-3 text-[11px] font-mono-tabular uppercase tracking-widest text-[#9C9A92] dark:text-[#5E5D58]">
            <span className="truncate">{moduleTitle}</span>
            <span className="shrink-0">{formattedCounter}</span>
          </div>

          <div className="relative z-10 my-auto py-4 flex items-center justify-center">
            <h1 className="text-xl sm:text-2xl font-bold text-[#141413] dark:text-[#F2F0E8] max-w-xl mx-auto leading-snug break-words [text-wrap:balance]">
              {formula.name}
            </h1>
          </div>

          <div className="relative z-10 text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
            <span className="sm:hidden">Нажмите, чтобы перевернуть</span>
            <span className="hidden sm:inline">
              Нажмите или Пробел, чтобы перевернуть
            </span>
          </div>
        </motion.div>

        {/* BACK FACE: Large Lora formula + Thin decorative inner dot-grid frame */}
        <motion.div
          data-testid="flashcard-formula-back"
          animate={
            reducedMotion
              ? { opacity: isFlipped ? 1 : 0 }
              : undefined
          }
          transition={reducedMotion ? { duration: 0.14 } : undefined}
          style={{
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            transform: reducedMotion
              ? undefined
              : 'rotateY(180deg) translateZ(1px)',
            pointerEvents: isFlipped ? 'auto' : 'none',
          }}
          className="absolute inset-0 w-full h-full rounded-[14px] studio-surface p-3 sm:p-4 flex items-center justify-center overflow-hidden"
        >
          {/* Specular sheen sweep during back-to-front flip */}
          {!reducedMotion && (
            <motion.div
              aria-hidden="true"
              style={{
                opacity: backSheenOpacity,
                x: backSheenX,
              }}
              className="pointer-events-none absolute inset-0 z-20 flashcard-sheen will-change-transform"
            />
          )}

          <div className="relative z-10 w-full h-full rounded-[10px] border border-black/[0.08] dark:border-white/[0.09] bg-dot-grid px-4 sm:px-8 py-4 flex flex-col items-center justify-center overflow-hidden">
            <div
              data-formula-scroll="true"
              className="w-full max-w-full py-2 px-1"
            >
              <InteractiveFormulaCanvas
                tokens={formula.tokens}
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
          </div>
        </motion.div>
      </motion.button>
      </motion.div>
    </motion.div>
  );
};

export const FlashcardDeck: React.FC<FlashcardDeckProps> = ({
  formulas,
  currentIndex,
  moduleTitle,
  isFlipped,
  onToggleFlip,
  onSwipeDismiss,
  transitionMeta,
  edgeBumpSeq,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const deckDragProgress = useMotionValue(0);

  // Layer 1 (Actual Next Card) dynamically rises & scales with top card drag
  const layer1Y = useTransform(deckDragProgress, [0, 1], [6, 0]);
  const layer1Scale = useTransform(deckDragProgress, [0, 1], [0.965, 1]);
  const layer1Opacity = useTransform(deckDragProgress, [0, 1], [0.88, 1]);

  // Layer 2 (Card i + 2) dynamically promotes toward Layer 1 slot
  const layer2Y = useTransform(deckDragProgress, [0, 1], [12, 6]);
  const layer2Scale = useTransform(deckDragProgress, [0, 1], [0.93, 0.965]);
  const layer2Opacity = useTransform(deckDragProgress, [0, 1], [0.58, 0.88]);

  const currentFormula = formulas[currentIndex] || formulas[0];
  const nextFormula = formulas[currentIndex + 1] || null;
  const hasThirdLayer = currentIndex + 2 < formulas.length;

  useEffect(() => {
    deckDragProgress.jump(0);
  }, [currentIndex, deckDragProgress]);

  if (!currentFormula) return null;

  return (
    <div
      data-testid="flashcard-container"
      className="relative pt-2 pb-5 w-full select-none grid grid-cols-1"
      style={{ perspective: '1300px' }}
    >
      {/* Layer 2: Deepest visible card in deck (i + 2) */}
      {hasThirdLayer && (
        <motion.div
          aria-hidden="true"
          style={
            prefersReducedMotion
              ? { y: 12, scale: 0.93, opacity: 0.58 }
              : {
                  y: layer2Y,
                  scale: layer2Scale,
                  opacity: layer2Opacity,
                }
          }
          className="col-start-1 row-start-1 pointer-events-none z-0 w-full min-h-[270px] sm:min-h-[340px] rounded-[14px] studio-surface will-change-transform"
        />
      )}

      {/* Layer 1: Live Next Card Preview (i + 1) */}
      {nextFormula && (
        <motion.div
          aria-hidden="true"
          style={
            prefersReducedMotion
              ? { y: 6, scale: 0.965, opacity: 0.88 }
              : {
                  y: layer1Y,
                  scale: layer1Scale,
                  opacity: layer1Opacity,
                }
          }
          className="col-start-1 row-start-1 pointer-events-none z-10 w-full min-h-[270px] sm:min-h-[340px] will-change-transform"
        >
          <motion.div
            key={nextFormula.id}
            initial={
              prefersReducedMotion
                ? false
                : transitionMeta.kind === 'prev'
                  ? { y: -6, scale: 1.036, opacity: 1 }
                  : { y: 6, scale: 0.964, opacity: 0.65 }
            }
            animate={{ y: 0, scale: 1, opacity: 1 }}
            transition={
              prefersReducedMotion ? { duration: 0.12 } : DECK_SPRING
            }
            className="w-full h-full min-h-[270px] sm:min-h-[340px] rounded-[14px] studio-surface p-6 sm:p-10 flex flex-col justify-between text-center overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 text-[11px] font-mono-tabular uppercase tracking-widest text-[#9C9A92] dark:text-[#5E5D58]">
              <span className="truncate">{moduleTitle}</span>
              <span className="shrink-0">
                {formatCounter(currentIndex + 1, formulas.length)}
              </span>
            </div>

            <div className="my-auto py-4 flex items-center justify-center">
              <div className="text-xl sm:text-2xl font-bold text-[#141413] dark:text-[#F2F0E8] max-w-xl mx-auto leading-snug break-words [text-wrap:balance]">
                {nextFormula.name}
              </div>
            </div>

            <div className="text-[11px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
              <span className="sm:hidden">Нажмите, чтобы перевернуть</span>
              <span className="hidden sm:inline">
                Нажмите или Пробел, чтобы перевернуть
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Active Top Card (with interruptible AnimatePresence exit & prev-return) */}
      <AnimatePresence initial={false} custom={transitionMeta}>
        <ActiveFlashcard
          key={currentFormula.id}
          formula={currentFormula}
          index={currentIndex}
          totalCount={formulas.length}
          moduleTitle={moduleTitle}
          isFlipped={isFlipped}
          onToggleFlip={onToggleFlip}
          onSwipeDismiss={onSwipeDismiss}
          deckDragProgress={deckDragProgress}
          transitionMeta={transitionMeta}
          edgeBumpSeq={edgeBumpSeq}
          reducedMotion={prefersReducedMotion}
        />
      </AnimatePresence>
    </div>
  );
};
