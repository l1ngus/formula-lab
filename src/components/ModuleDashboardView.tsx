import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Edit3,
  FileJson,
  Grid2X2,
  Layers,
  Library,
  Moon,
  MoreHorizontal,
  Plus,
  Search,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DifficultyMode,
  FormulaModule,
  TrainingMode,
} from '../types/formula';
import { SrsStoreState } from '../types/srs';
import { buildSrsQueue } from '../utils/fsrs';
import { formatFormulaCountRu } from '../utils/formulaEngine';
import {
  appendTags,
  extractTagSummaries,
  filterModulesBySearchAndTag,
  getTagKey,
  normalizeTags,
} from '../utils/moduleTags';
import { ImportExportSheet } from './ImportExportSheet';
import {
  LibrarySessionState,
  LibrarySyncSummary,
} from './LibraryCatalogPanel';
import { ResponsiveModal } from './ResponsiveModal';

interface ModuleDashboardViewProps {
  modules: FormulaModule[];
  selectedModuleId?: string;
  onSelectModule?: (moduleId: string) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  difficulty: DifficultyMode;
  trainingMode: TrainingMode;
  onChangeTrainingMode: (mode: TrainingMode) => void;
  onStartModule: (
    moduleId: string,
    formulaIndex?: number,
    mode?: TrainingMode
  ) => void;
  onOpenConstructor: (moduleId?: string) => void;
  onImportModules: (imported: FormulaModule[]) => void;
  onSyncLibrary: (remoteModules: FormulaModule[]) => LibrarySyncSummary;
  onDeleteModules: (moduleIds: string[]) => void;
  onOpenLibrary: () => void;
  library: LibrarySessionState;
  onUpdateModuleMeta: (
    moduleId: string,
    title: string,
    category: string,
    description: string,
    tags: string[]
  ) => void;
  onDeleteModule: (moduleId: string) => void;
  srsStore: SrsStoreState;
  onStartSrs: (moduleId?: string) => void;
  onImportSrs?: (srs: SrsStoreState) => void;
}

export const ModuleDashboardView: React.FC<ModuleDashboardViewProps> = ({
  modules,
  theme,
  onToggleTheme,
  onStartModule,
  onOpenConstructor,
  onImportModules,
  onSyncLibrary,
  onDeleteModules,
  onOpenLibrary,
  library,
  onUpdateModuleMeta,
  onDeleteModule,
  srsStore,
  onStartSrs,
  onImportSrs,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [isCreatingModalOpen, setIsCreatingModalOpen] = useState<boolean>(false);
  const [editingModule, setEditingModule] = useState<FormulaModule | null>(null);
  const [actionSheetModule, setActionSheetModule] = useState<FormulaModule | null>(
    null
  );

  // Form state for create/edit modal
  const [formTitle, setFormTitle] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('Физика · 10–11 класс');
  const [formDescription, setFormDescription] = useState<string>('');
  const [formTags, setFormTags] = useState<string[]>([]);
  const [tagDraftInput, setTagDraftInput] = useState<string>('');

  // Import / Export modal state
  const [isIOPanelOpen, setIsIOPanelOpen] = useState<boolean>(false);

  // Horizontal tag strip overflow fade detection
  const tagStripRef = useRef<HTMLDivElement | null>(null);
  const [tagScrollFade, setTagScrollFade] = useState<{
    left: boolean;
    right: boolean;
  }>({ left: false, right: false });

  const tagSummaries = useMemo(() => extractTagSummaries(modules), [modules]);

  // If the currently selected tag no longer exists on any module, reset cleanly
  const effectiveSelectedTag = useMemo(() => {
    if (!selectedTag) return null;
    const key = getTagKey(selectedTag);
    return tagSummaries.some((t) => t.key === key) ? selectedTag : null;
  }, [selectedTag, tagSummaries]);

  const filteredModules = useMemo(
    () =>
      filterModulesBySearchAndTag(modules, searchQuery, effectiveSelectedTag),
    [modules, searchQuery, effectiveSelectedTag]
  );

  const totalFormulas = useMemo(
    () => modules.reduce((acc, m) => acc + m.formulas.length, 0),
    [modules]
  );

  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNowTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = useMemo(() => Date.now(), [modules, srsStore, nowTick]);

  const moduleSrsDueMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const mod of modules) {
      map[mod.id] = buildSrsQueue(modules, srsStore, {
        moduleId: mod.id,
        nowMs,
        ignoreDailyLimits: true,
      }).summary.totalDueToday;
    }
    return map;
  }, [modules, srsStore, nowMs]);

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

  const suggestedTagsForModal = useMemo(() => {
    const activeKeys = new Set(formTags.map((t) => getTagKey(t)));
    return tagSummaries
      .filter((t) => !activeKeys.has(t.key))
      .slice(0, 8);
  }, [tagSummaries, formTags]);

  const openEditModal = (mod: FormulaModule) => {
    setEditingModule(mod);
    setFormTitle(mod.title);
    setFormCategory(mod.category);
    setFormDescription(mod.description);
    setFormTags(normalizeTags(mod.tags));
    setTagDraftInput('');
    setActionSheetModule(null);
    setIsIOPanelOpen(false);
    setIsCreatingModalOpen(true);
  };

  const commitDraftTag = () => {
    if (!tagDraftInput.trim()) return;
    setFormTags((prev) => appendTags(prev, tagDraftInput));
    setTagDraftInput('');
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      if (tagDraftInput.trim()) {
        e.preventDefault();
        commitDraftTag();
      } else if (e.key === ',') {
        e.preventDefault();
      }
    } else if (e.key === 'Backspace' && !tagDraftInput && formTags.length > 0) {
      setFormTags((prev) => prev.slice(0, -1));
    }
  };

  const handleRemoveFormTag = (tagToRemove: string) => {
    const key = getTagKey(tagToRemove);
    setFormTags((prev) => prev.filter((t) => getTagKey(t) !== key));
  };

  const handleModalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;

    const finalTags = tagDraftInput.trim()
      ? appendTags(formTags, tagDraftInput)
      : normalizeTags(formTags);

    const resolvedCategory =
      formCategory.trim() || finalTags[0] || 'Физика · 10–11 класс';

    if (editingModule) {
      onUpdateModuleMeta(
        editingModule.id,
        formTitle.trim(),
        resolvedCategory,
        formDescription.trim(),
        finalTags
      );
    }
    setIsCreatingModalOpen(false);
    setEditingModule(null);
    setTagDraftInput('');
  };

  const handleToggleTagFilter = (tagLabel: string) => {
    setSelectedTag((prev) =>
      prev && getTagKey(prev) === getTagKey(tagLabel) ? null : tagLabel
    );
  };

  const hasActiveFilter = Boolean(searchQuery.trim() || effectiveSelectedTag);

  return (
    <div className="pt-3 pb-4 sm:py-7 px-3 sm:px-6 w-full min-w-0 overflow-x-clip">
      {/* =====================================================================
          TOP HEADER, ACTION BUTTONS & SEARCH BAR
          - Mobile (< 768px): Compact 2-row header with Theme Toggle in top row
          - Desktop (>= 768px): Single balanced toolbar row
         ===================================================================== */}
      <div className="flex flex-col gap-2.5 sm:gap-3 mb-3 sm:mb-4">
        {/* Row 1: Title + Count + Compact Actions (including mobile Theme Toggle) */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 select-text">
            <h1 className="text-[19px] sm:text-2xl font-bold tracking-tight leading-tight text-[#141413] dark:text-[#F2F0E8] truncate">
              <span className="sm:hidden">Модули</span>
              <span className="hidden sm:inline">Учебные модули</span>
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-[#63625E] dark:text-[#9E9C94] mt-0.5 font-mono-tabular">
              <span>
                {modules.length}{' '}
                {modules.length === 1
                  ? 'модуль'
                  : modules.length >= 2 && modules.length <= 4
                    ? 'модуля'
                    : 'модулей'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatFormulaCountRu(totalFormulas)}</span>
            </div>
          </div>

          {/* Right Action Cluster */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop inline Search */}
            <div className="relative hidden md:block w-56">
              <Search className="w-3.5 h-3.5 text-[#9C9A92] dark:text-[#5E5D58] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск модулей и тегов..."
                aria-label="Поиск по модулям, тегам или формулам"
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setIsIOPanelOpen(false);
                setIsCreatingModalOpen(false);
                setActionSheetModule(null);
                onOpenLibrary();
              }}
              data-testid="open-library-btn"
              title="Библиотека модулей"
              aria-label="Библиотека модулей"
              className="tactile-key inline-flex items-center justify-center gap-1.5 w-[40px] h-[40px] md:w-auto md:h-auto md:min-h-[38px] md:px-3 md:py-1.5 text-xs font-semibold rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Library className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
              <span className="hidden md:inline">Библиотека</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsIOPanelOpen((v) => !v);
                setIsCreatingModalOpen(false);
                setActionSheetModule(null);
              }}
              data-testid="toggle-io-panel-btn"
              title="Импорт и экспорт модулей (.json)"
              aria-label="Импорт и экспорт модулей"
              className={`tactile-key inline-flex items-center justify-center gap-1.5 min-w-[40px] md:min-w-0 min-h-[40px] md:min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-[10px] whitespace-nowrap shrink-0 cursor-pointer ${
                isIOPanelOpen
                  ? 'ring-2 ring-[#2563EB]/30 text-[#2563EB] dark:text-[#3B82F6]'
                  : ''
              }`}
            >
              <FileJson className="w-4 h-4 md:w-3.5 md:h-3.5 shrink-0" />
              <span className="hidden sm:inline">JSON</span>
            </button>

            {/* Mobile Theme Toggle (replaces removed mobile top header) */}
            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="mobile-theme-toggle"
              aria-label={
                theme === 'dark'
                  ? 'Переключить на светлую тему'
                  : 'Переключить на тёмную тему'
              }
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              className="md:hidden tactile-key inline-flex items-center justify-center w-[40px] h-[40px] rounded-[10px] shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#F59E0B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#2563EB]" />
              )}
            </button>
          </div>
        </div>

        {/* Row 2 (Mobile < 768px): Full-width Search Bar */}
        <div className="relative md:hidden">
          <Search className="w-4 h-4 text-[#9C9A92] dark:text-[#5E5D58] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по модулям, тегам, формулам..."
            aria-label="Поиск по модулям, тегам или формулам"
            className="w-full min-h-[40px] pl-9 pr-3 py-1.5 text-base rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
          />
        </div>

        {/* Row 3: Horizontally Scrollable Single-Select Tag Filter Bar */}
        {tagSummaries.length > 0 && (
          <div className="relative -mx-3 sm:mx-0">
            <div
              ref={tagStripRef}
              onScroll={updateTagScrollFade}
              role="group"
              aria-label="Фильтр модулей по тегам"
              data-testid="module-tags-bar"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 sm:px-0 py-0.5 scroll-smooth"
            >
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                aria-pressed={effectiveSelectedTag === null}
                data-testid="tag-filter-all"
                className={`inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] text-xs whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] cursor-pointer ${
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
                    data-testid={`tag-filter-${tag.key}`}
                    className={`inline-flex items-center gap-1.5 h-[32px] px-3 rounded-[8px] text-xs whitespace-nowrap shrink-0 transition-[background-color,color,border-color,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.97] cursor-pointer ${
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

            {/* Subtle Edge Fade Hints When Overflowing */}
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
      </div>

      {/* =====================================================================
          ADAPTIVE MODAL 1: IMPORT / EXPORT JSON
         ===================================================================== */}
      <ImportExportSheet
        isOpen={isIOPanelOpen}
        onClose={() => setIsIOPanelOpen(false)}
        modules={modules}
        onImportModules={onImportModules}
        onSyncLibrary={onSyncLibrary}
        onDeleteModules={onDeleteModules}
        srsStore={srsStore}
        onImportSrs={onImportSrs}
        library={library}
      />

      {/* =====================================================================
          ADAPTIVE MODAL 2: CREATE / EDIT MODULE (with Tag Editor)
         ===================================================================== */}
      <ResponsiveModal
        isOpen={isCreatingModalOpen}
        onClose={() => setIsCreatingModalOpen(false)}
        title={editingModule ? 'Редактировать модуль' : 'Новый модуль'}
        testId="module-form-modal"
      >
        <form onSubmit={handleModalSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="mod-title-input"
              className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1"
            >
              Название модуля *
            </label>
            <input
              id="mod-title-input"
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Напр., Динамика и законы Ньютона"
              className="w-full min-h-[44px] md:min-h-[38px] px-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
            />
          </div>

          {/* Tags Editor */}
          <div>
            <label
              htmlFor="mod-tags-input"
              className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1"
            >
              Теги
            </label>

            {formTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {formTags.map((tag) => (
                  <button
                    key={getTagKey(tag)}
                    type="button"
                    onClick={() => handleRemoveFormTag(tag)}
                    aria-label={`Удалить тег ${tag}`}
                    className="inline-flex items-center gap-1 h-[28px] pl-2.5 pr-2 rounded-[7px] bg-[#ECEAE4] dark:bg-[#1D1D1B] border border-black/[0.08] dark:border-white/[0.09] text-xs font-medium text-[#141413] dark:text-[#F2F0E8] hover:border-[#E11D48]/50 active:scale-[0.97] transition-[border-color,transform] duration-120 cursor-pointer"
                  >
                    <span>{tag}</span>
                    <X className="w-3 h-3 text-[#9C9A92] dark:text-[#5E5D58]" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Tag className="w-3.5 h-3.5 text-[#9C9A92] dark:text-[#5E5D58] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="mod-tags-input"
                  type="text"
                  value={tagDraftInput}
                  onChange={(e) => setTagDraftInput(e.target.value)}
                  onKeyDown={handleTagInputKeyDown}
                  placeholder="Напр., Механика, ЕГЭ (через запятую)"
                  className="w-full min-h-[44px] md:min-h-[38px] pl-8 pr-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
              </div>
              <button
                type="button"
                onClick={commitDraftTag}
                disabled={!tagDraftInput.trim()}
                aria-label="Добавить тег"
                className="tactile-key inline-flex items-center justify-center min-w-[44px] md:min-w-[38px] min-h-[44px] md:min-h-[38px] px-2.5 rounded-[10px] text-xs font-medium disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {suggestedTagsForModal.length > 0 && (
              <div className="mt-2">
                <span className="block text-[11px] text-[#9C9A92] dark:text-[#5E5D58] mb-1">
                  Существующие теги:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTagsForModal.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() =>
                        setFormTags((prev) => appendTags(prev, [s.label]))
                      }
                      className="inline-flex items-center gap-1 h-[28px] px-2.5 rounded-[7px] bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.07] text-[11px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] active:scale-[0.97] transition-[color,transform] duration-120 cursor-pointer"
                    >
                      <Plus className="w-2.5 h-2.5 opacity-60" />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="mod-desc-input"
              className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1"
            >
              Краткое описание
            </label>
            <textarea
              id="mod-desc-input"
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="О чём этот модуль..."
              className="w-full p-3 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsCreatingModalOpen(false)}
              className="tactile-key min-h-[44px] md:min-h-[36px] px-4 md:px-3.5 py-1.5 text-xs font-medium rounded-[8px]"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="btn-ink min-h-[44px] md:min-h-[36px] px-5 md:px-4 py-1.5 text-xs font-semibold rounded-[8px]"
            >
              Сохранить
            </button>
          </div>
        </form>
      </ResponsiveModal>

      {/* =====================================================================
          ADAPTIVE MODAL 3: MOBILE MODULE ACTIONS SHEET (⋯)
         ===================================================================== */}
      <ResponsiveModal
        isOpen={Boolean(actionSheetModule)}
        onClose={() => setActionSheetModule(null)}
        title={actionSheetModule?.title || 'Действия'}
        testId="module-actions-sheet"
      >
        {actionSheetModule && (
          <div className="space-y-3">
            <div className="text-xs text-[#63625E] dark:text-[#9E9C94] space-y-1">
              <div className="font-mono-tabular">
                {formatFormulaCountRu(actionSheetModule.formulas.length)}
                {actionSheetModule.tags && actionSheetModule.tags.length > 0 && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 opacity-50">
                      ·
                    </span>
                    <span className="font-sans">
                      {actionSheetModule.tags.join(', ')}
                    </span>
                  </>
                )}
              </div>
              {actionSheetModule.description && (
                <p className="leading-relaxed text-[#63625E] dark:text-[#9E9C94]">
                  {actionSheetModule.description}
                </p>
              )}
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const modId = actionSheetModule.id;
                  setActionSheetModule(null);
                  onOpenConstructor(modId);
                }}
                className="tactile-key w-full min-h-[46px] px-3.5 rounded-[10px] text-xs font-medium flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                <span>Добавить или изменить формулы</span>
              </button>

              <button
                type="button"
                onClick={() => openEditModal(actionSheetModule)}
                className="tactile-key w-full min-h-[46px] px-3.5 rounded-[10px] text-xs font-medium flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Edit3 className="w-4 h-4 text-[#63625E] dark:text-[#9E9C94] shrink-0" />
                <span>Редактировать название и теги</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const modId = actionSheetModule.id;
                  setActionSheetModule(null);
                  onDeleteModule(modId);
                }}
                className="w-full min-h-[46px] px-3.5 rounded-[10px] text-xs font-medium flex items-center gap-2.5 text-left text-[#E11D48] dark:text-[#F43F5E] bg-rose-500/[0.08] border border-rose-500/20 active:scale-[0.98] transition-transform duration-120 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Удалить модуль</span>
              </button>
            </div>
          </div>
        )}
      </ResponsiveModal>

      {/* =====================================================================
          EMPTY STATES
         ===================================================================== */}
      {modules.length === 0 ? (
        <div className="rounded-[14px] studio-surface p-10 text-center">
          <Layers className="w-6 h-6 text-[#9C9A92] dark:text-[#5E5D58] mx-auto mb-2" />
          <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mb-4">
            Модулей пока нет. Загрузите их из библиотеки или создайте в конструкторе.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenLibrary}
              className="btn-ink inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-[10px]"
            >
              <Library className="w-3.5 h-3.5 shrink-0" />
              <span>Библиотека модулей</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenConstructor()}
              className="tactile-key inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-[10px]"
            >
              <span>Открыть конструктор</span>
            </button>
          </div>
        </div>
      ) : filteredModules.length === 0 ? (
        <div className="rounded-[14px] studio-surface p-8 sm:p-10 text-center">
          <Layers className="w-6 h-6 text-[#9C9A92] dark:text-[#5E5D58] mx-auto mb-2" />
          <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mb-3">
            {searchQuery.trim() && effectiveSelectedTag
              ? `Нет модулей с тегом «${effectiveSelectedTag}» по запросу «${searchQuery.trim()}»`
              : effectiveSelectedTag
                ? `Нет модулей с тегом «${effectiveSelectedTag}»`
                : `Ничего не найдено по запросу «${searchQuery.trim()}»`}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedTag(null);
              }}
              className="text-xs font-medium text-[#2563EB] dark:text-[#3B82F6] hover:underline cursor-pointer"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        /* =================================================================
           MODULE LIST / GRID
           - Mobile (< 768px): Variant A Compact 2-Row Cards (~82–88px tall,
             5–6 modules fit per viewport)
           - Desktop (>= 768px): Spacious 2/3-Column Studio Cards
           ================================================================= */
        <div className="flex flex-col gap-2 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-4">
          {filteredModules.map((mod) => {
            const totalCount = mod.formulas.length;
            const modTags = normalizeTags(mod.tags);
            const modSrsDue = moduleSrsDueMap[mod.id] ?? 0;

            return (
              <article
                key={mod.id}
                data-testid={`module-card-${mod.id}`}
                className="rounded-[12px] md:rounded-[14px] studio-surface studio-card-hover px-3 py-2.5 md:p-5 overflow-hidden min-w-0"
              >
                {/* =========================================================
                    MOBILE COMPACT CARD (< 768px)
                    Row 1: Title + overflow menu (⋯)
                    Row 2: Formula count · tags
                    Row 3: 3-column mode bar (Карточки | Ячейки | SRS)
                   ========================================================= */}
                <div className="md:hidden">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <h2 className="text-[14px] font-bold leading-snug text-[#141413] dark:text-[#F2F0E8] truncate select-text">
                      {mod.title}
                    </h2>

                    <button
                      type="button"
                      onClick={() => setActionSheetModule(mod)}
                      data-testid={`module-actions-btn-${mod.id}`}
                      aria-label={`Действия с модулем ${mod.title}`}
                      className="inline-flex items-center justify-center w-9 h-9 -mr-1.5 -my-1.5 rounded-[8px] text-[#9C9A92] dark:text-[#5E5D58] active:bg-black/[0.06] dark:active:bg-white/[0.08] active:scale-[0.95] transition-[background-color,transform] duration-120 shrink-0 cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-1 text-[11px] text-[#63625E] dark:text-[#9E9C94] truncate select-text">
                    <span className="font-mono-tabular">
                      {formatFormulaCountRu(totalCount)}
                    </span>
                    {modTags.length > 0 && (
                      <>
                        <span aria-hidden="true" className="mx-1 opacity-55">
                          ·
                        </span>
                        <span>{modTags.join(', ')}</span>
                      </>
                    )}
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid={`mobile-start-flashcards-${mod.id}`}
                      onClick={() => onStartModule(mod.id, 0, 'flashcards')}
                      className="tactile-key inline-flex items-center justify-center gap-1 h-[34px] px-2 text-[11px] font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#63625E] dark:text-[#9E9C94] shrink-0" />
                      <span className="truncate">Карточки</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`mobile-start-builder-${mod.id}`}
                      onClick={() => onStartModule(mod.id, 0, 'builder')}
                      className="tactile-key inline-flex items-center justify-center gap-1 h-[34px] px-2 text-[11px] font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Grid2X2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                      <span className="truncate">Ячейки</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`mobile-start-srs-${mod.id}`}
                      onClick={() => onStartSrs(mod.id)}
                      title="Всего к повторению в модуле; дневные лимиты применяются в сессии"
                      className="tactile-key inline-flex items-center justify-center gap-1 h-[34px] px-2 text-[11px] font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Brain className="w-3.5 h-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
                      <span className="truncate">
                        {modSrsDue > 0 ? `SRS · ${modSrsDue}` : 'SRS'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* =========================================================
                    DESKTOP STUDIO CARD (>= 768px)
                   ========================================================= */}
                <div className="hidden md:flex md:flex-col md:justify-between md:h-full min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#080807] text-xs font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                        {formatFormulaCountRu(totalCount)}
                      </span>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenConstructor(mod.id)}
                          title="Добавить или изменить формулы"
                          aria-label={`Добавить формулу в ${mod.title}`}
                          className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] p-1.5 rounded-[6px] text-[#9C9A92] dark:text-[#5E5D58] hover:text-[#2563EB] dark:hover:text-[#3B82F6] hover:bg-[#ECEAE4]/60 dark:hover:bg-[#1D1D1B] active:scale-[0.96] transition-[background-color,color,transform] duration-120 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(mod)}
                          aria-label={`Редактировать модуль ${mod.title}`}
                          title="Редактировать"
                          className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] p-1.5 rounded-[6px] text-[#9C9A92] dark:text-[#5E5D58] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE4]/60 dark:hover:bg-[#1D1D1B] active:scale-[0.96] transition-[background-color,color,transform] duration-120 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteModule(mod.id)}
                          aria-label={`Удалить модуль ${mod.title}`}
                          title="Удалить модуль"
                          className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] p-1.5 rounded-[6px] text-[#9C9A92] dark:text-[#5E5D58] hover:text-[#E11D48] dark:hover:text-[#F43F5E] hover:bg-rose-500/10 active:scale-[0.96] transition-[background-color,color,transform] duration-120 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <h2 className="text-base font-bold text-[#141413] dark:text-[#F2F0E8] py-0.5 break-words select-text">
                      {mod.title}
                    </h2>

                    {mod.description && (
                      <p className="text-xs text-[#63625E] dark:text-[#9E9C94] mt-1 line-clamp-2 leading-relaxed select-text">
                        {mod.description}
                      </p>
                    )}

                    {modTags.length > 0 && (
                      <div className="mt-2 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-[#9C9A92] dark:text-[#5E5D58] select-text">
                        {modTags.map((tag, idx) => (
                          <React.Fragment key={getTagKey(tag)}>
                            {idx > 0 && <span aria-hidden="true">·</span>}
                            <button
                              type="button"
                              onClick={() => handleToggleTagFilter(tag)}
                              className="hover:text-[#2563EB] dark:hover:text-[#3B82F6] transition-colors cursor-pointer"
                            >
                              {tag}
                            </button>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Harmonious Tactile Mode Split Controls */}
                  <div className="mt-4 pt-3.5 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid={`start-flashcards-${mod.id}`}
                      onClick={() => onStartModule(mod.id, 0, 'flashcards')}
                      className="tactile-key inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Layers className="w-3.5 h-3.5 text-[#63625E] dark:text-[#9E9C94] shrink-0" />
                      <span className="truncate">Карточки</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`start-builder-${mod.id}`}
                      onClick={() => onStartModule(mod.id, 0, 'builder')}
                      className="tactile-key inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Grid2X2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                      <span className="truncate">Ячейки</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`start-srs-${mod.id}`}
                      onClick={() => onStartSrs(mod.id)}
                      title="Всего к повторению в модуле; дневные лимиты применяются в сессии"
                      className="tactile-key inline-flex items-center justify-center gap-1 min-h-[36px] px-2 py-1.5 text-xs font-medium rounded-[8px] whitespace-nowrap cursor-pointer min-w-0"
                    >
                      <Brain className="w-3.5 h-3.5 text-[#059669] dark:text-[#10B981] shrink-0" />
                      <span className="truncate">
                        {modSrsDue > 0 ? `SRS · ${modSrsDue}` : 'SRS'}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
          </div>
      )}
    </div>
  );
};
