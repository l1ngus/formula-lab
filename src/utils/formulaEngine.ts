import {
  DifficultyMode,
  FormulaToken,
  PoolCard,
  SlotDescriptor,
} from '../types/formula';

const STRUCTURAL_BRACKETS = new Set(['(', ')', '[', ']']);

interface SlotsWithMeta extends Array<SlotDescriptor> {
  __sourceTokens?: FormulaToken[];
  __sourceMode?: DifficultyMode;
}

/**
 * Normalizes mathematical operator characters so typographic variants
 * (e.g. '-' vs '−', '·' vs '*' vs '×', '/' vs '÷') are treated identically.
 */
export function normalizeOperatorValue(raw: string): string {
  const val = (raw || '').trim();
  if (val === '−' || val === '–' || val === '—') return '-';
  if (val === '*' || val === '×' || val === '∙') return '·';
  if (val === '÷' || val === ':') return '/';
  return val;
}

function isRelationalOperator(val: string): boolean {
  const norm = normalizeOperatorValue(val);
  return (
    norm === '=' ||
    norm === '≈' ||
    norm === '≠' ||
    norm === '<' ||
    norm === '>' ||
    norm === '≤' ||
    norm === '≥' ||
    norm === '∝' ||
    norm === '→' ||
    norm === '⇔'
  );
}

function isAdditiveOperator(val: string): boolean {
  const norm = normalizeOperatorValue(val);
  return norm === '+' || norm === '-' || norm === '±';
}

function isMultiplicativeOperator(val: string): boolean {
  const norm = normalizeOperatorValue(val);
  return norm === '·' || norm === '/';
}

const PREFIX_FUNCTION_NAMES = new Set([
  'sin',
  'cos',
  'tg',
  'ctg',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctg',
  'arcctg',
  'asin',
  'acos',
  'atan',
  'acot',
  'sinh',
  'cosh',
  'tanh',
  'coth',
  'sh',
  'ch',
  'th',
  'cth',
  'ln',
  'lg',
  'log',
  'exp',
  'lim',
]);

/**
 * Checks whether a token represents a standalone prefix mathematical function
 * (such as 'sin', 'cos', 'tg', 'ctg', 'ln', 'log', including powered forms like 'sin^2' or 'log_2')
 * that binds the immediately following argument expression.
 */
export function isPrefixFunctionToken(
  token: FormulaToken | null | undefined
): boolean {
  if (!token) return false;
  if (
    token.type !== 'variable' &&
    token.type !== 'power' &&
    token.type !== 'subscript'
  ) {
    return false;
  }
  const raw = (token.value || '').trim().toLowerCase();
  return PREFIX_FUNCTION_NAMES.has(raw);
}

/**
 * Determines whether a leaf token should become a draggable slot in the given difficulty mode.
 * Supports any custom variables, numbers, subscripts, powers, and any mathematical operator in hard mode.
 */
export function isLeafTokenSlot(token: FormulaToken, mode: DifficultyMode): boolean {
  if (
    token.type === 'variable' ||
    token.type === 'number' ||
    token.type === 'subscript' ||
    token.type === 'power'
  ) {
    return true;
  }
  if (token.type === 'operator' && mode === 'hard') {
    const val = (token.value || '').trim();
    return val.length > 0 && !STRUCTURAL_BRACKETS.has(val);
  }
  return false;
}

/**
 * Creates the synthetic radical sign operator token used for a 'sqrt' container in Hard mode.
 */
export function createSqrtOperatorToken(sqrtTokenId: string): FormulaToken {
  return {
    id: `${sqrtTokenId}__sqrt_op`,
    type: 'operator',
    value: '√',
  };
}

/**
 * Extracts all interactive slots from a formula's token tree in visual reading order.
 */
export function extractSlots(
  tokens: FormulaToken[],
  mode: DifficultyMode
): SlotDescriptor[] {
  const slots: SlotDescriptor[] = [];

  function walk(list: FormulaToken[]) {
    for (const token of list) {
      if (token.type === 'fraction') {
        walk(token.numerator || []);
        walk(token.denominator || []);
      } else if (token.type === 'sqrt') {
        if (mode === 'hard') {
          const sqrtOp = createSqrtOperatorToken(token.id);
          slots.push({
            slotId: sqrtOp.id,
            expectedToken: sqrtOp,
            index: slots.length,
          });
        }
        walk(token.radicand || []);
      } else if (isLeafTokenSlot(token, mode)) {
        slots.push({
          slotId: token.id,
          expectedToken: token,
          index: slots.length,
        });
      }
    }
  }

  walk(tokens);

  Object.defineProperty(slots, '__sourceTokens', {
    value: tokens,
    enumerable: false,
    configurable: true,
  });
  Object.defineProperty(slots, '__sourceMode', {
    value: mode,
    enumerable: false,
    configurable: true,
  });

  return slots;
}

/**
 * Extracts all visible or hidden operators from a formula's token tree (useful for previewing operators in Basic mode).
 */
export function extractOperatorTokens(tokens: FormulaToken[]): FormulaToken[] {
  const ops: FormulaToken[] = [];
  function walk(list: FormulaToken[]) {
    for (const token of list) {
      if (token.type === 'fraction') {
        walk(token.numerator || []);
        walk(token.denominator || []);
      } else if (token.type === 'sqrt') {
        ops.push(createSqrtOperatorToken(token.id));
        walk(token.radicand || []);
      } else if (token.type === 'operator') {
        ops.push(token);
      }
    }
  }
  walk(tokens);
  return ops;
}

/**
 * Checks whether two leaf tokens represent the exact same mathematical symbol/expression.
 */
export function areTokensEqual(a: FormulaToken, b: FormulaToken): boolean {
  if (a.type !== b.type) return false;
  const valA =
    a.type === 'operator'
      ? normalizeOperatorValue(a.value || '')
      : (a.value || '').trim();
  const valB =
    b.type === 'operator'
      ? normalizeOperatorValue(b.value || '')
      : (b.value || '').trim();
  const subA = (a.sub || '').trim();
  const subB = (b.sub || '').trim();
  const expA = (a.exp || '').trim();
  const expB = (b.exp || '').trim();
  return valA === valB && subA === subB && expA === expB;
}

/**
 * Formats a token into a readable string for aria-labels and plain-text previews.
 */
export function formatTokenLabel(token: FormulaToken): string {
  if (token.type === 'fraction') {
    const num = (token.numerator || []).map(formatTokenLabel).join(' ');
    const den = (token.denominator || []).map(formatTokenLabel).join(' ');
    return `(${num}) / (${den})`;
  }
  if (token.type === 'sqrt') {
    const rad = (token.radicand || []).map(formatTokenLabel).join(' ');
    return `√(${rad})`;
  }
  let base = token.value || '';
  if (token.sub) {
    base += `_${token.sub}`;
  }
  if (token.exp) {
    base += `^${token.exp}`;
  }
  return base;
}

/**
 * Curated bank of candidate distractors for physics & math formulas.
 */
const VARIABLE_DISTRACTORS: Omit<FormulaToken, 'id'>[] = [
  { type: 'variable', value: 'v' },
  { type: 'variable', value: 'a' },
  { type: 'variable', value: 't' },
  { type: 'variable', value: 'S' },
  { type: 'variable', value: 'R' },
  { type: 'variable', value: 'ω' },
  { type: 'variable', value: 'π' },
  { type: 'variable', value: 'T' },
  { type: 'variable', value: 'p' },
  { type: 'variable', value: 'V' },
  { type: 'variable', value: 'm' },
  { type: 'variable', value: 'M' },
  { type: 'variable', value: 'n' },
  { type: 'variable', value: 'k' },
  { type: 'variable', value: 'U' },
  { type: 'variable', value: 'Q' },
  { type: 'variable', value: 'A' },
  { type: 'variable', value: 'η' },
  { type: 'variable', value: 'L' },
  { type: 'variable', value: 'C' },
  { type: 'variable', value: 'ν' },
  { type: 'variable', value: 'Φ' },
  { type: 'variable', value: 'B' },
  { type: 'variable', value: 'I' },
  { type: 'variable', value: 'W' },
  { type: 'variable', value: 'ΔV' },
  { type: 'variable', value: 'ΔU' },
  { type: 'variable', value: 'Δt' },
  { type: 'variable', value: 'ΔI' },
  { type: 'variable', value: 'ΔΦ' },
  { type: 'variable', value: 'cos α' },
  { type: 'variable', value: 'sin α' },
  { type: 'subscript', value: 'v', sub: '0' },
  { type: 'subscript', value: 'm', sub: '0' },
  { type: 'subscript', value: 'Q', sub: '1' },
  { type: 'subscript', value: 'Q', sub: '2' },
  { type: 'subscript', value: 'T', sub: '1' },
  { type: 'subscript', value: 'T', sub: '2' },
  { type: 'subscript', value: 'I', sub: 'm' },
  { type: 'subscript', value: 'q', sub: 'm' },
  { type: 'subscript', value: 'ε', sub: 'i' },
  { type: 'power', value: 'v', exp: '2' },
  { type: 'power', value: 't', exp: '2' },
  { type: 'power', value: 'I', exp: '2' },
  { type: 'power', value: 'R', exp: '2' },
  { type: 'number', value: '2' },
  { type: 'number', value: '3' },
  { type: 'number', value: '4' },
];

const OPERATOR_DISTRACTORS: Omit<FormulaToken, 'id'>[] = [
  { type: 'operator', value: '+' },
  { type: 'operator', value: '-' },
  { type: 'operator', value: '·' },
  { type: 'operator', value: '/' },
  { type: 'operator', value: '√' },
  { type: 'operator', value: '±' },
  { type: 'operator', value: '≈' },
];

/**
 * Deterministic pseudo-random generator (mulberry32) so tests and shuffles are reproducible when a seed is provided.
 */
function createRng(seed: number): () => number {
  let t = seed + 0x6d2b79f5;
  return () => {
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates the draggable card pool for a formula, including all required slot cards
 * plus 3 to 5 smart distractors.
 */
export function generateCardPool(
  tokens: FormulaToken[],
  mode: DifficultyMode,
  seed?: number
): PoolCard[] {
  const rng = seed !== undefined ? createRng(seed) : Math.random;
  const slots = extractSlots(tokens, mode);

  const requiredCards: PoolCard[] = slots.map((slot, idx) => ({
    cardId: `card-req-${slot.slotId}-${idx}`,
    token: { ...slot.expectedToken },
    isDistractor: false,
  }));

  // Decide how many distractors to add (between 3 and 5)
  const distractorCount = mode === 'hard' ? 5 : 4;

  // Filter candidate distractors that do not already appear in the required slots
  const availableVarDistractors = VARIABLE_DISTRACTORS.filter((cand) => {
    const asToken: FormulaToken = { id: 'temp', ...cand };
    return !slots.some((s) => areTokensEqual(s.expectedToken, asToken));
  });

  // Shuffle available variable distractors
  const shuffledVars = [...availableVarDistractors].sort(() => rng() - 0.5);

  const selectedDistractors: Omit<FormulaToken, 'id'>[] = [];

  if (mode === 'hard') {
    // In hard mode, include 2 operator distractors and 3 variable/number distractors
    const availableOps = OPERATOR_DISTRACTORS.filter((cand) => {
      const asToken: FormulaToken = { id: 'temp', ...cand };
      return !slots.some((s) => areTokensEqual(s.expectedToken, asToken));
    });
    const opPool = availableOps.length > 0 ? availableOps : OPERATOR_DISTRACTORS;
    const shuffledOps = [...opPool].sort(() => rng() - 0.5);
    selectedDistractors.push(...shuffledOps.slice(0, 2));
    selectedDistractors.push(
      ...shuffledVars.slice(0, distractorCount - selectedDistractors.length)
    );
  } else {
    selectedDistractors.push(...shuffledVars.slice(0, distractorCount));
  }

  const distractorCards: PoolCard[] = selectedDistractors.map((d, idx) => ({
    cardId: `card-dist-${idx}-${d.type}-${d.value || ''}`,
    token: {
      id: `dist-token-${idx}`,
      ...d,
    },
    isDistractor: true,
  }));

  const allCards = [...requiredCards, ...distractorCards];

  // Fisher-Yates shuffle
  for (let i = allCards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = allCards[i];
    allCards[i] = allCards[j];
    allCards[j] = temp;
  }

  return allCards;
}

/**
 * Splits a generated PoolCard array into two separate pools:
 * 1. symbolCards: variables, numbers, subscripts, powers
 * 2. operatorCards: mathematical operators and signs (+, -, ·, =, √, ±, etc.)
 */
export function splitCardPool(poolCards: PoolCard[]): {
  symbolCards: PoolCard[];
  operatorCards: PoolCard[];
} {
  const symbolCards: PoolCard[] = [];
  const operatorCards: PoolCard[] = [];

  for (const card of poolCards) {
    if (card.token.type === 'operator') {
      operatorCards.push(card);
    } else {
      symbolCards.push(card);
    }
  }

  return { symbolCards, operatorCards };
}

/**
 * Returns the slotId of the first empty slot in visual reading order, or null if all slots are filled.
 * If expectedCategory ('symbol' | 'operator') is provided, prefers the first empty slot matching that category!
 */
export function getFirstEmptySlotId(
  slots: SlotDescriptor[],
  placedCards: Record<string, PoolCard | undefined>,
  preferredCategory?: 'symbol' | 'operator'
): string | null {
  if (preferredCategory) {
    for (const slot of slots) {
      if (!placedCards[slot.slotId]) {
        const isOp = slot.expectedToken.type === 'operator';
        if (
          (preferredCategory === 'operator' && isOp) ||
          (preferredCategory === 'symbol' && !isOp)
        ) {
          return slot.slotId;
        }
      }
    }
  }

  for (const slot of slots) {
    if (!placedCards[slot.slotId]) {
      return slot.slotId;
    }
  }
  return null;
}

export interface ValidationResult {
  isAllCorrect: boolean;
  isComplete: boolean;
  slotResults: Record<string, 'correct' | 'wrong' | 'empty'>;
  wrongSlotIds: string[];
  correctSlotIds: string[];
}

// ============================================================================
// Algebraic Commutativity & Function-Binding Parser & Matcher
// Supports:
// - Commutativity of addends (+, -) and factors (explicit · and implicit adjacency)
// - Prefix function binding (sin, cos, tg, ctg, ln, log, etc.) with strict prefix order
// - Canonical coefficient-before-variable ordering in dotless implicit multiplication
// - Recursive matching across equations, fractions, square roots, and parenthesized groups
// ============================================================================

interface OpSlotAttachment {
  slotId?: string;
  opValue: string;
  isSlotValid: boolean;
}

interface BaseFactorMeta {
  role: 'mul' | 'div';
  divOp?: OpSlotAttachment;
  implicitRunId: number;
  hasInvalidImplicitOrder?: boolean;
}

type ParsedFactorNode =
  | (BaseFactorMeta & {
      kind: 'leaf';
      slotId?: string;
      token: FormulaToken | null; // null when the slot is currently empty
    })
  | (BaseFactorMeta & {
      kind: 'fn';
      fnSlotId?: string;
      fnToken: FormulaToken | null;
      argTokens: FormulaToken[];
      argIsGroup: boolean;
    })
  | (BaseFactorMeta & {
      kind: 'fraction';
      numerator: FormulaToken[];
      denominator: FormulaToken[];
    })
  | (BaseFactorMeta & {
      kind: 'sqrt';
      sqrtOp?: OpSlotAttachment;
      radicand: FormulaToken[];
    })
  | (BaseFactorMeta & {
      kind: 'group';
      inner: FormulaToken[];
    });

interface ParsedAddendNode {
  sign: '+' | '-' | '±';
  signAttachment?: OpSlotAttachment;
  hasExplicitLeadingSign: boolean;
  factors: ParsedFactorNode[];
  mulOpAttachments: OpSlotAttachment[];
}

interface ParsedSideNode {
  addends: ParsedAddendNode[];
}

interface ParsedEquationSequence {
  sides: ParsedSideNode[];
  relOpAttachments: OpSlotAttachment[];
}

interface SequenceMatchResult {
  isExact: boolean;
  correctSlotIds: Set<string>;
}

/**
 * Groups top-level balanced parentheses '(' ... ')' or '[' ... ']' into synthetic group tokens
 * before splitting by relational, additive, and multiplicative operators.
 */
type SequenceItem =
  | { itemKind: 'token'; token: FormulaToken }
  | { itemKind: 'group'; inner: FormulaToken[] };

function groupParentheses(tokens: FormulaToken[]): SequenceItem[] {
  const result: SequenceItem[] = [];
  let i = 0;

  while (i < tokens.length) {
    const tok = tokens[i];
    const rawVal = (tok.value || '').trim();
    if (tok.type === 'operator' && (rawVal === '(' || rawVal === '[')) {
      const openChar = rawVal;
      const closeChar = rawVal === '(' ? ')' : ']';
      let depth = 1;
      let j = i + 1;
      while (j < tokens.length && depth > 0) {
        const t = tokens[j];
        const v = (t.value || '').trim();
        if (t.type === 'operator') {
          if (v === openChar) depth++;
          else if (v === closeChar) depth--;
        }
        if (depth > 0) j++;
      }
      const inner = tokens.slice(i + 1, j);
      result.push({ itemKind: 'group', inner });
      i = j + 1;
    } else if (tok.type === 'operator' && (rawVal === ')' || rawVal === ']')) {
      i++;
    } else {
      result.push({ itemKind: 'token', token: tok });
      i++;
    }
  }

  return result;
}

/**
 * Resolves the effective operator value for a token during parsing.
 * - If isExpectedTree is true, uses the formula's expected token.
 * - If usePlacedOperators is true (Hard Mode), uses the user's placed operator token if present.
 * - If usePlacedOperators is false (Expected-Structure fallback), uses the expected operator structure
 *   while still recording whether the user's placed card in that operator slot matches.
 */
function resolveOperatorItem(
  item: SequenceItem,
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  isExpectedTree: boolean,
  usePlacedOperators: boolean
): {
  isOperator: boolean;
  opValue: string;
  attachment: OpSlotAttachment;
} | null {
  if (item.itemKind !== 'token') return null;
  const tok = item.token;
  const isSlot = isLeafTokenSlot(tok, mode);
  const slotId = isSlot ? tok.id : undefined;

  if (isExpectedTree) {
    if (tok.type !== 'operator') return null;
    const norm = normalizeOperatorValue(tok.value || '');
    return {
      isOperator: true,
      opValue: norm,
      attachment: {
        slotId,
        opValue: norm,
        isSlotValid: true,
      },
    };
  }

  if (usePlacedOperators && isSlot) {
    const placed = placedCards[tok.id]?.token;
    if (placed) {
      if (placed.type === 'operator') {
        const norm = normalizeOperatorValue(placed.value || '');
        return {
          isOperator: true,
          opValue: norm,
          attachment: {
            slotId: tok.id,
            opValue: norm,
            isSlotValid: true,
          },
        };
      }
      // User placed a non-operator card into this slot
      return null;
    }
    // Slot is empty: if expected was an operator, preserve structure with isSlotValid = false
    if (tok.type === 'operator') {
      const norm = normalizeOperatorValue(tok.value || '');
      return {
        isOperator: true,
        opValue: norm,
        attachment: {
          slotId: tok.id,
          opValue: norm,
          isSlotValid: false,
        },
      };
    }
    return null;
  }

  // Expected-structure mode (or Basic mode where operators are not slots)
  if (tok.type !== 'operator') return null;
  const expectedNorm = normalizeOperatorValue(tok.value || '');
  if (!isSlot) {
    return {
      isOperator: true,
      opValue: expectedNorm,
      attachment: {
        slotId: undefined,
        opValue: expectedNorm,
        isSlotValid: true,
      },
    };
  }

  const placed = placedCards[tok.id]?.token;
  const isValid = Boolean(placed && areTokensEqual(placed, tok));
  return {
    isOperator: true,
    opValue: expectedNorm,
    attachment: {
      slotId: tok.id,
      opValue: expectedNorm,
      isSlotValid: isValid,
    },
  };
}

function isNumericFactorNode(f: ParsedFactorNode): boolean {
  return f.kind === 'leaf' && f.token !== null && f.token.type === 'number';
}

function isSymbolicOrStructuralFactorNode(f: ParsedFactorNode): boolean {
  if (f.kind === 'leaf') {
    return f.token !== null && f.token.type !== 'number';
  }
  return true;
}

/**
 * Marks factors within each contiguous implicit-multiplication run (no '·' or '/' between them)
 * that violate the mathematical rule that numeric coefficients must precede symbolic/function factors
 * when written without an explicit multiplication sign (e.g., '2a' is valid, 'a2' without '·' is invalid).
 */
function markImplicitCoefficientOrder(factors: ParsedFactorNode[]): void {
  let start = 0;
  while (start < factors.length) {
    const runId = factors[start].implicitRunId;
    let end = start + 1;
    while (end < factors.length && factors[end].implicitRunId === runId) {
      end++;
    }

    if (end - start > 1) {
      let firstSymbolicIdx = -1;
      let lastNumericIdx = -1;
      for (let i = start; i < end; i++) {
        if (firstSymbolicIdx === -1 && isSymbolicOrStructuralFactorNode(factors[i])) {
          firstSymbolicIdx = i;
        }
        if (isNumericFactorNode(factors[i])) {
          lastNumericIdx = i;
        }
      }

      if (
        firstSymbolicIdx !== -1 &&
        lastNumericIdx !== -1 &&
        firstSymbolicIdx < lastNumericIdx
      ) {
        for (let i = start; i < end; i++) {
          if (isSymbolicOrStructuralFactorNode(factors[i]) && i < lastNumericIdx) {
            factors[i].hasInvalidImplicitOrder = true;
          }
          if (isNumericFactorNode(factors[i]) && i > firstSymbolicIdx) {
            factors[i].hasInvalidImplicitOrder = true;
          }
        }
      }
    }

    start = end;
  }
}

/**
 * Counts how many leading numeric factors appear at the start of an addend
 * when the entire addend is a single dotless implicit-multiplication run.
 */
function getSingleImplicitRunLeadingNumericCount(
  addend: ParsedAddendNode
): number {
  if (addend.mulOpAttachments.length > 0) return 0;
  if (addend.factors.some((f) => f.role === 'div')) return 0;

  let leadingNumCount = 0;
  let seenNonNumeric = false;
  for (const f of addend.factors) {
    if (isNumericFactorNode(f)) {
      if (seenNonNumeric) {
        // Expected addend itself has a number after a symbol; do not enforce strict leading rule
        return 0;
      }
      leadingNumCount++;
    } else {
      seenNonNumeric = true;
    }
  }
  return leadingNumCount;
}

/**
 * Parses a FormulaToken[] sequence into relational sides -> signed addends -> multiplicative factors.
 * - Adjacent factors without an operator between them are treated as implicit multiplication ('mul').
 * - Prefix function tokens (sin, cos, tg, ctg, ln, log, etc.) bind their immediately following argument tokens
 *   into a single 'fn' factor node so arguments cannot be scrambled outside the function.
 */
function parseSequence(
  tokens: FormulaToken[],
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  isExpectedTree: boolean,
  usePlacedOperators: boolean,
  allowPrefixFunctions = true
): ParsedEquationSequence {
  const grouped = groupParentheses(tokens);

  // Helper to check if a non-operator SequenceItem is acting as a prefix function token
  const isItemPrefixFunction = (item: SequenceItem): boolean => {
    if (!allowPrefixFunctions) return false;
    if (item.itemKind !== 'token') return false;
    const tok = item.token;
    if (tok.type === 'fraction' || tok.type === 'sqrt') return false;
    const isSlot = isLeafTokenSlot(tok, mode);
    if (isExpectedTree) {
      return isPrefixFunctionToken(tok);
    }
    if (isSlot) {
      const placed = placedCards[tok.id]?.token;
      if (placed) {
        return isPrefixFunctionToken(placed);
      }
      // Empty slot: preserve expected structural function role during partial checks / hints
      return isPrefixFunctionToken(tok);
    }
    return isPrefixFunctionToken(tok);
  };

  // 1. Split by relational operators (=, ≈, etc.)
  const sideSlices: SequenceItem[][] = [[]];
  const relOpAttachments: OpSlotAttachment[] = [];

  for (const item of grouped) {
    const opInfo = resolveOperatorItem(
      item,
      mode,
      placedCards,
      isExpectedTree,
      usePlacedOperators
    );
    if (opInfo && isRelationalOperator(opInfo.opValue)) {
      relOpAttachments.push(opInfo.attachment);
      sideSlices.push([]);
    } else {
      sideSlices[sideSlices.length - 1].push(item);
    }
  }

  // 2. Parse each side into signed addends
  const sides: ParsedSideNode[] = sideSlices.map((sideItems) => {
    const addends: ParsedAddendNode[] = [];

    let currentAddend: ParsedAddendNode = {
      sign: '+',
      signAttachment: undefined,
      hasExplicitLeadingSign: false,
      factors: [],
      mulOpAttachments: [],
    };
    let nextRole: 'mul' | 'div' = 'mul';
    let nextDivOp: OpSlotAttachment | undefined = undefined;
    let currentImplicitRunId = 0;

    for (let idx = 0; idx < sideItems.length; idx++) {
      const item = sideItems[idx];
      const opInfo = resolveOperatorItem(
        item,
        mode,
        placedCards,
        isExpectedTree,
        usePlacedOperators
      );

      if (opInfo) {
        if (isAdditiveOperator(opInfo.opValue)) {
          const signVal = (
            opInfo.opValue === '-'
              ? '-'
              : opInfo.opValue === '±'
              ? '±'
              : '+'
          ) as '+' | '-' | '±';

          if (
            currentAddend.factors.length === 0 &&
            currentAddend.mulOpAttachments.length === 0 &&
            !currentAddend.hasExplicitLeadingSign
          ) {
            // Leading unary sign (+, -, ±) at the start of the side
            currentAddend.sign = signVal;
            currentAddend.signAttachment = opInfo.attachment;
            currentAddend.hasExplicitLeadingSign = true;
          } else {
            // Finalize current addend and start a new addend
            markImplicitCoefficientOrder(currentAddend.factors);
            addends.push(currentAddend);
            currentAddend = {
              sign: signVal,
              signAttachment: opInfo.attachment,
              hasExplicitLeadingSign: false,
              factors: [],
              mulOpAttachments: [],
            };
            nextRole = 'mul';
            nextDivOp = undefined;
            currentImplicitRunId = 0;
          }
          continue;
        }

        if (isMultiplicativeOperator(opInfo.opValue)) {
          currentImplicitRunId++;
          if (opInfo.opValue === '/') {
            nextRole = 'div';
            nextDivOp = opInfo.attachment;
          } else {
            // Explicit multiplication '·'
            currentAddend.mulOpAttachments.push(opInfo.attachment);
            nextRole = 'mul';
            nextDivOp = undefined;
          }
          continue;
        }

        // Any other custom operator (e.g. non-standard symbol in operator slot)
        currentImplicitRunId++;
        currentAddend.mulOpAttachments.push(opInfo.attachment);
        continue;
      }

      // Otherwise, item is a factor (leaf symbol, prefix function, fraction, sqrt, or parenthesized group).
      if (item.itemKind === 'group') {
        currentAddend.factors.push({
          kind: 'group',
          role: nextRole,
          divOp: nextDivOp,
          implicitRunId: currentImplicitRunId,
          inner: item.inner,
        });
      } else {
        const tok = item.token;
        if (tok.type === 'fraction') {
          currentAddend.factors.push({
            kind: 'fraction',
            role: nextRole,
            divOp: nextDivOp,
            implicitRunId: currentImplicitRunId,
            numerator: tok.numerator || [],
            denominator: tok.denominator || [],
          });
        } else if (tok.type === 'sqrt') {
          let sqrtOp: OpSlotAttachment | undefined = undefined;
          if (mode === 'hard') {
            const expectedSqrtOp = createSqrtOperatorToken(tok.id);
            if (isExpectedTree) {
              sqrtOp = {
                slotId: expectedSqrtOp.id,
                opValue: '√',
                isSlotValid: true,
              };
            } else {
              const placedSqrt = placedCards[expectedSqrtOp.id]?.token;
              const isValid = Boolean(
                placedSqrt && areTokensEqual(placedSqrt, expectedSqrtOp)
              );
              sqrtOp = {
                slotId: expectedSqrtOp.id,
                opValue: placedSqrt?.value || '√',
                isSlotValid: isValid,
              };
            }
          }
          currentAddend.factors.push({
            kind: 'sqrt',
            role: nextRole,
            divOp: nextDivOp,
            implicitRunId: currentImplicitRunId,
            sqrtOp,
            radicand: tok.radicand || [],
          });
        } else {
          const isSlot = isLeafTokenSlot(tok, mode);
          const slotId = isSlot ? tok.id : undefined;
          const effectiveToken = isExpectedTree
            ? tok
            : isSlot
            ? placedCards[tok.id]?.token || null
            : tok;

          if (isItemPrefixFunction(item)) {
            // Prefix function factor (sin, cos, tg, ctg, ln, log, etc.):
            // Bind its immediately following argument expression!
            const argTokens: FormulaToken[] = [];
            let argIsGroup = false;

            if (idx + 1 < sideItems.length) {
              const nextItem = sideItems[idx + 1];
              const nextOp = resolveOperatorItem(
                nextItem,
                mode,
                placedCards,
                isExpectedTree,
                usePlacedOperators
              );

              if (!nextOp) {
                if (nextItem.itemKind === 'group') {
                  // Parenthesized function argument: e.g. sin(2a) or sin(a + b)
                  argTokens.push(...nextItem.inner);
                  argIsGroup = true;
                  idx++;
                } else if (
                  nextItem.token.type === 'fraction' ||
                  nextItem.token.type === 'sqrt'
                ) {
                  // Single structural argument: e.g. sin(a/2) or ln(√x)
                  argTokens.push(nextItem.token);
                  argIsGroup = true;
                  idx++;
                } else {
                  // Unparenthesized juxtaposition argument: e.g. sin 2a or sin a
                  // Consume adjacent leaf tokens until an operator, structural node, or next prefix function
                  while (idx + 1 < sideItems.length) {
                    const lookahead = sideItems[idx + 1];
                    const lookaheadOp = resolveOperatorItem(
                      lookahead,
                      mode,
                      placedCards,
                      isExpectedTree,
                      usePlacedOperators
                    );
                    if (lookaheadOp) break;
                    if (lookahead.itemKind === 'group') break;
                    if (
                      lookahead.token.type === 'fraction' ||
                      lookahead.token.type === 'sqrt'
                    ) {
                      break;
                    }
                    if (isItemPrefixFunction(lookahead)) break;

                    argTokens.push(lookahead.token);
                    idx++;
                  }
                }
              }
            }

            currentAddend.factors.push({
              kind: 'fn',
              role: nextRole,
              divOp: nextDivOp,
              implicitRunId: currentImplicitRunId,
              fnSlotId: slotId,
              fnToken: effectiveToken,
              argTokens,
              argIsGroup,
            });
          } else {
            // Standard leaf token (variable, number, subscript, power)
            currentAddend.factors.push({
              kind: 'leaf',
              role: nextRole,
              divOp: nextDivOp,
              implicitRunId: currentImplicitRunId,
              slotId,
              token: effectiveToken,
            });
          }
        }
      }

      // Reset role to 'mul' so any subsequent adjacent factor without an operator is multiplied!
      nextRole = 'mul';
      nextDivOp = undefined;
    }

    if (
      currentAddend.factors.length > 0 ||
      currentAddend.mulOpAttachments.length > 0 ||
      currentAddend.hasExplicitLeadingSign ||
      addends.length === 0
    ) {
      markImplicitCoefficientOrder(currentAddend.factors);
      addends.push(currentAddend);
    }

    return { addends };
  });

  return { sides, relOpAttachments };
}

interface PairScore {
  allowed: boolean;
  isExact: boolean;
  correctSlotIds: Set<string>;
}

/**
 * Finds the maximum-weight 1-to-1 matching between leftItems and rightItems.
 * Prioritizes:
 * 1. Exact full bijection when leftItems.length === rightItems.length
 * 2. Maximum total number of correctSlotIds
 * 3. Preserving original indices (i === j) on ties
 */
function findBestBipartiteMatching<L, R>(
  leftItems: L[],
  rightItems: R[],
  evalPair: (left: L, right: R, lIdx: number, rIdx: number) => PairScore
): {
  isAllMatchedExact: boolean;
  correctSlotIds: Set<string>;
} {
  const n = leftItems.length;
  const m = rightItems.length;

  if (n === 0 && m === 0) {
    return { isAllMatchedExact: true, correctSlotIds: new Set() };
  }
  if (n === 0 || m === 0) {
    return { isAllMatchedExact: false, correctSlotIds: new Set() };
  }

  // Precompute pairwise evaluation matrix once
  const matrix: PairScore[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: m }, (__, j) =>
      evalPair(leftItems[i], rightItems[j], i, j)
    )
  );

  let bestExactBijection = false;
  let bestSlotCount = -1;
  let bestSameIndexCount = -1;
  let bestSlots = new Set<string>();

  const usedRight = new Array<boolean>(m).fill(false);
  const currentPairs: Array<[number, number]> = [];

  function search(lIdx: number) {
    if (lIdx === n) {
      let matchedCount = 0;
      let allExact = n === m;
      let sameIdxCount = 0;
      const combinedSlots = new Set<string>();

      for (const [i, j] of currentPairs) {
        matchedCount++;
        const cell = matrix[i][j];
        if (!cell.isExact) allExact = false;
        if (i === j) sameIdxCount++;
        for (const id of cell.correctSlotIds) {
          combinedSlots.add(id);
        }
      }
      if (matchedCount !== n || n !== m) {
        allExact = false;
      }

      const slotCount = combinedSlots.size;
      const isBetter =
        (allExact && !bestExactBijection) ||
        (allExact === bestExactBijection && slotCount > bestSlotCount) ||
        (allExact === bestExactBijection &&
          slotCount === bestSlotCount &&
          sameIdxCount > bestSameIndexCount);

      if (isBetter) {
        bestExactBijection = allExact;
        bestSlotCount = slotCount;
        bestSameIndexCount = sameIdxCount;
        bestSlots = combinedSlots;
      }
      return;
    }

    let triedAny = false;
    for (let j = 0; j < m; j++) {
      if (!usedRight[j] && matrix[lIdx][j].allowed) {
        triedAny = true;
        usedRight[j] = true;
        currentPairs.push([lIdx, j]);
        search(lIdx + 1);
        currentPairs.pop();
        usedRight[j] = false;
      }
    }

    // Also allow leaving leftItems[lIdx] unmatched if no right item is compatible or when n > m
    if (!triedAny || n > m) {
      search(lIdx + 1);
    }
  }

  if (n <= 7 && m <= 7) {
    search(0);
  } else {
    // Fast greedy fallback for very large factor lists (> 7 items)
    let matchedCount = 0;
    let allExact = n === m;
    for (let i = 0; i < n; i++) {
      let bestJ = -1;
      let bestCell: PairScore | null = null;
      for (let j = 0; j < m; j++) {
        if (usedRight[j] || !matrix[i][j].allowed) continue;
        const cell = matrix[i][j];
        if (
          !bestCell ||
          (cell.isExact && !bestCell.isExact) ||
          (cell.isExact === bestCell.isExact &&
            cell.correctSlotIds.size > bestCell.correctSlotIds.size)
        ) {
          bestJ = j;
          bestCell = cell;
        }
      }
      if (bestJ >= 0 && bestCell) {
        usedRight[bestJ] = true;
        matchedCount++;
        if (!bestCell.isExact) allExact = false;
        for (const id of bestCell.correctSlotIds) {
          bestSlots.add(id);
        }
      } else {
        allExact = false;
      }
    }
    bestExactBijection = allExact && matchedCount === m;
  }

  return {
    isAllMatchedExact: bestExactBijection,
    correctSlotIds: bestSlots,
  };
}

/**
 * Evaluates whether a placed factor matches an expected factor (recursively for functions, fractions, roots, and groups).
 */
function matchFactorPair(
  placedFactor: ParsedFactorNode,
  expectedFactor: ParsedFactorNode,
  lIdx: number,
  rIdx: number,
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  usePlacedOperators: boolean,
  singleImplicitRunLeadingNumCount = 0
): PairScore {
  // Factors at different positions can commute only if they have the same multiplicative role ('mul' vs 'div')
  const sameRole = placedFactor.role === expectedFactor.role;
  if (!sameRole && lIdx !== rIdx) {
    return { allowed: false, isExact: false, correctSlotIds: new Set() };
  }
  if (placedFactor.kind !== expectedFactor.kind) {
    return { allowed: false, isExact: false, correctSlotIds: new Set() };
  }

  // Enforce canonical coefficient-before-symbol order in dotless implicit multiplication
  if (
    placedFactor.hasInvalidImplicitOrder &&
    !expectedFactor.hasInvalidImplicitOrder
  ) {
    return { allowed: false, isExact: false, correctSlotIds: new Set() };
  }
  if (singleImplicitRunLeadingNumCount > 0) {
    const placedInLeadingNumZone = lIdx < singleImplicitRunLeadingNumCount;
    const expectedInLeadingNumZone = rIdx < singleImplicitRunLeadingNumCount;
    if (placedInLeadingNumZone !== expectedInLeadingNumZone) {
      return { allowed: false, isExact: false, correctSlotIds: new Set() };
    }
  }

  const correctSlotIds = new Set<string>();
  let divOpExact = sameRole;
  if (placedFactor.divOp) {
    if (sameRole && placedFactor.divOp.isSlotValid) {
      if (placedFactor.divOp.slotId) {
        correctSlotIds.add(placedFactor.divOp.slotId);
      }
    } else {
      divOpExact = false;
    }
  }

  if (placedFactor.kind === 'leaf' && expectedFactor.kind === 'leaf') {
    const isLeafMatch = Boolean(
      placedFactor.token &&
        expectedFactor.token &&
        areTokensEqual(placedFactor.token, expectedFactor.token)
    );
    if (isLeafMatch && placedFactor.slotId) {
      correctSlotIds.add(placedFactor.slotId);
    }
    return {
      allowed: true,
      isExact: isLeafMatch && divOpExact,
      correctSlotIds,
    };
  }

  if (placedFactor.kind === 'fn' && expectedFactor.kind === 'fn') {
    const isFnNameMatch = Boolean(
      placedFactor.fnToken &&
        expectedFactor.fnToken &&
        areTokensEqual(placedFactor.fnToken, expectedFactor.fnToken)
    );

    // If commuting two function factors at DIFFERENT positions (lIdx !== rIdx),
    // require that the function name matches so unrelated functions don't cross-pair.
    if (lIdx !== rIdx && !isFnNameMatch) {
      return { allowed: false, isExact: false, correctSlotIds: new Set() };
    }

    const hasRequiredArgStructure =
      expectedFactor.argTokens.length === 0 ||
      placedFactor.argTokens.length > 0;

    if (isFnNameMatch && hasRequiredArgStructure && placedFactor.fnSlotId) {
      correctSlotIds.add(placedFactor.fnSlotId);
    }

    const argMatch = matchTokenSequences(
      placedFactor.argTokens,
      expectedFactor.argTokens,
      mode,
      placedCards,
      usePlacedOperators,
      placedFactor.argIsGroup && expectedFactor.argIsGroup
    );
    for (const id of argMatch.correctSlotIds) {
      correctSlotIds.add(id);
    }

    return {
      allowed: true,
      isExact:
        isFnNameMatch &&
        hasRequiredArgStructure &&
        argMatch.isExact &&
        divOpExact,
      correctSlotIds,
    };
  }

  if (placedFactor.kind === 'fraction' && expectedFactor.kind === 'fraction') {
    const numMatch = matchTokenSequences(
      placedFactor.numerator,
      expectedFactor.numerator,
      mode,
      placedCards,
      usePlacedOperators
    );
    const denMatch = matchTokenSequences(
      placedFactor.denominator,
      expectedFactor.denominator,
      mode,
      placedCards,
      usePlacedOperators
    );
    for (const id of numMatch.correctSlotIds) correctSlotIds.add(id);
    for (const id of denMatch.correctSlotIds) correctSlotIds.add(id);

    return {
      allowed: true,
      isExact: numMatch.isExact && denMatch.isExact && divOpExact,
      correctSlotIds,
    };
  }

  if (placedFactor.kind === 'sqrt' && expectedFactor.kind === 'sqrt') {
    let sqrtOpExact = true;
    if (placedFactor.sqrtOp) {
      if (placedFactor.sqrtOp.isSlotValid) {
        if (placedFactor.sqrtOp.slotId) {
          correctSlotIds.add(placedFactor.sqrtOp.slotId);
        }
      } else {
        sqrtOpExact = false;
      }
    }
    const radMatch = matchTokenSequences(
      placedFactor.radicand,
      expectedFactor.radicand,
      mode,
      placedCards,
      usePlacedOperators
    );
    for (const id of radMatch.correctSlotIds) correctSlotIds.add(id);

    return {
      allowed: true,
      isExact: sqrtOpExact && radMatch.isExact && divOpExact,
      correctSlotIds,
    };
  }

  if (placedFactor.kind === 'group' && expectedFactor.kind === 'group') {
    const innerMatch = matchTokenSequences(
      placedFactor.inner,
      expectedFactor.inner,
      mode,
      placedCards,
      usePlacedOperators
    );
    for (const id of innerMatch.correctSlotIds) correctSlotIds.add(id);

    return {
      allowed: true,
      isExact: innerMatch.isExact && divOpExact,
      correctSlotIds,
    };
  }

  return { allowed: false, isExact: false, correctSlotIds: new Set() };
}

/**
 * Evaluates whether a placed addend matches an expected addend, commuting factors within the addend.
 */
function matchAddendPair(
  placedAddend: ParsedAddendNode,
  expectedAddend: ParsedAddendNode,
  lIdx: number,
  rIdx: number,
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  usePlacedOperators: boolean
): PairScore {
  // Addends must have the exact same structural factor count and multiplication operator count
  if (
    placedAddend.factors.length !== expectedAddend.factors.length ||
    placedAddend.mulOpAttachments.length !==
      expectedAddend.mulOpAttachments.length
  ) {
    return { allowed: false, isExact: false, correctSlotIds: new Set() };
  }

  const sameSign = placedAddend.sign === expectedAddend.sign;
  // Two addends at different positions can be commuted ONLY if they have the exact same sign ('+' with '+', '-' with '-')
  if (!sameSign && lIdx !== rIdx) {
    return { allowed: false, isExact: false, correctSlotIds: new Set() };
  }

  const singleImplicitRunLeadingNumCount =
    getSingleImplicitRunLeadingNumericCount(expectedAddend);

  const factorMatching = findBestBipartiteMatching(
    placedAddend.factors,
    expectedAddend.factors,
    (pf, ef, fLIdx, fRIdx) =>
      matchFactorPair(
        pf,
        ef,
        fLIdx,
        fRIdx,
        mode,
        placedCards,
        usePlacedOperators,
        singleImplicitRunLeadingNumCount
      )
  );

  // If commuting two addends at DIFFERENT positions (lIdx !== rIdx),
  // require that all currently filled factor slots in placedAddend actually match expectedAddend
  if (lIdx !== rIdx) {
    for (const pf of placedAddend.factors) {
      if (
        pf.kind === 'leaf' &&
        pf.slotId &&
        pf.token &&
        !factorMatching.correctSlotIds.has(pf.slotId)
      ) {
        return { allowed: false, isExact: false, correctSlotIds: new Set() };
      }
      if (
        pf.kind === 'fn' &&
        pf.fnSlotId &&
        pf.fnToken &&
        !factorMatching.correctSlotIds.has(pf.fnSlotId)
      ) {
        return { allowed: false, isExact: false, correctSlotIds: new Set() };
      }
    }
  }

  const correctSlotIds = new Set<string>(factorMatching.correctSlotIds);

  // Check additive sign operator slot if present
  let signExact = sameSign;
  if (placedAddend.signAttachment) {
    if (sameSign && placedAddend.signAttachment.isSlotValid) {
      if (placedAddend.signAttachment.slotId) {
        correctSlotIds.add(placedAddend.signAttachment.slotId);
      }
    } else {
      signExact = false;
    }
  }
  if (
    placedAddend.hasExplicitLeadingSign !==
      expectedAddend.hasExplicitLeadingSign &&
    placedAddend.sign === '-'
  ) {
    if (!sameSign) signExact = false;
  }

  // Check explicit multiplication operator slots ('·') inside this addend
  const expectedMulCount = expectedAddend.mulOpAttachments.length;
  let validMulCount = 0;
  for (const mulAtt of placedAddend.mulOpAttachments) {
    if (mulAtt.isSlotValid && normalizeOperatorValue(mulAtt.opValue) === '·') {
      if (validMulCount < expectedMulCount && mulAtt.slotId) {
        correctSlotIds.add(mulAtt.slotId);
      }
      validMulCount++;
    }
  }
  const mulOpsExact =
    placedAddend.mulOpAttachments.length === expectedMulCount &&
    validMulCount === expectedMulCount;

  return {
    allowed: true,
    isExact: signExact && mulOpsExact && factorMatching.isAllMatchedExact,
    correctSlotIds,
  };
}

function matchSidePair(
  placedSide: ParsedSideNode,
  expectedSide: ParsedSideNode,
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  usePlacedOperators: boolean
): SequenceMatchResult {
  const matching = findBestBipartiteMatching(
    placedSide.addends,
    expectedSide.addends,
    (pa, ea, lIdx, rIdx) =>
      matchAddendPair(
        pa,
        ea,
        lIdx,
        rIdx,
        mode,
        placedCards,
        usePlacedOperators
      )
  );

  // Verify that the number of explicit '+' / '-' sign slots matches between placed and expected side
  const placedSignSlots = placedSide.addends.filter((a) =>
    Boolean(a.signAttachment)
  ).length;
  const expectedSignSlots = expectedSide.addends.filter((a) =>
    Boolean(a.signAttachment)
  ).length;

  let isExact =
    matching.isAllMatchedExact && placedSignSlots === expectedSignSlots;

  // Also ensure that if any placed addend had a signAttachment, that signAttachment was valid
  if (isExact) {
    for (const pa of placedSide.addends) {
      if (pa.signAttachment && !pa.signAttachment.isSlotValid) {
        isExact = false;
      }
      if (
        pa.signAttachment?.slotId &&
        !matching.correctSlotIds.has(pa.signAttachment.slotId)
      ) {
        isExact = false;
      }
    }
  }

  return {
    isExact,
    correctSlotIds: matching.correctSlotIds,
  };
}

/**
 * Matches a placed token sequence against an expected token sequence,
 * allowing commutative rearrangements of addends and factors at every level.
 */
function matchTokenSequences(
  placedTokens: FormulaToken[],
  expectedTokens: FormulaToken[],
  mode: DifficultyMode,
  placedCards: Record<string, PoolCard | undefined>,
  usePlacedOperators: boolean,
  allowPrefixFunctions = true
): SequenceMatchResult {
  const placedEq = parseSequence(
    placedTokens,
    mode,
    placedCards,
    false,
    usePlacedOperators,
    allowPrefixFunctions
  );
  const expectedEq = parseSequence(
    expectedTokens,
    mode,
    placedCards,
    true,
    false,
    allowPrefixFunctions
  );

  const correctSlotIds = new Set<string>();
  let relOpsExact =
    placedEq.relOpAttachments.length === expectedEq.relOpAttachments.length;

  const minRel = Math.min(
    placedEq.relOpAttachments.length,
    expectedEq.relOpAttachments.length
  );
  for (let i = 0; i < minRel; i++) {
    const pRel = placedEq.relOpAttachments[i];
    const eRel = expectedEq.relOpAttachments[i];
    if (
      pRel.isSlotValid &&
      normalizeOperatorValue(pRel.opValue) ===
        normalizeOperatorValue(eRel.opValue)
    ) {
      if (pRel.slotId) correctSlotIds.add(pRel.slotId);
    } else {
      relOpsExact = false;
    }
  }

  if (placedEq.sides.length !== expectedEq.sides.length) {
    // Mismatched number of equation sides
    const minSides = Math.min(placedEq.sides.length, expectedEq.sides.length);
    for (let i = 0; i < minSides; i++) {
      const sRes = matchSidePair(
        placedEq.sides[i],
        expectedEq.sides[i],
        mode,
        placedCards,
        usePlacedOperators
      );
      for (const id of sRes.correctSlotIds) correctSlotIds.add(id);
    }
    return { isExact: false, correctSlotIds };
  }

  // Match sides in standard order (LHS -> LHS, RHS -> RHS)
  let allSidesExact = true;
  for (let i = 0; i < placedEq.sides.length; i++) {
    const sRes = matchSidePair(
      placedEq.sides[i],
      expectedEq.sides[i],
      mode,
      placedCards,
      usePlacedOperators
    );
    if (!sRes.isExact) allSidesExact = false;
    for (const id of sRes.correctSlotIds) correctSlotIds.add(id);
  }

  return {
    isExact: relOpsExact && allSidesExact,
    correctSlotIds,
  };
}

/**
 * Validates the currently placed cards against the formula, supporting:
 * 1. Commutativity of addition (rearranging addends with the same sign, e.g. a + b = b + a, v_0 + a·t = a·t + v_0)
 * 2. Commutativity of multiplication (rearranging factors, e.g. a · t = t · a)
 * 3. Implicit multiplication when factors stand adjacent without an operator sign (e.g. m a = a m, 2 π R = 2 R π)
 * 4. Recursive commutativity inside fractions, square roots, and parentheses
 */
export function validatePlacement(
  slots: SlotDescriptor[],
  placedCards: Record<string, PoolCard | undefined>,
  formulaTokens?: FormulaToken[],
  mode?: DifficultyMode
): ValidationResult {
  const slotResults: Record<string, 'correct' | 'wrong' | 'empty'> = {};
  const wrongSlotIds: string[] = [];
  const correctSlotIds: string[] = [];
  let isComplete = true;

  for (const slot of slots) {
    if (!placedCards[slot.slotId]) {
      isComplete = false;
    }
  }

  const effectiveTokens =
    formulaTokens ?? (slots as SlotsWithMeta).__sourceTokens;
  const effectiveMode: DifficultyMode =
    mode ??
    (slots as SlotsWithMeta).__sourceMode ??
    (slots.some((s) => s.expectedToken.type === 'operator') ? 'hard' : 'basic');

  if (effectiveTokens && effectiveTokens.length > 0) {
    // Evaluate using expected operator structure
    const structMatch = matchTokenSequences(
      effectiveTokens,
      effectiveTokens,
      effectiveMode,
      placedCards,
      false
    );

    let bestMatch = structMatch;

    // In Hard mode, also evaluate using the user's placed operators so cross-length
    // addend rearrangements like v = a · t + v_0 (for v = v_0 + a · t) are recognized as 100% valid
    if (effectiveMode === 'hard') {
      const placedOpMatch = matchTokenSequences(
        effectiveTokens,
        effectiveTokens,
        effectiveMode,
        placedCards,
        true
      );
      if (
        (placedOpMatch.isExact && !structMatch.isExact) ||
        (placedOpMatch.isExact === structMatch.isExact &&
          placedOpMatch.correctSlotIds.size > structMatch.correctSlotIds.size)
      ) {
        bestMatch = placedOpMatch;
      }
    }

    for (const slot of slots) {
      const placed = placedCards[slot.slotId];
      if (!placed) {
        slotResults[slot.slotId] = 'empty';
      } else if (bestMatch.correctSlotIds.has(slot.slotId)) {
        slotResults[slot.slotId] = 'correct';
        correctSlotIds.push(slot.slotId);
      } else {
        slotResults[slot.slotId] = 'wrong';
        wrongSlotIds.push(slot.slotId);
      }
    }

    const isAllCorrect =
      slots.length > 0 &&
      isComplete &&
      wrongSlotIds.length === 0 &&
      bestMatch.isExact;

    return {
      isAllCorrect,
      isComplete,
      slotResults,
      wrongSlotIds,
      correctSlotIds,
    };
  }

  // Fallback when raw SlotDescriptor[] was constructed manually without extractSlots or formulaTokens
  for (const slot of slots) {
    const placed = placedCards[slot.slotId];
    if (!placed) {
      slotResults[slot.slotId] = 'empty';
    } else if (areTokensEqual(placed.token, slot.expectedToken)) {
      slotResults[slot.slotId] = 'correct';
      correctSlotIds.push(slot.slotId);
    } else {
      slotResults[slot.slotId] = 'wrong';
      wrongSlotIds.push(slot.slotId);
    }
  }

  const isAllCorrect =
    slots.length > 0 && isComplete && wrongSlotIds.length === 0;

  return {
    isAllCorrect,
    isComplete,
    slotResults,
    wrongSlotIds,
    correctSlotIds,
  };
}

/**
 * Selects the best available card from the pool to place as a hint into targetSlotId,
 * accounting for any commutative rearrangements the user has already made.
 */
export function findBestHintCard(
  tokens: FormulaToken[],
  mode: DifficultyMode,
  slots: SlotDescriptor[],
  placedCards: Record<string, PoolCard | undefined>,
  poolCards: PoolCard[],
  targetSlotId: string
): PoolCard | undefined {
  const placedCardIds = new Set(
    Object.values(placedCards)
      .filter((c): c is PoolCard => Boolean(c))
      .map((c) => c.cardId)
  );

  const targetSlot = slots.find((s) => s.slotId === targetSlotId);
  if (!targetSlot) return undefined;

  const unplacedRequired = poolCards.filter(
    (c) => !placedCardIds.has(c.cardId) && !c.isDistractor
  );
  const candidates =
    unplacedRequired.length > 0
      ? unplacedRequired
      : poolCards.filter((c) => !placedCardIds.has(c.cardId));

  // Prefer the card that directly matches targetSlot.expectedToken if none of its commutative partners took it,
  // or any candidate card that makes targetSlotId validate as 'correct'.
  const orderedCandidates = [...candidates].sort((a, b) => {
    const aDirect = areTokensEqual(a.token, targetSlot.expectedToken) ? 0 : 1;
    const bDirect = areTokensEqual(b.token, targetSlot.expectedToken) ? 0 : 1;
    return aDirect - bDirect;
  });

  const currentValidCount = validatePlacement(
    slots,
    placedCards,
    tokens,
    mode
  ).correctSlotIds.length;

  for (const cand of orderedCandidates) {
    const testPlaced = {
      ...placedCards,
      [targetSlotId]: cand,
    };
    const res = validatePlacement(slots, testPlaced, tokens, mode);
    if (
      res.slotResults[targetSlotId] === 'correct' &&
      res.correctSlotIds.length > currentValidCount
    ) {
      return cand;
    }
  }

  return orderedCandidates.find((c) =>
    areTokensEqual(c.token, targetSlot.expectedToken)
  );
}

// ============================================================================
// Flashcard Mode & UI Helpers
// ============================================================================

export const FLASHCARD_SWIPE_THRESHOLD_PX = 48;
export const FLASHCARD_SWIPE_VELOCITY_THRESHOLD = 520;
export const FLASHCARD_SWIPE_MIN_FLICK_PX = 18;

export type SwipeDirection = 'left' | 'right' | 'up' | 'down' | 'none';

export interface FlashcardExitVector {
  x: number;
  y: number;
  rotate: number;
}

/**
 * Resolves a pointer/touch drag delta (deltaX, deltaY) — and optional release velocity (px/s) —
 * in ANY direction into a swipe dismissal direction.
 * Swiping in any direction ('left', 'right', 'up', 'down') beyond `thresholdPx`
 * or flicking quickly beyond `FLASHCARD_SWIPE_VELOCITY_THRESHOLD` dismisses the current card
 * and advances to the next card. Going back is only performed via the back button or ArrowLeft.
 */
export function detectFlashcardSwipe(
  deltaX: number,
  deltaY: number,
  thresholdPx: number = FLASHCARD_SWIPE_THRESHOLD_PX,
  velocityX: number = 0,
  velocityY: number = 0
): SwipeDirection {
  const distance = Math.hypot(deltaX, deltaY);
  const speed = Math.hypot(velocityX, velocityY);
  const isFastFlick =
    speed >= FLASHCARD_SWIPE_VELOCITY_THRESHOLD &&
    distance >= FLASHCARD_SWIPE_MIN_FLICK_PX;

  if (distance < thresholdPx && !isFastFlick) {
    return 'none';
  }

  const refX = distance >= FLASHCARD_SWIPE_MIN_FLICK_PX ? deltaX : velocityX;
  const refY = distance >= FLASHCARD_SWIPE_MIN_FLICK_PX ? deltaY : velocityY;

  if (Math.abs(refX) >= Math.abs(refY)) {
    return refX < 0 ? 'left' : 'right';
  }
  return refY < 0 ? 'up' : 'down';
}

/**
 * Computes a momentum-preserving exit trajectory (x, y in px, rotate in deg)
 * for a dismissed flashcard based on swipe direction, drag vector, and velocity.
 */
export function computeFlashcardExitVector(
  direction: Exclude<SwipeDirection, 'none'>,
  dragX: number = 0,
  dragY: number = 0,
  velocityX: number = 0,
  velocityY: number = 0,
  grabYRatio: number = 0
): FlashcardExitVector {
  const clamp = (val: number, min: number, max: number) =>
    Math.max(min, Math.min(max, val));

  const dragMag = Math.hypot(dragX, dragY);
  const pivotFactor = 1 - 0.3 * clamp(grabYRatio, -1, 1);

  if (dragMag > 24) {
    const unitX = dragX / dragMag;
    const unitY = dragY / dragMag;
    const speedBoost = clamp(Math.hypot(velocityX, velocityY) * 0.14, 0, 180);
    const travel = 460 + speedBoost;
    const x = Math.round(unitX * travel);
    const y = Math.round(unitY * travel);
    const rotate = Number(clamp((x / 38) * pivotFactor, -18, 18).toFixed(2));
    return { x, y, rotate };
  }

  switch (direction) {
    case 'left':
      return { x: -460, y: -18, rotate: -11 };
    case 'right':
      return { x: 460, y: -18, rotate: 11 };
    case 'up':
      return { x: 0, y: -380, rotate: -4 };
    case 'down':
      return { x: 0, y: 380, rotate: 4 };
  }
}

export interface FlashcardStepResult {
  nextIndex: number;
  isFinished: boolean;
  isFlipped: boolean;
}

/**
 * Computes the next flashcard state when navigating ('next' | 'prev') in a deck of `totalCount` cards.
 * Always resets `isFlipped` to false when moving to another card.
 */
export function stepFlashcardDeck(
  currentIndex: number,
  totalCount: number,
  direction: 'next' | 'prev'
): FlashcardStepResult {
  if (totalCount <= 0) {
    return { nextIndex: 0, isFinished: true, isFlipped: false };
  }
  if (direction === 'next') {
    if (currentIndex + 1 < totalCount) {
      return {
        nextIndex: currentIndex + 1,
        isFinished: false,
        isFlipped: false,
      };
    }
    return {
      nextIndex: currentIndex,
      isFinished: true,
      isFlipped: false,
    };
  }

  // 'prev'
  const prevIndex = Math.max(0, currentIndex - 1);
  return {
    nextIndex: prevIndex,
    isFinished: false,
    isFlipped: false,
  };
}

/**
 * Formats a formula count with accurate Russian pluralization (e.g. "1 формула", "2 формулы", "5 формул").
 */
export function formatFormulaCountRu(count: number): string {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) {
    return `${count} формул`;
  }
  if (mod10 === 1) {
    return `${count} формула`;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return `${count} формулы`;
  }
  return `${count} формул`;
}

