import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Layers,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { FormulaModule } from '../types/formula';
import { formatFormulaCountRu } from '../utils/formulaEngine';
import {
  findMatchingModuleIndex,
  findRemovedLibraryModules,
  formatSyncResultRu,
} from '../utils/moduleIO';
import { normalizeTags } from '../utils/moduleTags';

export interface LibrarySessionState {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  modules: FormulaModule[];
  error: string | null;
  isRefreshing: boolean;
  load: (force?: boolean) => Promise<FormulaModule[] | null>;
}

export interface LibrarySyncSummary {
  addedCount: number;
  updatedCount: number;
  removedCount: number;
}

interface LibraryCatalogPanelProps {
  isActive: boolean;
  localModules: FormulaModule[];
  library: LibrarySessionState;
  onImportModules: (imported: FormulaModule[]) => void;
  onSyncLibrary: (remoteModules: FormulaModule[]) => LibrarySyncSummary;
  onDeleteModules: (moduleIds: string[]) => void;
}

export const LibraryCatalogPanel: React.FC<LibraryCatalogPanelProps> = ({
  isActive,
  localModules,
  library,
  onImportModules,
  onSyncLibrary,
  onDeleteModules,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  useEffect(() => {
    if (isActive && library.status === 'idle') {
      void library.load(false);
    }
  }, [isActive, library.status, library.load]);

  const removedModules = findRemovedLibraryModules(localModules, library.modules);

  const handleSyncAll = async () => {
    if (isSyncing || library.isRefreshing) return;
    setIsSyncing(true);
    setFeedback(null);
    try {
      const freshModules = await library.load(true);
      if (!freshModules || freshModules.length === 0) return;
      const summary = onSyncLibrary(freshModules);
      setFeedback(
        formatSyncResultRu(
          summary.addedCount,
          summary.updatedCount,
          summary.removedCount
        )
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleImportSingle = (mod: FormulaModule) => {
    const isExisting = findMatchingModuleIndex(localModules, mod) >= 0;
    onImportModules([{ ...mod, source: 'library' }]);
    setFeedback(
      isExisting
        ? `Модуль «${mod.title}» обновлён`
        : `Модуль «${mod.title}» добавлен`
    );
  };

  const handleDeleteRemovedSingle = (mod: FormulaModule) => {
    onDeleteModules([mod.id]);
    setFeedback(`Модуль «${mod.title}» удалён`);
  };

  const isBusy = isSyncing || library.isRefreshing;

  // Initial loading state (no cached modules yet)
  if (
    (library.status === 'loading' || library.status === 'idle') &&
    library.modules.length === 0
  ) {
    return (
      <div
        data-testid="library-loading-state"
        className="flex-1 min-h-0 flex flex-col gap-3"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="flex items-center shrink-0">
          <div className="h-[40px] w-full rounded-[10px] bg-black/[0.06] dark:bg-white/[0.06] animate-pulse" />
        </div>

        <div className="flex items-center gap-2 text-xs text-[#63625E] dark:text-[#9E9C94] px-0.5 shrink-0">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
          <span>Загружаем библиотеку модулей…</span>
        </div>

        <div className="space-y-2.5 flex-1 min-h-0 overflow-hidden">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-[12px] studio-surface p-3.5 space-y-2.5 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-4 w-44 rounded-[6px] bg-black/[0.07] dark:bg-white/[0.08]" />
                <div className="h-5 w-16 rounded-[6px] bg-black/[0.05] dark:bg-white/[0.06]" />
              </div>
              <div className="h-3 w-32 rounded-[5px] bg-black/[0.05] dark:bg-white/[0.06]" />
              <div className="h-3 w-full rounded-[5px] bg-black/[0.04] dark:bg-white/[0.05]" />
              <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.05] flex items-center justify-between">
                <div className="h-4 w-28 rounded-[5px] bg-black/[0.04] dark:bg-white/[0.05]" />
                <div className="h-8 w-24 rounded-[8px] bg-black/[0.06] dark:bg-white/[0.07]" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Error state (no cached modules available)
  if (library.status === 'error' && library.modules.length === 0) {
    return (
      <div
        data-testid="library-error-state"
        className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-4 py-8 rounded-[12px] recessed-well"
        role="alert"
      >
        <div className="w-10 h-10 rounded-[10px] bg-rose-500/10 text-[#E11D48] dark:text-[#F43F5E] flex items-center justify-center mb-3">
          <AlertCircle className="w-5 h-5" />
        </div>
        <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F2F0E8] mb-1">
          Не удалось загрузить библиотеку
        </h3>
        <p className="text-xs text-[#63625E] dark:text-[#9E9C94] max-w-[340px] leading-relaxed mb-4">
          {library.error ||
            'Проверьте подключение к интернету и попробуйте снова.'}
        </p>
        <button
          type="button"
          onClick={() => {
            void handleSyncAll();
          }}
          disabled={isBusy}
          data-testid="library-retry-btn"
          className="btn-ink inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-[10px] text-xs font-semibold cursor-pointer disabled:opacity-65"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 shrink-0 ${isBusy ? 'animate-spin' : ''}`}
          />
          <span>Повторить</span>
        </button>
      </div>
    );
  }

  // Empty catalog fallback
  if (library.modules.length === 0) {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-4 py-8 rounded-[12px] recessed-well">
        <Layers className="w-6 h-6 text-[#9C9A92] dark:text-[#5E5D58] mb-2" />
        <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mb-4">
          В библиотеке пока нет доступных модулей.
        </p>
        <button
          type="button"
          onClick={() => {
            void handleSyncAll();
          }}
          disabled={isBusy}
          data-testid="library-sync-btn"
          className="btn-ink inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 rounded-[10px] text-xs font-semibold cursor-pointer disabled:opacity-65"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 shrink-0 ${isBusy ? 'animate-spin' : ''}`}
          />
          <span>Синхронизировать библиотеку</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="library-catalog-panel"
      className="flex-1 min-h-0 flex flex-col gap-3"
    >
      {/* Top Action Bar: Single Unified Sync Button (Refresh + Load/Update + Remove) */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={() => {
            void handleSyncAll();
          }}
          disabled={isBusy}
          data-testid="library-sync-btn"
          aria-label="Синхронизировать библиотеку: обновить список, загрузить новые и удалить отсутствующие модули"
          title="Обновить список из библиотеки, загрузить новые и удалить отсутствующие модули"
          className="btn-ink w-full inline-flex items-center justify-center gap-2 min-h-[42px] md:min-h-[40px] px-4 rounded-[10px] text-xs font-semibold whitespace-nowrap disabled:opacity-65 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 shrink-0 ${isBusy ? 'animate-spin' : ''}`}
          />
          <span className="truncate">
            {isBusy
              ? 'Синхронизация…'
              : `Синхронизировать библиотеку (${library.modules.length})`}
          </span>
        </button>
      </div>

      {/* Inline Refresh Error (when stale cache is shown) */}
      {library.error && (
        <div
          role="alert"
          className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 rounded-[10px] bg-rose-500/10 text-[#E11D48] dark:text-[#F43F5E] text-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-snug">{library.error}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleSyncAll();
            }}
            disabled={isBusy}
            className="text-xs font-semibold underline shrink-0 cursor-pointer disabled:opacity-60"
          >
            Повторить
          </button>
        </div>
      )}

      {/* Non-intrusive Sync / Import / Delete Confirmation */}
      {feedback && (
        <div
          role="status"
          data-testid="library-import-feedback"
          className="shrink-0 flex items-center gap-2 px-3.5 py-2.5 rounded-[10px] bg-emerald-500/10 text-[#059669] dark:text-[#10B981] text-xs font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="leading-snug">{feedback}</span>
        </div>
      )}

      {/* Scrollable Catalog Cards (+ Removed-from-Library Modules) */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar space-y-2.5 px-1 pt-0.5 pb-1.5 -mx-1">
        {removedModules.length > 0 && (
          <div
            data-testid="library-removed-section"
            className="space-y-2 pb-1"
          >
            <div className="px-0.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-[#E11D48] dark:text-[#F43F5E]">
              <span>Больше нет в библиотеке ({removedModules.length})</span>
            </div>

            {removedModules.map((mod) => {
              const modTags = normalizeTags(mod.tags);

              return (
                <article
                  key={mod.id}
                  data-testid={`library-removed-card-${mod.id}`}
                  className="rounded-[12px] studio-surface ring-1 ring-rose-500/20 p-3.5 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2.5 min-w-0">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold leading-snug text-[#141413] dark:text-[#F2F0E8] break-words select-text">
                        {mod.title}
                      </h3>
                      {mod.category && (
                        <div className="text-[11px] text-[#63625E] dark:text-[#9E9C94] mt-0.5 truncate select-text">
                          {mod.category}
                        </div>
                      )}
                    </div>

                    <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#080807] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] whitespace-nowrap shrink-0">
                      {formatFormulaCountRu(mod.formulas.length)}
                    </span>
                  </div>

                  {mod.description && (
                    <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mt-2 leading-relaxed line-clamp-2 select-text">
                      {mod.description}
                    </p>
                  )}

                  <div className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                      {modTags.length > 0 ? (
                        modTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center px-1.5 py-0.5 rounded-[5px] bg-[#ECEAE4]/80 dark:bg-[#1D1D1B] text-[11px] text-[#63625E] dark:text-[#9E9C94] leading-tight"
                          >
                            {tag}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                          Без тегов
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <span
                        data-testid={`library-status-removed-${mod.id}`}
                        className="inline-flex items-center gap-1 h-[32px] px-2.5 rounded-[8px] bg-rose-500/10 text-[#E11D48] dark:text-[#F43F5E] text-[11px] font-semibold whitespace-nowrap"
                      >
                        <span>Нет в библиотеке</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteRemovedSingle(mod)}
                        data-testid={`library-remove-btn-${mod.id}`}
                        aria-label={`Удалить модуль ${mod.title}`}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 rounded-[8px] text-xs font-semibold text-[#E11D48] dark:text-[#F43F5E] bg-rose-500/[0.08] border border-rose-500/20 hover:bg-rose-500/[0.14] active:scale-[0.97] transition-[background-color,transform] duration-120 ease-[cubic-bezier(0.23,1,0.32,1)] whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Удалить</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {library.modules.map((mod) => {
          const isAdded = findMatchingModuleIndex(localModules, mod) >= 0;
          const modTags = normalizeTags(mod.tags);

          return (
            <article
              key={mod.id}
              data-testid={`library-module-card-${mod.id}`}
              className="rounded-[12px] studio-surface p-3.5 min-w-0"
            >
              {/* Card Top Row: Title + Category + Formula Count */}
              <div className="flex items-start justify-between gap-2.5 min-w-0">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold leading-snug text-[#141413] dark:text-[#F2F0E8] break-words select-text">
                    {mod.title}
                  </h3>
                  {mod.category && (
                    <div className="text-[11px] text-[#63625E] dark:text-[#9E9C94] mt-0.5 truncate select-text">
                      {mod.category}
                    </div>
                  )}
                </div>

                <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#080807] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] whitespace-nowrap shrink-0">
                  {formatFormulaCountRu(mod.formulas.length)}
                </span>
              </div>

              {/* Description */}
              {mod.description && (
                <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mt-2 leading-relaxed line-clamp-2 select-text">
                  {mod.description}
                </p>
              )}

              {/* Bottom Row: Tags + Status / Action */}
              <div className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                  {modTags.length > 0 ? (
                    modTags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center px-1.5 py-0.5 rounded-[5px] bg-[#ECEAE4]/80 dark:bg-[#1D1D1B] text-[11px] text-[#63625E] dark:text-[#9E9C94] leading-tight"
                      >
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                      Без тегов
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  {isAdded ? (
                    <>
                      <span
                        data-testid={`library-status-added-${mod.id}`}
                        className="inline-flex items-center gap-1 h-[32px] px-2.5 rounded-[8px] bg-emerald-500/10 text-[#059669] dark:text-[#10B981] text-[11px] font-semibold whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Добавлен</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleImportSingle(mod)}
                        data-testid={`library-update-btn-${mod.id}`}
                        aria-label={`Обновить модуль ${mod.title}`}
                        className="tactile-key inline-flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 rounded-[8px] text-xs font-medium whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3 text-[#63625E] dark:text-[#9E9C94] shrink-0" />
                        <span>Обновить</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleImportSingle(mod)}
                      data-testid={`library-add-btn-${mod.id}`}
                      aria-label={`Добавить модуль ${mod.title}`}
                      className="tactile-key inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 rounded-[8px] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                      <span>Добавить</span>
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
