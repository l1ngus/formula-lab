import { FormulaToken } from '../types/formula';
import { isPrefixFunctionToken, normalizeOperatorValue } from './formulaEngine';

export type FormulaDensity = 'normal' | 'compact' | 'dense';

const RELATIONAL_OPS = new Set([
  '=',
  '≈',
  '≠',
  '<',
  '>',
  '≤',
  '≥',
  '∝',
  '→',
  '⇔',
]);

const ADDITIVE_OPS = new Set(['+', '-', '±']);
const MULTIPLICATIVE_OPS = new Set(['·', '/']);

function isRelationalToken(tok: FormulaToken): boolean {
  if (tok.type !== 'operator') return false;
  return RELATIONAL_OPS.has(normalizeOperatorValue(tok.value || ''));
}

function isAdditiveToken(tok: FormulaToken): boolean {
  if (tok.type !== 'operator') return false;
  return ADDITIVE_OPS.has(normalizeOperatorValue(tok.value || ''));
}

function isMultiplicativeToken(tok: FormulaToken): boolean {
  if (tok.type !== 'operator') return false;
  return MULTIPLICATIVE_OPS.has(normalizeOperatorValue(tok.value || ''));
}

function getParenDelta(tok: FormulaToken): number {
  if (tok.type !== 'operator') return 0;
  const raw = (tok.value || '').trim();
  if (raw === '(' || raw === '[') return 1;
  if (raw === ')' || raw === ']') return -1;
  return 0;
}

/**
 * Counts horizontal visual complexity of a formula token list so both desktop and mobile
 * can pick appropriate slot sizing and natural line-wrapping boundaries.
 */
export function countHorizontalComplexity(tokens: FormulaToken[]): number {
  let count = 0;
  for (const t of tokens) {
    if (t.type === 'fraction') {
      const numLen = countHorizontalComplexity(t.numerator || []);
      const denLen = countHorizontalComplexity(t.denominator || []);
      count += Math.max(numLen, denLen, 1);
    } else if (t.type === 'sqrt') {
      count += 1 + countHorizontalComplexity(t.radicand || []);
    } else {
      count += 1;
    }
  }
  return count;
}

/**
 * Picks the visual density tier for interactive slots based on formula complexity.
 */
export function getFormulaDensity(
  tokens: FormulaToken[],
  previewMode = false,
  cleanFormula = false
): FormulaDensity {
  const complexity = countHorizontalComplexity(tokens);
  if (complexity >= 10) return 'dense';
  if (complexity >= 6 || (previewMode && !cleanFormula)) return 'compact';
  return 'normal';
}

function hasTopLevelAdditiveOp(tokens: FormulaToken[]): boolean {
  let parenDepth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const delta = getParenDelta(tok);
    if (delta > 0) {
      parenDepth += delta;
      continue;
    }
    if (delta < 0) {
      parenDepth = Math.max(0, parenDepth + delta);
      continue;
    }
    if (parenDepth === 0 && i > 0 && isAdditiveToken(tok)) {
      return true;
    }
  }
  return false;
}

/**
 * Splits a single long multiplicative/function addend (complexity >= 7) into
 * smaller atomic segments at natural mathematical factor boundaries:
 * - Before an explicit multiplication operator ('·', '*') when both sides have enough weight.
 * - Before a prefix function ('sin', 'cos', 'tg', 'ln', etc.) after an earlier structural
 *   node (fraction/sqrt) or prefix function, keeping each function bound to its own argument.
 * Never splits inside parentheses/brackets.
 */
function splitLongAddend(tokens: FormulaToken[]): FormulaToken[][] {
  if (countHorizontalComplexity(tokens) < 7) {
    return [tokens];
  }

  const segments: FormulaToken[][] = [];
  let current: FormulaToken[] = [];
  let parenDepth = 0;
  let currentHasStructOrFn = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const delta = getParenDelta(tok);

    if (delta > 0) {
      current.push(tok);
      parenDepth += delta;
      continue;
    }
    if (delta < 0) {
      current.push(tok);
      parenDepth = Math.max(0, parenDepth + delta);
      continue;
    }

    if (parenDepth === 0 && current.length > 0) {
      const currentComplexity = countHorizontalComplexity(current);
      const remainingComplexity = countHorizontalComplexity(tokens.slice(i));

      const shouldSplitBeforeExplicitMul =
        isMultiplicativeToken(tok) &&
        currentComplexity >= 3 &&
        remainingComplexity >= 2;

      const shouldSplitBeforeNextPrefixFn =
        isPrefixFunctionToken(tok) &&
        currentHasStructOrFn &&
        currentComplexity >= 3 &&
        remainingComplexity >= 2;

      if (shouldSplitBeforeExplicitMul || shouldSplitBeforeNextPrefixFn) {
        segments.push(current);
        current = [tok];
        currentHasStructOrFn = isPrefixFunctionToken(tok);
        continue;
      }
    }

    current.push(tok);
    if (
      parenDepth === 0 &&
      (tok.type === 'fraction' ||
        tok.type === 'sqrt' ||
        isPrefixFunctionToken(tok))
    ) {
      currentHasStructOrFn = true;
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }

  return segments;
}

/**
 * Splits a single side (or non-split equation) at top-level additive boundaries ('+', '-', '±')
 * without ever breaking inside parentheses, then subdivides any very long addend.
 */
function splitSideIntoSegments(sideTokens: FormulaToken[]): FormulaToken[][] {
  const addends: FormulaToken[][] = [];
  let current: FormulaToken[] = [];
  let parenDepth = 0;

  for (let i = 0; i < sideTokens.length; i++) {
    const tok = sideTokens[i];
    const delta = getParenDelta(tok);

    if (delta > 0) {
      current.push(tok);
      parenDepth += delta;
      continue;
    }
    if (delta < 0) {
      current.push(tok);
      parenDepth = Math.max(0, parenDepth + delta);
      continue;
    }

    if (parenDepth === 0 && isAdditiveToken(tok) && current.length > 0) {
      addends.push(current);
      current = [tok];
      continue;
    }

    current.push(tok);
  }

  if (current.length > 0) {
    addends.push(current);
  }

  const result: FormulaToken[][] = [];
  for (const addend of addends) {
    result.push(...splitLongAddend(addend));
  }
  return result;
}

/**
 * Groups top-level formula tokens into hierarchical layout groups:
 *   EquationSide[] -> AtomicMathSegment[] -> FormulaToken[]
 *
 * Why two levels (sides -> segments)?
 * 1. Short formulas (complexity <= 5) remain a single indivisible group on one line.
 * 2. When a complex equation wraps across lines, relational boundaries ('=', '≈', ...)
 *    act as the primary break point so an equation like
 *      sin α + sin β = 2 sin((α+β)/2) cos((α-β)/2)
 *    wraps cleanly as:
 *      Line 1: sin α + sin β =
 *      Line 2: 2 sin((α+β)/2) cos((α-β)/2)
 *    instead of stranding just `sin α` on line 1 or breaking mid-product on desktop.
 * 3. If a single side is STILL wider than a narrow mobile screen, it wraps cleanly
 *    at its internal additive ('+', '−') or factor/function boundaries (never inside
 *    parentheses, fractions, or square roots).
 * 4. Simple single-variable LHS equations with an additive RHS (like `v = v₀ + a · t`
 *    or `S = v₀ · t + (a·t²)/2`) keep `v = v₀` / `S = v₀ · t` together on line 1
 *    and break cleanly before `+`.
 */
export function groupFormulaForLayout(
  tokens: FormulaToken[]
): FormulaToken[][][] {
  if (tokens.length === 0) return [];

  const totalComplexity = countHorizontalComplexity(tokens);
  if (totalComplexity <= 5) {
    return [[tokens]];
  }

  // Find top-level relational operators ('=', '≈', etc.) outside parentheses
  const relIndices: number[] = [];
  let parenDepth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const delta = getParenDelta(tok);
    if (delta > 0) {
      parenDepth += delta;
    } else if (delta < 0) {
      parenDepth = Math.max(0, parenDepth + delta);
    } else if (parenDepth === 0 && isRelationalToken(tok)) {
      relIndices.push(i);
    }
  }

  // Decide whether to split into equation sides at relational operators
  if (relIndices.length > 0) {
    const firstRelIdx = relIndices[0];
    const lhsWithoutRel = tokens.slice(0, firstRelIdx);
    const rhsAfterFirstRel = tokens.slice(firstRelIdx + 1);
    const lhsComplexity = countHorizontalComplexity(lhsWithoutRel);
    const rhsComplexity = countHorizontalComplexity(rhsAfterFirstRel);
    const rhsHasAdditive = hasTopLevelAdditiveOp(rhsAfterFirstRel);

    const shouldSplitSides =
      relIndices.length > 1 ||
      lhsComplexity >= 3 ||
      !rhsHasAdditive ||
      rhsComplexity >= 8;

    if (shouldSplitSides) {
      const sides: FormulaToken[][] = [];
      let start = 0;
      for (const relIdx of relIndices) {
        // Keep the relational operator attached to the end of the preceding side
        sides.push(tokens.slice(start, relIdx + 1));
        start = relIdx + 1;
      }
      if (start < tokens.length) {
        sides.push(tokens.slice(start));
      }

      return sides
        .filter((s) => s.length > 0)
        .map((side) => splitSideIntoSegments(side));
    }
  }

  // Keep simple `v = v₀ + a · t` / `S = v₀ · t + frac` in one side so `S = v₀ · t` stays together
  return [splitSideIntoSegments(tokens)];
}

export interface DifficultyToggleFitParams {
  rowWidth: number;
  actionsWidth: number;
  fullToggleWidth: number;
  gapPx?: number;
}

/**
 * Determines whether the difficulty segmented toggle should collapse its text labels
 * (leaving only the mathematical symbols) so the task header row stays on a single line.
 */
export function shouldCompactDifficultyToggle({
  rowWidth,
  actionsWidth,
  fullToggleWidth,
  gapPx = 12,
}: DifficultyToggleFitParams): boolean {
  if (rowWidth <= 0 || fullToggleWidth <= 0) {
    return false;
  }
  const safeActionsWidth = Math.max(0, actionsWidth);
  const safeGap = Math.max(0, gapPx);
  return fullToggleWidth + safeActionsWidth + safeGap > rowWidth + 0.5;
}

