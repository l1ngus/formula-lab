/**
 * URL источника библиотеки авторских модулей FormulaLab (GitHub Secret Gist).
 *
 * Приоритет:
 * 1. Переменная окружения Vite `VITE_LIBRARY_GIST_URL` (если задана).
 * 2. Fallback-константа `DEFAULT_LIBRARY_GIST_URL`.
 *
 * Важно для Secret Gist:
 * Используется прямая raw-ссылка с домена `gist.githubusercontent.com`
 * (без хэша коммита, чтобы всегда получать актуальную версию файла)
 * и без обращений к `api.github.com`.
 */
export const DEFAULT_LIBRARY_GIST_URL =
  'https://gist.githubusercontent.com/l1ngus/ee5d6ea9a0e9ef7edba508b65ad69349/raw/formulalab-modules.json';

/** Таймаут сетевого запроса на загрузку библиотеки (10 секунд). */
export const LIBRARY_FETCH_TIMEOUT_MS = 10_000;

/**
 * Возвращает актуальный URL Gist-библиотеки из env или fallback-константы.
 */
export function getLibraryGistUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_LIBRARY_GIST_URL === 'string'
      ? import.meta.env.VITE_LIBRARY_GIST_URL.trim()
      : '';

  return envUrl || DEFAULT_LIBRARY_GIST_URL;
}

export const LIBRARY_GIST_URL = getLibraryGistUrl();
