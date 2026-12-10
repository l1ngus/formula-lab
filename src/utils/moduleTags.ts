import { FormulaModule } from '../types/formula';

export interface TagSummary {
  /** Display casing (first-seen canonical form) */
  label: string;
  /** Lowercased Russian-aware deduplication key */
  key: string;
  /** Number of modules containing this tag */
  count: number;
}

const MAX_TAG_LENGTH = 32;

/**
 * Cleans a single tag string: trims whitespace, strips leading '#' characters,
 * collapses internal whitespace, and caps length.
 */
export function normalizeTag(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.slice(0, MAX_TAG_LENGTH).trim();
}

export function getTagKey(tag: string): string {
  return normalizeTag(tag).toLocaleLowerCase('ru');
}

/**
 * Splits a user-typed draft (comma / semicolon / newline separated) into clean tags.
 */
export function parseTagDraft(input: string): string[] {
  if (!input) return [];
  return normalizeTags(input.split(/[,;\n]+/));
}

/**
 * Normalizes and case-insensitively deduplicates an unknown tag list or comma string.
 */
export function normalizeTags(rawTags: unknown): string[] {
  const list: string[] = Array.isArray(rawTags)
    ? rawTags.filter((item): item is string => typeof item === 'string')
    : typeof rawTags === 'string'
      ? rawTags.split(/[,;\n]+/)
      : [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of list) {
    const clean = normalizeTag(item);
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('ru');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }

  return result;
}

/**
 * Merges incoming tags (including any uncommitted draft string) into an existing list
 * without duplicates (case-insensitive).
 */
export function appendTags(existing: string[], incoming: string | string[]): string[] {
  const extra = Array.isArray(incoming) ? incoming : parseTagDraft(incoming);
  return normalizeTags([...existing, ...extra]);
}

/**
 * Extracts unique tags across all modules, sorted by usage frequency (descending)
 * and then alphabetically (Russian locale).
 */
export function extractTagSummaries(modules: FormulaModule[]): TagSummary[] {
  const map = new Map<string, TagSummary>();

  for (const mod of modules) {
    const modTags = normalizeTags(mod.tags);
    for (const tag of modTags) {
      const key = tag.toLocaleLowerCase('ru');
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { label: tag, key, count: 1 });
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.label.localeCompare(b.label, 'ru');
  });
}

/**
 * Filters modules by an optional single selected tag (case-insensitive)
 * and an optional text search query matching title, category, description,
 * tags, or formula names.
 */
export function filterModulesBySearchAndTag(
  modules: FormulaModule[],
  searchQuery: string,
  selectedTag: string | null
): FormulaModule[] {
  const tagKey = selectedTag ? getTagKey(selectedTag) : '';
  const query = searchQuery.trim().toLocaleLowerCase('ru');

  return modules.filter((mod) => {
    const modTags = normalizeTags(mod.tags);

    if (tagKey) {
      const hasTag = modTags.some((t) => t.toLocaleLowerCase('ru') === tagKey);
      if (!hasTag) return false;
    }

    if (!query) return true;

    return (
      mod.title.toLocaleLowerCase('ru').includes(query) ||
      mod.category.toLocaleLowerCase('ru').includes(query) ||
      mod.description.toLocaleLowerCase('ru').includes(query) ||
      modTags.some((t) => t.toLocaleLowerCase('ru').includes(query)) ||
      mod.formulas.some((f) => f.name.toLocaleLowerCase('ru').includes(query))
    );
  });
}
