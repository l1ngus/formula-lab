import { FormulaModule } from '../types/formula';
import { SrsQueueCardRef, SrsStoreState } from '../types/srs';
import { buildSrsQueue, BuiltSrsQueue } from './fsrs';

export interface SrsSessionQueueOptions {
  moduleId?: string;
  moduleIds?: string[];
  extraNewQuota?: number;
  extraReviewQuota?: number;
}

/**
 * Cursor for an active SRS session.
 *
 * `activeRef` is pinned once a card is presented and only changes on explicit
 * transitions (initial selection, grading, undo, reset). Time ticks and queue
 * reorderings must never replace the card the user is currently looking at.
 */
export interface SrsSessionCursor {
  activeRef: SrsQueueCardRef | null;
  isFlipped: boolean;
}

export function buildSrsSessionQueue(
  modules: FormulaModule[],
  store: SrsStoreState,
  options: SrsSessionQueueOptions,
  nowMs: number
): BuiltSrsQueue {
  return buildSrsQueue(modules, store, {
    moduleId: options.moduleId,
    moduleIds: options.moduleId ? undefined : options.moduleIds,
    nowMs,
    extraNewQuota: options.extraNewQuota,
    extraReviewQuota: options.extraReviewQuota,
  });
}

/**
 * Picks the next card for a fresh transition using the queue built at `nowMs`.
 */
export function pickNextSrsSessionCard(
  modules: FormulaModule[],
  store: SrsStoreState,
  options: SrsSessionQueueOptions,
  nowMs: number
): SrsQueueCardRef | null {
  return buildSrsSessionQueue(modules, store, options, nowMs).dueNow[0] ?? null;
}

export function createSrsSessionCursor(
  modules: FormulaModule[],
  store: SrsStoreState,
  options: SrsSessionQueueOptions,
  nowMs: number
): SrsSessionCursor {
  return {
    activeRef: pickNextSrsSessionCard(modules, store, options, nowMs),
    isFlipped: false,
  };
}

/**
 * Sets the active card only when the cursor is idle (waiting/complete screen).
 * Never swaps an already pinned card.
 */
export function activateSrsSessionCard(
  cursor: SrsSessionCursor,
  ref: SrsQueueCardRef | null
): SrsSessionCursor {
  if (cursor.activeRef || !ref) return cursor;
  return { activeRef: ref, isFlipped: false };
}

export function flipSrsSessionCard(cursor: SrsSessionCursor): SrsSessionCursor {
  if (!cursor.activeRef || cursor.isFlipped) return cursor;
  return { ...cursor, isFlipped: true };
}

/**
 * Moves the cursor to the next card after an explicit transition (grade, undo,
 * reset). Always builds the queue from the post-transition store.
 */
export function advanceSrsSessionCursor(
  _cursor: SrsSessionCursor,
  modules: FormulaModule[],
  store: SrsStoreState,
  options: SrsSessionQueueOptions,
  nowMs: number
): SrsSessionCursor {
  return {
    activeRef: pickNextSrsSessionCard(modules, store, options, nowMs),
    isFlipped: false,
  };
}
