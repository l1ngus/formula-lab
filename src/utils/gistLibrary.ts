import { LIBRARY_FETCH_TIMEOUT_MS } from '../config/librarySource';
import { FormulaModule } from '../types/formula';
import { parseModulesImport } from './moduleIO';

const COMMIT_HASH_RE = /^[0-9a-f]{40}$/i;
const PLACEHOLDER_MARKER = 'ВСТАВЬТЕ_СЮДА';

/**
 * Нормализует любую ссылку на GitHub Gist к прямой raw-ссылке на последнюю версию.
 *
 * Поддерживаемые форматы:
 * - `https://gist.githubusercontent.com/<user>/<id>/raw/<40-hex-hash>/<filename>`
 *   → `https://gist.githubusercontent.com/<user>/<id>/raw/<filename>`
 * - `https://gist.githubusercontent.com/<user>/<id>/raw/<40-hex-hash>`
 *   → `https://gist.githubusercontent.com/<user>/<id>/raw`
 * - `https://gist.github.com/<user>/<id>` (или с `/raw/...`)
 *   → `https://gist.githubusercontent.com/<user>/<id>/raw` (или с `/<filename>`)
 * - `https://gist.githubusercontent.com/<user>/<id>/raw` / `.../raw/<filename>`
 *   → остаётся в том же виде (без хэша и query-параметров).
 */
export function normalizeGistRawUrl(inputUrl: string): string {
  const trimmed = typeof inputUrl === 'string' ? inputUrl.trim() : '';

  if (!trimmed || trimmed.includes(PLACEHOLDER_MARKER)) {
    throw new Error(
      'Ссылка на библиотеку модулей не настроена. Укажите raw-ссылку на Gist в конфигурации.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Некорректный адрес библиотеки модулей. Проверьте формат HTTPS-ссылки на GitHub Gist.'
    );
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(
      'Ссылка на библиотеку модулей должна использовать защищённый протокол https://.'
    );
  }

  const host = parsed.hostname.toLowerCase();

  if (host === 'api.github.com') {
    throw new Error(
      'GitHub API не поддерживается для Secret Gist без токена. Используйте прямую raw-ссылку gist.githubusercontent.com.'
    );
  }

  const segments = parsed.pathname.split('/').filter(Boolean);

  if (host === 'gist.github.com') {
    // Expected: /<user>/<id> or /<user>/<id>/raw[/<commitHash>][/<filename>]
    if (segments.length < 2) {
      throw new Error(
        'Некорректная ссылка на страницу Gist. Ожидается формат https://gist.github.com/<пользователь>/<id>.'
      );
    }

    const [user, gistId, ...rest] = segments;

    if (rest.length === 0) {
      return `https://gist.githubusercontent.com/${user}/${gistId}/raw`;
    }

    if (rest[0] === 'raw') {
      const afterRaw = rest.slice(1);
      if (afterRaw.length > 0 && COMMIT_HASH_RE.test(afterRaw[0])) {
        afterRaw.shift();
      }
      const suffix = afterRaw.length > 0 ? `/${afterRaw.join('/')}` : '';
      return `https://gist.githubusercontent.com/${user}/${gistId}/raw${suffix}`;
    }

    // e.g. https://gist.github.com/<user>/<id>/<commitHash> -> latest raw
    if (rest.length === 1 && COMMIT_HASH_RE.test(rest[0])) {
      return `https://gist.githubusercontent.com/${user}/${gistId}/raw`;
    }

    throw new Error(
      'Не удалось распознать путь ссылки GitHub Gist. Используйте ссылку на Gist или прямую raw-ссылку.'
    );
  }

  if (host === 'gist.githubusercontent.com') {
    // Expected: /<user>/<id>/raw[/<commitHash>][/<filename>]
    if (segments.length < 3 || segments[2] !== 'raw') {
      throw new Error(
        'Некорректная raw-ссылка Gist. Ожидается формат https://gist.githubusercontent.com/<пользователь>/<id>/raw.'
      );
    }

    const [user, gistId, , ...afterRaw] = segments;
    const cleanedAfterRaw = [...afterRaw];

    if (cleanedAfterRaw.length > 0 && COMMIT_HASH_RE.test(cleanedAfterRaw[0])) {
      cleanedAfterRaw.shift();
    }

    const suffix =
      cleanedAfterRaw.length > 0 ? `/${cleanedAfterRaw.join('/')}` : '';
    return `https://gist.githubusercontent.com/${user}/${gistId}/raw${suffix}`;
  }

  throw new Error(
    'Поддерживаются только прямые ссылки GitHub Gist (gist.githubusercontent.com или gist.github.com).'
  );
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

/**
 * Загружает и валидирует список модулей FormulaLab напрямую из GitHub Secret Gist.
 *
 * - Не отправляет кастомных HTTP-заголовков (без лишнего CORS preflight).
 * - Обходит кэш через `{ cache: 'no-store' }` и query-параметр `?t=<timestamp>`.
 * - Ограничивает ожидание таймаутом 10 секунд через `AbortController`.
 * - Переиспользует парсинг и рекурсивную санитизацию токенов из `src/utils/moduleIO.ts`.
 */
export async function fetchModulesFromGist(
  gistUrl: string,
  signal?: AbortSignal
): Promise<FormulaModule[]> {
  const normalizedUrl = normalizeGistRawUrl(gistUrl);

  const requestUrl = new URL(normalizedUrl);
  requestUrl.searchParams.set('t', String(Date.now()));

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(signal?.reason);
  };

  if (signal) {
    if (signal.aborted) {
      const abortErr = new Error('Загрузка библиотеки отменена.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, LIBRARY_FETCH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(requestUrl.toString(), {
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error(
        'Превышено время ожидания ответа от сервера (10 с). Проверьте подключение к интернету.'
      );
    }
    if (signal?.aborted || isAbortError(err)) {
      const abortErr = new Error('Загрузка библиотеки отменена.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    throw new Error(
      'Не удалось загрузить библиотеку. Проверьте подключение к интернету.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(
        'Файл библиотеки не найден (404). Проверьте актуальность ссылки на Gist.'
      );
    }
    throw new Error(
      `Не удалось загрузить библиотеку (HTTP ${response.status}). Попробуйте повторить позже.`
    );
  }

  let rawText: string;
  try {
    rawText = await response.text();
  } catch {
    throw new Error(
      'Не удалось прочитать ответ сервера. Попробуйте повторить загрузку.'
    );
  }

  const parsed = parseModulesImport(rawText);
  if (!parsed.ok) {
    throw new Error(
      'Файл библиотеки повреждён или имеет неверный формат FormulaLab JSON.'
    );
  }

  return parsed.modules;
}
