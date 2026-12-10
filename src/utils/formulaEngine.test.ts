import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MODULES } from '../data/defaultModules';
import {
  areTokensEqual,
  extractSlots,
  generateCardPool,
  getFirstEmptySlotId,
  splitCardPool,
  validatePlacement,
} from './formulaEngine';
import {
  parseModulesImport,
  serializeModulesExport,
} from './moduleIO';
import { FormulaModule, FormulaToken, PoolCard } from '../types/formula';

const SAMPLE_KINEMATICS_MODULE: FormulaModule = {
  id: 'mod-kinematics',
  title: 'Кинематика',
  category: 'Механика',
  description: 'Базовые формулы кинематики.',
  tags: ['Механика', 'Кинематика', '10 класс'],
  formulas: [
    {
      id: 'kin-1',
      name: 'Скорость при равноускоренном движении',
      unit: 'м/с',
      tokens: [
        { id: 'kin1-1', type: 'variable', value: 'v' },
        { id: 'kin1-2', type: 'operator', value: '=' },
        { id: 'kin1-3', type: 'subscript', value: 'v', sub: '0' },
        { id: 'kin1-4', type: 'operator', value: '+' },
        { id: 'kin1-5', type: 'variable', value: 'a' },
        { id: 'kin1-6', type: 'operator', value: '·' },
        { id: 'kin1-7', type: 'variable', value: 't' },
      ],
    },
    {
      id: 'kin-2',
      name: 'Перемещение со временем',
      unit: 'м',
      tokens: [
        { id: 'kin2-1', type: 'variable', value: 'S' },
        { id: 'kin2-2', type: 'operator', value: '=' },
        { id: 'kin2-3', type: 'subscript', value: 'v', sub: '0' },
        { id: 'kin2-4', type: 'operator', value: '·' },
        { id: 'kin2-5', type: 'variable', value: 't' },
        { id: 'kin2-6', type: 'operator', value: '+' },
        {
          id: 'kin2-7',
          type: 'fraction',
          numerator: [
            { id: 'kin2-8', type: 'variable', value: 'a' },
            { id: 'kin2-9', type: 'operator', value: '·' },
            { id: 'kin2-10', type: 'power', value: 't', exp: '2' },
          ],
          denominator: [{ id: 'kin2-11', type: 'number', value: '2' }],
        },
      ],
    },
    {
      id: 'kin-3',
      name: 'Перемещение без времени',
      unit: 'м',
      tokens: [
        { id: 'kin3-1', type: 'variable', value: 'S' },
        { id: 'kin3-2', type: 'operator', value: '=' },
        {
          id: 'kin3-3',
          type: 'fraction',
          numerator: [
            { id: 'kin3-4', type: 'power', value: 'v', exp: '2' },
            { id: 'kin3-5', type: 'operator', value: '-' },
            { id: 'kin3-6', type: 'power', value: 'v', exp: '2', sub: '0' },
          ],
          denominator: [
            { id: 'kin3-7', type: 'number', value: '2' },
            { id: 'kin3-8', type: 'operator', value: '·' },
            { id: 'kin3-9', type: 'variable', value: 'a' },
          ],
        },
      ],
    },
    {
      id: 'kin-4',
      name: 'Центростремительное ускорение',
      unit: 'м/с²',
      tokens: [
        { id: 'kin4-1', type: 'variable', value: 'a' },
        { id: 'kin4-2', type: 'operator', value: '=' },
        {
          id: 'kin4-3',
          type: 'fraction',
          numerator: [{ id: 'kin4-4', type: 'power', value: 'v', exp: '2' }],
          denominator: [{ id: 'kin4-5', type: 'variable', value: 'R' }],
        },
      ],
    },
    {
      id: 'kin-5',
      name: 'Угловая скорость',
      unit: 'рад/с',
      tokens: [
        { id: 'kin5-1', type: 'variable', value: 'ω' },
        { id: 'kin5-2', type: 'operator', value: '=' },
        {
          id: 'kin5-3',
          type: 'fraction',
          numerator: [
            { id: 'kin5-4', type: 'number', value: '2' },
            { id: 'kin5-5', type: 'operator', value: '·' },
            { id: 'kin5-6', type: 'variable', value: 'π' },
          ],
          denominator: [{ id: 'kin5-7', type: 'variable', value: 'T' }],
        },
      ],
    },
  ],
};

test('DEFAULT_MODULES is empty by default (no preloaded example module)', () => {
  assert.deepEqual(DEFAULT_MODULES, []);
});

test('extractSlots in Basic vs Hard mode on v = v_0 + a · t', () => {
  const formula = SAMPLE_KINEMATICS_MODULE.formulas[0]; // v = v_0 + a · t
  const basicSlots = extractSlots(formula.tokens, 'basic');
  assert.equal(basicSlots.length, 4);
  assert.deepEqual(
    basicSlots.map((s) => s.expectedToken.value),
    ['v', 'v', 'a', 't']
  );
  assert.equal(basicSlots[1].expectedToken.sub, '0');

  const hardSlots = extractSlots(formula.tokens, 'hard');
  assert.equal(hardSlots.length, 7);
  assert.deepEqual(
    hardSlots.map((s) => s.expectedToken.value),
    ['v', '=', 'v', '+', 'a', '·', 't']
  );
});

test('extractSlots handles two-story fractions and square roots in Basic and Hard modes', () => {
  const thomsonTokens: FormulaToken[] = [
    { id: 'em1-1', type: 'variable', value: 'T' },
    { id: 'em1-2', type: 'operator', value: '=' },
    { id: 'em1-3', type: 'number', value: '2' },
    { id: 'em1-4', type: 'operator', value: '·' },
    { id: 'em1-5', type: 'variable', value: 'π' },
    { id: 'em1-6', type: 'operator', value: '·' },
    {
      id: 'em1-7',
      type: 'sqrt',
      radicand: [
        { id: 'em1-8', type: 'variable', value: 'L' },
        { id: 'em1-9', type: 'operator', value: '·' },
        { id: 'em1-10', type: 'variable', value: 'C' },
      ],
    },
  ];
  const basicSlots = extractSlots(thomsonTokens, 'basic');
  assert.equal(basicSlots.length, 5);
  assert.deepEqual(
    basicSlots.map((s) => s.expectedToken.value),
    ['T', '2', 'π', 'L', 'C']
  );

  const hardSlots = extractSlots(thomsonTokens, 'hard');
  assert.equal(hardSlots.length, 10);
  assert.ok(hardSlots.some((s) => s.expectedToken.value === '√'));
});

test('splitCardPool cleanly separates symbol cards and operator cards', () => {
  const formula = SAMPLE_KINEMATICS_MODULE.formulas[0]; // v = v_0 + a · t
  const poolHard = generateCardPool(formula.tokens, 'hard', 42);
  const { symbolCards, operatorCards } = splitCardPool(poolHard);

  assert.ok(symbolCards.length > 0, 'Should have symbol cards');
  assert.ok(operatorCards.length > 0, 'Should have operator cards in hard mode');
  assert.ok(
    symbolCards.every((c) => c.token.type !== 'operator'),
    'No operator tokens in symbolCards'
  );
  assert.ok(
    operatorCards.every((c) => c.token.type === 'operator'),
    'Only operator tokens in operatorCards'
  );
});

test('custom symbols and arbitrary mathematical operations (e.g. ±, ≈, ℏ, F_тр) work in slots', () => {
  const customTokens: FormulaToken[] = [
    { id: 'c1', type: 'subscript', value: 'F', sub: 'тр' },
    { id: 'c2', type: 'operator', value: '≈' },
    { id: 'c3', type: 'variable', value: 'μ' },
    { id: 'c4', type: 'operator', value: '±' },
    { id: 'c5', type: 'variable', value: 'ℏ' },
  ];

  const basicSlots = extractSlots(customTokens, 'basic');
  assert.equal(basicSlots.length, 3);

  const hardSlots = extractSlots(customTokens, 'hard');
  assert.equal(hardSlots.length, 5);
  assert.deepEqual(
    hardSlots.map((s) => s.expectedToken.value),
    ['F', '≈', 'μ', '±', 'ℏ']
  );
});

test('validatePlacement supports identical interchangeable tokens and detects wrong placements', () => {
  const etaTokens: FormulaToken[] = [
    { id: 'th4-1', type: 'variable', value: 'η' },
    { id: 'th4-2', type: 'operator', value: '=' },
    {
      id: 'th4-3',
      type: 'fraction',
      numerator: [
        { id: 'th4-4', type: 'subscript', value: 'Q', sub: '1' },
        { id: 'th4-5', type: 'operator', value: '-' },
        { id: 'th4-6', type: 'subscript', value: 'Q', sub: '2' },
      ],
      denominator: [{ id: 'th4-7', type: 'subscript', value: 'Q', sub: '1' }],
    },
  ];
  const slots = extractSlots(etaTokens, 'basic');
  assert.equal(slots.length, 4);

  const placed: Record<string, PoolCard> = {
    [slots[0].slotId]: {
      cardId: 'c0',
      token: slots[0].expectedToken,
      isDistractor: false,
    },
    [slots[1].slotId]: {
      cardId: 'c3',
      token: slots[3].expectedToken,
      isDistractor: false,
    },
    [slots[2].slotId]: {
      cardId: 'c2',
      token: slots[2].expectedToken,
      isDistractor: false,
    },
    [slots[3].slotId]: {
      cardId: 'c1',
      token: slots[1].expectedToken,
      isDistractor: false,
    },
  };

  const result = validatePlacement(slots, placed);
  assert.equal(result.isAllCorrect, true);
  assert.equal(result.wrongSlotIds.length, 0);

  placed[slots[0].slotId] = {
    cardId: 'c-wrong',
    token: slots[2].expectedToken,
    isDistractor: false,
  };
  const wrongResult = validatePlacement(slots, placed);
  assert.equal(wrongResult.isAllCorrect, false);
  assert.deepEqual(wrongResult.wrongSlotIds, [slots[0].slotId]);
});

test('getFirstEmptySlotId supports category-specific slot targeting for symbol vs operator pools', () => {
  const formula = SAMPLE_KINEMATICS_MODULE.formulas[0]; // v = v_0 + a · t
  const slots = extractSlots(formula.tokens, 'hard');
  const placed: Record<string, PoolCard> = {};

  // First symbol slot is 'v' (index 0), first operator slot is '=' (index 1)
  assert.equal(getFirstEmptySlotId(slots, placed, 'symbol'), slots[0].slotId);
  assert.equal(getFirstEmptySlotId(slots, placed, 'operator'), slots[1].slotId);
});

test('serializeModulesExport, parseModulesImport, and summary helpers work accurately', async () => {
  const { formatModuleCountRu, formatModulesSummaryRu } = await import('./moduleIO');

  const exportedJson = serializeModulesExport([SAMPLE_KINEMATICS_MODULE]);
  const parsed = parseModulesImport(exportedJson);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.modules.length, 1);
    assert.equal(parsed.modules[0].title, 'Кинематика');
    assert.equal(parsed.modules[0].formulas.length, 5);
    assert.equal(formatModulesSummaryRu(parsed.modules), '1 модуль · 5 формул');
  }

  assert.equal(formatModuleCountRu(1), '1 модуль');
  assert.equal(formatModuleCountRu(2), '2 модуля');
  assert.equal(formatModuleCountRu(5), '5 модулей');
  assert.equal(formatModuleCountRu(11), '11 модулей');
  assert.equal(formatModuleCountRu(21), '21 модуль');

  const emptyRes = parseModulesImport('   ');
  assert.equal(emptyRes.ok, false);

  const invalid = parseModulesImport('{ broken json ');
  assert.equal(invalid.ok, false);
});

test('areTokensEqual differentiates subscripts and exponents accurately', () => {
  assert.equal(
    areTokensEqual(
      { id: '1', type: 'subscript', value: 'v', sub: '0' },
      { id: '2', type: 'subscript', value: 'v', sub: '0' }
    ),
    true
  );
  assert.equal(
    areTokensEqual(
      { id: '1', type: 'subscript', value: 'v', sub: '0' },
      { id: '2', type: 'subscript', value: 'v', sub: '1' }
    ),
    false
  );
});

test('validatePlacement accepts rearranged factors with explicit multiplication and inside fractions', () => {
  // S = v_0 · t + (a · t^2) / 2
  const formula = SAMPLE_KINEMATICS_MODULE.formulas[1];
  const slots = extractSlots(formula.tokens, 'basic');
  // Expected basic slot order: S (0), v_0 (1), t (2), a (3), t^2 (4), 2 (5)
  assert.equal(slots.length, 6);

  // Swap v_0 and t -> t · v_0, and swap a and t^2 -> t^2 · a
  const placed: Record<string, PoolCard> = {
    [slots[0].slotId]: { cardId: 'c0', token: slots[0].expectedToken, isDistractor: false }, // S
    [slots[1].slotId]: { cardId: 'c2', token: slots[2].expectedToken, isDistractor: false }, // t
    [slots[2].slotId]: { cardId: 'c1', token: slots[1].expectedToken, isDistractor: false }, // v_0
    [slots[3].slotId]: { cardId: 'c4', token: slots[4].expectedToken, isDistractor: false }, // t^2
    [slots[4].slotId]: { cardId: 'c3', token: slots[3].expectedToken, isDistractor: false }, // a
    [slots[5].slotId]: { cardId: 'c5', token: slots[5].expectedToken, isDistractor: false }, // 2
  };

  const res = validatePlacement(slots, placed, formula.tokens, 'basic');
  assert.equal(res.isAllCorrect, true);
  assert.equal(res.wrongSlotIds.length, 0);
});

test('validatePlacement treats adjacent symbols without an operator as implicit multiplication', () => {
  // p V = ν R T (no '·' operators between factors!)
  const implicitMulTokens: FormulaToken[] = [
    { id: 'im-1', type: 'variable', value: 'p' },
    { id: 'im-2', type: 'variable', value: 'V' },
    { id: 'im-3', type: 'operator', value: '=' },
    { id: 'im-4', type: 'variable', value: 'ν' },
    { id: 'im-5', type: 'variable', value: 'R' },
    { id: 'im-6', type: 'variable', value: 'T' },
  ];

  const slots = extractSlots(implicitMulTokens, 'basic');
  assert.equal(slots.length, 5); // p, V, ν, R, T

  // Rearrange into V p = T ν R
  const placed: Record<string, PoolCard> = {
    'im-1': { cardId: 'c1', token: { id: 't1', type: 'variable', value: 'V' }, isDistractor: false },
    'im-2': { cardId: 'c2', token: { id: 't2', type: 'variable', value: 'p' }, isDistractor: false },
    'im-4': { cardId: 'c3', token: { id: 't3', type: 'variable', value: 'T' }, isDistractor: false },
    'im-5': { cardId: 'c4', token: { id: 't4', type: 'variable', value: 'ν' }, isDistractor: false },
    'im-6': { cardId: 'c5', token: { id: 't5', type: 'variable', value: 'R' }, isDistractor: false },
  };

  const res = validatePlacement(slots, placed, implicitMulTokens, 'basic');
  assert.equal(res.isAllCorrect, true);
  assert.equal(res.wrongSlotIds.length, 0);

  // Also test mixed explicit '·' and implicit adjacency: 2 · π R -> R · 2 π
  const mixedMulTokens: FormulaToken[] = [
    { id: 'm-1', type: 'variable', value: 'l' },
    { id: 'm-2', type: 'operator', value: '=' },
    { id: 'm-3', type: 'number', value: '2' },
    { id: 'm-4', type: 'operator', value: '·' },
    { id: 'm-5', type: 'variable', value: 'π' },
    { id: 'm-6', type: 'variable', value: 'R' },
  ];
  const mixedSlots = extractSlots(mixedMulTokens, 'basic');
  const mixedPlaced: Record<string, PoolCard> = {
    'm-1': { cardId: 'mc1', token: { id: 'mt1', type: 'variable', value: 'l' }, isDistractor: false },
    'm-3': { cardId: 'mc2', token: { id: 'mt2', type: 'variable', value: 'R' }, isDistractor: false },
    'm-5': { cardId: 'mc3', token: { id: 'mt3', type: 'number', value: '2' }, isDistractor: false },
    'm-6': { cardId: 'mc4', token: { id: 'mt4', type: 'variable', value: 'π' }, isDistractor: false },
  };
  const mixedRes = validatePlacement(mixedSlots, mixedPlaced, mixedMulTokens, 'basic');
  assert.equal(mixedRes.isAllCorrect, true);
});

test('validatePlacement accepts rearranged addends in Basic and Hard modes and rejects reversed subtraction', () => {
  // 1. Q = ΔU + A -> Q = A + ΔU in Basic mode
  const firstLawTokens: FormulaToken[] = [
    { id: 'fl-1', type: 'variable', value: 'Q' },
    { id: 'fl-2', type: 'operator', value: '=' },
    { id: 'fl-3', type: 'variable', value: 'ΔU' },
    { id: 'fl-4', type: 'operator', value: '+' },
    { id: 'fl-5', type: 'variable', value: 'A' },
  ];
  const basicSlots = extractSlots(firstLawTokens, 'basic');
  const swappedBasic: Record<string, PoolCard> = {
    'fl-1': { cardId: 'c1', token: { id: 't1', type: 'variable', value: 'Q' }, isDistractor: false },
    'fl-3': { cardId: 'c2', token: { id: 't2', type: 'variable', value: 'A' }, isDistractor: false },
    'fl-5': { cardId: 'c3', token: { id: 't3', type: 'variable', value: 'ΔU' }, isDistractor: false },
  };
  assert.equal(
    validatePlacement(basicSlots, swappedBasic, firstLawTokens, 'basic').isAllCorrect,
    true
  );

  // 2. v = v_0 + a · t -> v = t · a + v_0 in Hard mode
  const kinFormula = SAMPLE_KINEMATICS_MODULE.formulas[0];
  const hardSlots = extractSlots(kinFormula.tokens, 'hard');
  // Slots: kin1-1..kin1-7
  const hardPlaced: Record<string, PoolCard> = {
    'kin1-1': { cardId: 'hc1', token: { id: 'ht1', type: 'variable', value: 'v' }, isDistractor: false },
    'kin1-2': { cardId: 'hc2', token: { id: 'ht2', type: 'operator', value: '=' }, isDistractor: false },
    'kin1-3': { cardId: 'hc3', token: { id: 'ht3', type: 'variable', value: 't' }, isDistractor: false },
    'kin1-4': { cardId: 'hc4', token: { id: 'ht4', type: 'operator', value: '·' }, isDistractor: false },
    'kin1-5': { cardId: 'hc5', token: { id: 'ht5', type: 'variable', value: 'a' }, isDistractor: false },
    'kin1-6': { cardId: 'hc6', token: { id: 'ht6', type: 'operator', value: '+' }, isDistractor: false },
    'kin1-7': { cardId: 'hc7', token: { id: 'ht7', type: 'subscript', value: 'v', sub: '0' }, isDistractor: false },
  };
  const hardRes = validatePlacement(hardSlots, hardPlaced, kinFormula.tokens, 'hard');
  assert.equal(hardRes.isAllCorrect, true);
  assert.equal(hardRes.wrongSlotIds.length, 0);

  // 3. Reversed subtraction: v^2 - v_0^2 != v_0^2 - v^2
  const subFormula = SAMPLE_KINEMATICS_MODULE.formulas[2]; // S = (v^2 - v_0^2) / (2 · a)
  const subSlots = extractSlots(subFormula.tokens, 'basic');
  // Slots: S (0), v^2 (1), v_0^2 (2), 2 (3), a (4)
  const reversedSubPlaced: Record<string, PoolCard> = {
    [subSlots[0].slotId]: { cardId: 'sc0', token: subSlots[0].expectedToken, isDistractor: false },
    [subSlots[1].slotId]: { cardId: 'sc2', token: subSlots[2].expectedToken, isDistractor: false }, // v_0^2 instead of v^2
    [subSlots[2].slotId]: { cardId: 'sc1', token: subSlots[1].expectedToken, isDistractor: false }, // v^2 instead of v_0^2
    [subSlots[3].slotId]: { cardId: 'sc3', token: subSlots[4].expectedToken, isDistractor: false }, // a (commuted in 2·a, valid!)
    [subSlots[4].slotId]: { cardId: 'sc4', token: subSlots[3].expectedToken, isDistractor: false }, // 2 (commuted in 2·a, valid!)
  };
  const subRes = validatePlacement(subSlots, reversedSubPlaced, subFormula.tokens, 'basic');
  assert.equal(subRes.isAllCorrect, false);
  // Numerator swapped subtraction slots are wrong, while denominator commuted multiplication slots are correct!
  assert.deepEqual(subRes.wrongSlotIds, [subSlots[1].slotId, subSlots[2].slotId]);
});

test('validatePlacement rejects placing a factor from a 2-factor addend into a 1-symbol addend slot (v = v_0 + a · t)', () => {
  const kinFormula = SAMPLE_KINEMATICS_MODULE.formulas[0]; // v = v_0 + a · t
  const basicSlots = extractSlots(kinFormula.tokens, 'basic');
  // Slots: kin1-1 (v), kin1-3 (v_0), kin1-5 (a), kin1-7 (t)

  // Try v = a + v_0 · t (putting 'a' in the 1-symbol addend and 'v_0' in the 2-factor addend)
  const wrongPlaced1: Record<string, PoolCard> = {
    'kin1-1': { cardId: 'c1', token: { id: 't1', type: 'variable', value: 'v' }, isDistractor: false },
    'kin1-3': { cardId: 'c2', token: { id: 't2', type: 'variable', value: 'a' }, isDistractor: false },
    'kin1-5': { cardId: 'c3', token: { id: 't3', type: 'subscript', value: 'v', sub: '0' }, isDistractor: false },
    'kin1-7': { cardId: 'c4', token: { id: 't4', type: 'variable', value: 't' }, isDistractor: false },
  };
  const res1 = validatePlacement(basicSlots, wrongPlaced1, kinFormula.tokens, 'basic');
  assert.equal(res1.isAllCorrect, false);
  assert.equal(res1.slotResults['kin1-3'], 'wrong', 'a in v_0 slot must be wrong');
  assert.equal(res1.slotResults['kin1-5'], 'wrong', 'v_0 in a·t slot must be wrong');
  assert.equal(res1.slotResults['kin1-7'], 'correct', 't in a·t slot is correct');

  // Try v = t + a · v_0 (putting 't' in the 1-symbol addend and 'v_0' in the 2-factor addend)
  const wrongPlaced2: Record<string, PoolCard> = {
    'kin1-1': { cardId: 'c1', token: { id: 't1', type: 'variable', value: 'v' }, isDistractor: false },
    'kin1-3': { cardId: 'c2', token: { id: 't2', type: 'variable', value: 't' }, isDistractor: false },
    'kin1-5': { cardId: 'c3', token: { id: 't3', type: 'variable', value: 'a' }, isDistractor: false },
    'kin1-7': { cardId: 'c4', token: { id: 't4', type: 'subscript', value: 'v', sub: '0' }, isDistractor: false },
  };
  const res2 = validatePlacement(basicSlots, wrongPlaced2, kinFormula.tokens, 'basic');
  assert.equal(res2.isAllCorrect, false);
  assert.equal(res2.slotResults['kin1-3'], 'wrong', 't in v_0 slot must be wrong');
  assert.equal(res2.slotResults['kin1-5'], 'correct', 'a in a·t slot is correct');
  assert.equal(res2.slotResults['kin1-7'], 'wrong', 'v_0 in a·t slot must be wrong');
});

test('validatePlacement correctly binds prefix functions and arguments in sin 2a = 2 sin a cos a', () => {
  // sin 2 a = 2 sin a cos a
  const trigTokens: FormulaToken[] = [
    { id: 'tr-1', type: 'variable', value: 'sin' },
    { id: 'tr-2', type: 'number', value: '2' },
    { id: 'tr-3', type: 'variable', value: 'a' },
    { id: 'tr-4', type: 'operator', value: '=' },
    { id: 'tr-5', type: 'number', value: '2' },
    { id: 'tr-6', type: 'variable', value: 'sin' },
    { id: 'tr-7', type: 'variable', value: 'a' },
    { id: 'tr-8', type: 'variable', value: 'cos' },
    { id: 'tr-9', type: 'variable', value: 'a' },
  ];

  const slots = extractSlots(trigTokens, 'basic');
  assert.equal(slots.length, 8);

  const card = (id: string, type: FormulaToken['type'], value: string): PoolCard => ({
    cardId: `c-${id}`,
    token: { id, type, value },
    isDistractor: false,
  });

  // 1. Exact canonical order: sin 2 a = 2 sin a cos a -> VALID
  const exactPlaced: Record<string, PoolCard> = {
    'tr-1': card('1', 'variable', 'sin'),
    'tr-2': card('2', 'number', '2'),
    'tr-3': card('3', 'variable', 'a'),
    'tr-5': card('5', 'number', '2'),
    'tr-6': card('6', 'variable', 'sin'),
    'tr-7': card('7', 'variable', 'a'),
    'tr-8': card('8', 'variable', 'cos'),
    'tr-9': card('9', 'variable', 'a'),
  };
  const exactRes = validatePlacement(slots, exactPlaced, trigTokens, 'basic');
  assert.equal(exactRes.isAllCorrect, true);

  // 2. Commuting whole function blocks on RHS: sin 2 a = 2 cos a sin a -> VALID
  const commutedFnPlaced: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-6': card('8', 'variable', 'cos'),
    'tr-7': card('9', 'variable', 'a'),
    'tr-8': card('6', 'variable', 'sin'),
    'tr-9': card('7', 'variable', 'a'),
  };
  const commutedFnRes = validatePlacement(slots, commutedFnPlaced, trigTokens, 'basic');
  assert.equal(commutedFnRes.isAllCorrect, true);
  assert.equal(commutedFnRes.wrongSlotIds.length, 0);

  // 3. Putting '2' before 'sin' on LHS: 2 sin a = 2 sin a cos a -> INVALID
  const brokenPrefixLHS: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-1': card('2', 'number', '2'),
    'tr-2': card('1', 'variable', 'sin'),
    'tr-3': card('3', 'variable', 'a'),
  };
  const brokenPrefixRes = validatePlacement(slots, brokenPrefixLHS, trigTokens, 'basic');
  assert.equal(brokenPrefixRes.isAllCorrect, false);

  // 4. Putting 'a' before '2' without '·' inside sin argument: sin a 2 = 2 sin a cos a -> INVALID
  const invertedImplicitArgLHS: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-1': card('1', 'variable', 'sin'),
    'tr-2': card('3', 'variable', 'a'),
    'tr-3': card('2', 'number', '2'),
  };
  const invertedArgRes = validatePlacement(slots, invertedImplicitArgLHS, trigTokens, 'basic');
  assert.equal(invertedArgRes.isAllCorrect, false);
  assert.equal(invertedArgRes.slotResults['tr-1'], 'correct', 'sin in slot 1 is still correct');
  assert.equal(invertedArgRes.slotResults['tr-2'], 'wrong', 'a before 2 without dot must be wrong');
  assert.equal(invertedArgRes.slotResults['tr-3'], 'wrong', '2 after a without dot must be wrong');

  // 5. Scrambling RHS into 2 a a sin cos -> INVALID
  const scrambledRHS1: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-5': card('5', 'number', '2'),
    'tr-6': card('7', 'variable', 'a'),
    'tr-7': card('9', 'variable', 'a'),
    'tr-8': card('6', 'variable', 'sin'),
    'tr-9': card('8', 'variable', 'cos'),
  };
  assert.equal(
    validatePlacement(slots, scrambledRHS1, trigTokens, 'basic').isAllCorrect,
    false
  );

  // 6. Scrambling RHS into 2 sin cos a a -> INVALID
  const scrambledRHS2: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-5': card('5', 'number', '2'),
    'tr-6': card('6', 'variable', 'sin'),
    'tr-7': card('8', 'variable', 'cos'),
    'tr-8': card('7', 'variable', 'a'),
    'tr-9': card('9', 'variable', 'a'),
  };
  assert.equal(
    validatePlacement(slots, scrambledRHS2, trigTokens, 'basic').isAllCorrect,
    false
  );

  // 7. Putting '2' between sin a and cos a without '·' (sin a 2 cos a) -> INVALID
  const ambiguousMidNumberRHS: Record<string, PoolCard> = {
    ...exactPlaced,
    'tr-5': card('6', 'variable', 'sin'),
    'tr-6': card('7', 'variable', 'a'),
    'tr-7': card('5', 'number', '2'),
    'tr-8': card('8', 'variable', 'cos'),
    'tr-9': card('9', 'variable', 'a'),
  };
  assert.equal(
    validatePlacement(slots, ambiguousMidNumberRHS, trigTokens, 'basic').isAllCorrect,
    false
  );
});

test('validatePlacement supports explicit multiplication dots with prefix functions in Hard mode (sin 2a = 2 · sin a · cos a)', () => {
  const trigExplicitTokens: FormulaToken[] = [
    { id: 'te-1', type: 'variable', value: 'sin' },
    { id: 'te-2', type: 'number', value: '2' },
    { id: 'te-3', type: 'variable', value: 'a' },
    { id: 'te-4', type: 'operator', value: '=' },
    { id: 'te-5', type: 'number', value: '2' },
    { id: 'te-6', type: 'operator', value: '·' },
    { id: 'te-7', type: 'variable', value: 'sin' },
    { id: 'te-8', type: 'variable', value: 'a' },
    { id: 'te-9', type: 'operator', value: '·' },
    { id: 'te-10', type: 'variable', value: 'cos' },
    { id: 'te-11', type: 'variable', value: 'a' },
  ];

  const hardSlots = extractSlots(trigExplicitTokens, 'hard');
  const card = (id: string, type: FormulaToken['type'], value: string): PoolCard => ({
    cardId: `c-${id}`,
    token: { id, type, value },
    isDistractor: false,
  });

  // In Hard mode, moving 'sin a · 2 · cos a' with explicit '·' separating 'sin a' and '2' is valid!
  const hardCommuted: Record<string, PoolCard> = {
    'te-1': card('1', 'variable', 'sin'),
    'te-2': card('2', 'number', '2'),
    'te-3': card('3', 'variable', 'a'),
    'te-4': card('4', 'operator', '='),
    'te-5': card('7', 'variable', 'sin'),
    'te-6': card('8', 'variable', 'a'),
    'te-7': card('6', 'operator', '·'),
    'te-8': card('5', 'number', '2'),
    'te-9': card('9', 'operator', '·'),
    'te-10': card('10', 'variable', 'cos'),
    'te-11': card('11', 'variable', 'a'),
  };
  const hardRes = validatePlacement(hardSlots, hardCommuted, trigExplicitTokens, 'hard');
  assert.equal(hardRes.isAllCorrect, true);
  assert.equal(hardRes.wrongSlotIds.length, 0);

  // But putting '2 · a sin · cos a' in Hard mode is INVALID
  const hardInvalid: Record<string, PoolCard> = {
    ...hardCommuted,
    'te-5': card('5', 'number', '2'),
    'te-6': card('6', 'operator', '·'),
    'te-7': card('8', 'variable', 'a'),
    'te-8': card('7', 'variable', 'sin'),
  };
  assert.equal(
    validatePlacement(hardSlots, hardInvalid, trigExplicitTokens, 'hard').isAllCorrect,
    false
  );
});

test('detectFlashcardSwipe and stepFlashcardDeck handle flashcard gestures in any direction and navigation', async () => {
  const {
    detectFlashcardSwipe,
    stepFlashcardDeck,
    formatFormulaCountRu,
  } = await import('./formulaEngine');

  // Swipe left (negative deltaX) -> 'left'
  assert.equal(detectFlashcardSwipe(-85, 10), 'left');
  // Swipe right (positive deltaX) -> 'right'
  assert.equal(detectFlashcardSwipe(90, -12), 'right');
  // Swipe up (negative deltaY) -> 'up'
  assert.equal(detectFlashcardSwipe(10, -85), 'up');
  // Swipe down (positive deltaY) -> 'down'
  assert.equal(detectFlashcardSwipe(-15, 80), 'down');
  // Short tap or micro-drag -> 'none'
  assert.equal(detectFlashcardSwipe(-20, 5), 'none');
  // Fast flick beyond velocity threshold with sufficient travel (>= 18px) -> triggers swipe
  assert.equal(detectFlashcardSwipe(-26, 4, 48, -780, 30), 'left');
  assert.equal(detectFlashcardSwipe(24, -6, 48, 720, -40), 'right');
  // Tiny jitter even with high velocity (< 18px) -> 'none'
  assert.equal(detectFlashcardSwipe(-8, 2, 48, -900, 0), 'none');

  const { computeFlashcardExitVector } = await import('./formulaEngine');
  const leftExit = computeFlashcardExitVector('left');
  assert.ok(leftExit.x < -300 && leftExit.rotate < 0);
  const customUpExit = computeFlashcardExitVector('up', 12, -90, 60, -640, 0);
  assert.ok(customUpExit.y < -400);

  // Stepping forward through a 5-card module resets flip state and finishes after last card
  assert.deepEqual(stepFlashcardDeck(0, 5, 'next'), {
    nextIndex: 1,
    isFinished: false,
    isFlipped: false,
  });
  assert.deepEqual(stepFlashcardDeck(4, 5, 'next'), {
    nextIndex: 4,
    isFinished: true,
    isFlipped: false,
  });
  assert.deepEqual(stepFlashcardDeck(2, 5, 'prev'), {
    nextIndex: 1,
    isFinished: false,
    isFlipped: false,
  });
  assert.deepEqual(stepFlashcardDeck(0, 5, 'prev'), {
    nextIndex: 0,
    isFinished: false,
    isFlipped: false,
  });

  // Russian pluralization for formula counts
  assert.equal(formatFormulaCountRu(1), '1 формула');
  assert.equal(formatFormulaCountRu(3), '3 формулы');
  assert.equal(formatFormulaCountRu(5), '5 формул');
  assert.equal(formatFormulaCountRu(11), '11 формул');
  assert.equal(formatFormulaCountRu(21), '21 формула');
});

test('validatePlacement handles sum-to-product trig identity sin α + sin β = 2 sin((α+β)/2) cos((α-β)/2)', () => {
  const tokens: FormulaToken[] = [
    { id: 't1', type: 'variable', value: 'sin' },
    { id: 't2', type: 'variable', value: 'α' },
    { id: 't3', type: 'operator', value: '+' },
    { id: 't4', type: 'variable', value: 'sin' },
    { id: 't5', type: 'variable', value: 'β' },
    { id: 't6', type: 'operator', value: '=' },
    { id: 't7', type: 'number', value: '2' },
    { id: 't8', type: 'variable', value: 'sin' },
    {
      id: 't9',
      type: 'fraction',
      numerator: [
        { id: 't9n1', type: 'variable', value: 'α' },
        { id: 't9n2', type: 'operator', value: '+' },
        { id: 't9n3', type: 'variable', value: 'β' },
      ],
      denominator: [{ id: 't9d1', type: 'number', value: '2' }],
    },
    { id: 't10', type: 'variable', value: 'cos' },
    {
      id: 't11',
      type: 'fraction',
      numerator: [
        { id: 't11n1', type: 'variable', value: 'α' },
        { id: 't11n2', type: 'operator', value: '-' },
        { id: 't11n3', type: 'variable', value: 'β' },
      ],
      denominator: [{ id: 't11d1', type: 'number', value: '2' }],
    },
  ];

  const basicSlots = extractSlots(tokens, 'basic');
  assert.equal(basicSlots.length, 13);

  const exactPlaced: Record<string, PoolCard> = {};
  basicSlots.forEach((slot, idx) => {
    exactPlaced[slot.slotId] = {
      cardId: `card-${idx}`,
      token: slot.expectedToken,
      isDistractor: false,
    };
  });
  const exactRes = validatePlacement(basicSlots, exactPlaced, tokens, 'basic');
  assert.equal(exactRes.isAllCorrect, true);

  // Commuted LHS: sin β + sin α = 2 sin((β+α)/2) cos((α-β)/2)
  const commutedPlaced: Record<string, PoolCard> = {
    ...exactPlaced,
    t2: exactPlaced.t5,
    t5: exactPlaced.t2,
    t9n1: exactPlaced.t9n3,
    t9n3: exactPlaced.t9n1,
  };
  const commutedRes = validatePlacement(
    basicSlots,
    commutedPlaced,
    tokens,
    'basic'
  );
  assert.equal(commutedRes.isAllCorrect, true);
});


