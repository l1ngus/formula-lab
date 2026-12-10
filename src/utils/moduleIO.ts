import { FormulaItem, FormulaModule, FormulaToken, TokenType } from '../types/formula';
import { SrsStoreState } from '../types/srs';
import { sanitizeSrsStoreState } from './fsrs';
import { normalizeTags } from './moduleTags';

export interface FormulaLabExportPackage {
  format: 'formulalab-module-v1';
  version: 1;
  exportedAt: string;
  modules: FormulaModule[];
  srsState?: SrsStoreState;
}

const VALID_TOKEN_TYPES = new Set<TokenType>([
  'variable',
  'number',
  'operator',
  'fraction',
  'sqrt',
  'power',
  'subscript',
]);

function sanitizeToken(raw: unknown, fallbackIndex: number): FormulaToken | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const type = obj.type as TokenType;
  if (!VALID_TOKEN_TYPES.has(type)) return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `tok-imp-${Date.now()}-${fallbackIndex}-${Math.random().toString(36).slice(2, 5)}`;

  if (type === 'fraction') {
    const numArr = Array.isArray(obj.numerator)
      ? (obj.numerator
          .map((t, i) => sanitizeToken(t, i))
          .filter(Boolean) as FormulaToken[])
      : [];
    const denArr = Array.isArray(obj.denominator)
      ? (obj.denominator
          .map((t, i) => sanitizeToken(t, i))
          .filter(Boolean) as FormulaToken[])
      : [];
    return {
      id,
      type: 'fraction',
      numerator: numArr,
      denominator: denArr,
    };
  }

  if (type === 'sqrt') {
    const radArr = Array.isArray(obj.radicand)
      ? (obj.radicand
          .map((t, i) => sanitizeToken(t, i))
          .filter(Boolean) as FormulaToken[])
      : [];
    return {
      id,
      type: 'sqrt',
      radicand: radArr,
    };
  }

  const value = typeof obj.value === 'string' ? obj.value : String(obj.value ?? '');
  if (!value.trim()) return null;

  const token: FormulaToken = {
    id,
    type,
    value: value.trim(),
  };

  if (typeof obj.sub === 'string' && obj.sub.trim()) {
    token.sub = obj.sub.trim();
  }
  if (typeof obj.exp === 'string' && obj.exp.trim()) {
    token.exp = obj.exp.trim();
  }

  return token;
}

function sanitizeFormula(raw: unknown, idx: number): FormulaItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name || !Array.isArray(obj.tokens)) return null;

  const tokens = obj.tokens
    .map((t, i) => sanitizeToken(t, i))
    .filter((t): t is FormulaToken => Boolean(t));

  if (tokens.length === 0) return null;

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `form-imp-${Date.now()}-${idx}`,
    name,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : undefined,
    unit:
      typeof obj.unit === 'string' && obj.unit.trim()
        ? obj.unit.trim()
        : undefined,
    tokens,
  };
}

function sanitizeModule(raw: unknown, idx: number): FormulaModule | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title || !Array.isArray(obj.formulas)) return null;

  const formulas = obj.formulas
    .map((f, i) => sanitizeFormula(f, i))
    .filter((f): f is FormulaItem => Boolean(f));

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `mod-imp-${Date.now()}-${idx}`,
    title,
    category:
      typeof obj.category === 'string' && obj.category.trim()
        ? obj.category.trim()
        : 'Импортированный модуль',
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : 'Модуль, импортированный из файла обмена FormulaLab.',
    tags: normalizeTags(obj.tags),
    formulas,
    isCustom: true,
  };
}

/**
 * Serializes one or more modules (and optional SRS progress) into the standard FormulaLab JSON exchange format (`formulalab-module-v1`).
 */
export function serializeModulesExport(
  modules: FormulaModule[],
  srsState?: SrsStoreState
): string {
  const pkg: FormulaLabExportPackage = {
    format: 'formulalab-module-v1',
    version: 1,
    exportedAt: new Date().toISOString(),
    modules,
    ...(srsState ? { srsState } : {}),
  };
  return JSON.stringify(pkg, null, 2);
}

/**
 * Parses and validates a JSON string into FormulaModule objects and optional SrsStoreState.
 * Supports:
 * 1. Standard package `{ format: "formulalab-module-v1", modules: [...], srsState?: {...} }`
 * 2. Array of modules `[ { title, formulas }, ... ]`
 * 3. Single module object `{ title, formulas }`
 */
export function parseModulesImport(
  jsonText: string
):
  | { ok: true; modules: FormulaModule[]; srsState?: SrsStoreState }
  | { ok: false; error: string } {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Поле JSON пусто. Вставьте данные или выберите файл.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Некорректный формат JSON. Проверьте целостность скобок и кавычек.',
    };
  }

  let rawModules: unknown[] = [];
  let parsedSrsState: SrsStoreState | undefined;

  if (Array.isArray(parsed)) {
    rawModules = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (obj.srsState !== undefined) {
      const sanitizedSrs = sanitizeSrsStoreState(obj.srsState);
      if (sanitizedSrs) {
        parsedSrsState = sanitizedSrs;
      }
    }
    if (Array.isArray(obj.modules)) {
      rawModules = obj.modules;
    } else if (typeof obj.title === 'string' && Array.isArray(obj.formulas)) {
      rawModules = [obj];
    } else {
      return {
        ok: false,
        error:
          'JSON не содержит поля "modules" или корректной структуры модуля с полем "title" и "formulas".',
      };
    }
  } else {
    return { ok: false, error: 'Неподдерживаемая структура файла.' };
  }

  const validModules = rawModules
    .map((m, i) => sanitizeModule(m, i))
    .filter((m): m is FormulaModule => Boolean(m));

  if (validModules.length === 0) {
    return {
      ok: false,
      error: 'Не удалось найти ни одного корректного модуля в переданном JSON.',
    };
  }

  return {
    ok: true,
    modules: validModules,
    ...(parsedSrsState ? { srsState: parsedSrsState } : {}),
  };
}

export function formatModuleCountRu(count: number): string {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} модулей`;
  if (mod10 === 1) return `${count} модуль`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} модуля`;
  return `${count} модулей`;
}

export function formatModulesSummaryRu(modules: FormulaModule[]): string {
  const totalFormulas = modules.reduce((acc, m) => acc + m.formulas.length, 0);
  const absF = Math.abs(totalFormulas);
  const f100 = absF % 100;
  const f10 = absF % 10;
  let formulaWord = 'формул';
  if (!(f100 >= 11 && f100 <= 14)) {
    if (f10 === 1) formulaWord = 'формула';
    else if (f10 >= 2 && f10 <= 4) formulaWord = 'формулы';
  }
  return `${formatModuleCountRu(modules.length)} · ${totalFormulas} ${formulaWord}`;
}

/**
 * Finds an existing module matching by `id` or case-insensitive `title`.
 */
export function findMatchingModuleIndex(
  existing: FormulaModule[],
  candidate: FormulaModule
): number {
  const candidateTitleLower = candidate.title.trim().toLowerCase();
  return existing.findIndex(
    (m) =>
      m.id === candidate.id ||
      m.title.trim().toLowerCase() === candidateTitleLower
  );
}

export interface MergeModulesResult {
  modules: FormulaModule[];
  addedCount: number;
  updatedCount: number;
}

/**
 * Merges imported modules into an existing collection:
 * - Overwrites matching modules (by `id` or case-insensitive `title`), preserving local `id`.
 * - Appends new modules.
 */
export function mergeImportedModules(
  existing: FormulaModule[],
  imported: FormulaModule[]
): MergeModulesResult {
  const next = [...existing];
  let addedCount = 0;
  let updatedCount = 0;

  for (const imp of imported) {
    const existingIdx = findMatchingModuleIndex(next, imp);
    if (existingIdx >= 0) {
      next[existingIdx] = { ...imp, id: next[existingIdx].id };
      updatedCount += 1;
    } else {
      next.push(imp);
      addedCount += 1;
    }
  }

  return { modules: next, addedCount, updatedCount };
}

/**
 * Formats a concise Russian confirmation message for library/JSON import counts.
 */
export function formatImportResultRu(
  addedCount: number,
  updatedCount: number
): string {
  if (addedCount > 0 && updatedCount > 0) {
    return `Добавлено: ${formatModuleCountRu(addedCount)} · Обновлено: ${formatModuleCountRu(updatedCount)}`;
  }
  if (addedCount > 0) {
    return `Добавлено: ${formatModuleCountRu(addedCount)}`;
  }
  if (updatedCount > 0) {
    return `Обновлено: ${formatModuleCountRu(updatedCount)}`;
  }
  return 'Изменений не внесено';
}

