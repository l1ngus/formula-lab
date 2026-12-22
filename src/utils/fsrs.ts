import { FormulaItem, FormulaModule } from '../types/formula';
import {
  SrsCardPhase,
  SrsCardState,
  SrsDailyActivity,
  SrsDailyModuleActivity,
  SrsQueueCardRef,
  SrsQueueSummary,
  SrsRating,
  SrsRatingPreview,
  SrsSettings,
  SrsStoreState,
} from '../types/srs';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/**
 * FSRS-5 standard default weights (w[0..18]).
 * Reference: open-spaced-repetition/fsrs4anki default parameters.
 */
export const FSRS5_DEFAULT_WEIGHTS = [
  0.40255, // w0: initial stability for Again
  1.18385, // w1: initial stability for Hard
  3.173,   // w2: initial stability for Good
  15.69105,// w3: initial stability for Easy
  7.1949,  // w4: initial difficulty base
  0.5345,  // w5: initial difficulty grade scaling
  1.4604,  // w6: difficulty delta
  0.0046,  // w7: mean reversion weight
  1.54575, // w8: recall stability factor
  0.1192,  // w9: stability damping exponent
  1.01925, // w10: retrievability sensitivity
  1.9395,  // w11: forget stability base
  0.11,    // w12: forget difficulty exponent
  0.29605, // w13: forget stability exponent
  2.2698,  // w14: forget retrievability sensitivity
  0.2315,  // w15: hard penalty
  2.9898,  // w16: easy bonus
  0.51655, // w17: same-day short-term stability scale
  0.6621,  // w18: same-day short-term offset
] as const;

const FSRS_DECAY = -0.5;
const FSRS_FACTOR = 19 / 81;

export const DEFAULT_SRS_SETTINGS: SrsSettings = {
  desiredRetention: 0.9,
  newCardsPerDay: 20,
  maxReviewsPerDay: 100,
  learningStepsMinutes: [1, 10],
  relearningStepsMinutes: [10],
  maximumIntervalDays: 36500,
};

export function createDefaultSrsStoreState(): SrsStoreState {
  return {
    version: 1,
    settings: { ...DEFAULT_SRS_SETTINGS },
    cards: {},
    daily: {},
  };
}

export function makeSrsCardKey(moduleId: string, formulaId: string): string {
  return `${moduleId}::${formulaId}`;
}

function deriveModuleIdFromCardKey(
  key: string,
  previousCard?: SrsCardState
): string {
  if (previousCard?.moduleId) return previousCard.moduleId;
  const separatorIdx = key.indexOf('::');
  return separatorIdx >= 0 ? key.slice(0, separatorIdx) : key;
}

export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function createNewSrsCardState(
  moduleId: string,
  formulaId: string,
  nowMs: number = Date.now()
): SrsCardState {
  return {
    key: makeSrsCardKey(moduleId, formulaId),
    moduleId,
    formulaId,
    phase: 'new',
    due: nowMs,
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    learningStep: 0,
  };
}

/**
 * FSRS-4.5 / FSRS-5 power-law forgetting curve:
 * R(t, S) = (1 + F * t / S)^C
 */
export function computeRetrievability(
  elapsedDays: number,
  stability: number
): number {
  if (stability <= 0) return 0;
  if (elapsedDays <= 0) return 1;
  return Math.pow(1 + (FSRS_FACTOR * elapsedDays) / stability, FSRS_DECAY);
}

/**
 * Converts memory stability S and desired retention r into optimal interval (in days).
 */
export function computeOptimalIntervalDays(
  stability: number,
  desiredRetention: number,
  maximumIntervalDays: number = DEFAULT_SRS_SETTINGS.maximumIntervalDays
): number {
  const safeRetention = clamp(desiredRetention, 0.7, 0.99);
  const rawDays =
    (stability / FSRS_FACTOR) * (Math.pow(safeRetention, 1 / FSRS_DECAY) - 1);
  return clamp(Math.round(rawDays), 1, maximumIntervalDays);
}

export function initStability(rating: SrsRating): number {
  return Math.max(0.1, FSRS5_DEFAULT_WEIGHTS[rating - 1]);
}

export function initDifficulty(rating: SrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const d = w[4] - Math.exp(w[5] * (rating - 1)) + 1;
  return clamp(Number(d.toFixed(4)), 1, 10);
}

export function nextDifficulty(currentD: number, rating: SrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const deltaD = -w[6] * (rating - 3);
  const linearDamped = currentD + (deltaD * (10 - currentD)) / 9;
  const d0Easy = initDifficulty(4);
  const meanReverted = w[7] * d0Easy + (1 - w[7]) * linearDamped;
  return clamp(Number(meanReverted.toFixed(4)), 1, 10);
}

export function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: SrsRating
): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const hardPenalty = rating === 2 ? w[15] : 1;
  const easyBonus = rating === 4 ? w[16] : 1;
  const multiplier =
    1 +
    Math.exp(w[8]) *
      (11 - d) *
      Math.pow(s, -w[9]) *
      (Math.exp((1 - r) * w[10]) - 1) *
      hardPenalty *
      easyBonus;
  return Math.max(0.1, Number((s * multiplier).toFixed(4)));
}

export function nextForgetStability(d: number, s: number, r: number): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const sNew =
    w[11] *
    Math.pow(d, -w[12]) *
    (Math.pow(s + 1, w[13]) - 1) *
    Math.exp((1 - r) * w[14]);
  return Math.max(0.1, Math.min(s, Number(sNew.toFixed(4))));
}

export function nextShortTermStability(s: number, rating: SrsRating): number {
  const w = FSRS5_DEFAULT_WEIGHTS;
  const nextS = s * Math.exp(w[17] * (rating - 3 + w[18]));
  return Math.max(0.1, Number(nextS.toFixed(4)));
}

function getReviewDaysForRatings(
  stabilityMap: Record<2 | 3 | 4, number>,
  settings: SrsSettings
): Record<2 | 3 | 4, number> {
  let hardDays = computeOptimalIntervalDays(
    stabilityMap[2],
    settings.desiredRetention,
    settings.maximumIntervalDays
  );
  let goodDays = computeOptimalIntervalDays(
    stabilityMap[3],
    settings.desiredRetention,
    settings.maximumIntervalDays
  );
  let easyDays = computeOptimalIntervalDays(
    stabilityMap[4],
    settings.desiredRetention,
    settings.maximumIntervalDays
  );

  // Preserve strict Anki-like monotonic ordering Hard <= Good < Easy
  hardDays = Math.min(hardDays, goodDays);
  if (goodDays <= hardDays && settings.maximumIntervalDays > hardDays) {
    goodDays = Math.min(settings.maximumIntervalDays, hardDays + 1);
  }
  if (easyDays <= goodDays && settings.maximumIntervalDays > goodDays) {
    easyDays = Math.min(settings.maximumIntervalDays, goodDays + 1);
  }

  return {
    2: hardDays,
    3: goodDays,
    4: easyDays,
  };
}

/**
 * Computes all 4 rating previews (Again / Hard / Good / Easy) for a card at `nowMs`.
 */
export function previewSrsRatings(
  card: SrsCardState,
  settings: SrsSettings = DEFAULT_SRS_SETTINGS,
  nowMs: number = Date.now()
): Record<SrsRating, SrsRatingPreview> {
  const learningSteps =
    settings.learningStepsMinutes.length > 0
      ? settings.learningStepsMinutes
      : [1, 10];
  const relearningSteps =
    settings.relearningStepsMinutes.length > 0
      ? settings.relearningStepsMinutes
      : [10];

  const elapsedDays = card.lastReview
    ? Math.max(0, (nowMs - card.lastReview) / MS_PER_DAY)
    : 0;

  // Case 1: New or Learning card
  if (card.phase === 'new' || card.phase === 'learning') {
    const stepIdx = clamp(card.learningStep, 0, learningSteps.length - 1);
    const currentStepMin = learningSteps[stepIdx];
    const againMin = learningSteps[0];
    const hardMin =
      stepIdx === 0 && learningSteps.length >= 2
        ? Math.round((learningSteps[0] + learningSteps[1]) / 2)
        : currentStepMin;

    const baseS = card.stability > 0 ? card.stability : initStability(3);
    const baseD = card.difficulty > 0 ? card.difficulty : initDifficulty(3);

    // Again (1)
    const againState: SrsCardState = {
      ...card,
      phase: 'learning',
      learningStep: 0,
      due: nowMs + againMin * MS_PER_MINUTE,
      stability: card.phase === 'new' ? initStability(1) : nextShortTermStability(baseS, 1),
      difficulty: card.phase === 'new' ? initDifficulty(1) : nextDifficulty(baseD, 1),
      elapsedDays,
      scheduledDays: 0,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    // Hard (2)
    const hardState: SrsCardState = {
      ...card,
      phase: 'learning',
      learningStep: stepIdx,
      due: nowMs + hardMin * MS_PER_MINUTE,
      stability: card.phase === 'new' ? initStability(2) : nextShortTermStability(baseS, 2),
      difficulty: card.phase === 'new' ? initDifficulty(2) : nextDifficulty(baseD, 2),
      elapsedDays,
      scheduledDays: 0,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    // Good (3)
    const nextStep = stepIdx + 1;
    let goodState: SrsCardState;
    let goodIntervalMs: number;
    const goodGradStability =
      card.phase === 'new' ? initStability(3) : nextShortTermStability(baseS, 3);
    const goodGradDifficulty =
      card.phase === 'new' ? initDifficulty(3) : nextDifficulty(baseD, 3);
    const goodGradDays = computeOptimalIntervalDays(
      goodGradStability,
      settings.desiredRetention,
      settings.maximumIntervalDays
    );

    if (nextStep < learningSteps.length) {
      const nextStepMin = learningSteps[nextStep];
      goodIntervalMs = nextStepMin * MS_PER_MINUTE;
      goodState = {
        ...card,
        phase: 'learning',
        learningStep: nextStep,
        due: nowMs + goodIntervalMs,
        stability: goodGradStability,
        difficulty: goodGradDifficulty,
        elapsedDays,
        scheduledDays: 0,
        reps: card.reps + 1,
        lastReview: nowMs,
      };
    } else {
      goodIntervalMs = goodGradDays * MS_PER_DAY;
      goodState = {
        ...card,
        phase: 'review',
        learningStep: 0,
        due: nowMs + goodIntervalMs,
        stability: goodGradStability,
        difficulty: goodGradDifficulty,
        elapsedDays,
        scheduledDays: goodGradDays,
        reps: card.reps + 1,
        lastReview: nowMs,
      };
    }

    // Easy (4) — immediate graduation to review
    const easyS =
      card.phase === 'new' ? initStability(4) : nextShortTermStability(baseS, 4);
    const easyD =
      card.phase === 'new' ? initDifficulty(4) : nextDifficulty(baseD, 4);
    let easyDays = computeOptimalIntervalDays(
      easyS,
      settings.desiredRetention,
      settings.maximumIntervalDays
    );
    if (easyDays <= goodGradDays && settings.maximumIntervalDays > goodGradDays) {
      easyDays = Math.min(settings.maximumIntervalDays, goodGradDays + 1);
    }
    easyDays = Math.max(easyDays, Math.min(settings.maximumIntervalDays, 4));
    const easyIntervalMs = easyDays * MS_PER_DAY;
    const easyState: SrsCardState = {
      ...card,
      phase: 'review',
      learningStep: 0,
      due: nowMs + easyIntervalMs,
      stability: easyS,
      difficulty: easyD,
      elapsedDays,
      scheduledDays: easyDays,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    return {
      1: {
        rating: 1,
        intervalMs: againMin * MS_PER_MINUTE,
        label: formatSrsIntervalRu(againMin * MS_PER_MINUTE),
        nextState: againState,
      },
      2: {
        rating: 2,
        intervalMs: hardMin * MS_PER_MINUTE,
        label: formatSrsIntervalRu(hardMin * MS_PER_MINUTE),
        nextState: hardState,
      },
      3: {
        rating: 3,
        intervalMs: goodIntervalMs,
        label: formatSrsIntervalRu(goodIntervalMs),
        nextState: goodState,
      },
      4: {
        rating: 4,
        intervalMs: easyIntervalMs,
        label: formatSrsIntervalRu(easyIntervalMs),
        nextState: easyState,
      },
    };
  }

  // Case 2: Relearning card (after a lapse)
  if (card.phase === 'relearning') {
    const stepIdx = clamp(card.learningStep, 0, relearningSteps.length - 1);
    const currentStepMin = relearningSteps[stepIdx];
    const againMin = relearningSteps[0];
    const hardMin =
      stepIdx === 0 && relearningSteps.length >= 2
        ? Math.round((relearningSteps[0] + relearningSteps[1]) / 2)
        : currentStepMin;

    const sBase = Math.max(0.1, card.stability);
    const dBase = clamp(card.difficulty || initDifficulty(3), 1, 10);

    const againState: SrsCardState = {
      ...card,
      phase: 'relearning',
      learningStep: 0,
      due: nowMs + againMin * MS_PER_MINUTE,
      stability: nextShortTermStability(sBase, 1),
      difficulty: nextDifficulty(dBase, 1),
      elapsedDays,
      scheduledDays: 0,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    const hardState: SrsCardState = {
      ...card,
      phase: 'relearning',
      learningStep: stepIdx,
      due: nowMs + hardMin * MS_PER_MINUTE,
      stability: nextShortTermStability(sBase, 2),
      difficulty: nextDifficulty(dBase, 2),
      elapsedDays,
      scheduledDays: 0,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    const nextStep = stepIdx + 1;
    const goodS = nextShortTermStability(sBase, 3);
    const goodD = nextDifficulty(dBase, 3);
    const goodDays = computeOptimalIntervalDays(
      goodS,
      settings.desiredRetention,
      settings.maximumIntervalDays
    );

    let goodState: SrsCardState;
    let goodIntervalMs: number;
    if (nextStep < relearningSteps.length) {
      goodIntervalMs = relearningSteps[nextStep] * MS_PER_MINUTE;
      goodState = {
        ...card,
        phase: 'relearning',
        learningStep: nextStep,
        due: nowMs + goodIntervalMs,
        stability: goodS,
        difficulty: goodD,
        elapsedDays,
        scheduledDays: 0,
        reps: card.reps + 1,
        lastReview: nowMs,
      };
    } else {
      goodIntervalMs = goodDays * MS_PER_DAY;
      goodState = {
        ...card,
        phase: 'review',
        learningStep: 0,
        due: nowMs + goodIntervalMs,
        stability: goodS,
        difficulty: goodD,
        elapsedDays,
        scheduledDays: goodDays,
        reps: card.reps + 1,
        lastReview: nowMs,
      };
    }

    const easyS = nextShortTermStability(sBase, 4);
    const easyD = nextDifficulty(dBase, 4);
    let easyDays = computeOptimalIntervalDays(
      easyS,
      settings.desiredRetention,
      settings.maximumIntervalDays
    );
    if (easyDays <= goodDays && settings.maximumIntervalDays > goodDays) {
      easyDays = Math.min(settings.maximumIntervalDays, goodDays + 1);
    }
    const easyIntervalMs = easyDays * MS_PER_DAY;
    const easyState: SrsCardState = {
      ...card,
      phase: 'review',
      learningStep: 0,
      due: nowMs + easyIntervalMs,
      stability: easyS,
      difficulty: easyD,
      elapsedDays,
      scheduledDays: easyDays,
      reps: card.reps + 1,
      lastReview: nowMs,
    };

    return {
      1: {
        rating: 1,
        intervalMs: againMin * MS_PER_MINUTE,
        label: formatSrsIntervalRu(againMin * MS_PER_MINUTE),
        nextState: againState,
      },
      2: {
        rating: 2,
        intervalMs: hardMin * MS_PER_MINUTE,
        label: formatSrsIntervalRu(hardMin * MS_PER_MINUTE),
        nextState: hardState,
      },
      3: {
        rating: 3,
        intervalMs: goodIntervalMs,
        label: formatSrsIntervalRu(goodIntervalMs),
        nextState: goodState,
      },
      4: {
        rating: 4,
        intervalMs: easyIntervalMs,
        label: formatSrsIntervalRu(easyIntervalMs),
        nextState: easyState,
      },
    };
  }

  // Case 3: Review card (long-term memory scheduling)
  const s = Math.max(0.1, card.stability || initStability(3));
  const d = clamp(card.difficulty || initDifficulty(3), 1, 10);
  const r = computeRetrievability(elapsedDays, s);
  const isSameDay = elapsedDays < 1;

  // Again (1) -> Lapse -> Relearning
  const forgetS = nextForgetStability(d, s, r);
  const forgetD = nextDifficulty(d, 1);
  const lapseMin = relearningSteps[0];
  const againIntervalMs =
    relearningSteps.length > 0 ? lapseMin * MS_PER_MINUTE : MS_PER_DAY;
  const againState: SrsCardState = {
    ...card,
    phase: relearningSteps.length > 0 ? 'relearning' : 'review',
    learningStep: 0,
    due: nowMs + againIntervalMs,
    stability: forgetS,
    difficulty: forgetD,
    elapsedDays,
    scheduledDays: relearningSteps.length > 0 ? 0 : 1,
    reps: card.reps + 1,
    lapses: card.lapses + 1,
    lastReview: nowMs,
  };

  const sHard = isSameDay ? nextShortTermStability(s, 2) : nextRecallStability(d, s, r, 2);
  const sGood = isSameDay ? nextShortTermStability(s, 3) : nextRecallStability(d, s, r, 3);
  const sEasy = isSameDay ? nextShortTermStability(s, 4) : nextRecallStability(d, s, r, 4);

  const daysMap = getReviewDaysForRatings(
    { 2: sHard, 3: sGood, 4: sEasy },
    settings
  );

  const buildReviewNext = (rating: 2 | 3 | 4, nextS: number): SrsCardState => {
    const days = daysMap[rating];
    return {
      ...card,
      phase: 'review',
      learningStep: 0,
      due: nowMs + days * MS_PER_DAY,
      stability: nextS,
      difficulty: nextDifficulty(d, rating),
      elapsedDays,
      scheduledDays: days,
      reps: card.reps + 1,
      lastReview: nowMs,
    };
  };

  return {
    1: {
      rating: 1,
      intervalMs: againIntervalMs,
      label: formatSrsIntervalRu(againIntervalMs),
      nextState: againState,
    },
    2: {
      rating: 2,
      intervalMs: daysMap[2] * MS_PER_DAY,
      label: formatSrsIntervalRu(daysMap[2] * MS_PER_DAY),
      nextState: buildReviewNext(2, sHard),
    },
    3: {
      rating: 3,
      intervalMs: daysMap[3] * MS_PER_DAY,
      label: formatSrsIntervalRu(daysMap[3] * MS_PER_DAY),
      nextState: buildReviewNext(3, sGood),
    },
    4: {
      rating: 4,
      intervalMs: daysMap[4] * MS_PER_DAY,
      label: formatSrsIntervalRu(daysMap[4] * MS_PER_DAY),
      nextState: buildReviewNext(4, sEasy),
    },
  };
}

/**
 * Applies a user's rating to the SRS store, updating card state and daily activity counters.
 */
export function applySrsRating(
  store: SrsStoreState,
  moduleId: string,
  formulaId: string,
  rating: SrsRating,
  nowMs: number = Date.now()
): {
  nextStore: SrsStoreState;
  updatedCard: SrsCardState;
  previousCard: SrsCardState | undefined;
  wasNewCard: boolean;
  wasReviewCard: boolean;
} {
  const key = makeSrsCardKey(moduleId, formulaId);
  const previousCard = store.cards[key];
  const currentCard =
    previousCard || createNewSrsCardState(moduleId, formulaId, nowMs);
  const previews = previewSrsRatings(currentCard, store.settings, nowMs);
  const updatedCard = previews[rating].nextState;

  const dateKey = getLocalDateKey(nowMs);
  const prevDaily: SrsDailyActivity = store.daily[dateKey] || {
    date: dateKey,
    newCount: 0,
    reviewCount: 0,
  };

  const wasNewCard = currentCard.phase === 'new';
  const wasReviewCard = currentCard.phase === 'review';

  const nextModuleActivity = { ...(prevDaily.modules || {}) };
  if (wasNewCard || wasReviewCard) {
    const prevModule = nextModuleActivity[moduleId] || {
      newCount: 0,
      reviewCount: 0,
    };
    nextModuleActivity[moduleId] = {
      newCount: prevModule.newCount + (wasNewCard ? 1 : 0),
      reviewCount: prevModule.reviewCount + (wasReviewCard ? 1 : 0),
    };
  }

  const nextDaily: SrsDailyActivity = {
    date: dateKey,
    newCount: prevDaily.newCount + (wasNewCard ? 1 : 0),
    reviewCount: prevDaily.reviewCount + (wasReviewCard ? 1 : 0),
    ...(Object.keys(nextModuleActivity).length > 0
      ? { modules: nextModuleActivity }
      : {}),
  };

  return {
    nextStore: {
      ...store,
      cards: {
        ...store.cards,
        [key]: updatedCard,
      },
      daily: {
        ...store.daily,
        [dateKey]: nextDaily,
      },
    },
    updatedCard,
    previousCard,
    wasNewCard,
    wasReviewCard,
  };
}

/**
 * Restores a previous card state and daily counts (Undo support).
 */
export function revertSrsRating(
  store: SrsStoreState,
  key: string,
  previousCard: SrsCardState | undefined,
  wasNewCard: boolean,
  wasReviewCard: boolean,
  nowMs: number = Date.now()
): SrsStoreState {
  const nextCards = { ...store.cards };
  if (previousCard) {
    nextCards[key] = previousCard;
  } else {
    delete nextCards[key];
  }

  const dateKey = getLocalDateKey(nowMs);
  const prevDaily = store.daily[dateKey];
  const nextDaily = { ...store.daily };
  if (prevDaily) {
    const moduleId = deriveModuleIdFromCardKey(key, previousCard);

    const nextModuleActivity = { ...(prevDaily.modules || {}) };
    const prevModule = moduleId ? nextModuleActivity[moduleId] : undefined;
    if (moduleId && prevModule) {
      const nextModule = {
        newCount: Math.max(0, prevModule.newCount - (wasNewCard ? 1 : 0)),
        reviewCount: Math.max(
          0,
          prevModule.reviewCount - (wasReviewCard ? 1 : 0)
        ),
      };
      if (nextModule.newCount === 0 && nextModule.reviewCount === 0) {
        delete nextModuleActivity[moduleId];
      } else {
        nextModuleActivity[moduleId] = nextModule;
      }
    }

    nextDaily[dateKey] = {
      date: dateKey,
      newCount: Math.max(0, prevDaily.newCount - (wasNewCard ? 1 : 0)),
      reviewCount: Math.max(
        0,
        prevDaily.reviewCount - (wasReviewCard ? 1 : 0)
      ),
      ...(Object.keys(nextModuleActivity).length > 0
        ? { modules: nextModuleActivity }
        : {}),
    };
  }

  return {
    ...store,
    cards: nextCards,
    daily: nextDaily,
  };
}

/**
 * Formats an interval in milliseconds into compact Russian Anki-style text.
 */
export function formatSrsIntervalRu(intervalMs: number): string {
  const minutes = Math.max(1, Math.round(intervalMs / MS_PER_MINUTE));
  if (intervalMs < MS_PER_MINUTE) {
    return '< 1 мин';
  }
  if (minutes < 60) {
    return `${minutes} мин`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} ч`;
  }
  const days = Math.max(1, Math.round(intervalMs / MS_PER_DAY));
  if (days < 14) {
    return `${days} д`;
  }
  if (days < 30) {
    const weeks = Math.round(days / 7);
    return `${weeks} нед`;
  }
  if (days < 365) {
    const months = Number((days / 30).toFixed(1));
    return `${months} мес`;
  }
  const years = Number((days / 365).toFixed(1));
  return `${years} г`;
}

export interface BuiltSrsQueue {
  /** Cards ready right now: due learning -> due reviews -> allowed new cards */
  dueNow: SrsQueueCardRef[];
  /** Intra-day learning/relearning cards whose timer is in the future (same session learn-ahead) */
  waitingLearning: SrsQueueCardRef[];
  summary: SrsQueueSummary;
}

export interface BuildSrsQueueOptions {
  moduleId?: string;
  moduleIds?: string[];
  nowMs?: number;
  /** Extra new cards unlocked beyond daily newCardsPerDay */
  extraNewQuota?: number;
  /** Extra review cards unlocked beyond daily maxReviewsPerDay */
  extraReviewQuota?: number;
  /** Ignore daily limits (used for per-module backlog counters) */
  ignoreDailyLimits?: boolean;
  /** @deprecated Learn-ahead is no longer applied; cards are shown only when due */
  learnAheadMs?: number;
}

export function buildSrsQueue(
  modules: FormulaModule[],
  store: SrsStoreState,
  options: BuildSrsQueueOptions = {}
): BuiltSrsQueue {
  const nowMs = options.nowMs ?? Date.now();
  const ignoreDailyLimits = options.ignoreDailyLimits === true;
  const dateKey = getLocalDateKey(nowMs);
  const todayStats = store.daily[dateKey] || {
    date: dateKey,
    newCount: 0,
    reviewCount: 0,
  };

  const remainingNewQuota = Math.max(
    0,
    store.settings.newCardsPerDay - todayStats.newCount + (options.extraNewQuota ?? 0)
  );
  const remainingReviewQuota = Math.max(
    0,
    store.settings.maxReviewsPerDay - todayStats.reviewCount + (options.extraReviewQuota ?? 0)
  );

  const selectedSet =
    options.moduleIds !== undefined ? new Set(options.moduleIds) : null;

  const targetModules = options.moduleId
    ? modules.filter((m) => m.id === options.moduleId)
    : selectedSet !== null
      ? modules.filter((m) => selectedSet.has(m.id))
      : modules;

  const dueLearning: Array<{ ref: SrsQueueCardRef; due: number }> = [];
  const waitingLearning: Array<{ ref: SrsQueueCardRef; due: number }> = [];
  const dueReviews: Array<{
    ref: SrsQueueCardRef;
    retrievability: number;
    due: number;
  }> = [];
  const allNew: SrsQueueCardRef[] = [];

  let totalCards = 0;
  let learnedCount = 0;
  let masteredCount = 0;
  let nextLearningDueAt: number | null = null;

  for (const mod of targetModules) {
    for (const formula of mod.formulas) {
      totalCards += 1;
      const key = makeSrsCardKey(mod.id, formula.id);
      const card = store.cards[key];
      const ref: SrsQueueCardRef = {
        key,
        moduleId: mod.id,
        formulaId: formula.id,
      };

      if (!card || card.phase === 'new') {
        allNew.push(ref);
        continue;
      }

      if (card.phase === 'learning' || card.phase === 'relearning') {
        if (card.phase === 'relearning') {
          // A lapsed card stays part of long-term memory progress; don't make
          // the "В памяти" counter drop while it is being relearned.
          learnedCount += 1;
        }
        if (card.due <= nowMs) {
          dueLearning.push({ ref, due: card.due });
        } else {
          waitingLearning.push({ ref, due: card.due });
          if (nextLearningDueAt === null || card.due < nextLearningDueAt) {
            nextLearningDueAt = card.due;
          }
        }
        continue;
      }

      // phase === 'review'
      learnedCount += 1;
      if (card.stability >= 21) {
        masteredCount += 1;
      }

      if (card.due <= nowMs) {
        const elapsedDays = card.lastReview
          ? Math.max(0, (nowMs - card.lastReview) / MS_PER_DAY)
          : 0;
        const r = computeRetrievability(elapsedDays, card.stability);
        dueReviews.push({ ref, retrievability: r, due: card.due });
      }
    }
  }

  dueLearning.sort((a, b) => a.due - b.due);
  waitingLearning.sort((a, b) => a.due - b.due);
  // Show lowest retrievability (highest risk of forgetting) first
  dueReviews.sort((a, b) => a.retrievability - b.retrievability || a.due - b.due);

  const cappedReviews = ignoreDailyLimits
    ? dueReviews
    : dueReviews.slice(0, remainingReviewQuota);
  const cappedNew = ignoreDailyLimits
    ? allNew
    : allNew.slice(0, remainingNewQuota);

  const dueNow: SrsQueueCardRef[] = [
    ...dueLearning.map((x) => x.ref),
    ...cappedReviews.map((x) => x.ref),
    ...cappedNew,
  ];

  const waitingRefs = waitingLearning.map((x) => x.ref);

  return {
    dueNow,
    waitingLearning: waitingRefs,
    summary: {
      dueLearningCount: dueLearning.length,
      waitingLearningCount: waitingRefs.length,
      dueReviewCount: cappedReviews.length,
      deferredReviewCount: ignoreDailyLimits
        ? 0
        : Math.max(0, dueReviews.length - cappedReviews.length),
      availableNewCount: cappedNew.length,
      totalDueToday: dueNow.length + waitingRefs.length,
      totalCards,
      learnedCount,
      masteredCount,
      nextLearningDueAt,
    },
  };
}

export interface ResolvedSrsCardItem {
  ref: SrsQueueCardRef;
  module: FormulaModule;
  formula: FormulaItem;
  state: SrsCardState;
}

export function resolveSrsCardItem(
  ref: SrsQueueCardRef,
  modules: FormulaModule[],
  store: SrsStoreState,
  nowMs: number = Date.now()
): ResolvedSrsCardItem | null {
  const module = modules.find((m) => m.id === ref.moduleId);
  if (!module) return null;
  const formula = module.formulas.find((f) => f.id === ref.formulaId);
  if (!formula) return null;
  const state =
    store.cards[ref.key] ||
    createNewSrsCardState(module.id, formula.id, nowMs);
  return { ref, module, formula, state };
}

/**
 * Sorts, deduplicates, and clamps learning/relearning step minutes.
 */
export function normalizeSrsStepsMinutes(values: number[]): number[] {
  const unique = new Set<number>();
  for (const raw of values) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    const normalized = Math.round(raw * 10) / 10;
    if (normalized > 0) unique.add(normalized);
  }
  return Array.from(unique).sort((a, b) => a - b).slice(0, 5);
}

/**
 * Removes per-module contributions from daily activity counters. Legacy daily
 * entries without a module breakdown are preserved as-is.
 */
export function removeModulesFromSrsDaily(
  daily: Record<string, SrsDailyActivity>,
  moduleIds: string | string[]
): Record<string, SrsDailyActivity> {
  const targetSet = new Set(
    Array.isArray(moduleIds) ? moduleIds : [moduleIds]
  );
  if (targetSet.size === 0) return daily;

  let changed = false;
  const next: Record<string, SrsDailyActivity> = {};

  for (const [dateKey, day] of Object.entries(daily)) {
    if (!day.modules) {
      next[dateKey] = day;
      continue;
    }

    let newCount = day.newCount;
    let reviewCount = day.reviewCount;
    let dayChanged = false;
    const nextModules: Record<string, SrsDailyModuleActivity> = {};

    for (const [moduleId, activity] of Object.entries(day.modules)) {
      if (targetSet.has(moduleId)) {
        newCount = Math.max(0, newCount - activity.newCount);
        reviewCount = Math.max(0, reviewCount - activity.reviewCount);
        dayChanged = true;
      } else {
        nextModules[moduleId] = activity;
      }
    }

    if (dayChanged) {
      changed = true;
      next[dateKey] = {
        date: day.date || dateKey,
        newCount,
        reviewCount,
        ...(Object.keys(nextModules).length > 0
          ? { modules: nextModules }
          : {}),
      };
    } else {
      next[dateKey] = day;
    }
  }

  return changed ? next : daily;
}

/**
 * Drops SRS card states that no longer belong to any existing module/formula.
 */
export function pruneSrsCardsForModules(
  store: SrsStoreState,
  modules: FormulaModule[]
): SrsStoreState {
  const validKeys = new Set<string>();
  for (const mod of modules) {
    for (const formula of mod.formulas) {
      validKeys.add(makeSrsCardKey(mod.id, formula.id));
    }
  }

  let changed = false;
  const nextCards: Record<string, SrsCardState> = {};

  for (const [key, card] of Object.entries(store.cards)) {
    const canonicalKey = makeSrsCardKey(card.moduleId, card.formulaId);
    if (!validKeys.has(canonicalKey)) {
      changed = true;
      continue;
    }
    if (key !== canonicalKey || card.key !== canonicalKey) {
      changed = true;
      nextCards[canonicalKey] = { ...card, key: canonicalKey };
    } else {
      nextCards[key] = card;
    }
  }

  return changed ? { ...store, cards: nextCards } : store;
}

/**
 * Remaps card module IDs after importing modules that matched existing local
 * modules by title but kept a different local ID.
 */
export function remapSrsStoreModuleIds(
  store: SrsStoreState,
  moduleIdMap: Record<string, string>
): SrsStoreState {
  if (Object.keys(moduleIdMap).length === 0) return store;

  let changed = false;
  const nextCards: Record<string, SrsCardState> = {};

  for (const [key, card] of Object.entries(store.cards)) {
    const mappedModuleId = moduleIdMap[card.moduleId] || card.moduleId;
    if (mappedModuleId === card.moduleId) {
      nextCards[key] = card;
      continue;
    }

    changed = true;
    const nextKey = makeSrsCardKey(mappedModuleId, card.formulaId);
    const nextCard: SrsCardState = {
      ...card,
      moduleId: mappedModuleId,
      key: nextKey,
    };

    const existing = nextCards[nextKey];
    if (!existing) {
      nextCards[nextKey] = nextCard;
    } else {
      const existingLast = existing.lastReview ?? 0;
      const nextLast = nextCard.lastReview ?? 0;
      if (nextLast > existingLast || (nextLast === existingLast && nextCard.reps > existing.reps)) {
        nextCards[nextKey] = nextCard;
      }
    }
  }

  const nextDaily: Record<string, SrsDailyActivity> = {};
  let dailyChanged = false;

  for (const [dateKey, day] of Object.entries(store.daily)) {
    if (!day.modules) {
      nextDaily[dateKey] = day;
      continue;
    }

    const nextModules: Record<string, SrsDailyModuleActivity> = {};
    let dayChanged = false;

    for (const [moduleId, activity] of Object.entries(day.modules)) {
      const mappedModuleId = moduleIdMap[moduleId] || moduleId;
      if (mappedModuleId !== moduleId) dayChanged = true;
      const existing = nextModules[mappedModuleId];
      if (!existing) {
        nextModules[mappedModuleId] = activity;
      } else {
        nextModules[mappedModuleId] = {
          newCount: Math.max(existing.newCount, activity.newCount),
          reviewCount: Math.max(existing.reviewCount, activity.reviewCount),
        };
      }
    }

    if (dayChanged) {
      dailyChanged = true;
      let newCount = 0;
      let reviewCount = 0;
      for (const activity of Object.values(nextModules)) {
        newCount += activity.newCount;
        reviewCount += activity.reviewCount;
      }
      nextDaily[dateKey] = {
        date: day.date || dateKey,
        newCount,
        reviewCount,
        modules: nextModules,
      };
    } else {
      nextDaily[dateKey] = day;
    }
  }

  return changed || dailyChanged
    ? { ...store, cards: nextCards, daily: nextDaily }
    : store;
}

/**
 * Validates and sanitizes an unknown JSON object into an SrsStoreState.
 */
export function sanitizeSrsStoreState(raw: unknown): SrsStoreState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Record<string, unknown>)
      : {};

  const settings: SrsSettings = {
    desiredRetention:
      typeof rawSettings.desiredRetention === 'number'
        ? clamp(rawSettings.desiredRetention, 0.75, 0.97)
        : DEFAULT_SRS_SETTINGS.desiredRetention,
    newCardsPerDay:
      typeof rawSettings.newCardsPerDay === 'number'
        ? clamp(Math.round(rawSettings.newCardsPerDay), 0, 200)
        : DEFAULT_SRS_SETTINGS.newCardsPerDay,
    maxReviewsPerDay:
      typeof rawSettings.maxReviewsPerDay === 'number'
        ? clamp(Math.round(rawSettings.maxReviewsPerDay), 0, 999)
        : DEFAULT_SRS_SETTINGS.maxReviewsPerDay,
    learningStepsMinutes: Array.isArray(rawSettings.learningStepsMinutes)
      ? normalizeSrsStepsMinutes(
          rawSettings.learningStepsMinutes.filter(
            (n): n is number => typeof n === 'number'
          )
        )
      : [...DEFAULT_SRS_SETTINGS.learningStepsMinutes],
    relearningStepsMinutes: Array.isArray(rawSettings.relearningStepsMinutes)
      ? normalizeSrsStepsMinutes(
          rawSettings.relearningStepsMinutes.filter(
            (n): n is number => typeof n === 'number'
          )
        )
      : [...DEFAULT_SRS_SETTINGS.relearningStepsMinutes],
    maximumIntervalDays:
      typeof rawSettings.maximumIntervalDays === 'number'
        ? clamp(Math.round(rawSettings.maximumIntervalDays), 1, 36500)
        : DEFAULT_SRS_SETTINGS.maximumIntervalDays,
  };

  if (settings.learningStepsMinutes.length === 0) {
    settings.learningStepsMinutes = [...DEFAULT_SRS_SETTINGS.learningStepsMinutes];
  }
  if (settings.relearningStepsMinutes.length === 0) {
    settings.relearningStepsMinutes = [...DEFAULT_SRS_SETTINGS.relearningStepsMinutes];
  }

  const VALID_PHASES = new Set<SrsCardPhase>([
    'new',
    'learning',
    'review',
    'relearning',
  ]);

  const cards: Record<string, SrsCardState> = {};
  if (obj.cards && typeof obj.cards === 'object') {
    for (const [k, v] of Object.entries(obj.cards as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const c = v as Record<string, unknown>;
      const moduleId = typeof c.moduleId === 'string' ? c.moduleId.trim() : '';
      const formulaId = typeof c.formulaId === 'string' ? c.formulaId.trim() : '';
      const phase = c.phase as SrsCardPhase;
      if (!moduleId || !formulaId || !VALID_PHASES.has(phase)) continue;

      const cardKey = makeSrsCardKey(moduleId, formulaId);
      cards[cardKey] = {
        key: cardKey || k,
        moduleId,
        formulaId,
        phase,
        due: typeof c.due === 'number' && Number.isFinite(c.due) ? c.due : Date.now(),
        stability:
          typeof c.stability === 'number' && Number.isFinite(c.stability)
            ? Math.max(0, c.stability)
            : 0,
        difficulty:
          typeof c.difficulty === 'number' && Number.isFinite(c.difficulty)
            ? clamp(c.difficulty, 0, 10)
            : 0,
        elapsedDays:
          typeof c.elapsedDays === 'number' && Number.isFinite(c.elapsedDays)
            ? Math.max(0, c.elapsedDays)
            : 0,
        scheduledDays:
          typeof c.scheduledDays === 'number' && Number.isFinite(c.scheduledDays)
            ? Math.max(0, c.scheduledDays)
            : 0,
        reps:
          typeof c.reps === 'number' && Number.isFinite(c.reps)
            ? Math.max(0, Math.round(c.reps))
            : 0,
        lapses:
          typeof c.lapses === 'number' && Number.isFinite(c.lapses)
            ? Math.max(0, Math.round(c.lapses))
            : 0,
        learningStep:
          typeof c.learningStep === 'number' && Number.isFinite(c.learningStep)
            ? Math.max(0, Math.round(c.learningStep))
            : 0,
        lastReview:
          typeof c.lastReview === 'number' && Number.isFinite(c.lastReview)
            ? c.lastReview
            : undefined,
      };
    }
  }

  const daily: Record<string, SrsDailyActivity> = {};
  if (obj.daily && typeof obj.daily === 'object') {
    for (const [dateKey, v] of Object.entries(obj.daily as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const d = v as Record<string, unknown>;
      let modules: Record<string, SrsDailyModuleActivity> | undefined;
      if (d.modules && typeof d.modules === 'object') {
        const parsedModules: Record<string, SrsDailyModuleActivity> = {};
        for (const [moduleId, rawActivity] of Object.entries(
          d.modules as Record<string, unknown>
        )) {
          if (!rawActivity || typeof rawActivity !== 'object') continue;
          const a = rawActivity as Record<string, unknown>;
          const newCount =
            typeof a.newCount === 'number' && Number.isFinite(a.newCount)
              ? Math.max(0, Math.round(a.newCount))
              : 0;
          const reviewCount =
            typeof a.reviewCount === 'number' && Number.isFinite(a.reviewCount)
              ? Math.max(0, Math.round(a.reviewCount))
              : 0;
          if (newCount > 0 || reviewCount > 0) {
            parsedModules[moduleId] = { newCount, reviewCount };
          }
        }
        if (Object.keys(parsedModules).length > 0) {
          modules = parsedModules;
        }
      }
      daily[dateKey] = {
        date: typeof d.date === 'string' ? d.date : dateKey,
        newCount:
          typeof d.newCount === 'number' && Number.isFinite(d.newCount)
            ? Math.max(0, Math.round(d.newCount))
            : 0,
        reviewCount:
          typeof d.reviewCount === 'number' && Number.isFinite(d.reviewCount)
            ? Math.max(0, Math.round(d.reviewCount))
            : 0,
        ...(modules ? { modules } : {}),
      };
    }
  }

  return {
    version: 1,
    settings,
    cards,
    daily,
  };
}

/**
 * Merges an imported SRS backup into the existing store, keeping whichever card
 * state has the more recent review (or adopting imported entries for missing keys).
 */
export function mergeSrsStores(
  existing: SrsStoreState,
  imported: SrsStoreState,
  overwriteSettings: boolean = false
): SrsStoreState {
  const mergedCards: Record<string, SrsCardState> = { ...existing.cards };

  for (const [key, impCard] of Object.entries(imported.cards)) {
    const cur = mergedCards[key];
    if (!cur) {
      mergedCards[key] = impCard;
      continue;
    }
    const curLast = cur.lastReview ?? 0;
    const impLast = impCard.lastReview ?? 0;
    if (impLast > curLast || (impLast === curLast && impCard.reps > cur.reps)) {
      mergedCards[key] = impCard;
    }
  }

  const mergedDaily: Record<string, SrsDailyActivity> = { ...existing.daily };
  for (const [dateKey, impDay] of Object.entries(imported.daily)) {
    const curDay = mergedDaily[dateKey];
    if (!curDay) {
      mergedDaily[dateKey] = impDay;
    } else if (curDay.modules && impDay.modules) {
      // Merge per module so independent modules studied on different devices
      // on the same day are both counted, while duplicate module progress is
      // still bounded by max() instead of being doubled.
      const nextModules: Record<string, SrsDailyModuleActivity> = {};
      let newCount = 0;
      let reviewCount = 0;
      const moduleIds = new Set([
        ...Object.keys(curDay.modules),
        ...Object.keys(impDay.modules),
      ]);
      for (const moduleId of moduleIds) {
        const curMod = curDay.modules[moduleId];
        const impMod = impDay.modules[moduleId];
        const newModCount = Math.max(curMod?.newCount ?? 0, impMod?.newCount ?? 0);
        const reviewModCount = Math.max(
          curMod?.reviewCount ?? 0,
          impMod?.reviewCount ?? 0
        );
        if (newModCount > 0 || reviewModCount > 0) {
          nextModules[moduleId] = {
            newCount: newModCount,
            reviewCount: reviewModCount,
          };
          newCount += newModCount;
          reviewCount += reviewModCount;
        }
      }
      mergedDaily[dateKey] = {
        date: dateKey,
        newCount,
        reviewCount,
        ...(Object.keys(nextModules).length > 0
          ? { modules: nextModules }
          : {}),
      };
    } else {
      const modules = curDay.modules ?? impDay.modules;
      mergedDaily[dateKey] = {
        date: dateKey,
        newCount: Math.max(curDay.newCount, impDay.newCount),
        reviewCount: Math.max(curDay.reviewCount, impDay.reviewCount),
        ...(modules ? { modules } : {}),
      };
    }
  }

  return {
    version: 1,
    settings: overwriteSettings ? { ...imported.settings } : { ...existing.settings },
    cards: mergedCards,
    daily: mergedDaily,
  };
}

/**
 * Returns true when every module in `visibleModuleIds` is currently selected.
 */
export function areAllVisibleModulesSelected(
  visibleModuleIds: string[],
  selectedIds: string[]
): boolean {
  if (visibleModuleIds.length === 0) return false;
  const selectedSet = new Set(selectedIds);
  return visibleModuleIds.every((id) => selectedSet.has(id));
}

/**
 * Single toggle helper:
 * - If all visible modules (current tag) are already selected -> clears ALL selected modules.
 * - Otherwise -> selects all visible modules (preserving any other selected modules).
 */
export function toggleVisibleModulesSelection(
  visibleModuleIds: string[],
  selectedIds: string[]
): string[] {
  if (visibleModuleIds.length === 0) {
    return [];
  }
  if (areAllVisibleModulesSelected(visibleModuleIds, selectedIds)) {
    return [];
  }
  const nextSet = new Set(selectedIds);
  for (const id of visibleModuleIds) {
    nextSet.add(id);
  }
  return Array.from(nextSet);
}

/**
 * Keeps valid previously-selected IDs and automatically includes newly added modules.
 */
export function reconcileSrsSelectedModules(
  currentSelectedIds: string[],
  knownModuleIds: string[],
  nextModules: FormulaModule[]
): string[] {
  const knownSet = new Set(knownModuleIds);
  const nextIds = new Set(nextModules.map((m) => m.id));
  const preserved = currentSelectedIds.filter((id) => nextIds.has(id));
  const preservedSet = new Set(preserved);
  for (const mod of nextModules) {
    if (!knownSet.has(mod.id) && !preservedSet.has(mod.id)) {
      preserved.push(mod.id);
      preservedSet.add(mod.id);
    }
  }
  return preserved;
}

