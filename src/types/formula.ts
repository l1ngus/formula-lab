export type TokenType =
  | 'variable'
  | 'number'
  | 'operator'
  | 'fraction'
  | 'sqrt'
  | 'power'
  | 'subscript';

export interface FormulaToken {
  id: string;
  type: TokenType;
  /** Primary symbol or value (e.g., 'v', '2', '+', 'ΔV', 'cos α') */
  value?: string;
  /** Lower subscript string for 'subscript' or 'power' tokens (e.g., '0', '1', 'm', 'i') */
  sub?: string;
  /** Upper exponent string for 'power' tokens (e.g., '2', '3', 'n') */
  exp?: string;
  /** Numerator tokens when type === 'fraction' */
  numerator?: FormulaToken[];
  /** Denominator tokens when type === 'fraction' */
  denominator?: FormulaToken[];
  /** Radicand tokens under the radical roof when type === 'sqrt' */
  radicand?: FormulaToken[];
}

export interface FormulaItem {
  id: string;
  name: string;
  description?: string;
  unit?: string;
  tokens: FormulaToken[];
}

export interface FormulaModule {
  id: string;
  title: string;
  category: string;
  description: string;
  tags?: string[];
  formulas: FormulaItem[];
  isCustom?: boolean;
  source?: 'library' | 'local';
}

export type DifficultyMode = 'basic' | 'hard';

export type SlotValidationStatus = 'idle' | 'correct' | 'wrong';

export interface SlotDescriptor {
  slotId: string;
  expectedToken: FormulaToken;
  index: number;
}

export interface PoolCard {
  cardId: string;
  token: FormulaToken;
  isDistractor: boolean;
}

export type TrainingMode = 'flashcards' | 'builder';

