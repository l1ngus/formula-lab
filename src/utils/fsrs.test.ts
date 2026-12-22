import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaModule } from '../types/formula';
import {
  applySrsRating,
  areAllVisibleModulesSelected,
  buildSrsQueue,
  computeOptimalIntervalDays,
  computeRetrievability,
  createDefaultSrsStoreState,
  createNewSrsCardState,
  DEFAULT_SRS_SETTINGS,
  formatSrsIntervalRu,
  makeSrsCardKey,
  mergeSrsStores,
  previewSrsRatings,
  pruneSrsCardsForModules,
  reconcileSrsSelectedModules,
  remapSrsStoreModuleIds,
  removeModulesFromSrsDaily,
  revertSrsRating,
  sanitizeSrsStoreState,
  toggleVisibleModulesSelection,
} from './fsrs';

import {
  parseModulesImport,
  serializeModulesExport,
} from './moduleIO';

const SAMPLE_MODULES: FormulaModule[] = [
  {
    id: 'mod-kinematics',
    title: 'Кинематика',
    category: 'Физика',
    description: 'Основные формулы кинематики',
    formulas: [
      {
        id: 'f-1',
        name: 'Скорость при равноускоренном движении',
        tokens: [{ id: 't1', type: 'variable', value: 'v' }],
      },
      {
        id: 'f-2',
        name: 'Перемещение при равноускоренном движении',
        tokens: [{ id: 't2', type: 'variable', value: 'S' }],
      },
    ],
  },
  {
    id: 'mod-dynamics',
    title: 'Динамика',
    category: 'Физика',
    description: 'Законы Ньютона',
    formulas: [
      {
        id: 'f-3',
        name: 'Второй закон Ньютона',
        tokens: [{ id: 't3', type: 'variable', value: 'F' }],
      },
    ],
  },
];

const MS_PER_MIN = 60_000;
const MS_PER_DAY = 86_400_000;

test('forgetting curve starts at 100% and decays monotonically', () => {
  const s = 10;
  const r0 = computeRetrievability(0, s);
  const r5 = computeRetrievability(5, s);
  const r10 = computeRetrievability(10, s);
  const r30 = computeRetrievability(30, s);

  assert.equal(r0, 1);
  assert.ok(r5 > 0.9 && r5 < 1);
  // At elapsed === stability, FSRS power-law retrievability equals ~0.9
  assert.ok(Math.abs(r10 - 0.9) < 0.001);
  assert.ok(r30 < r10);
});

test('higher desired retention yields shorter intervals', () => {
  const stability = 20;
  const interval85 = computeOptimalIntervalDays(stability, 0.85);
  const interval90 = computeOptimalIntervalDays(stability, 0.90);
  const interval95 = computeOptimalIntervalDays(stability, 0.95);

  assert.ok(interval95 < interval90);
  assert.ok(interval90 < interval85);
});

test('new card follows Anki intra-day learning steps and monotonic previews', () => {
  const now = 1_700_000_000_000;
  const newCard = createNewSrsCardState('mod-kinematics', 'f-1', now);
  const previews = previewSrsRatings(newCard, DEFAULT_SRS_SETTINGS, now);

  assert.equal(previews[1].intervalMs, 1 * MS_PER_MIN);
  assert.equal(previews[2].intervalMs, 6 * MS_PER_MIN);
  assert.equal(previews[3].intervalMs, 10 * MS_PER_MIN);
  assert.ok(previews[4].intervalMs >= 4 * MS_PER_DAY);

  assert.equal(previews[1].nextState.phase, 'learning');
  assert.equal(previews[2].nextState.phase, 'learning');
  assert.equal(previews[3].nextState.phase, 'learning');
  assert.equal(previews[3].nextState.learningStep, 1);
  assert.equal(previews[4].nextState.phase, 'review');

  // Second Good graduates from learning (10m) to review (>= 1d)
  const step2Now = now + 10 * MS_PER_MIN;
  const previewsStep2 = previewSrsRatings(
    previews[3].nextState,
    DEFAULT_SRS_SETTINGS,
    step2Now
  );
  assert.equal(previewsStep2[3].nextState.phase, 'review');
  assert.ok(previewsStep2[3].nextState.scheduledDays >= 1);
});

test('review card lapse increments lapses and enters relearning, while recall grows stability', () => {
  const t0 = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();

  // Graduate card with Easy
  const res1 = applySrsRating(store, 'mod-kinematics', 'f-1', 4, t0);
  store = res1.nextStore;
  assert.equal(res1.updatedCard.phase, 'review');
  const firstIntervalDays = res1.updatedCard.scheduledDays;
  assert.ok(firstIntervalDays >= 4);

  // Review on due date with Good -> interval grows significantly
  const t1 = t0 + firstIntervalDays * MS_PER_DAY;
  const res2 = applySrsRating(store, 'mod-kinematics', 'f-1', 3, t1);
  store = res2.nextStore;
  assert.equal(res2.updatedCard.phase, 'review');
  assert.ok(res2.updatedCard.scheduledDays > firstIntervalDays);
  assert.ok(res2.updatedCard.stability > res1.updatedCard.stability);

  // Forget on next review -> Again -> relearning with incremented lapses
  const t2 = t1 + res2.updatedCard.scheduledDays * MS_PER_DAY;
  const res3 = applySrsRating(store, 'mod-kinematics', 'f-1', 1, t2);
  assert.equal(res3.updatedCard.phase, 'relearning');
  assert.equal(res3.updatedCard.lapses, 1);
  assert.ok(res3.updatedCard.stability < res2.updatedCard.stability);
});

test('review previews enforce strict monotonic intervals Hard <= Good < Easy', () => {
  const t0 = 1_700_000_000_000;
  const reviewCard = {
    ...createNewSrsCardState('mod-kinematics', 'f-1', t0),
    phase: 'review' as const,
    stability: 12,
    difficulty: 5.5,
    scheduledDays: 12,
    reps: 4,
    lastReview: t0,
    due: t0 + 12 * MS_PER_DAY,
  };

  const previews = previewSrsRatings(
    reviewCard,
    DEFAULT_SRS_SETTINGS,
    t0 + 12 * MS_PER_DAY
  );
  assert.ok(previews[1].intervalMs < previews[2].intervalMs);
  assert.ok(previews[2].intervalMs < previews[3].intervalMs);
  assert.ok(previews[3].intervalMs < previews[4].intervalMs);
});

test('buildSrsQueue respects module scope, daily quotas, and priority order', () => {
  const now = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.newCardsPerDay = 2;

  // Global queue should cap new cards at 2
  const globalQ = buildSrsQueue(SAMPLE_MODULES, store, { nowMs: now });
  assert.equal(globalQ.dueNow.length, 2);
  assert.equal(globalQ.summary.availableNewCount, 2);
  assert.equal(globalQ.summary.totalCards, 3);

  // Extra quota unlocks the 3rd new card
  const extraQ = buildSrsQueue(SAMPLE_MODULES, store, {
    nowMs: now,
    extraNewQuota: 5,
  });
  assert.equal(extraQ.dueNow.length, 3);

  // Scoped to dynamics module -> only 1 card
  const modQ = buildSrsQueue(SAMPLE_MODULES, store, {
    moduleId: 'mod-dynamics',
    nowMs: now,
  });
  assert.equal(modQ.dueNow.length, 1);
  assert.equal(modQ.dueNow[0].formulaId, 'f-3');
});

test('revertSrsRating restores card state and daily stats cleanly (Undo)', () => {
  const now = 1_700_000_000_000;
  const store = createDefaultSrsStoreState();
  const rated = applySrsRating(store, 'mod-kinematics', 'f-1', 3, now);
  const key = makeSrsCardKey('mod-kinematics', 'f-1');

  assert.ok(rated.nextStore.cards[key]);
  const reverted = revertSrsRating(
    rated.nextStore,
    key,
    rated.previousCard,
    rated.wasNewCard,
    rated.wasReviewCard,
    now
  );

  assert.equal(reverted.cards[key], undefined);
});

test('formatSrsIntervalRu formats minutes, hours, days, weeks, months, and years', () => {
  assert.equal(formatSrsIntervalRu(20_000), '< 1 мин');
  assert.equal(formatSrsIntervalRu(10 * MS_PER_MIN), '10 мин');
  assert.equal(formatSrsIntervalRu(3 * 60 * MS_PER_MIN), '3 ч');
  assert.equal(formatSrsIntervalRu(4 * MS_PER_DAY), '4 д');
  assert.equal(formatSrsIntervalRu(21 * MS_PER_DAY), '3 нед');
  assert.equal(formatSrsIntervalRu(45 * MS_PER_DAY), '1.5 мес');
  assert.equal(formatSrsIntervalRu(400 * MS_PER_DAY), '1.1 г');
});

test('sanitizeSrsStoreState and mergeSrsStores preserve valid backups', () => {
  const now = 1_700_000_000_000;
  let storeA = createDefaultSrsStoreState();
  storeA = applySrsRating(storeA, 'mod-kinematics', 'f-1', 4, now).nextStore;

  const serialized = JSON.parse(JSON.stringify(storeA));
  const sanitized = sanitizeSrsStoreState(serialized);
  assert.ok(sanitized);
  assert.equal(Object.keys(sanitized.cards).length, 1);

  let storeB = createDefaultSrsStoreState();
  storeB = applySrsRating(storeB, 'mod-dynamics', 'f-3', 3, now + 5000).nextStore;

  const merged = mergeSrsStores(storeA, storeB);
  assert.equal(Object.keys(merged.cards).length, 2);
});

test('moduleIO serializeModulesExport and parseModulesImport roundtrip srsState cleanly', () => {
  const now = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.desiredRetention = 0.93;
  store = applySrsRating(store, 'mod-kinematics', 'f-1', 4, now).nextStore;

  const jsonWithSrs = serializeModulesExport(SAMPLE_MODULES, store);
  const parsedWithSrs = parseModulesImport(jsonWithSrs);
  assert.equal(parsedWithSrs.ok, true);
  if (parsedWithSrs.ok) {
    assert.equal(parsedWithSrs.modules.length, 2);
    assert.ok(parsedWithSrs.srsState);
    assert.equal(parsedWithSrs.srsState.settings.desiredRetention, 0.93);
    assert.ok(parsedWithSrs.srsState.cards['mod-kinematics::f-1']);
  }

  const jsonWithoutSrs = serializeModulesExport(SAMPLE_MODULES);
  const parsedPlain = parseModulesImport(jsonWithoutSrs);
  assert.equal(parsedPlain.ok, true);
  if (parsedPlain.ok) {
    assert.equal(parsedPlain.srsState, undefined);
  }
});

test('buildSrsQueue filters by moduleIds array including empty selection', () => {
  const now = 1_700_000_000_000;
  const store = createDefaultSrsStoreState();

  const subsetQ = buildSrsQueue(SAMPLE_MODULES, store, {
    moduleIds: ['mod-dynamics'],
    nowMs: now,
  });
  assert.equal(subsetQ.summary.totalCards, 1);
  assert.equal(subsetQ.dueNow[0].moduleId, 'mod-dynamics');

  const emptyQ = buildSrsQueue(SAMPLE_MODULES, store, {
    moduleIds: [],
    nowMs: now,
  });
  assert.equal(emptyQ.summary.totalCards, 0);
  assert.equal(emptyQ.summary.totalDueToday, 0);
  assert.equal(emptyQ.dueNow.length, 0);
});

test('toggleVisibleModulesSelection selects all of current tag and clears all when fully selected', () => {
  const tagA = ['m1', 'm2'];
  const tagB = ['m3'];

  // None of tagA selected -> selects tagA
  assert.deepEqual(toggleVisibleModulesSelection(tagA, []), ['m1', 'm2']);
  assert.equal(areAllVisibleModulesSelected(tagA, ['m1', 'm2']), true);

  // All of tagA selected -> clears ALL selected
  assert.deepEqual(toggleVisibleModulesSelection(tagA, ['m1', 'm2']), []);

  // Cross-tag: m3 from tagB already selected, now user is on tagA -> adds m1, m2
  const union = toggleVisibleModulesSelection(tagA, tagB);
  assert.deepEqual(new Set(union), new Set(['m3', 'm1', 'm2']));

  // Now all of tagA is selected -> clicking toggle clears ALL selected (including m3)
  assert.deepEqual(toggleVisibleModulesSelection(tagA, union), []);
});

test('buildSrsQueue keeps future learning steps waiting and reports deferred reviews', () => {
  const now = 1_700_000_000_000;
  let store = createDefaultSrsStoreState();
  store.settings.newCardsPerDay = 230;
  store.settings.maxReviewsPerDay = 0;

  // A new card rated Good goes to a 10-minute learning step.
  store = applySrsRating(store, 'mod-kinematics', 'f-1', 3, now).nextStore;
  store.settings.newCardsPerDay = 0;

  // It must not be served through automatic learn-ahead.
  const learningQ = buildSrsQueue(SAMPLE_MODULES, store, { nowMs: now });
  assert.equal(learningQ.dueNow.length, 0);
  assert.equal(learningQ.waitingLearning.length, 1);
  assert.equal(learningQ.summary.waitingLearningCount, 1);
  assert.equal(learningQ.summary.nextLearningDueAt, now + 10 * MS_PER_MIN);

  // Once its step elapses, it becomes due normally.
  const dueQ = buildSrsQueue(SAMPLE_MODULES, store, {
    nowMs: now + 10 * MS_PER_MIN,
  });
  assert.equal(dueQ.dueNow.length, 1);
  assert.equal(dueQ.waitingLearning.length, 0);

  // A due review over the daily limit is deferred and can be unlocked explicitly.
  let reviewStore = createDefaultSrsStoreState();
  reviewStore.settings.newCardsPerDay = 0;
  reviewStore = applySrsRating(
    reviewStore,
    'mod-kinematics',
    'f-1',
    4,
    now
  ).nextStore;
  reviewStore.settings.maxReviewsPerDay = 0;
  const reviewCard = reviewStore.cards[
    makeSrsCardKey('mod-kinematics', 'f-1')
  ];
  assert.ok(reviewCard);
  const reviewNow = reviewCard.due + MS_PER_DAY;
  const deferredQ = buildSrsQueue(SAMPLE_MODULES, reviewStore, {
    nowMs: reviewNow,
  });
  assert.equal(deferredQ.summary.dueReviewCount, 0);
  assert.equal(deferredQ.summary.deferredReviewCount, 1);
  assert.equal(deferredQ.dueNow.length, 0);

  const unlockedQ = buildSrsQueue(SAMPLE_MODULES, reviewStore, {
    nowMs: reviewNow,
    extraReviewQuota: 1,
  });
  assert.equal(unlockedQ.summary.dueReviewCount, 1);
  assert.equal(unlockedQ.summary.deferredReviewCount, 0);
  assert.equal(unlockedQ.dueNow.length, 1);
});

test('daily module activity, remapping, pruning, and merging stay consistent', () => {
  const now = 1_700_000_000_000;
  let storeA = createDefaultSrsStoreState();
  storeA = applySrsRating(storeA, 'mod-kinematics', 'f-1', 3, now).nextStore;
  const dateKey = Object.keys(storeA.daily)[0];
  assert.ok(dateKey);
  assert.equal(storeA.daily[dateKey].modules?.['mod-kinematics']?.newCount, 1);

  let storeB = createDefaultSrsStoreState();
  storeB = applySrsRating(storeB, 'mod-dynamics', 'f-3', 4, now).nextStore;

  const merged = mergeSrsStores(storeA, storeB);
  assert.equal(merged.daily[dateKey].newCount, 2);
  assert.equal(merged.daily[dateKey].modules?.['mod-kinematics']?.newCount, 1);
  assert.equal(merged.daily[dateKey].modules?.['mod-dynamics']?.newCount, 1);

  const remapped = remapSrsStoreModuleIds(storeA, {
    'mod-kinematics': 'mod-kinematics-local',
  });
  assert.ok(remapped.cards['mod-kinematics-local::f-1']);
  assert.equal(remapped.cards['mod-kinematics::f-1'], undefined);
  assert.equal(
    remapped.daily[dateKey].modules?.['mod-kinematics-local']?.newCount,
    1
  );

  const pruned = pruneSrsCardsForModules(remapped, [
    {
      ...SAMPLE_MODULES[0],
      id: 'mod-kinematics-local',
      formulas: [{ ...SAMPLE_MODULES[0].formulas[0] }],
    },
  ]);
  assert.ok(pruned.cards['mod-kinematics-local::f-1']);
  const prunedMissing = pruneSrsCardsForModules(remapped, [
    { ...SAMPLE_MODULES[0], formulas: [] },
  ]);
  assert.equal(Object.keys(prunedMissing.cards).length, 0);

  const resetDaily = removeModulesFromSrsDaily(merged.daily, 'mod-kinematics');
  assert.equal(resetDaily[dateKey].newCount, 1);
  assert.equal(resetDaily[dateKey].modules?.['mod-dynamics']?.newCount, 1);
});

test('sanitizeSrsStoreState clamps settings to UI ranges and normalizes steps', () => {
  const sanitized = sanitizeSrsStoreState({
    version: 1,
    settings: {
      desiredRetention: 0.7,
      newCardsPerDay: 999,
      maxReviewsPerDay: 50000,
      learningStepsMinutes: [10, 5, 10, -1, 2, 3, 4, 6],
      relearningStepsMinutes: [0],
      maximumIntervalDays: 0,
    },
    cards: {},
    daily: {},
  });
  assert.ok(sanitized);
  assert.equal(sanitized.settings.desiredRetention, 0.75);
  assert.equal(sanitized.settings.newCardsPerDay, 200);
  assert.equal(sanitized.settings.maxReviewsPerDay, 999);
  assert.deepEqual(sanitized.settings.learningStepsMinutes, [2, 3, 4, 5, 6]);
  assert.deepEqual(
    sanitized.settings.relearningStepsMinutes,
    DEFAULT_SRS_SETTINGS.relearningStepsMinutes
  );
  assert.equal(sanitized.settings.maximumIntervalDays, 1);
});

test('reconcileSrsSelectedModules preserves user choices and auto-selects newly added modules', () => {
  const prevModules = SAMPLE_MODULES;
  const nextModules: FormulaModule[] = [
    ...SAMPLE_MODULES,
    {
      id: 'mod-optics',
      title: 'Оптика',
      category: 'Физика',
      description: 'Геометрическая оптика',
      formulas: [],
    },
  ];

  // User had deselected mod-dynamics, keeping only mod-kinematics
  const reconciled = reconcileSrsSelectedModules(
    ['mod-kinematics'],
    prevModules.map((m) => m.id),
    nextModules
  );
  assert.deepEqual(reconciled, ['mod-kinematics', 'mod-optics']);
});

