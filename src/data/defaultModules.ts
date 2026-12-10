import { FormulaModule, FormulaToken } from '../types/formula';

// Helper builders for clean, readable formula definitions
const v = (id: string, value: string): FormulaToken => ({ id, type: 'variable', value });
const num = (id: string, value: string): FormulaToken => ({ id, type: 'number', value });
const op = (id: string, value: string): FormulaToken => ({ id, type: 'operator', value });
const sub = (id: string, value: string, subVal: string): FormulaToken => ({
  id,
  type: 'subscript',
  value,
  sub: subVal,
});
const pow = (id: string, value: string, expVal: string, subVal?: string): FormulaToken => ({
  id,
  type: 'power',
  value,
  exp: expVal,
  ...(subVal ? { sub: subVal } : {}),
});
const frac = (id: string, numerator: FormulaToken[], denominator: FormulaToken[]): FormulaToken => ({
  id,
  type: 'fraction',
  numerator,
  denominator,
});
const sqrt = (id: string, radicand: FormulaToken[]): FormulaToken => ({
  id,
  type: 'sqrt',
  radicand,
});

export const DEFAULT_MODULES: FormulaModule[] = [
  {
    id: 'mod-kinematics',
    title: 'Кинематика (Пример)',
    category: 'Пример модуля · Механика',
    description: 'Пример учебного модуля для тренировки и знакомства с конструктором.',
    tags: ['Механика', 'Кинематика', '10 класс'],
    formulas: [
      {
        id: 'kin-1',
        name: 'Скорость при равноускоренном движении',
        description: 'Зависимость мгновенной скорости тела от времени при постоянном ускорении.',
        unit: 'м/с',
        tokens: [
          v('kin1-1', 'v'),
          op('kin1-2', '='),
          sub('kin1-3', 'v', '0'),
          op('kin1-4', '+'),
          v('kin1-5', 'a'),
          op('kin1-6', '·'),
          v('kin1-7', 't'),
        ],
      },
      {
        id: 'kin-2',
        name: 'Перемещение со временем',
        description: 'Путь или проекция перемещения при равноускоренном движении через время.',
        unit: 'м',
        tokens: [
          v('kin2-1', 'S'),
          op('kin2-2', '='),
          sub('kin2-3', 'v', '0'),
          op('kin2-4', '·'),
          v('kin2-5', 't'),
          op('kin2-6', '+'),
          frac(
            'kin2-7',
            [v('kin2-8', 'a'), op('kin2-9', '·'), pow('kin2-10', 't', '2')],
            [num('kin2-11', '2')]
          ),
        ],
      },
      {
        id: 'kin-3',
        name: 'Перемещение без времени',
        description: 'Связь перемещения с начальной и конечной скоростью и ускорением.',
        unit: 'м',
        tokens: [
          v('kin3-1', 'S'),
          op('kin3-2', '='),
          frac(
            'kin3-3',
            [pow('kin3-4', 'v', '2'), op('kin3-5', '-'), pow('kin3-6', 'v', '2', '0')],
            [num('kin3-7', '2'), op('kin3-8', '·'), v('kin3-9', 'a')]
          ),
        ],
      },
      {
        id: 'kin-4',
        name: 'Центростремительное ускорение',
        description: 'Нормальное ускорение при равномерном движении точки по окружности.',
        unit: 'м/с²',
        tokens: [
          v('kin4-1', 'a'),
          op('kin4-2', '='),
          frac('kin4-3', [pow('kin4-4', 'v', '2')], [v('kin4-5', 'R')]),
        ],
      },
      {
        id: 'kin-5',
        name: 'Угловая скорость',
        description: 'Связь циклической (угловой) скорости вращения с периодом обращения.',
        unit: 'рад/с',
        tokens: [
          v('kin5-1', 'ω'),
          op('kin5-2', '='),
          frac(
            'kin5-3',
            [num('kin5-4', '2'), op('kin5-5', '·'), v('kin5-6', 'π')],
            [v('kin5-7', 'T')]
          ),
        ],
      },
    ],
  },
];

