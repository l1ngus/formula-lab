import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaModule } from '../types/formula';
import { SrsCardState, SrsStoreState } from '../types/srs';
import {
  applySrsRating,
  createDefaultSrsStoreState,
  makeSrsCardKey,
  revertSrsRating,
} from './fsrs';
import {
  activateSrsSessionCard,
  advanceSrsSessionCursor,
  buildSrsSessionQueue,
  createSrsSessionCursor,
  flipSrsSessionCard,
} from './srsSession';

const MS_PER_MIN = 60_000;
const MS_PER_DAY = 86_400_000;

const MODULES: FormulaModule[] = [
  {
    id: 'mod-a',
    title: 'Module A',
    category: 'Physics',
    description: '',
    formulas: [
      { id: 'f-a', name: 'Formula A', tokens: [] },
      { id: 'f-b', name: 'Formula B', tokens: [] },
      { id: 'f-c', name: 'Formula C', tokens: [] },
    ],
  },
];

const SINGLE_FORMULA_MODULES: FormulaModule[] = [
  {
    id: 'mod-single',
    title: 'Single',
    category: 'Physics',
    description: '',
    formulas: [{ id: 'f-only', name: 'Only formula', tokens: [] }],
  },
];

const SCOPE_OPTIONS = {
  moduleId: 'mod-a',
  extraNewQuota: 0,
  extraReviewQuota: 0,
};

function makeReviewCard(
  moduleId: string,
  formulaId: string,
  lastReview: number,
  stability: number,
  due: number
): SrsCardState {
  return {
    key: makeSrsCardKey(moduleId, formulaId),
    moduleId,
    formulaId,
    phase: 'review',
    due,
    stability,
    difficulty: 5,
    elapsedDays: 0,
    scheduledDays: 10,
    reps: 4,
    lapses: 0,
    learningStep: 0,
    lastReview,
  };
}

test('session cursor keeps the current card when an earlier learning card becomes due', () => {
  const t0 = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.newCardsPerDay = 2;
  const options = SCOPE_OPTIONS;

  let cursor = createSrsSessionCursor(MODULES, store, options, t0);
  assert.equal(cursor.activeRef?.formulaId, 'f-a');

  // Rate A "Again": it moves to an intra-day learning step due in 1 minute.
  cursor = flipSrsSessionCard(cursor);
  assert.equal(cursor.isFlipped, true);
  const ratedA = applySrsRating(store, 'mod-a', 'f-a', 1, t0);
  store = ratedA.nextStore;
  cursor = advanceSrsSessionCursor(cursor, MODULES, store, options, t0);

  // Next card B is shown and flipped.
  assert.equal(cursor.activeRef?.formulaId, 'f-b');
  assert.equal(cursor.isFlipped, false);
  cursor = flipSrsSessionCard(cursor);
  assert.equal(cursor.isFlipped, true);

  // Tick: A's learning step matures. buildSrsQueue puts due learning first.
  const tick = t0 + MS_PER_MIN + 1_000;
  const queue = buildSrsSessionQueue(MODULES, store, options, tick);
  assert.equal(queue.dueNow[0]?.formulaId, 'f-a');

  // The pinned cursor must not be replaced by the newly due queue head.
  assert.equal(cursor.activeRef?.formulaId, 'f-b');
  assert.equal(cursor.isFlipped, true);
  assert.equal(
    activateSrsSessionCard(cursor, queue.dueNow[0]).activeRef?.formulaId,
    'f-b'
  );

  // Grading the flipped card rates B, and only then advances to A.
  const ratedB = applySrsRating(
    store,
    cursor.activeRef.moduleId,
    cursor.activeRef.formulaId,
    4,
    tick
  );
  store = ratedB.nextStore;
  cursor = advanceSrsSessionCursor(cursor, MODULES, store, options, tick);
  assert.equal(cursor.activeRef?.formulaId, 'f-a');
  assert.equal(cursor.isFlipped, false);
});

test('early-opened waiting learning card stays pinned until graded', () => {
  const t0 = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.newCardsPerDay = 1;
  const options = { moduleId: 'mod-single', extraNewQuota: 0, extraReviewQuota: 0 };

  // Rate the only card "Good": it waits for the 10-minute learning step.
  let cursor = createSrsSessionCursor(
    SINGLE_FORMULA_MODULES,
    store,
    options,
    t0
  );
  assert.equal(cursor.activeRef?.formulaId, 'f-only');
  cursor = flipSrsSessionCard(cursor);
  const rated = applySrsRating(store, 'mod-single', 'f-only', 3, t0);
  store = rated.nextStore;
  cursor = advanceSrsSessionCursor(
    cursor,
    SINGLE_FORMULA_MODULES,
    store,
    options,
    t0
  );

  // No due cards -> cursor idle, waiting screen shows the waiting learning card.
  assert.equal(cursor.activeRef, null);
  const waitingQueue = buildSrsSessionQueue(
    SINGLE_FORMULA_MODULES,
    store,
    options,
    t0
  );
  assert.equal(waitingQueue.dueNow.length, 0);
  assert.equal(waitingQueue.waitingLearning[0]?.formulaId, 'f-only');

  // User presses "Показать сейчас".
  cursor = activateSrsSessionCard(cursor, waitingQueue.waitingLearning[0]);
  assert.equal(cursor.activeRef?.formulaId, 'f-only');
  cursor = flipSrsSessionCard(cursor);
  assert.equal(cursor.isFlipped, true);

  // The 10-minute step matures while the user is still reading the answer.
  const tick = t0 + 10 * MS_PER_MIN + 1_000;
  const dueQueue = buildSrsSessionQueue(
    SINGLE_FORMULA_MODULES,
    store,
    options,
    tick
  );
  assert.equal(dueQueue.dueNow[0]?.formulaId, 'f-only');
  assert.equal(cursor.activeRef?.formulaId, 'f-only');
  assert.equal(cursor.isFlipped, true);
});

test('undo restores the previous card through an explicit cursor transition', () => {
  const t0 = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.newCardsPerDay = 2;
  const options = SCOPE_OPTIONS;

  let cursor = createSrsSessionCursor(MODULES, store, options, t0);
  cursor = flipSrsSessionCard(cursor);
  const ratedA = applySrsRating(store, 'mod-a', 'f-a', 3, t0);
  store = ratedA.nextStore;
  cursor = advanceSrsSessionCursor(cursor, MODULES, store, options, t0);
  assert.equal(cursor.activeRef?.formulaId, 'f-b');

  const reverted = revertSrsRating(
    store,
    ratedA.updatedCard.key,
    ratedA.previousCard,
    ratedA.wasNewCard,
    ratedA.wasReviewCard,
    t0
  );
  cursor = advanceSrsSessionCursor(cursor, MODULES, reverted, options, t0 + 500);
  assert.equal(cursor.activeRef?.formulaId, 'f-a');
  assert.equal(cursor.isFlipped, false);
});

test('pinned card survives review quota changes and queue re-slicing', () => {
  const t0 = 1_700_000_000_000;
  const due = t0 - 1_000;
  const lastReview = t0 - 5 * MS_PER_DAY;
  const reviewModules: FormulaModule[] = [
    {
      id: 'mod-review',
      title: 'Review',
      category: 'Physics',
      description: '',
      formulas: [
        { id: 'r-high', name: 'High stability', tokens: [] },
        { id: 'r-low', name: 'Low stability', tokens: [] },
      ],
    },
  ];

  const initialStore: SrsStoreState = {
    ...createDefaultSrsStoreState(),
    settings: {
      ...createDefaultSrsStoreState().settings,
      newCardsPerDay: 0,
      maxReviewsPerDay: 1,
    },
    cards: {
      [makeSrsCardKey('mod-review', 'r-high')]: makeReviewCard(
        'mod-review',
        'r-high',
        lastReview,
        10,
        due
      ),
      [makeSrsCardKey('mod-review', 'r-low')]: makeReviewCard(
        'mod-review',
        'r-low',
        lastReview,
        2,
        due
      ),
    },
  };
  const options = {
    moduleId: 'mod-review',
    extraNewQuota: 0,
    extraReviewQuota: 0,
  };

  let cursor = createSrsSessionCursor(
    reviewModules,
    initialStore,
    options,
    t0
  );
  // Lowest retrievability first -> lower stability card.
  assert.equal(cursor.activeRef?.formulaId, 'r-low');
  cursor = flipSrsSessionCard(cursor);

  // Reducing the daily quota removes the pinned card from the capped queue.
  const zeroQuotaStore: SrsStoreState = {
    ...initialStore,
    settings: { ...initialStore.settings, maxReviewsPerDay: 0 },
  };
  const cappedQueue = buildSrsSessionQueue(
    reviewModules,
    zeroQuotaStore,
    options,
    t0
  );
  assert.equal(cappedQueue.dueNow.length, 0);

  // There is no automatic fallback: the pinned card stays until an explicit action.
  assert.equal(cursor.activeRef?.formulaId, 'r-low');
  assert.equal(cursor.isFlipped, true);
  assert.equal(
    activateSrsSessionCard(cursor, null).activeRef?.formulaId,
    'r-low'
  );
  assert.equal(flipSrsSessionCard(cursor), cursor);

  const nextCursor = advanceSrsSessionCursor(
    cursor,
    reviewModules,
    zeroQuotaStore,
    options,
    t0
  );
  assert.equal(nextCursor.activeRef, null);
  assert.equal(nextCursor.isFlipped, false);
});
