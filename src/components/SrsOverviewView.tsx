import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FormulaModule } from '../types/formula';
import { SrsSettings, SrsStoreState } from '../types/srs';
import {
  areAllVisibleModulesSelected,
  buildSrsQueue,
} from '../utils/fsrs';
import {
  extractTagSummaries,
  filterModulesBySearchAndTag,
  getTagKey,
} from '../utils/moduleTags';
import { SrsSettingsModal } from './SrsSettingsModal';

interface SrsOverviewViewProps {
  modules: FormulaModule[];
  srsStore: SrsStoreState;
  selectedModuleIds: string[];
  onChangeSelectedModuleIds: (nextIds: string[]) => void;
  onStartSrsSession: (
    moduleId?: string,
    moduleIds?: string[],
    initialExtraReviewQuota?: number
  ) => void;
  onUpdateSettings: (next: SrsSettings) => void;
  onResetProgress: (moduleIds?: string | string[]) => void;
}

export const SrsOverviewView: React.FC<SrsOverviewViewProps> = ({
  modules,
  srsStore,
  selectedModuleIds,
  onChangeSelectedModuleIds,
  onStartSrsSession,
  onUpdateSettings,
  onResetProgress,
}) => {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);

  const tagStripRef = useRef<HTMLDivElement | null>(null);
  const [tagScrollFade, setTagScrollFade] = useState<{
    left: boolean;
    right: boolean;
  }>({ left: false, right: false });

  useEffect(() => {
    const id = window.setInterval(() => setNowTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = useMemo(() => Date.now(), [modules, srsStore, nowTick]);

  const tagSummaries = useMemo(() => extractTagSummaries(modules), [modules]);

  const effectiveSelectedTag = useMemo(() => {
    if (!selectedTag) return null;
    const key = getTagKey(selectedTag);
    return tagSummaries.some((t) => t.key === key) ? selectedTag : null;
  }, [selectedTag, tagSummaries]);

  const visibleModules = useMemo(
    () => filterModulesBySearchAndTag(modules, '', effectiveSelectedTag),
    [modules, effectiveSelectedTag]
  );

  const selectedSet = useMemo(() => new Set(selectedModuleIds), [selectedModuleIds]);
  const visibleModuleIds = useMemo(
    () => visibleModules.map((m) => m.id),
    [visibleModules]
  );
  const visibleModuleIdSet = useMemo(
    () => new Set(visibleModuleIds),
    [visibleModuleIds]
  );
  const visibleSelectedModuleIds = useMemo(
    () => selectedModuleIds.filter((id) => visibleModuleIdSet.has(id)),
    [selectedModuleIds, visibleModuleIdSet]
  );
  const allVisibleSelected = useMemo(
    () => areAllVisibleModulesSelected(visibleModuleIds, selectedModuleIds),
    [visibleModuleIds, selectedModuleIds]
  );

  const selectedQueue = useMemo(
    () =>
      buildSrsQueue(modules, srsStore, {
        moduleIds: visibleSelectedModuleIds,
        nowMs,
      }),
    [modules, srsStore, visibleSelectedModuleIds, nowMs]
  );

  const moduleRows = useMemo(
    () =>
      visibleModules.map((mod) => {
        const q = buildSrsQueue(modules, srsStore, {
          moduleId: mod.id,
          nowMs,
          ignoreDailyLimits: true,
        });
        return {
          module: mod,
          summary: q.summary,
        };
      }),
    [modules, visibleModules, srsStore, nowMs]
  );

  const updateTagScrollFade = () => {
    const el = tagStripRef.current;
    if (!el) return;
    const hasLeft = el.scrollLeft > 4;
    const hasRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setTagScrollFade((prev) =>
      prev.left === hasLeft && prev.right === hasRight
        ? prev
        : { left: hasLeft, right: hasRight }
    );
  };

  useEffect(() => {
    updateTagScrollFade();
    const handleResize = () => updateTagScrollFade();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [tagSummaries]);

  const handleToggleTagFilter = (tagLabel: string) => {
    setSelectedTag((prev) =>
      prev && getTagKey(prev) === getTagKey(tagLabel) ? null : tagLabel
    );
  };

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      onChangeSelectedModuleIds(
        selectedModuleIds.filter((id) => !visibleModuleIdSet.has(id))
      );
    } else {
      const nextSet = new Set(selectedModuleIds);
      for (const id of visibleModuleIds) {
        nextSet.add(id);
      }
      onChangeSelectedModuleIds(Array.from(nextSet));
    }
  };

  const handleToggleModuleSelection = (moduleId: string) => {
    if (selectedSet.has(moduleId)) {
      onChangeSelectedModuleIds(selectedModuleIds.filter((id) => id !== moduleId));
    } else {
      onChangeSelectedModuleIds([...selectedModuleIds, moduleId]);
    }
  };

  const handleClearSelection = () => {
    if (!effectiveSelectedTag) {
      onChangeSelectedModuleIds([]);
      return;
    }
    onChangeSelectedModuleIds(
      selectedModuleIds.filter((id) => !visibleModuleIdSet.has(id))
    );
  };

  const handleStartSelected = (initialExtraReviewQuota?: number) => {
    if (visibleSelectedModuleIds.length === 0) return;
    if (visibleSelectedModuleIds.length === 1) {
      onStartSrsSession(
        visibleSelectedModuleIds[0],
        undefined,
        initialExtraReviewQuota
      );
    } else if (visibleSelectedModuleIds.length === modules.length) {
      onStartSrsSession(undefined, undefined, initialExtraReviewQuota);
    } else {
      onStartSrsSession(
        undefined,
        visibleSelectedModuleIds,
        initialExtraReviewQuota
      );
    }
  };

  const dueReviewsAndLearning =
    selectedQueue.summary.dueReviewCount +
    selectedQueue.summary.dueLearningCount +
    selectedQueue.summary.waitingLearningCount;

  const visibleSelectedCount = visibleSelectedModuleIds.length;
  const deferredReviewCount = selectedQueue.summary.deferredReviewCount;

  return (
    <div
      data-testid="srs-overview-view"
      className="pt-2.5 pb-4 sm:py-6 px-3 sm:px-6 w-full min-w-0 space-y-3 sm:space-y-4 overflow-x-clip"
    >
      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-[19px] sm:text-2xl font-bold tracking-tight leading-tight text-[#141413] dark:text-[#F2F0E8] truncate">
          Повторение
        </h1>

        <button
          type="button"
          onClick={() => setIsSettingsOpen(true)}
          data-testid="srs-overview-settings-btn"
          aria-label="Настройки FSRS"
          title="Настройки FSRS"
          className="tactile-key inline-flex items-center justify-center gap-1.5 min-w-[38px] min-h-[38px] px-2.5 sm:px-3 rounded-[10px] text-xs font-medium shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
          <span className="hidden sm:inline">Настройки</span>
        </button>
      </div>

      {/* Compact Summary Card (reflects selected modules) */}
      <section className="rounded-[12px] md:rounded-[14px] studio-surface p-3.5 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5 sm:gap-5">
          <div className="min-w-0">
            <div className="grid grid-cols-3 gap-3 sm:gap-8 min-w-0">
              <div>
                <div className="text-[11px] text-[#63625E] dark:text-[#9E9C94]">
                  На повтор
                </div>
                <div
                  data-testid="srs-overview-due-count"
                  className="text-lg sm:text-2xl font-bold font-mono-tabular text-[#059669] dark:text-[#10B981]"
                >
                  {dueReviewsAndLearning}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[#63625E] dark:text-[#9E9C94]">
                  Новых
                </div>
                <div
                  data-testid="srs-overview-new-count"
                  className="text-lg sm:text-2xl font-bold font-mono-tabular text-[#2563EB] dark:text-[#3B82F6]"
                >
                  {selectedQueue.summary.availableNewCount}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-[#63625E] dark:text-[#9E9C94]">
                  В памяти
                </div>
                <div className="text-lg sm:text-2xl font-bold font-mono-tabular text-[#141413] dark:text-[#F2F0E8]">
                  {selectedQueue.summary.learnedCount}
                  <span className="text-xs font-normal text-[#9C9A92] dark:text-[#5E5D58]">
                    /{selectedQueue.summary.totalCards}
                  </span>
                </div>
              </div>
            </div>

            {deferredReviewCount > 0 && (
              <p
                data-testid="srs-overview-deferred-note"
                className="mt-2 text-[11px] text-[#D97706] dark:text-[#F59E0B]"
              >
                Просрочено ещё {deferredReviewCount} — сверх дневного лимита повторений
              </p>
            )}
          </div>

          <div className="shrink-0 flex flex-col items-stretch sm:items-end">
            {visibleSelectedCount === 0 ? (
              <button
                type="button"
                data-testid="srs-overview-start-all"
                disabled
                className="tactile-key min-h-[40px] sm:min-h-[42px] px-4 py-2 rounded-[10px] text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap opacity-45 pointer-events-none"
              >
                <span>Выберите модули</span>
              </button>
            ) : selectedQueue.summary.totalDueToday > 0 ? (
              <button
                type="button"
                data-testid="srs-overview-start-all"
                onClick={() => handleStartSelected()}
                className="btn-ink min-h-[42px] sm:min-h-[44px] px-5 py-2 rounded-[10px] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
                <span>Начать ({selectedQueue.summary.totalDueToday})</span>
              </button>
            ) : deferredReviewCount > 0 ? (
              <button
                type="button"
                data-testid="srs-overview-start-all"
                onClick={() => handleStartSelected(deferredReviewCount)}
                className="btn-ink min-h-[42px] sm:min-h-[44px] px-5 py-2 rounded-[10px] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Сверх лимита ({deferredReviewCount})</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="srs-overview-start-all"
                disabled={selectedQueue.summary.totalCards === 0}
                onClick={() => handleStartSelected()}
                className="tactile-key min-h-[40px] sm:min-h-[42px] px-4 py-2 rounded-[10px] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
              >
                <CheckCircle2 className="w-4 h-4 text-[#059669] dark:text-[#10B981] shrink-0" />
                <span>
                  {selectedQueue.summary.totalCards === 0
                    ? 'Нет формул'
                    : 'Всё пройдено'}
                </span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Modules Selection & Tag Filter */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#63625E] dark:text-[#9E9C94] min-w-0">
            <span>Модули</span>
            {modules.length > 0 && (
              <span className="font-mono-tabular text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                {visibleSelectedCount}/{visibleModules.length}
              </span>
            )}
          </div>

          {modules.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              {visibleModules.length > 0 && (
                <button
                  type="button"
                  data-testid="srs-select-all-btn"
                  onClick={handleToggleSelectAllVisible}
                  className="tactile-key h-[30px] px-2.5 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                  <span>{allVisibleSelected ? 'Снять выбор' : 'Выбрать все'}</span>
                </button>
              )}

              <button
                type="button"
                data-testid="srs-clear-selection-btn"
                disabled={visibleSelectedCount === 0}
                onClick={handleClearSelection}
                className="tactile-key h-[30px] px-2.5 rounded-[7px] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
              >
                <X className="w-3.5 h-3.5 text-[#63625E] dark:text-[#9E9C94] shrink-0" />
                <span>Очистить</span>
              </button>
            </div>
          )}
        </div>

        {/* Tag Filter Strip (matching Modules page) */}
        {tagSummaries.length > 0 && (
          <div className="relative -mx-3 sm:mx-0">
            <div
              ref={tagStripRef}
              onScroll={updateTagScrollFade}
              role="group"
              aria-label="Фильтр модулей по тегам"
              data-testid="srs-tags-bar"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 sm:px-0 py-0.5 scroll-smooth"
            >
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                aria-pressed={effectiveSelectedTag === null}
                data-testid="srs-tag-filter-all"
                className={`inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[8px] text-xs whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] cursor-pointer ${
                  effectiveSelectedTag === null
                    ? 'btn-ink font-semibold'
                    : 'bg-[#ECEAE4]/85 dark:bg-[#181816] text-[#63625E] dark:text-[#9E9C94] border border-black/[0.06] dark:border-white/[0.07] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                }`}
              >
                <span>Все</span>
                <span
                  className={`text-[10px] font-mono-tabular ${
                    effectiveSelectedTag === null
                      ? 'opacity-75'
                      : 'text-[#9C9A92] dark:text-[#5E5D58]'
                  }`}
                >
                  {modules.length}
                </span>
              </button>

              {tagSummaries.map((tag) => {
                const isActive =
                  effectiveSelectedTag !== null &&
                  getTagKey(effectiveSelectedTag) === tag.key;
                return (
                  <button
                    key={tag.key}
                    type="button"
                    onClick={() => handleToggleTagFilter(tag.label)}
                    aria-pressed={isActive}
                    data-testid={`srs-tag-filter-${tag.key}`}
                    className={`inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[8px] text-xs whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] cursor-pointer ${
                      isActive
                        ? 'btn-ink font-semibold'
                        : 'bg-[#ECEAE4]/85 dark:bg-[#181816] text-[#63625E] dark:text-[#9E9C94] border border-black/[0.06] dark:border-white/[0.07] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                    }`}
                  >
                    <span>{tag.label}</span>
                    {tag.count > 1 && (
                      <span
                        className={`text-[10px] font-mono-tabular ${
                          isActive
                            ? 'opacity-75'
                            : 'text-[#9C9A92] dark:text-[#5E5D58]'
                        }`}
                      >
                        {tag.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {tagScrollFade.left && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r from-[#F6F5F1] dark:from-[#0C0C0B] to-transparent"
              />
            )}
            {tagScrollFade.right && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[#F6F5F1] dark:from-[#0C0C0B] to-transparent"
              />
            )}
          </div>
        )}

        {modules.length === 0 ? (
          <div className="rounded-[12px] md:rounded-[14px] studio-surface p-6 text-center text-xs text-[#63625E] dark:text-[#9E9C94]">
            Модулей пока нет.
          </div>
        ) : visibleModules.length === 0 ? (
          <div className="rounded-[12px] md:rounded-[14px] studio-surface p-6 text-center text-xs text-[#63625E] dark:text-[#9E9C94]">
            Нет модулей с тегом «{effectiveSelectedTag}».
          </div>
        ) : (
          <div className="rounded-[12px] md:rounded-[14px] studio-surface overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            {moduleRows.map(({ module, summary }) => {
              const dueCount =
                summary.dueReviewCount +
                summary.dueLearningCount +
                summary.waitingLearningCount;
              const isChecked = selectedSet.has(module.id);

              return (
                <div
                  key={module.id}
                  data-testid={`srs-module-row-${module.id}`}
                  className="px-3 py-2 sm:px-4 sm:py-2.5 flex items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isChecked}
                    data-testid={`srs-module-check-${module.id}`}
                    onClick={() => handleToggleModuleSelection(module.id)}
                    className="flex-1 min-w-0 min-h-[42px] flex items-center gap-2.5 text-left active:scale-[0.99] transition-transform duration-120 cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className={`w-[20px] h-[20px] rounded-[6px] border flex items-center justify-center shrink-0 transition-[background-color,border-color,box-shadow] duration-140 ${
                        isChecked
                          ? 'bg-[#2563EB] dark:bg-[#3B82F6] border-[#2563EB] dark:border-[#3B82F6] text-white shadow-[0_1px_2px_rgba(37,99,235,0.3)]'
                          : 'border-black/20 dark:border-white/20 bg-black/[0.03] dark:bg-white/[0.04]'
                      }`}
                    >
                      {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                    </span>

                    <div className="min-w-0">
                      <div
                        className={`text-[13px] sm:text-sm font-semibold truncate transition-colors duration-140 ${
                          isChecked
                            ? 'text-[#141413] dark:text-[#F2F0E8]'
                            : 'text-[#63625E] dark:text-[#9E9C94]'
                        }`}
                      >
                        {module.title}
                      </div>
                      <div
                        className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] mt-0.5"
                        title="Всего в модуле; дневные лимиты применяются к общей очереди"
                      >
                        <span className="text-[#2563EB] dark:text-[#3B82F6]">
                          Новых: {summary.availableNewCount}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#059669] dark:text-[#10B981]">
                          Повтор: {dueCount}
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={summary.totalCards === 0}
                    data-testid={`srs-overview-start-${module.id}`}
                    onClick={() => onStartSrsSession(module.id)}
                    aria-label={
                      summary.totalDueToday > 0
                        ? `Начать сессию модуля ${module.title} (${summary.totalDueToday})`
                        : `Открыть повторение модуля ${module.title}`
                    }
                    title={
                      summary.totalDueToday > 0
                        ? `Начать (${summary.totalDueToday})`
                        : 'Открыть'
                    }
                    className={`w-[36px] h-[36px] rounded-[8px] inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                      summary.totalDueToday > 0 ? 'btn-ink' : 'tactile-key'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <SrsSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={srsStore.settings}
        onUpdateSettings={onUpdateSettings}
        onResetProgress={() => onResetProgress(undefined)}
      />
    </div>
  );
};
