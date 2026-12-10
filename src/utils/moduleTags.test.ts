import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaModule } from '../types/formula';
import {
  appendTags,
  extractTagSummaries,
  filterModulesBySearchAndTag,
  normalizeTag,
  normalizeTags,
  parseTagDraft,
} from './moduleTags';
import { parseModulesImport, serializeModulesExport } from './moduleIO';

const makeModule = (
  id: string,
  title: string,
  tags?: string[],
  formulaNames: string[] = []
): FormulaModule => ({
  id,
  title,
  category: 'Физика',
  description: '',
  tags,
  formulas: formulaNames.map((name, idx) => ({
    id: `${id}-f-${idx}`,
    name,
    tokens: [{ id: `${id}-t-${idx}`, type: 'variable', value: 'v' }],
  })),
});

test('normalizeTag cleans hashes, extra spaces, and caps length', () => {
  assert.equal(normalizeTag('  #Механика  '), 'Механика');
  assert.equal(normalizeTag('##10   класс'), '10 класс');
  assert.equal(normalizeTag('   ###   '), '');
  assert.equal(normalizeTag('а'.repeat(40)).length, 32);
});

test('normalizeTags and parseTagDraft deduplicate case-insensitively preserving first casing', () => {
  assert.deepEqual(
    normalizeTags(['Механика', 'механика', '#ЕГЭ', '  10 класс  ', '']),
    ['Механика', 'ЕГЭ', '10 класс']
  );
  assert.deepEqual(
    parseTagDraft('Оптика, #оптика; Волновая оптика\nЕГЭ'),
    ['Оптика', 'Волновая оптика', 'ЕГЭ']
  );
  assert.deepEqual(appendTags(['Механика'], 'механика, ЕГЭ'), ['Механика', 'ЕГЭ']);
});

test('extractTagSummaries sorts tags by frequency desc then Russian alphabetical', () => {
  const modules = [
    makeModule('m1', 'Кинематика', ['Механика', '10 класс']),
    makeModule('m2', 'Динамика', ['механика', 'ЕГЭ']),
    makeModule('m3', 'Термодинамика', ['МКТ', 'ЕГЭ']),
  ];

  const summaries = extractTagSummaries(modules);
  assert.deepEqual(
    summaries.map((s) => ({ label: s.label, count: s.count })),
    [
      { label: 'ЕГЭ', count: 2 },
      { label: 'Механика', count: 2 },
      { label: '10 класс', count: 1 },
      { label: 'МКТ', count: 1 },
    ]
  );
});

test('filterModulesBySearchAndTag combines single-select tag and search query', () => {
  const modules = [
    makeModule('m1', 'Кинематика', ['Механика', '10 класс'], ['Угловая скорость']),
    makeModule('m2', 'Динамика', ['Механика', 'ЕГЭ'], ['Закон Ньютона']),
    makeModule('m3', 'Оптика', ['Оптика', 'ЕГЭ'], ['Формула тонкой линзы']),
  ];

  // Single-select tag only
  assert.deepEqual(
    filterModulesBySearchAndTag(modules, '', 'Механика').map((m) => m.id),
    ['m1', 'm2']
  );

  // Case-insensitive tag match
  assert.deepEqual(
    filterModulesBySearchAndTag(modules, '', 'егэ').map((m) => m.id),
    ['m2', 'm3']
  );

  // Search query matches tag names too
  assert.deepEqual(
    filterModulesBySearchAndTag(modules, '10 класс', null).map((m) => m.id),
    ['m1']
  );

  // Combined tag + formula search
  assert.deepEqual(
    filterModulesBySearchAndTag(modules, 'линзы', 'ЕГЭ').map((m) => m.id),
    ['m3']
  );

  // Combined tag + non-matching search
  assert.deepEqual(
    filterModulesBySearchAndTag(modules, 'линзы', 'Механика').map((m) => m.id),
    []
  );
});

test('moduleIO preserves and normalizes tags on export and import', () => {
  const mod = makeModule('m-io', 'Электростатика', ['Электричество', 'ЕГЭ'], ['Закон Кулона']);
  const exported = serializeModulesExport([mod]);
  const parsed = parseModulesImport(exported);

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.modules[0].tags, ['Электричество', 'ЕГЭ']);
  }

  // Legacy import without tags field defaults cleanly to []
  const legacy = parseModulesImport(
    JSON.stringify({
      title: 'Старый модуль',
      formulas: [
        {
          name: 'Закон Ома',
          tokens: [{ type: 'variable', value: 'I' }],
        },
      ],
    })
  );
  assert.equal(legacy.ok, true);
  if (legacy.ok) {
    assert.deepEqual(legacy.modules[0].tags, []);
  }
});
