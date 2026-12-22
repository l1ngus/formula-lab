export type SrsCardPhase = 'new' | 'learning' | 'review' | 'relearning';

/** 1 = Again (Снова), 2 = Hard (Трудно), 3 = Good (Хорошо), 4 = Easy (Легко) */
export type SrsRating = 1 | 2 | 3 | 4;

export interface SrsCardState {
  /** Composite key: `${moduleId}::${formulaId}` */
  key: string;
  moduleId: string;
  formulaId: string;
  phase: SrsCardPhase;
  /** Next scheduled review timestamp in ms */
  due: number;
  /** Memory stability in days (time for retrievability to drop from 100% to 90%) */
  stability: number;
  /** Item difficulty in [1, 10] */
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  /** Index inside learningStepsMinutes or relearningStepsMinutes */
  learningStep: number;
  lastReview?: number;
}

export interface SrsSettings {
  /** Target retention probability, e.g. 0.90 */
  desiredRetention: number;
  newCardsPerDay: number;
  maxReviewsPerDay: number;
  learningStepsMinutes: number[];
  relearningStepsMinutes: number[];
  maximumIntervalDays: number;
}

export interface SrsDailyModuleActivity {
  newCount: number;
  reviewCount: number;
}

export interface SrsDailyActivity {
  /** Local date string YYYY-MM-DD */
  date: string;
  newCount: number;
  reviewCount: number;
  /** Per-module breakdown so scoped resets/merges don't corrupt shared daily quotas */
  modules?: Record<string, SrsDailyModuleActivity>;
}

export interface SrsStoreState {
  version: 1;
  settings: SrsSettings;
  cards: Record<string, SrsCardState>;
  daily: Record<string, SrsDailyActivity>;
}

export interface SrsQueueCardRef {
  key: string;
  moduleId: string;
  formulaId: string;
}

export interface SrsQueueSummary {
  dueLearningCount: number;
  waitingLearningCount: number;
  dueReviewCount: number;
  /** Due reviews that did not fit into today's review quota */
  deferredReviewCount: number;
  availableNewCount: number;
  totalDueToday: number;
  totalCards: number;
  learnedCount: number;
  masteredCount: number;
  nextLearningDueAt: number | null;
}

export interface SrsRatingPreview {
  rating: SrsRating;
  intervalMs: number;
  label: string;
  nextState: SrsCardState;
}
