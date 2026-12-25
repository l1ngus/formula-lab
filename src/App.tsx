import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Brain,
  Cpu,
  Layers,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { LIBRARY_GIST_URL } from './config/librarySource';
import { DEFAULT_MODULES } from './data/defaultModules';
import {
  DifficultyMode,
  FormulaItem,
  FormulaModule,
  TrainingMode,
} from './types/formula';
import { SrsRating, SrsSettings, SrsStoreState } from './types/srs';
import { ModuleDashboardView } from './components/ModuleDashboardView';
import { TrainerView } from './components/TrainerView';
import { FormulaConstructorView } from './components/FormulaConstructorView';
import { LibraryModal } from './components/LibraryModal';
import {
  LibrarySessionState,
  LibrarySyncSummary,
} from './components/LibraryCatalogPanel';
import { SrsOverviewView } from './components/SrsOverviewView';
import {
  SrsRateCardResult,
  SrsSessionView,
  SrsUndoRecord,
} from './components/SrsSessionView';
import {
  applySrsRating,
  buildSrsQueue,
  createDefaultSrsStoreState,
  mergeSrsStores,
  pruneSrsCardsForModules,
  reconcileSrsSelectedModules,
  remapSrsStoreModuleIds,
  removeModulesFromSrsDaily,
  revertSrsRating,
  sanitizeSrsStoreState,
} from './utils/fsrs';
import { fetchModulesFromGist } from './utils/gistLibrary';
import {
  syncThemeColorMeta,
  useMobileKeyboardOpen,
} from './utils/mobileViewport';
import {
  mergeImportedModules,
  syncLibraryModules,
  tagMatchingLibraryModules,
} from './utils/moduleIO';
import { normalizeTags } from './utils/moduleTags';

const STORAGE_KEYS = {
  MODULES: 'formulalab_modules_v2',
  THEME: 'formulalab_theme_v1',
  DIFFICULTY: 'formulalab_difficulty_v1',
  TRAINING_MODE: 'formulalab_training_mode_v1',
  SRS_STORE: 'formulalab_srs_v1',
  SRS_SELECTED: 'formulalab_srs_selected_v1',
};

type ActiveScreen =
  | 'dashboard'
  | 'trainer'
  | 'constructor'
  | 'srs-overview'
  | 'srs-session';

export default function App() {
  // 1. Theme state (dark by default, persisted in localStorage)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore storage errors
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    syncThemeColorMeta(theme);
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // 2. Modules state (starts empty by default, persisted in localStorage)
  const [modules, setModules] = useState<FormulaModule[]>(() => {
    try {
      localStorage.removeItem('formulalab_modules_v1');
      localStorage.removeItem('formulalab_progress_v1');
      localStorage.removeItem('formulalab_progress_v2');
      const saved = localStorage.getItem(STORAGE_KEYS.MODULES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map((mod: FormulaModule) => ({
            ...mod,
            tags: normalizeTags(mod.tags),
          }));
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_MODULES;
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.MODULES, JSON.stringify(modules));
    } catch {
      // ignore
    }
  }, [modules]);

  // 3. Training mode state ('flashcards' | 'builder')
  const [trainingMode, setTrainingMode] = useState<TrainingMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.TRAINING_MODE);
      if (saved === 'flashcards' || saved === 'builder') return saved;
    } catch {
      // ignore
    }
    return 'flashcards';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.TRAINING_MODE, trainingMode);
    } catch {
      // ignore
    }
  }, [trainingMode]);

  // 4. Difficulty mode state ('basic' | 'hard', used in 'builder' mode)
  const [difficulty, setDifficulty] = useState<DifficultyMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.DIFFICULTY);
      if (saved === 'basic' || saved === 'hard') return saved;
    } catch {
      // ignore
    }
    return 'basic';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DIFFICULTY, difficulty);
    } catch {
      // ignore
    }
  }, [difficulty]);

  // 4b. FSRS Spaced Repetition state (persisted in localStorage)
  const [srsStore, setSrsStore] = useState<SrsStoreState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SRS_STORE);
      if (saved) {
        const sanitized = sanitizeSrsStoreState(JSON.parse(saved));
        if (sanitized) return sanitized;
      }
    } catch {
      // ignore
    }
    return createDefaultSrsStoreState();
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SRS_STORE, JSON.stringify(srsStore));
    } catch {
      // ignore
    }
  }, [srsStore]);

  // 4c. Selected modules for SRS multi-module review (persisted in localStorage)
  const [selectedSrsModuleIds, setSelectedSrsModuleIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SRS_SELECTED);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')) {
          const validSet = new Set(modules.map((m) => m.id));
          return parsed.filter((id) => validSet.has(id));
        }
      }
    } catch {
      // ignore
    }
    return modules.map((m) => m.id);
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.SRS_SELECTED,
        JSON.stringify(selectedSrsModuleIds)
      );
    } catch {
      // ignore
    }
  }, [selectedSrsModuleIds]);

  const prevModuleIdsRef = useRef<string[]>(modules.map((m) => m.id));
  useEffect(() => {
    const prevIds = prevModuleIdsRef.current;
    const nextIds = modules.map((m) => m.id);
    const changed =
      prevIds.length !== nextIds.length ||
      prevIds.some((id, idx) => id !== nextIds[idx]);
    if (changed) {
      setSelectedSrsModuleIds((curr) =>
        reconcileSrsSelectedModules(curr, prevIds, modules)
      );
      prevModuleIdsRef.current = nextIds;
    }
  }, [modules]);

  // 5. Navigation state
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('dashboard');
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    () => modules[0]?.id || ''
  );
  const [srsScopeModuleId, setSrsScopeModuleId] = useState<string | undefined>(
    undefined
  );
  const [srsScopeModuleIds, setSrsScopeModuleIds] = useState<string[] | undefined>(
    undefined
  );
  const [srsInitialExtraReviewQuota, setSrsInitialExtraReviewQuota] =
    useState<number>(0);
  const [initialFormulaIndex, setInitialFormulaIndex] = useState<number>(0);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const isMobileKeyboardOpen = useMobileKeyboardOpen();

  // 6. Gist Library session cache & modal state
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState<boolean>(false);
  const [libraryStatus, setLibraryStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'error'
  >('idle');
  const [libraryModules, setLibraryModules] = useState<FormulaModule[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [isLibraryRefreshing, setIsLibraryRefreshing] =
    useState<boolean>(false);
  const modulesRef = useRef(modules);
  modulesRef.current = modules;
  const lastImportModuleIdMapRef = useRef<Record<string, string>>({});
  const libraryModulesRef = useRef(libraryModules);
  libraryModulesRef.current = libraryModules;
  const libraryAbortRef = useRef<AbortController | null>(null);
  const libraryStatusRef = useRef(libraryStatus);
  libraryStatusRef.current = libraryStatus;

  const loadLibrary = useCallback(
    async (force = false): Promise<FormulaModule[] | null> => {
      if (!force && libraryStatusRef.current === 'loaded') {
        return libraryModulesRef.current;
      }

      libraryAbortRef.current?.abort();
      const controller = new AbortController();
      libraryAbortRef.current = controller;

      if (force && libraryStatusRef.current === 'loaded') {
        setIsLibraryRefreshing(true);
      } else {
        setLibraryStatus('loading');
      }
      setLibraryError(null);

      try {
        const fetched = await fetchModulesFromGist(
          LIBRARY_GIST_URL,
          controller.signal
        );
        if (controller.signal.aborted) return null;
        setLibraryModules(fetched);
        setLibraryStatus('loaded');
        setLibraryError(null);
        setModules((prev) => tagMatchingLibraryModules(prev, fetched));
        return fetched;
      } catch (err) {
        if (controller.signal.aborted) return null;
        const message =
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить библиотеку. Проверьте подключение к интернету.';
        setLibraryError(message);
        if (libraryStatusRef.current !== 'loaded') {
          setLibraryStatus('error');
        }
        return null;
      } finally {
        if (libraryAbortRef.current === controller) {
          libraryAbortRef.current = null;
          setIsLibraryRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      libraryAbortRef.current?.abort();
    };
  }, []);

  const librarySession = useMemo<LibrarySessionState>(
    () => ({
      status: libraryStatus,
      modules: libraryModules,
      error: libraryError,
      isRefreshing: isLibraryRefreshing,
      load: loadLibrary,
    }),
    [
      libraryStatus,
      libraryModules,
      libraryError,
      isLibraryRefreshing,
      loadLibrary,
    ]
  );

  // Share-link trigger: ?import=library opens the Library modal once and clears query param
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('import') === 'library') {
      setActiveScreen('dashboard');
      setIsLibraryModalOpen(true);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Reset scroll position when switching primary screens so mobile document scroll
  // and desktop workspace always start cleanly below the header.
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0 });
    }
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [activeScreen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setActiveScreen('constructor');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStartModule = (
    moduleId: string,
    formulaIndex = 0,
    mode?: TrainingMode
  ) => {
    setSelectedModuleId(moduleId);
    setInitialFormulaIndex(formulaIndex);
    if (mode) {
      setTrainingMode(mode);
    }
    setActiveScreen('trainer');
  };

  const handleOpenConstructor = (moduleId?: string) => {
    if (moduleId) {
      setSelectedModuleId(moduleId);
    }
    setActiveScreen('constructor');
  };

  const handleCreateModule = (newMod: FormulaModule) => {
    setModules((prev) => [...prev, newMod]);
    setSelectedModuleId(newMod.id);
  };

  const handleImportModules = (imported: FormulaModule[]) => {
    const currentModules = modulesRef.current;
    const moduleIdMap: Record<string, string> = {};
    for (const imp of imported) {
      const matched = currentModules.find(
        (m) =>
          m.id === imp.id ||
          m.title.trim().toLowerCase() === imp.title.trim().toLowerCase()
      );
      if (matched && matched.id !== imp.id) {
        moduleIdMap[imp.id] = matched.id;
      }
    }
    lastImportModuleIdMapRef.current = moduleIdMap;

    let focusModuleId: string | undefined;
    const { modules: merged } = mergeImportedModules(currentModules, imported);
    if (imported[0]) {
      const matched = merged.find(
        (m) =>
          m.id === imported[0].id ||
          m.title.trim().toLowerCase() ===
            imported[0].title.trim().toLowerCase()
      );
      focusModuleId = matched?.id;
    }
    modulesRef.current = merged;
    setModules(merged);
    setSrsStore((prev) => pruneSrsCardsForModules(prev, merged));

    if (focusModuleId) {
      setSelectedModuleId(focusModuleId);
    } else if (imported[0]?.id) {
      setSelectedModuleId(imported[0].id);
    }
  };

  const handleUpdateModuleMeta = (
    moduleId: string,
    title: string,
    category: string,
    description: string,
    tags: string[]
  ) => {
    const cleanTags = normalizeTags(tags);
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId
          ? { ...m, title, category, description, tags: cleanTags }
          : m
      )
    );
  };

  const handleDeleteModules = useCallback((moduleIds: string[]) => {
    if (moduleIds.length === 0) return;
    const removeSet = new Set(moduleIds);
    setModules((prev) => {
      const remaining = prev.filter((m) => !removeSet.has(m.id));
      setSelectedModuleId((currSelected) =>
        removeSet.has(currSelected)
          ? remaining[0]?.id || ''
          : currSelected
      );
      return remaining;
    });
    setSrsStore((prev) => {
      const nextCards = Object.fromEntries(
        Object.entries(prev.cards).filter(([, c]) => !removeSet.has(c.moduleId))
      );
      const nextDaily = removeModulesFromSrsDaily(prev.daily, moduleIds);
      const cardsChanged = Object.keys(nextCards).length !== Object.keys(prev.cards).length;
      if (!cardsChanged && nextDaily === prev.daily) return prev;
      return {
        ...prev,
        cards: nextCards,
        daily: nextDaily,
      };
    });
  }, []);

  const handleDeleteModule = useCallback(
    (moduleId: string) => {
      handleDeleteModules([moduleId]);
    },
    [handleDeleteModules]
  );

  const handleSyncLibraryModules = useCallback(
    (remoteModules: FormulaModule[]): LibrarySyncSummary => {
      if (remoteModules.length === 0) {
        return { addedCount: 0, updatedCount: 0, removedCount: 0 };
      }
      const result = syncLibraryModules(modulesRef.current, remoteModules);
      modulesRef.current = result.modules;
      setModules(result.modules);

      setSelectedModuleId((curr) => {
        if (result.modules.some((m) => m.id === curr)) return curr;
        return result.modules[0]?.id || '';
      });

      setSrsStore((prev) => pruneSrsCardsForModules(prev, result.modules));

      return {
        addedCount: result.addedCount,
        updatedCount: result.updatedCount,
        removedCount: result.removedCount,
      };
    },
    []
  );

  const handleSaveFormulaToModule = (
    moduleId: string,
    formula: FormulaItem
  ) => {
    setModules((prev) =>
      prev.map((m) => {
        if (m.id !== moduleId) return m;
        const exists = m.formulas.some((f) => f.id === formula.id);
        const updatedFormulas = exists
          ? m.formulas.map((f) => (f.id === formula.id ? formula : f))
          : [...m.formulas, formula];
        return { ...m, formulas: updatedFormulas };
      })
    );
  };

  const handleDeleteFormulaFromModule = (
    moduleId: string,
    formulaId: string
  ) => {
    setModules((prev) =>
      prev.map((m) =>
        m.id === moduleId
          ? { ...m, formulas: m.formulas.filter((f) => f.id !== formulaId) }
          : m
      )
    );
    const key = `${moduleId}::${formulaId}`;
    setSrsStore((prev) => {
      if (!prev.cards[key]) return prev;
      const nextCards = { ...prev.cards };
      delete nextCards[key];
      return {
        ...prev,
        cards: nextCards,
      };
    });
  };

  // SRS Actions
  const handleStartSrs = (
    moduleId?: string,
    moduleIds?: string[],
    initialExtraReviewQuota?: number
  ) => {
    setSrsScopeModuleId(moduleId);
    setSrsScopeModuleIds(moduleId ? undefined : moduleIds);
    setSrsInitialExtraReviewQuota(
      Math.max(0, Math.floor(initialExtraReviewQuota ?? 0))
    );
    setActiveScreen('srs-session');
  };

  const srsStoreRef = useRef(srsStore);
  srsStoreRef.current = srsStore;

  const commitSrsStore = useCallback((nextStore: SrsStoreState): SrsStoreState => {
    srsStoreRef.current = nextStore;
    setSrsStore(nextStore);
    return nextStore;
  }, []);

  const handleRateSrsCard = useCallback(
    (
      moduleId: string,
      formulaId: string,
      rating: SrsRating,
      nowMs: number
    ): SrsRateCardResult => {
      const res = applySrsRating(
        srsStoreRef.current,
        moduleId,
        formulaId,
        rating,
        nowMs
      );
      const nextStore = commitSrsStore(res.nextStore);
      return {
        record: {
          key: res.updatedCard.key,
          previousCard: res.previousCard,
          wasNewCard: res.wasNewCard,
          wasReviewCard: res.wasReviewCard,
          rating,
          ratedAtMs: nowMs,
        },
        nextStore,
      };
    },
    [commitSrsStore]
  );

  const handleUndoSrsRating = useCallback(
    (record: SrsUndoRecord): SrsStoreState => {
      const nextStore = revertSrsRating(
        srsStoreRef.current,
        record.key,
        record.previousCard,
        record.wasNewCard,
        record.wasReviewCard,
        record.ratedAtMs
      );
      return commitSrsStore(nextStore);
    },
    [commitSrsStore]
  );

  const handleUpdateSrsSettings = useCallback(
    (nextSettings: SrsSettings) => {
      commitSrsStore({
        ...srsStoreRef.current,
        settings: nextSettings,
      });
    },
    [commitSrsStore]
  );

  const handleResetSrsProgress = useCallback(
    (targetModuleIds?: string | string[]): SrsStoreState => {
      const prev = srsStoreRef.current;
      if (!targetModuleIds) {
        return commitSrsStore({
          ...prev,
          cards: {},
          daily: {},
        });
      }
      const targetIds = Array.isArray(targetModuleIds)
        ? targetModuleIds
        : [targetModuleIds];
      const targetSet = new Set(targetIds);
      const nextCards = Object.fromEntries(
        Object.entries(prev.cards).filter(([, c]) => !targetSet.has(c.moduleId))
      );
      return commitSrsStore({
        ...prev,
        cards: nextCards,
        daily: removeModulesFromSrsDaily(prev.daily, targetIds),
      });
    },
    [commitSrsStore]
  );

  const handleImportSrs = useCallback((importedSrs: SrsStoreState) => {
    const moduleIdMap = lastImportModuleIdMapRef.current;
    lastImportModuleIdMapRef.current = {};
    const remapped = remapSrsStoreModuleIds(importedSrs, moduleIdMap);
    setSrsStore((prev) => {
      const isUntouched =
        Object.keys(prev.cards).length === 0 &&
        Object.keys(prev.daily).length === 0;
      const merged = mergeSrsStores(prev, remapped, isUntouched);
      return pruneSrsCardsForModules(merged, modulesRef.current);
    });
  }, []);

  const [srsBadgeTick, setSrsBadgeTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSrsBadgeTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const globalSrsNowMs = useMemo(
    () => Date.now(),
    [modules, srsStore, selectedSrsModuleIds, srsBadgeTick]
  );

  const globalSrsDueCount = useMemo(
    () =>
      buildSrsQueue(modules, srsStore, {
        moduleIds: selectedSrsModuleIds,
        nowMs: globalSrsNowMs,
      }).summary.totalDueToday,
    [modules, srsStore, selectedSrsModuleIds, globalSrsNowMs]
  );

  const activeModule =
    modules.find((m) => m.id === selectedModuleId) || modules[0];

  return (
    <>
      <div className="min-h-screen min-h-dvh md:h-dvh md:overflow-hidden flex flex-col md:flex-row bg-[#F6F5F1] text-[#141413] dark:bg-[#0C0C0B] dark:text-[#F2F0E8] transition-colors duration-150">
      {/* =====================================================================
          DESKTOP SIDEBAR (>= 768px, Tactile Scientific Studio chrome, 256px)
         ===================================================================== */}
      <aside
        aria-label="Боковая панель навигации"
        data-testid="desktop-sidebar"
        className="hidden md:flex md:flex-col w-[256px] shrink-0 h-dvh bg-[#F6F5F1]/82 dark:bg-[#121211]/82 backdrop-blur-xl backdrop-saturate-150 border-r border-black/[0.06] dark:border-white/[0.07] select-none"
      >
        {/* Brand Header */}
        <div className="h-[52px] px-4 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={() => setActiveScreen('dashboard')}
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-[#141413] dark:text-[#F2F0E8] whitespace-nowrap active:scale-[0.98] transition-transform duration-120"
          >
            <span className="relative w-7 h-7 rounded-[8px] bg-[#0B0C0E] flex items-center justify-center shadow-[0_0_12px_1px_rgba(255,255,255,0.22),0_0_4px_rgba(255,255,255,0.16)] shrink-0 overflow-hidden">
              <img
                src="/pwa-192x192.png?v=2"
                alt=""
                aria-hidden="true"
                width={28}
                height={28}
                className="w-full h-full object-cover select-none pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[8px] backdrop-blur-[2px] [mask-image:radial-gradient(circle_at_center,transparent_54%,black_100%)] shadow-[inset_0_0_5px_1px_rgba(255,255,255,0.18)]"
              />
            </span>
            <span>FormulaLab</span>
          </button>
        </div>

        {/* Primary Navigation Links */}
        <div className="p-3 space-y-1 shrink-0">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-[#9C9A92] dark:text-[#5E5D58]">
            Разделы
          </div>
          <nav className="space-y-1" aria-label="Основная навигация">
            <button
              type="button"
              onClick={() => setActiveScreen('dashboard')}
              className={`w-full h-[38px] px-2.5 rounded-[8px] text-xs font-medium flex items-center justify-between transition-[background-color,color,box-shadow,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                activeScreen === 'dashboard'
                  ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.08)]'
                  : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Layers
                  className={`w-4 h-4 shrink-0 ${
                    activeScreen === 'dashboard'
                      ? 'text-[#2563EB] dark:text-[#3B82F6]'
                      : 'text-[#9C9A92] dark:text-[#5E5D58]'
                  }`}
                />
                <span>Модули</span>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-mono-tabular ${
                  activeScreen === 'dashboard'
                    ? 'bg-[#ECEAE4] dark:bg-[#080807] text-[#141413] dark:text-[#F2F0E8]'
                    : 'text-[#9C9A92] dark:text-[#5E5D58]'
                }`}
              >
                {modules.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('srs-overview')}
              data-testid="nav-srs-btn"
              className={`w-full h-[38px] px-2.5 rounded-[8px] text-xs font-medium flex items-center justify-between transition-[background-color,color,box-shadow,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                activeScreen === 'srs-overview' || activeScreen === 'srs-session'
                  ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.08)]'
                  : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <Brain
                  className={`w-4 h-4 shrink-0 ${
                    activeScreen === 'srs-overview' ||
                    activeScreen === 'srs-session'
                      ? 'text-[#059669] dark:text-[#10B981]'
                      : 'text-[#9C9A92] dark:text-[#5E5D58]'
                  }`}
                />
                <span>Повторение</span>
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-[6px] text-[11px] font-mono-tabular ${
                  activeScreen === 'srs-overview' ||
                  activeScreen === 'srs-session'
                    ? 'bg-[#ECEAE4] dark:bg-[#080807] text-[#141413] dark:text-[#F2F0E8]'
                    : globalSrsDueCount > 0
                      ? 'text-[#059669] dark:text-[#10B981]'
                      : 'text-[#9C9A92] dark:text-[#5E5D58]'
                }`}
              >
                {globalSrsDueCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveScreen('constructor')}
              className={`w-full h-[38px] px-2.5 rounded-[8px] text-xs font-medium flex items-center justify-between transition-[background-color,color,box-shadow,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                activeScreen === 'constructor'
                  ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06),0_0_0_1px_rgba(0,0,0,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.5),0_0_0_1px_rgba(255,255,255,0.08)]'
                  : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                <SlidersHorizontal
                  className={`w-4 h-4 shrink-0 ${
                    activeScreen === 'constructor'
                      ? 'text-[#D97706] dark:text-[#F59E0B]'
                      : 'text-[#9C9A92] dark:text-[#5E5D58]'
                  }`}
                />
                <span>Конструктор</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[6px] text-[10px] font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                ⌘E
              </span>
            </button>
          </nav>
        </div>

        {/* Quick Module Selector in Sidebar */}
        <div className="px-3 py-2 flex-1 min-h-0 flex flex-col border-t border-black/[0.06] dark:border-white/[0.06]">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#9C9A92] dark:text-[#5E5D58] flex items-center justify-between">
            <span>Учебные модули</span>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-0.5 pr-0.5">
            {modules.map((mod) => {
              const isSelected = mod.id === activeModule?.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    setSelectedModuleId(mod.id);
                  }}
                  className={`w-full h-[36px] px-2.5 rounded-[8px] text-xs flex items-center justify-between gap-2 transition-[background-color,color,transform] duration-140 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.99] ${
                    isSelected
                      ? 'bg-[#ECEAE4] dark:bg-[#1D1D1B] font-semibold text-[#141413] dark:text-[#F2F0E8]'
                      : 'text-[#63625E] dark:text-[#9E9C94] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <BookOpen
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected
                          ? 'text-[#2563EB] dark:text-[#3B82F6]'
                          : 'text-[#9C9A92] dark:text-[#5E5D58]'
                      }`}
                    />
                    <span className="truncate">{mod.title}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded-[6px] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94] shrink-0">
                    {mod.formulas.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Sidebar Controls: Theme */}
        <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={
              theme === 'dark'
                ? 'Переключить на светлую тему'
                : 'Переключить на тёмную тему'
            }
            className="tactile-key w-full h-[36px] px-3 rounded-[8px] text-xs font-medium flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                  <span>Светлая тема</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                  <span>Тёмная тема</span>
                </>
              )}
            </span>
            <Cpu className="w-3.5 h-3.5 text-[#9C9A92] dark:text-[#5E5D58]" />
          </button>
        </div>
      </aside>

      {/* =====================================================================
          MAIN SCROLLABLE CONTENT AREA
          - Mobile (< 768px): Native document scroll (window), offset cleanly below
            safe-area-inset-top (no fixed top header) and cleared above the floating tab bar.
          - Desktop (>= 768px): Fixed h-dvh internal scroll container (unchanged).
         ===================================================================== */}
      <main
        ref={mainScrollRef}
        className={`flex-1 min-w-0 w-full overflow-x-clip md:h-dvh md:overflow-y-auto custom-scrollbar pt-[var(--safe-top)] ${
          activeScreen === 'trainer' || activeScreen === 'srs-session'
            ? 'pb-[max(16px,var(--safe-bottom))]'
            : 'pb-[var(--mobile-tabbar-clearance)]'
        } pl-[var(--safe-left)] pr-[var(--safe-right)] md:pt-0 md:pb-0 md:pl-0 md:pr-0`}
      >
        <div className="max-w-[1000px] mx-auto w-full min-w-0">
          {activeScreen === 'dashboard' && (
            <ModuleDashboardView
              modules={modules}
              selectedModuleId={activeModule?.id}
              onSelectModule={setSelectedModuleId}
              theme={theme}
              onToggleTheme={() =>
                setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
              }
              difficulty={difficulty}
              trainingMode={trainingMode}
              onChangeTrainingMode={setTrainingMode}
              onStartModule={handleStartModule}
              onOpenConstructor={handleOpenConstructor}
              onImportModules={handleImportModules}
              onSyncLibrary={handleSyncLibraryModules}
              onDeleteModules={handleDeleteModules}
              onOpenLibrary={() => setIsLibraryModalOpen(true)}
              library={librarySession}
              onUpdateModuleMeta={handleUpdateModuleMeta}
              onDeleteModule={handleDeleteModule}
              srsStore={srsStore}
              onStartSrs={handleStartSrs}
              onImportSrs={handleImportSrs}
            />
          )}

          {activeScreen === 'trainer' && activeModule && (
            <TrainerView
              module={activeModule}
              initialFormulaIndex={initialFormulaIndex}
              trainingMode={trainingMode}
              onChangeTrainingMode={setTrainingMode}
              difficulty={difficulty}
              onChangeDifficulty={setDifficulty}
              onBackToModules={() => setActiveScreen('dashboard')}
              onOpenConstructorForModule={(mId) => handleOpenConstructor(mId)}
            />
          )}

          {activeScreen === 'srs-overview' && (
            <SrsOverviewView
              modules={modules}
              srsStore={srsStore}
              selectedModuleIds={selectedSrsModuleIds}
              onChangeSelectedModuleIds={setSelectedSrsModuleIds}
              onStartSrsSession={handleStartSrs}
              onUpdateSettings={handleUpdateSrsSettings}
              onResetProgress={handleResetSrsProgress}
            />
          )}

          {activeScreen === 'srs-session' && (
            <SrsSessionView
              modules={modules}
              scopeModuleId={srsScopeModuleId}
              scopeModuleIds={srsScopeModuleIds}
              initialExtraReviewQuota={srsInitialExtraReviewQuota}
              srsStore={srsStore}
              onRateCard={handleRateSrsCard}
              onUndoRating={handleUndoSrsRating}
              onUpdateSettings={handleUpdateSrsSettings}
              onResetProgress={handleResetSrsProgress}
              onBackToModules={() => setActiveScreen('dashboard')}
              onOpenOverview={() => setActiveScreen('srs-overview')}
            />
          )}

          {activeScreen === 'constructor' && (
            <FormulaConstructorView
              modules={modules}
              initialModuleId={selectedModuleId}
              onSaveFormulaToModule={handleSaveFormulaToModule}
              onDeleteFormulaFromModule={handleDeleteFormulaFromModule}
              onCreateModule={handleCreateModule}
              onStartTrainingModule={(mId) => handleStartModule(mId, 0)}
              onBackToModules={() => setActiveScreen('dashboard')}
            />
          )}
        </div>
      </main>
    </div>

      {/* =====================================================================
          MOBILE FLOATING OVAL TAB BAR (< 768px, Apple Liquid Glass capsule)
          Portaled directly into document.body so position: fixed stays anchored
          to the real viewport with zero transformed ancestors, and hides smoothly
          while the mobile virtual keyboard is open.
         ===================================================================== */}
      {typeof document !== 'undefined' &&
        activeScreen !== 'trainer' &&
        activeScreen !== 'srs-session' &&
        createPortal(
          <div
            data-testid="mobile-tab-bar-dock"
            data-keyboard-open={isMobileKeyboardOpen ? 'true' : 'false'}
            aria-hidden={isMobileKeyboardOpen || undefined}
            className="md:hidden mobile-tabbar-dock z-40 pointer-events-none flex justify-center"
          >
            <nav
              aria-label="Мобильная навигация"
              data-testid="mobile-tab-bar"
              className="pointer-events-auto relative w-full max-w-[318px] h-[var(--mobile-tabbar-height)] p-[4px] rounded-full apple-tab-bar grid grid-cols-3 items-center select-none"
            >
              {/* Sliding concentric active capsule */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[4px] bottom-[4px] left-[4px] rounded-full apple-tab-pill"
                style={{
                  width: 'calc((100% - 8px) / 3)',
                  transform: `translateX(${
                    activeScreen === 'srs-overview'
                      ? 100
                      : activeScreen === 'constructor'
                        ? 200
                        : 0
                  }%)`,
                }}
              />

              <button
                type="button"
                tabIndex={isMobileKeyboardOpen ? -1 : 0}
                onClick={() => setActiveScreen('dashboard')}
                aria-current={activeScreen === 'dashboard' ? 'page' : undefined}
                className={`relative z-10 h-full min-h-[42px] px-1 rounded-full flex flex-col items-center justify-center gap-[3px] whitespace-nowrap active:scale-[0.95] transition-[color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  activeScreen === 'dashboard'
                    ? 'text-[#141413] dark:text-[#F2F0E8] font-semibold'
                    : 'text-[#63625E] dark:text-[#9E9C94] font-medium'
                }`}
              >
                <Layers
                  className={`w-[19px] h-[19px] shrink-0 transition-colors duration-150 ${
                    activeScreen === 'dashboard'
                      ? 'text-[#2563EB] dark:text-[#3B82F6]'
                      : ''
                  }`}
                  strokeWidth={activeScreen === 'dashboard' ? 2.25 : 1.9}
                />
                <span className="text-[10px] leading-none tracking-[-0.01em] truncate max-w-full">
                  Модули
                </span>
              </button>

              <button
                type="button"
                tabIndex={isMobileKeyboardOpen ? -1 : 0}
                onClick={() => setActiveScreen('srs-overview')}
                data-testid="mobile-nav-srs-btn"
                aria-current={activeScreen === 'srs-overview' ? 'page' : undefined}
                className={`relative z-10 h-full min-h-[42px] px-1 rounded-full flex flex-col items-center justify-center gap-[3px] whitespace-nowrap active:scale-[0.95] transition-[color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  activeScreen === 'srs-overview'
                    ? 'text-[#141413] dark:text-[#F2F0E8] font-semibold'
                    : 'text-[#63625E] dark:text-[#9E9C94] font-medium'
                }`}
              >
                <Brain
                  className={`w-[19px] h-[19px] shrink-0 transition-colors duration-150 ${
                    activeScreen === 'srs-overview'
                      ? 'text-[#059669] dark:text-[#10B981]'
                      : ''
                  }`}
                  strokeWidth={activeScreen === 'srs-overview' ? 2.25 : 1.9}
                />
                <span className="text-[10px] leading-none tracking-[-0.01em] truncate max-w-full">
                  {globalSrsDueCount > 0
                    ? `Повтор (${globalSrsDueCount})`
                    : 'Повтор'}
                </span>
              </button>

              <button
                type="button"
                tabIndex={isMobileKeyboardOpen ? -1 : 0}
                onClick={() => setActiveScreen('constructor')}
                aria-current={activeScreen === 'constructor' ? 'page' : undefined}
                className={`relative z-10 h-full min-h-[42px] px-1 rounded-full flex flex-col items-center justify-center gap-[3px] whitespace-nowrap active:scale-[0.95] transition-[color,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  activeScreen === 'constructor'
                    ? 'text-[#141413] dark:text-[#F2F0E8] font-semibold'
                    : 'text-[#63625E] dark:text-[#9E9C94] font-medium'
                }`}
              >
                <SlidersHorizontal
                  className={`w-[19px] h-[19px] shrink-0 transition-colors duration-150 ${
                    activeScreen === 'constructor'
                      ? 'text-[#D97706] dark:text-[#F59E0B]'
                      : ''
                  }`}
                  strokeWidth={activeScreen === 'constructor' ? 2.25 : 1.9}
                />
                <span className="text-[10px] leading-none tracking-[-0.01em] truncate max-w-full">
                  Конструктор
                </span>
              </button>
            </nav>
          </div>,
          document.body
        )}
      <LibraryModal
        isOpen={isLibraryModalOpen}
        onClose={() => setIsLibraryModalOpen(false)}
        localModules={modules}
        library={librarySession}
        onImportModules={handleImportModules}
        onSyncLibrary={handleSyncLibraryModules}
        onDeleteModules={handleDeleteModules}
      />
    </>
  );
}
