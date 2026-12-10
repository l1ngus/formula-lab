import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaToken } from '../types/formula';
import {
  countHorizontalComplexity,
  getFormulaDensity,
  groupFormulaForLayout,
  shouldCompactDifficultyToggle,
} from './formulaLayout';

const v = (id: string, value: string): FormulaToken => ({
  id,
  type: 'variable',
  value,
});
const num = (id: string, value: string): FormulaToken => ({
  id,
  type: 'number',
  value,
});
const op = (id: string, value: string): FormulaToken => ({
  id,
  type: 'operator',
  value,
});
const frac = (
  id: string,
  numerator: FormulaToken[],
  denominator: FormulaToken[]
): FormulaToken => ({
  id,
  type: 'fraction',
  numerator,
  denominator,
});

function summarizeLayout(sides: FormulaToken[][][]): string[][] {
  return sides.map((side) =>
    side.map((seg) =>
      seg
        .map((t) =>
          t.type === 'fraction'
            ? `[frac]`
            : t.type === 'sqrt'
              ? `[sqrt]`
              : t.value || ''
        )
        .join(' ')
    )
  );
}

test('sum-to-product trig identity splits cleanly at = and between sin/cos factors', () => {
  // sin α + sin β = 2 sin ((α+β)/2) cos ((α-β)/2)
  const trigTokens: FormulaToken[] = [
    v('t1', 'sin'),
    v('t2', 'α'),
    op('t3', '+'),
    v('t4', 'sin'),
    v('t5', 'β'),
    op('t6', '='),
    num('t7', '2'),
    v('t8', 'sin'),
    frac(
      't9',
      [v('t9n1', 'α'), op('t9n2', '+'), v('t9n3', 'β')],
      [num('t9d1', '2')]
    ),
    v('t10', 'cos'),
    frac(
      't11',
      [v('t11n1', 'α'), op('t11n2', '-'), v('t11n3', 'β')],
      [num('t11d1', '2')]
    ),
  ];

  assert.equal(countHorizontalComplexity(trigTokens), 15);
  assert.equal(getFormulaDensity(trigTokens), 'dense');

  const layout = groupFormulaForLayout(trigTokens);
  assert.deepEqual(summarizeLayout(layout), [
    ['sin α', '+ sin β ='],
    ['2 sin [frac]', 'cos [frac]'],
  ]);
});

test('parenthesized expressions like sin(α + β) = sin α cos β + cos α sin β never break inside parentheses', () => {
  const tokens: FormulaToken[] = [
    v('p1', 'sin'),
    op('p2', '('),
    v('p3', 'α'),
    op('p4', '+'),
    v('p5', 'β'),
    op('p6', ')'),
    op('p7', '='),
    v('p8', 'sin'),
    v('p9', 'α'),
    v('p10', 'cos'),
    v('p11', 'β'),
    op('p12', '+'),
    v('p13', 'cos'),
    v('p14', 'α'),
    v('p15', 'sin'),
    v('p16', 'β'),
  ];

  const layout = groupFormulaForLayout(tokens);
  assert.deepEqual(summarizeLayout(layout), [
    ['sin ( α + β ) ='],
    ['sin α cos β', '+ cos α sin β'],
  ]);
});

test('kinematics formulas preserve clean wrapping behavior', () => {
  // v = v_0 + a · t -> single side with 2 additive segments
  const kin1: FormulaToken[] = [
    v('kin1-1', 'v'),
    op('kin1-2', '='),
    { id: 'kin1-3', type: 'subscript', value: 'v', sub: '0' },
    op('kin1-4', '+'),
    v('kin1-5', 'a'),
    op('kin1-6', '·'),
    v('kin1-7', 't'),
  ];
  assert.deepEqual(summarizeLayout(groupFormulaForLayout(kin1)), [
    ['v = v', '+ a · t'],
  ]);

  // S = v_0 · t + (a · t^2) / 2 -> single side keeping S = v_0 · t together
  const kin2: FormulaToken[] = [
    v('kin2-1', 'S'),
    op('kin2-2', '='),
    { id: 'kin2-3', type: 'subscript', value: 'v', sub: '0' },
    op('kin2-4', '·'),
    v('kin2-5', 't'),
    op('kin2-6', '+'),
    frac(
      'kin2-7',
      [v('kin2-8', 'a'), op('kin2-9', '·'), { id: 'kin2-10', type: 'power', value: 't', exp: '2' }],
      [num('kin2-11', '2')]
    ),
  ];
  assert.deepEqual(summarizeLayout(groupFormulaForLayout(kin2)), [
    ['S = v · t', '+ [frac]'],
  ]);

  // S = (v^2 - v_0^2) / (2 · a) -> stays on one unbreakable line
  const kin3: FormulaToken[] = [
    v('kin3-1', 'S'),
    op('kin3-2', '='),
    frac(
      'kin3-3',
      [
        { id: 'kin3-4', type: 'power', value: 'v', exp: '2' },
        op('kin3-5', '-'),
        { id: 'kin3-6', type: 'power', value: 'v', exp: '2', sub: '0' },
      ],
      [num('kin3-7', '2'), op('kin3-8', '·'), v('kin3-9', 'a')]
    ),
  ];
  assert.equal(countHorizontalComplexity(kin3), 5);
  assert.deepEqual(summarizeLayout(groupFormulaForLayout(kin3)), [
    ['S = [frac]'],
  ]);
});

test('long product with square root (Thomson formula) splits cleanly at = and before · √(...)', () => {
  const thomson: FormulaToken[] = [
    v('e1', 'T'),
    op('e2', '='),
    num('e3', '2'),
    op('e4', '·'),
    v('e5', 'π'),
    op('e6', '·'),
    {
      id: 'e7',
      type: 'sqrt',
      radicand: [v('e8', 'L'), op('e9', '·'), v('e10', 'C')],
    },
  ];

  assert.equal(countHorizontalComplexity(thomson), 10);
  assert.equal(getFormulaDensity(thomson), 'dense');
  assert.deepEqual(summarizeLayout(groupFormulaForLayout(thomson)), [
    ['T ='],
    ['2 · π', '· [sqrt]'],
  ]);
});

test('shouldCompactDifficultyToggle keeps labels when row has enough space and hides them when tight', () => {
  // Desktop / wide mobile with plenty of room
  assert.equal(
    shouldCompactDifficultyToggle({
      rowWidth: 640,
      actionsWidth: 132,
      fullToggleWidth: 194,
    }),
    false
  );

  // Exact fit within gap budget
  assert.equal(
    shouldCompactDifficultyToggle({
      rowWidth: 338,
      actionsWidth: 132,
      fullToggleWidth: 194,
      gapPx: 12,
    }),
    false
  );

  // Tight mobile width or wider unit badge forces text collapse
  assert.equal(
    shouldCompactDifficultyToggle({
      rowWidth: 334,
      actionsWidth: 146,
      fullToggleWidth: 194,
      gapPx: 12,
    }),
    true
  );

  // Unmeasured zero dimensions stay expanded
  assert.equal(
    shouldCompactDifficultyToggle({
      rowWidth: 0,
      actionsWidth: 120,
      fullToggleWidth: 194,
    }),
    false
  );
});

