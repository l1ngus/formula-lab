import test from 'node:test';
import assert from 'node:assert/strict';
import { FormulaModule } from '../types/formula';
import { fetchModulesFromGist, normalizeGistRawUrl } from './gistLibrary';
import {
  areModuleContentsEqual,
  findMatchingModuleIndex,
  findRemovedLibraryModules,
  formatImportResultRu,
  formatSyncResultRu,
  mergeImportedModules,
  syncLibraryModules,
  tagMatchingLibraryModules,
} from './moduleIO';

const SAMPLE_COMMIT_HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

const SAMPLE_PACKAGE_JSON = JSON.stringify({
  format: 'formulalab-module-v1',
  version: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  modules: [
    {
      id: 'mod-dynamics',
      title: 'Динамика',
      category: 'Физика · 10 класс',
      description: 'Основные законы Ньютона и силы в механике.',
      tags: ['Механика', '#ЕГЭ', 'механика'],
      formulas: [
        {
          id: 'dyn-1',
          name: 'Второй закон Ньютона',
          unit: 'Н',
          tokens: [
            { id: 't1', type: 'variable', value: 'F' },
            { id: 't2', type: 'operator', value: '=' },
            { id: 't3', type: 'variable', value: 'm' },
            { id: 't4', type: 'operator', value: '·' },
            { id: 't5', type: 'variable', value: 'a' },
          ],
        },
        {
          id: 'dyn-2',
          name: 'Период пружинного маятника',
          tokens: [
            { id: 'p1', type: 'variable', value: 'T' },
            { id: 'p2', type: 'operator', value: '=' },
            { id: 'p3', type: 'number', value: '2' },
            { id: 'p4', type: 'variable', value: 'π' },
            {
              id: 'p5',
              type: 'sqrt',
              radicand: [
                {
                  id: 'p6',
                  type: 'fraction',
                  numerator: [{ id: 'p7', type: 'variable', value: 'm' }],
                  denominator: [{ id: 'p8', type: 'variable', value: 'k' }],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
});

test('normalizeGistRawUrl strips 40-hex commit hash from raw URLs with and without filename', () => {
  assert.equal(
    normalizeGistRawUrl(
      `https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/${SAMPLE_COMMIT_HASH}/formulalab-modules.json`
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json'
  );

  assert.equal(
    normalizeGistRawUrl(
      `https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/${SAMPLE_COMMIT_HASH.toUpperCase()}`
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
  );
});

test('normalizeGistRawUrl converts gist.github.com page URLs to latest raw URLs', () => {
  assert.equal(
    normalizeGistRawUrl(
      'https://gist.github.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349'
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
  );

  assert.equal(
    normalizeGistRawUrl(
      'https://gist.github.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/#file-formulalab-modules-json'
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
  );

  assert.equal(
    normalizeGistRawUrl(
      `https://gist.github.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/${SAMPLE_COMMIT_HASH}/formulalab-modules.json`
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json'
  );
});

test('normalizeGistRawUrl preserves already-normalized raw URLs', () => {
  assert.equal(
    normalizeGistRawUrl(
      'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
  );

  assert.equal(
    normalizeGistRawUrl(
      '  https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json?foo=1  '
    ),
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json'
  );
});

test('normalizeGistRawUrl rejects invalid URLs, non-https protocols, placeholders, and api.github.com', () => {
  assert.throws(() => normalizeGistRawUrl(''), /не настроена/i);
  assert.throws(
    () => normalizeGistRawUrl('ВСТАВЬТЕ_СЮДА_ВАШУ_RAW_ССЫЛКУ_GIST'),
    /не настроена/i
  );
  assert.throws(() => normalizeGistRawUrl('not-a-valid-url'), /Некорректный адрес/i);
  assert.throws(
    () =>
      normalizeGistRawUrl(
        'http://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw'
      ),
    /https:\/\//i
  );
  assert.throws(
    () =>
      normalizeGistRawUrl(
        'https://api.github.com/gists/ee5d6ea9a0e9ef7edba508b65ad69349'
      ),
    /GitHub API/i
  );
  assert.throws(
    () => normalizeGistRawUrl('https://example.com/modules.json'),
    /GitHub Gist/i
  );
  assert.throws(
    () => normalizeGistRawUrl('https://gist.github.com/only-user'),
    /Некорректная ссылка/i
  );
  assert.throws(
    () =>
      normalizeGistRawUrl(
        'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/not-raw'
      ),
    /raw-ссылка/i
  );
});

test('fetchModulesFromGist fetches without custom headers, appends cache-busting ?t=, and sanitizes via moduleIO', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = typeof input === 'string' ? input : input.toString();
    capturedInit = init;
    return new Response(SAMPLE_PACKAGE_JSON, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }) as typeof fetch;

  try {
    const modules = await fetchModulesFromGist(
      `https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/${SAMPLE_COMMIT_HASH}/formulalab-modules.json`
    );

    const parsedReqUrl = new URL(capturedUrl);
    assert.equal(
      `${parsedReqUrl.origin}${parsedReqUrl.pathname}`,
      'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json'
    );
    assert.match(parsedReqUrl.searchParams.get('t') || '', /^\d+$/);
    assert.equal(capturedInit?.cache, 'no-store');
    assert.equal(capturedInit?.headers, undefined);
    assert.ok(capturedInit?.signal instanceof AbortSignal);

    assert.equal(modules.length, 1);
    assert.equal(modules[0].id, 'mod-dynamics');
    assert.equal(modules[0].title, 'Динамика');
    assert.deepEqual(modules[0].tags, ['Механика', 'ЕГЭ']);
    assert.equal(modules[0].formulas.length, 2);
    // Nested sqrt -> fraction sanitization preserved
    assert.equal(modules[0].formulas[1].tokens[4].type, 'sqrt');
    assert.equal(
      modules[0].formulas[1].tokens[4].radicand?.[0].type,
      'fraction'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchModulesFromGist supports raw array and single module JSON formats', async () => {
  const originalFetch = globalThis.fetch;

  const singleModuleJson = JSON.stringify({
    id: 'mod-single',
    title: 'Термодинамика',
    formulas: [
      {
        name: 'Уравнение Менделеева-Клапейрона',
        tokens: [{ type: 'variable', value: 'P' }],
      },
    ],
  });

  globalThis.fetch = (async () =>
    new Response(singleModuleJson, { status: 200 })) as typeof fetch;

  try {
    const modules = await fetchModulesFromGist(
      'https://gist.github.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349'
    );
    assert.equal(modules.length, 1);
    assert.equal(modules[0].title, 'Термодинамика');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetchModulesFromGist throws clear Russian errors on HTTP errors, broken JSON, network errors, and aborts', async () => {
  const originalFetch = globalThis.fetch;
  const validUrl =
    'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json';

  try {
    // 404
    globalThis.fetch = (async () =>
      new Response('Not Found', { status: 404 })) as typeof fetch;
    await assert.rejects(() => fetchModulesFromGist(validUrl), /404/);

    // 500
    globalThis.fetch = (async () =>
      new Response('Server Error', { status: 500 })) as typeof fetch;
    await assert.rejects(() => fetchModulesFromGist(validUrl), /HTTP 500/);

    // Corrupted JSON
    globalThis.fetch = (async () =>
      new Response('{broken-json', { status: 200 })) as typeof fetch;
    await assert.rejects(
      () => fetchModulesFromGist(validUrl),
      /повреждён или имеет неверный формат/i
    );

    // Valid JSON but wrong schema
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ hello: 'world' }), {
        status: 200,
      })) as typeof fetch;
    await assert.rejects(
      () => fetchModulesFromGist(validUrl),
      /повреждён или имеет неверный формат/i
    );

    // Network failure
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await assert.rejects(
      () => fetchModulesFromGist(validUrl),
      /Проверьте подключение к интернету/i
    );

    // External AbortSignal already aborted
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () => fetchModulesFromGist(validUrl, ac.signal),
      (err: unknown) => err instanceof Error && err.name === 'AbortError'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('mergeImportedModules and findMatchingModuleIndex match by id or case-insensitive title and count changes', () => {
  const existing: FormulaModule[] = [
    {
      id: 'local-1',
      title: 'Кинематика',
      category: 'Физика',
      description: 'Старая версия',
      tags: ['Механика'],
      formulas: [],
    },
  ];

  const incoming: FormulaModule[] = [
    {
      id: 'gist-kin',
      title: 'кинематика',
      category: 'Физика · Обновлено',
      description: 'Новая версия',
      tags: ['Механика', 'ЕГЭ'],
      formulas: [],
    },
    {
      id: 'gist-opt',
      title: 'Оптика',
      category: 'Физика',
      description: 'Линзы и свет',
      tags: ['Оптика'],
      formulas: [],
    },
  ];

  assert.equal(findMatchingModuleIndex(existing, incoming[0]), 0);
  assert.equal(findMatchingModuleIndex(existing, incoming[1]), -1);

  const merged = mergeImportedModules(existing, incoming);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.modules.length, 2);
  // Preserves local id on update
  assert.equal(merged.modules[0].id, 'local-1');
  assert.equal(merged.modules[0].description, 'Новая версия');
  assert.equal(merged.modules[1].id, 'gist-opt');

  assert.equal(
    formatImportResultRu(1, 1),
    'Добавлено: 1 модуль · Обновлено: 1 модуль'
  );
  assert.equal(formatImportResultRu(3, 0), 'Добавлено: 3 модуля');
  assert.equal(formatImportResultRu(0, 2), 'Обновлено: 2 модуля');
  assert.equal(
    formatImportResultRu(1, 1, 1),
    'Добавлено: 1 модуль · Обновлено: 1 модуль · Удалено: 1 модуль'
  );
  assert.equal(
    formatSyncResultRu(0, 0, 0),
    'Библиотека актуальна — изменений нет'
  );
  assert.equal(formatSyncResultRu(0, 0, 2), 'Удалено: 2 модуля');
});

test('syncLibraryModules adds, updates, deletes missing library modules, and preserves local modules', () => {
  const existing: FormulaModule[] = [
    {
      id: 'mod-kinematics',
      title: 'Кинематика (Пример)',
      category: 'Пример',
      description: 'Встроенный пример',
      tags: ['Механика'],
      formulas: [],
    },
    {
      id: 'mod-custom-123',
      title: 'Мои формулы',
      category: 'Физика',
      description: 'Личный модуль',
      tags: [],
      formulas: [],
      isCustom: true,
      source: 'local',
    },
    {
      id: 'local-dyn',
      title: 'Динамика',
      category: 'Физика',
      description: 'Старая версия динамики',
      tags: ['Механика'],
      formulas: [
        {
          id: 'f1',
          name: 'F = ma',
          tokens: [{ id: 'old-t1', type: 'variable', value: 'F' }],
        },
      ],
      source: 'library',
    },
    {
      id: 'lib-elec',
      title: 'Электростатика',
      category: 'Физика',
      description: 'Будет удалён из библиотеки',
      tags: ['Электричество'],
      formulas: [],
      source: 'library',
    },
    {
      id: 'lib-unchanged',
      title: 'Оптика',
      category: 'Физика',
      description: 'Без изменений',
      tags: ['Оптика'],
      formulas: [
        {
          id: 'opt-1',
          name: 'Формула линзы',
          tokens: [{ id: 'old-opt-t1', type: 'variable', value: 'D' }],
        },
      ],
      source: 'library',
    },
  ];

  const remote: FormulaModule[] = [
    {
      id: 'gist-dyn',
      title: 'Динамика',
      category: 'Физика',
      description: 'Обновлённая версия динамики',
      tags: ['Механика', 'ЕГЭ'],
      formulas: [
        {
          id: 'f1',
          name: 'F = ma',
          tokens: [{ id: 'new-t1', type: 'variable', value: 'F' }],
        },
      ],
    },
    {
      id: 'gist-unchanged',
      title: 'Оптика',
      category: 'Физика',
      description: 'Без изменений',
      tags: ['Оптика'],
      formulas: [
        {
          id: 'opt-1',
          name: 'Формула линзы',
          tokens: [{ id: 'random-new-id', type: 'variable', value: 'D' }],
        },
      ],
    },
    {
      id: 'gist-thermo',
      title: 'Термодинамика',
      category: 'Физика',
      description: 'Новый модуль в библиотеке',
      tags: ['МКТ'],
      formulas: [],
    },
  ];

  const removedBeforeSync = findRemovedLibraryModules(existing, remote);
  assert.deepEqual(
    removedBeforeSync.map((m) => m.id),
    ['lib-elec']
  );

  const result = syncLibraryModules(existing, remote);
  assert.equal(result.addedCount, 1);
  assert.equal(result.updatedCount, 1);
  assert.equal(result.removedCount, 1);
  assert.deepEqual(result.removedModuleIds, ['lib-elec']);

  const titles = result.modules.map((m) => m.title);
  assert.deepEqual(titles, [
    'Кинематика (Пример)',
    'Мои формулы',
    'Динамика',
    'Оптика',
    'Термодинамика',
  ]);

  const syncedDyn = result.modules.find((m) => m.title === 'Динамика');
  assert.equal(syncedDyn?.id, 'local-dyn');
  assert.equal(syncedDyn?.source, 'library');
  assert.equal(syncedDyn?.description, 'Обновлённая версия динамики');

  const syncedThermo = result.modules.find((m) => m.title === 'Термодинамика');
  assert.equal(syncedThermo?.source, 'library');

  assert.equal(areModuleContentsEqual(existing[4], remote[1]), true);
  assert.equal(areModuleContentsEqual(existing[2], remote[0]), false);
});

test('tagMatchingLibraryModules tags legacy library modules while skipping builtin and custom modules', () => {
  const existing: FormulaModule[] = [
    {
      id: 'mod-kinematics',
      title: 'Кинематика (Пример)',
      category: 'Пример',
      description: '',
      formulas: [],
    },
    {
      id: 'mod-custom-999',
      title: 'Динамика',
      category: 'Личный',
      description: '',
      formulas: [],
      isCustom: true,
    },
    {
      id: 'mod-dynamics',
      title: 'Динамика',
      category: 'Физика',
      description: '',
      formulas: [],
      isCustom: true,
    },
  ];

  const remote: FormulaModule[] = [
    {
      id: 'mod-kinematics',
      title: 'Кинематика (Пример)',
      category: 'Пример',
      description: '',
      formulas: [],
    },
    {
      id: 'mod-dynamics',
      title: 'Динамика',
      category: 'Физика',
      description: '',
      formulas: [],
    },
  ];

  const tagged = tagMatchingLibraryModules(existing, remote);
  assert.equal(tagged[0].source, undefined);
  assert.equal(tagged[1].source, undefined);
  assert.equal(tagged[2].source, 'library');
});

