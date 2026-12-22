import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Download,
  Upload,
} from 'lucide-react';
import { FormulaModule } from '../types/formula';
import { SrsStoreState } from '../types/srs';
import { formatFormulaCountRu } from '../utils/formulaEngine';
import {
  formatModulesSummaryRu,
  parseModulesImport,
  serializeModulesExport,
} from '../utils/moduleIO';
import { IOSSegmentedControl } from './ios/IOSPrimitives';
import {
  LibraryCatalogPanel,
  LibrarySessionState,
  LibrarySyncSummary,
} from './LibraryCatalogPanel';
import { ResponsiveModal } from './ResponsiveModal';

interface ImportExportSheetProps {
  isOpen: boolean;
  onClose: () => void;
  modules: FormulaModule[];
  onImportModules: (imported: FormulaModule[]) => void;
  onSyncLibrary?: (remoteModules: FormulaModule[]) => LibrarySyncSummary;
  onDeleteModules?: (moduleIds: string[]) => void;
  srsStore?: SrsStoreState;
  onImportSrs?: (srs: SrsStoreState) => void;
  library?: LibrarySessionState;
}

export const ImportExportSheet: React.FC<ImportExportSheetProps> = ({
  isOpen,
  onClose,
  modules,
  onImportModules,
  onSyncLibrary,
  onDeleteModules,
  srsStore,
  onImportSrs,
  library,
}) => {
  const [ioTab, setIoTab] = useState<'export' | 'import' | 'library'>('export');
  const [exportScope, setExportScope] = useState<string>('all');
  const [includeSrsInExport, setIncludeSrsInExport] = useState<boolean>(true);
  const [copiedExport, setCopiedExport] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [ioStatus, setIoStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const importTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const effectiveExportScope =
    exportScope === 'all' || modules.some((m) => m.id === exportScope)
      ? exportScope
      : 'all';

  const modulesToExport = useMemo(
    () =>
      effectiveExportScope === 'all'
        ? modules
        : modules.filter((m) => m.id === effectiveExportScope),
    [effectiveExportScope, modules]
  );

  const exportedSrsSlice = useMemo<SrsStoreState | undefined>(() => {
    if (!srsStore || !includeSrsInExport) return undefined;
    if (effectiveExportScope === 'all') return srsStore;
    const filteredCards = Object.fromEntries(
      Object.entries(srsStore.cards).filter(
        ([, card]) => card.moduleId === effectiveExportScope
      )
    );
    const filteredDaily = Object.fromEntries(
      Object.entries(srsStore.daily).flatMap(([dateKey, day]) => {
        const moduleActivity = day.modules?.[effectiveExportScope];
        if (!moduleActivity) return [];
        return [
          [
            dateKey,
            {
              date: day.date || dateKey,
              newCount: moduleActivity.newCount,
              reviewCount: moduleActivity.reviewCount,
              modules: { [effectiveExportScope]: moduleActivity },
            },
          ],
        ];
      })
    );
    return {
      ...srsStore,
      cards: filteredCards,
      daily: filteredDaily,
    };
  }, [srsStore, includeSrsInExport, effectiveExportScope]);

  const exportedJsonString = useMemo(
    () => serializeModulesExport(modulesToExport, exportedSrsSlice),
    [modulesToExport, exportedSrsSlice]
  );

  const exportTotalFormulas = useMemo(
    () => modulesToExport.reduce((acc, m) => acc + m.formulas.length, 0),
    [modulesToExport]
  );

  const liveImportPreview = useMemo(() => {
    if (!importJsonText.trim()) return null;
    const parsed = parseModulesImport(importJsonText);
    return parsed.ok
      ? { modules: parsed.modules, srsState: parsed.srsState }
      : null;
  }, [importJsonText]);

  const handleClose = () => {
    setIoStatus(null);
    setCopiedExport(false);
    setIsDraggingFile(false);
    onClose();
  };

  const handleDownloadExport = () => {
    const filenamePrefix =
      effectiveExportScope === 'all'
        ? 'formulalab-modules'
        : modulesToExport[0]?.title;
    const blob = new Blob([exportedJsonString], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (filenamePrefix || 'formulalab-modules')
      .toLowerCase()
      .replace(/[^a-zа-яё0-9-_]+/gi, '-');
    a.href = url;
    a.download = `${safeName}.formulalab.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(exportedJsonString);
      setCopiedExport(true);
      setTimeout(() => setCopiedExport(false), 2000);
    } catch {
      if (exportTextareaRef.current) {
        exportTextareaRef.current.select();
        try {
          document.execCommand('copy');
          setCopiedExport(true);
          setTimeout(() => setCopiedExport(false), 2000);
        } catch {
          // ignore
        }
      }
    }
  };

  const processImportedFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = parseModulesImport(content);
      if (res.ok) {
        onImportModules(res.modules);
        if (res.srsState && onImportSrs) {
          onImportSrs(res.srsState);
        }
        setImportJsonText('');
        const srsSuffix = res.srsState
          ? ` + прогресс SRS (${Object.keys(res.srsState.cards).length} карт.)`
          : '';
        setIoStatus({
          type: 'success',
          text: `Импортировано из «${file.name}»: ${formatModulesSummaryRu(res.modules)}${srsSuffix}`,
        });
      } else {
        setImportJsonText(content);
        setIoStatus({ type: 'error', text: res.error });
      }
    };
    reader.readAsText(file);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImportedFile(file);
    e.target.value = '';
  };

  const handleDropFile = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    processImportedFile(file);
  };

  const handlePasteFromClipboard = async () => {
    if (!navigator.clipboard?.readText) {
      setIoStatus({
        type: 'error',
        text: 'Чтение буфера обмена недоступно — вставьте текст вручную (Ctrl+V / ⌘V).',
      });
      importTextareaRef.current?.focus();
      return;
    }

    try {
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText.trim()) {
        setIoStatus({
          type: 'error',
          text: 'Буфер обмена пуст. Скопируйте JSON и попробуйте снова.',
        });
        return;
      }
      setImportJsonText(clipboardText);
      setIoStatus(null);
    } catch {
      setIoStatus({
        type: 'error',
        text: 'Нет доступа к буферу обмена — вставьте текст вручную (Ctrl+V / ⌘V).',
      });
      importTextareaRef.current?.focus();
    }
  };

  const handleImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = parseModulesImport(importJsonText);
    if (!res.ok) {
      setIoStatus({ type: 'error', text: res.error });
      return;
    }
    onImportModules(res.modules);
    if (res.srsState && onImportSrs) {
      onImportSrs(res.srsState);
    }
    const srsSuffix = res.srsState
      ? ` + прогресс SRS (${Object.keys(res.srsState.cards).length} карт.)`
      : '';
    setIoStatus({
      type: 'success',
      text: `Импортировано: ${res.modules.map((m) => m.title).join(', ')}${srsSuffix}`,
    });
    setImportJsonText('');
  };

  const modalFooter =
    ioTab === 'export' ? (
      <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5">
        <button
          type="button"
          onClick={handleCopyExport}
          className="tactile-key inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-[40px] px-4 text-xs font-medium rounded-[10px] whitespace-nowrap cursor-pointer"
        >
          {copiedExport ? (
            <>
              <Check className="w-4 h-4 text-[#059669] dark:text-[#10B981] shrink-0" />
              <span>Скопировано</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" />
              <span>Копировать</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleDownloadExport}
          className="btn-ink inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-[40px] px-5 text-xs font-semibold rounded-[10px] whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Скачать .json</span>
        </button>
      </div>
    ) : ioTab === 'import' ? (
      <div className="flex sm:justify-end">
        <button
          type="submit"
          form="import-modules-form"
          data-testid="confirm-import-btn"
          className="btn-ink w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] md:min-h-[40px] px-6 text-xs font-semibold rounded-[10px] whitespace-nowrap cursor-pointer"
        >
          <span>Импортировать</span>
        </button>
      </div>
    ) : undefined;

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Импорт и экспорт"
      maxWidthClass="md:max-w-[640px]"
      panelHeightClass="h-[min(620px,calc(100dvh-var(--safe-top)-16px))] md:h-[min(610px,84dvh)]"
      testId="import-export-panel"
      footer={modalFooter}
    >
      <div className="h-full flex flex-col gap-4">
        {/* Clean full-width mode switch */}
        <div className="shrink-0">
          <IOSSegmentedControl
            ariaLabel="Режим импорта или экспорта"
            value={ioTab}
            onChange={(next) => {
              setIoTab(next);
              setIoStatus(null);
              setCopiedExport(false);
            }}
            options={
              library
                ? [
                    { value: 'export', label: 'Экспорт' },
                    { value: 'import', label: 'Импорт' },
                    { value: 'library', label: 'Библиотека' },
                  ]
                : [
                    { value: 'export', label: 'Экспорт' },
                    { value: 'import', label: 'Импорт' },
                  ]
            }
          />
        </div>

        {ioTab === 'library' && library && onSyncLibrary && onDeleteModules ? (
          <LibraryCatalogPanel
            isActive={isOpen && ioTab === 'library'}
            localModules={modules}
            library={library}
            onImportModules={onImportModules}
            onSyncLibrary={onSyncLibrary}
            onDeleteModules={onDeleteModules}
          />
        ) : ioTab === 'export' ? (
          <div className="flex-1 min-h-0 flex flex-col gap-3.5">
            {/* Module Scope Selector */}
            <div className="shrink-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="export-scope-select"
                  className="text-xs font-medium text-[#63625E] dark:text-[#9E9C94]"
                >
                  Что экспортировать
                </label>
                <span className="text-xs font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58]">
                  {formatFormulaCountRu(exportTotalFormulas)}
                </span>
              </div>

              <div className="relative">
                <select
                  id="export-scope-select"
                  aria-label="Что экспортировать"
                  value={effectiveExportScope}
                  onChange={(e) => {
                    setExportScope(e.target.value);
                    setCopiedExport(false);
                  }}
                  className="w-full min-h-[44px] md:min-h-[40px] pl-3.5 pr-9 text-base md:text-xs font-medium rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] appearance-none focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 cursor-pointer"
                >
                  <option
                    value="all"
                    className="bg-white dark:bg-[#141413] text-[#141413] dark:text-[#F2F0E8]"
                  >
                    Все модули ({modules.length})
                  </option>
                  {modules.map((m) => (
                    <option
                      key={m.id}
                      value={m.id}
                      className="bg-white dark:bg-[#141413] text-[#141413] dark:text-[#F2F0E8]"
                    >
                      {m.title} ({m.formulas.length})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#63625E] dark:text-[#9E9C94]"
                />
              </div>
            </div>

            {srsStore && (
              <label className="shrink-0 flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] recessed-well cursor-pointer select-none">
                <span className="text-xs text-[#141413] dark:text-[#F2F0E8]">
                  Включить прогресс повторений (SRS)
                  <span className="ml-1.5 font-mono-tabular text-[11px] text-[#63625E] dark:text-[#9E9C94]">
                    ({Object.keys(exportedSrsSlice?.cards || {}).length})
                  </span>
                </span>
                <input
                  type="checkbox"
                  data-testid="export-include-srs-checkbox"
                  checked={includeSrsInExport}
                  onChange={(e) => {
                    setIncludeSrsInExport(e.target.checked);
                    setCopiedExport(false);
                  }}
                  className="w-4 h-4 accent-[#2563EB] dark:accent-[#3B82F6] cursor-pointer"
                />
              </label>
            )}

            {/* Spacious JSON Preview Field */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5">
              <label
                htmlFor="export-json-textarea"
                className="shrink-0 block text-xs font-medium text-[#63625E] dark:text-[#9E9C94]"
              >
                JSON
              </label>
              <textarea
                id="export-json-textarea"
                ref={exportTextareaRef}
                readOnly
                spellCheck={false}
                value={exportedJsonString}
                aria-label="Код экспорта модулей в формате JSON"
                className="flex-1 min-h-[160px] w-full p-3.5 text-base md:text-xs leading-relaxed font-mono-tabular rounded-[10px] recessed-well text-[#141413]/85 dark:text-[#F2F0E8]/85 custom-scrollbar focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 resize-none"
              />
            </div>
          </div>
        ) : (
          <form
            id="import-modules-form"
            onSubmit={handleImportSubmit}
            className="flex-1 min-h-0 flex flex-col gap-3.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.formulalab.json,application/json"
              onChange={handleFileUpload}
              className="hidden"
            />

            {/* Option 1: Upload File / Dropzone */}
            <div className="shrink-0 space-y-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={handleDropFile}
                className={`w-full min-h-[48px] md:min-h-[44px] px-4 py-2.5 rounded-[10px] border border-dashed flex items-center justify-center gap-2 text-xs font-medium transition-[background-color,border-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.99] cursor-pointer ${
                  isDraggingFile
                    ? 'border-[#2563EB] dark:border-[#3B82F6] bg-[#2563EB]/[0.08] text-[#2563EB] dark:text-[#3B82F6]'
                    : 'border-black/15 dark:border-white/15 bg-black/[0.015] dark:bg-white/[0.02] text-[#141413] dark:text-[#F2F0E8] hover:border-[#2563EB]/50 dark:hover:border-[#3B82F6]/50 hover:bg-[#2563EB]/[0.04]'
                }`}
              >
                <Upload className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
                <span>Выбрать файл .json</span>
                <span className="hidden sm:inline font-normal text-[#9C9A92] dark:text-[#5E5D58]">
                  или перетащите сюда
                </span>
              </button>

              {/* Quiet Separator */}
              <div className="flex items-center gap-3" aria-hidden="true">
                <div className="h-px flex-1 bg-black/[0.06] dark:bg-white/[0.07]" />
                <span className="text-[11px] text-[#9C9A92] dark:text-[#5E5D58] whitespace-nowrap">
                  или вставьте JSON
                </span>
                <div className="h-px flex-1 bg-black/[0.06] dark:bg-white/[0.07]" />
              </div>
            </div>

            {/* Option 2: Spacious JSON Input Field */}
            <div className="flex-1 min-h-0 flex flex-col gap-1.5">
              <div className="shrink-0 flex items-center justify-between gap-2">
                <label
                  htmlFor="import-json-textarea"
                  className="text-xs font-medium text-[#63625E] dark:text-[#9E9C94]"
                >
                  JSON-код
                </label>

                {importJsonText.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setImportJsonText('');
                      setIoStatus(null);
                    }}
                    className="text-xs font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] transition-colors cursor-pointer"
                  >
                    Очистить
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#3B82F6] hover:underline transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Вставить из буфера</span>
                  </button>
                )}
              </div>

              <textarea
                id="import-json-textarea"
                ref={importTextareaRef}
                spellCheck={false}
                value={importJsonText}
                onChange={(e) => {
                  setImportJsonText(e.target.value);
                  if (ioStatus) setIoStatus(null);
                }}
                placeholder={'{\n  "format": "formulalab-module-v1",\n  "modules": [...]\n}'}
                aria-label="Поле для вставки JSON при импорте модулей"
                className="flex-1 min-h-[160px] w-full p-3.5 text-base md:text-xs leading-relaxed font-mono-tabular rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58] custom-scrollbar focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 resize-none"
              />
            </div>

            {/* Concise Conditional Feedback */}
            {ioStatus ? (
              <div
                role="status"
                className={`shrink-0 flex items-start gap-2 px-3.5 py-2.5 rounded-[10px] text-xs font-medium ${
                  ioStatus.type === 'success'
                    ? 'bg-emerald-500/10 text-[#059669] dark:text-[#10B981]'
                    : 'bg-rose-500/10 text-[#E11D48] dark:text-[#F43F5E]'
                }`}
              >
                {ioStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span className="leading-snug">{ioStatus.text}</span>
              </div>
            ) : liveImportPreview ? (
              <div className="shrink-0 flex items-center gap-2 px-1 text-xs font-medium text-[#059669] dark:text-[#10B981]">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono-tabular">
                  Готово к импорту: {formatModulesSummaryRu(liveImportPreview.modules)}
                  {liveImportPreview.srsState
                    ? ` · SRS (${Object.keys(liveImportPreview.srsState.cards).length})`
                    : ''}
                </span>
              </div>
            ) : null}
          </form>
        )}
      </div>
    </ResponsiveModal>
  );
};
