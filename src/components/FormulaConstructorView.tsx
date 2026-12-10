import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CornerDownLeft,
  Divide,
  Play,
  Plus,
  Radical,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  DifficultyMode,
  FormulaItem,
  FormulaModule,
  FormulaToken,
} from '../types/formula';
import {
  extractSlots,
  formatTokenLabel,
  isPrefixFunctionToken,
} from '../utils/formulaEngine';
import { InteractiveFormulaCanvas, TokenGlyph } from './MathRenderer';
import { ResponsiveModal } from './ResponsiveModal';

interface FormulaConstructorViewProps {
  modules: FormulaModule[];
  initialModuleId?: string;
  onSaveFormulaToModule: (moduleId: string, formula: FormulaItem) => void;
  onDeleteFormulaFromModule: (moduleId: string, formulaId: string) => void;
  onCreateModule: (newModule: FormulaModule) => void;
  onStartTrainingModule: (moduleId: string) => void;
  onBackToModules: () => void;
}

type CursorTarget =
  | { kind: 'root' }
  | { kind: 'fraction-num'; tokenId: string }
  | { kind: 'fraction-den'; tokenId: string }
  | { kind: 'sqrt-rad'; tokenId: string };

type KeyboardTab = 'latin' | 'greek' | 'ops';

const GREEK_SYMBOLS = [
  'Δ',
  'Φ',
  'ω',
  'η',
  'π',
  'ε',
  'ν',
  'α',
  'β',
  'γ',
  'θ',
  'λ',
  'μ',
  'ρ',
  'σ',
  'τ',
  'φ',
  'ℏ',
];

const PREFIX_FUNCTION_BUTTONS = ['sin', 'cos', 'tg', 'ctg', 'ln', 'log'];

const BRACKET_BUTTONS = [
  { label: '(', value: '(' },
  { label: ')', value: ')' },
];

const DELTA_AND_FN_COMBOS = [
  'ΔV',
  'ΔU',
  'Δt',
  'ΔI',
  'ΔΦ',
  'Δx',
  'cos α',
  'sin α',
  'tg α',
  'ln x',
];

const LATIN_VARIABLES = [
  'v',
  'a',
  't',
  'S',
  'R',
  'T',
  'p',
  'V',
  'm',
  'M',
  'n',
  'k',
  'E',
  'U',
  'Q',
  'A',
  'L',
  'C',
  'B',
  'I',
  'W',
  'q',
  'F',
  'N',
  'g',
  'h',
  'x',
];

const SUBSCRIPT_PRESETS = [
  { label: 'x₀', sub: '0' },
  { label: 'x₁', sub: '1' },
  { label: 'x₂', sub: '2' },
  { label: 'xₘ', sub: 'm' },
  { label: 'xᵢ', sub: 'i' },
  { label: 'xₖ', sub: 'k' },
  { label: 'x_max', sub: 'max' },
];

const POWER_PRESETS = [
  { label: 'x²', exp: '2' },
  { label: 'x³', exp: '3' },
  { label: 'x⁻¹', exp: '-1' },
  { label: 'xⁿ', exp: 'n' },
];

const CORE_OPERATORS = [
  { label: '=', value: '=' },
  { label: '+', value: '+' },
  { label: '−', value: '-' },
  { label: '·', value: '·' },
];

const EXTRA_OPERATORS = [
  { label: '(', value: '(' },
  { label: ')', value: ')' },
  { label: '÷', value: '÷' },
  { label: '±', value: '±' },
  { label: '≈', value: '≈' },
  { label: '≠', value: '≠' },
  { label: '≤', value: '≤' },
  { label: '≥', value: '≥' },
  { label: '∝', value: '∝' },
  { label: '→', value: '→' },
  { label: '∑', value: '∑' },
  { label: '∫', value: '∫' },
];

const NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

const CUSTOM_PALETTE_KEY = 'formulalab_custom_palette_v1';

export const FormulaConstructorView: React.FC<FormulaConstructorViewProps> = ({
  modules,
  initialModuleId,
  onSaveFormulaToModule,
  onDeleteFormulaFromModule,
  onCreateModule,
  onStartTrainingModule,
  onBackToModules,
}) => {
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    initialModuleId || modules[0]?.id || ''
  );
  const [editingFormulaId, setEditingFormulaId] = useState<string | null>(null);
  const [formulaName, setFormulaName] = useState<string>('');
  const [formulaUnit, setFormulaUnit] = useState<string>('');
  const [tokens, setTokens] = useState<FormulaToken[]>([
    { id: 'init-1', type: 'variable', value: 'F' },
    { id: 'init-2', type: 'operator', value: '=' },
    { id: 'init-3', type: 'variable', value: 'm' },
    { id: 'init-4', type: 'operator', value: '·' },
    { id: 'init-5', type: 'variable', value: 'a' },
  ]);
  const [cursorTarget, setCursorTarget] = useState<CursorTarget>({ kind: 'root' });
  const [canvasMode, setCanvasMode] = useState<'edit' | DifficultyMode>('edit');
  const [activeTab, setActiveTab] = useState<KeyboardTab>('latin');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Custom Symbol & Custom Mathematical Operation inputs
  const [customSymValue, setCustomSymValue] = useState<string>('');
  const [customSymSub, setCustomSymSub] = useState<string>('');
  const [customSymExp, setCustomSymExp] = useState<string>('');
  const [customOpValue, setCustomOpValue] = useState<string>('');

  const [savedCustomTokens, setSavedCustomTokens] = useState<FormulaToken[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_PALETTE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PALETTE_KEY, JSON.stringify(savedCustomTokens));
    } catch {
      // ignore
    }
  }, [savedCustomTokens]);

  const [isCreatingModule, setIsCreatingModule] = useState<boolean>(false);
  const [newModTitle, setNewModTitle] = useState<string>('');
  const [newModCategory, setNewModCategory] = useState<string>('Физика · 10–11 класс');

  const currentModule =
    modules.find((m) => m.id === selectedModuleId) || modules[0];

  const makeId = () => `tok-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const updateTargetList = (
    updater: (list: FormulaToken[]) => FormulaToken[]
  ) => {
    setCanvasMode('edit');
    setTokens((prev) => {
      if (cursorTarget.kind === 'root') {
        return updater(prev);
      }
      const updateNode = (items: FormulaToken[]): FormulaToken[] =>
        items.map((item) => {
          if (item.id === cursorTarget.tokenId) {
            if (cursorTarget.kind === 'fraction-num' && item.type === 'fraction') {
              return { ...item, numerator: updater(item.numerator || []) };
            }
            if (cursorTarget.kind === 'fraction-den' && item.type === 'fraction') {
              return { ...item, denominator: updater(item.denominator || []) };
            }
            if (cursorTarget.kind === 'sqrt-rad' && item.type === 'sqrt') {
              return { ...item, radicand: updater(item.radicand || []) };
            }
          }
          if (item.type === 'fraction') {
            return {
              ...item,
              numerator: updateNode(item.numerator || []),
              denominator: updateNode(item.denominator || []),
            };
          }
          if (item.type === 'sqrt') {
            return {
              ...item,
              radicand: updateNode(item.radicand || []),
            };
          }
          return item;
        });

      return updateNode(prev);
    });
  };

  const handleInsertLeafToken = (newToken: FormulaToken) => {
    setStatusMessage(null);
    updateTargetList((list) => {
      if (
        list.length > 0 &&
        newToken.type === 'variable' &&
        list[list.length - 1].type === 'variable' &&
        list[list.length - 1].value === 'Δ' &&
        !newToken.value?.startsWith('Δ') &&
        !isPrefixFunctionToken(newToken)
      ) {
        const updatedLast: FormulaToken = {
          ...list[list.length - 1],
          value: `Δ${newToken.value}`,
        };
        return [...list.slice(0, -1), updatedLast];
      }
      return [...list, newToken];
    });
  };

  const handleAddCustomSymbol = () => {
    const val = customSymValue.trim();
    if (!val) return;
    const sub = customSymSub.trim();
    const exp = customSymExp.trim();

    const tokenType = exp ? 'power' : sub ? 'subscript' : 'variable';
    const newTok: FormulaToken = {
      id: makeId(),
      type: tokenType,
      value: val,
      ...(sub ? { sub } : {}),
      ...(exp ? { exp } : {}),
    };

    handleInsertLeafToken(newTok);

    setSavedCustomTokens((prev) => {
      const exists = prev.some(
        (t) =>
          t.type === newTok.type &&
          t.value === newTok.value &&
          (t.sub || '') === (newTok.sub || '') &&
          (t.exp || '') === (newTok.exp || '')
      );
      return exists ? prev : [...prev, newTok];
    });

    setCustomSymValue('');
    setCustomSymSub('');
    setCustomSymExp('');
  };

  const handleAddCustomOperator = () => {
    const val = customOpValue.trim();
    if (!val) return;

    const newOp: FormulaToken = {
      id: makeId(),
      type: 'operator',
      value: val,
    };

    handleInsertLeafToken(newOp);

    setSavedCustomTokens((prev) => {
      const exists = prev.some(
        (t) => t.type === 'operator' && t.value === newOp.value
      );
      return exists ? prev : [...prev, newOp];
    });

    setCustomOpValue('');
  };

  const handleApplySubscript = (subVal: string) => {
    setStatusMessage(null);
    updateTargetList((list) => {
      if (list.length === 0) {
        return [{ id: makeId(), type: 'subscript', value: 'x', sub: subVal }];
      }
      const last = list[list.length - 1];
      if (
        last.type === 'variable' ||
        last.type === 'subscript' ||
        last.type === 'power'
      ) {
        const updated: FormulaToken = {
          ...last,
          type: last.exp ? 'power' : 'subscript',
          sub: subVal,
        };
        return [...list.slice(0, -1), updated];
      }
      return [...list, { id: makeId(), type: 'subscript', value: 'x', sub: subVal }];
    });
  };

  const handleApplyPower = (expVal: string) => {
    setStatusMessage(null);
    updateTargetList((list) => {
      if (list.length === 0) {
        return [{ id: makeId(), type: 'power', value: 'x', exp: expVal }];
      }
      const last = list[list.length - 1];
      if (
        last.type === 'variable' ||
        last.type === 'subscript' ||
        last.type === 'power' ||
        last.type === 'number'
      ) {
        const updated: FormulaToken = { ...last, type: 'power', exp: expVal };
        return [...list.slice(0, -1), updated];
      }
      return [...list, { id: makeId(), type: 'power', value: 'x', exp: expVal }];
    });
  };

  const handleInsertFraction = () => {
    setStatusMessage(null);
    const fracId = makeId();
    updateTargetList((list) => [
      ...list,
      { id: fracId, type: 'fraction', numerator: [], denominator: [] },
    ]);
    setCursorTarget({ kind: 'fraction-num', tokenId: fracId });
  };

  const handleInsertSqrt = () => {
    setStatusMessage(null);
    const sqrtId = makeId();
    updateTargetList((list) => [
      ...list,
      { id: sqrtId, type: 'sqrt', radicand: [] },
    ]);
    setCursorTarget({ kind: 'sqrt-rad', tokenId: sqrtId });
  };

  const handleBackspace = () => {
    setStatusMessage(null);
    updateTargetList((list) => list.slice(0, -1));
  };

  const handleClearTokens = () => {
    setStatusMessage(null);
    setTokens([]);
    setCursorTarget({ kind: 'root' });
  };

  const handleLoadFormulaForEdit = (formula: FormulaItem) => {
    setEditingFormulaId(formula.id);
    setFormulaName(formula.name);
    setFormulaUnit(formula.unit || '');
    setTokens(JSON.parse(JSON.stringify(formula.tokens)));
    setCursorTarget({ kind: 'root' });
    setCanvasMode('edit');
    setStatusMessage(null);
  };

  const handleSaveFormula = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentModule) {
      setIsCreatingModule(true);
      setStatusMessage('Сначала создайте модуль');
      return;
    }

    const trimmedName = formulaName.trim();
    if (!trimmedName) {
      setStatusMessage('Укажите название формулы');
      return;
    }

    const basicSlots = extractSlots(tokens, 'basic');
    if (basicSlots.length === 0) {
      setStatusMessage('Добавьте хотя бы одну переменную или число');
      return;
    }

    const formulaToSave: FormulaItem = {
      id: editingFormulaId || `custom-f-${Date.now()}`,
      name: trimmedName,
      unit: formulaUnit.trim() || undefined,
      tokens,
    };

    onSaveFormulaToModule(currentModule.id, formulaToSave);
    setEditingFormulaId(null);
    setFormulaName('');
    setFormulaUnit('');
    setStatusMessage(`Сохранено: «${trimmedName}»`);
  };

  const handleCreateNewModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModTitle.trim()) return;
    const created: FormulaModule = {
      id: `mod-custom-${Date.now()}`,
      title: newModTitle.trim(),
      category: newModCategory.trim() || 'Физика · 10–11 класс',
      description: '',
      formulas: [],
      isCustom: true,
      source: 'local',
    };
    onCreateModule(created);
    setSelectedModuleId(created.id);
    setIsCreatingModule(false);
    setNewModTitle('');
  };

  const basicSlotsCount = extractSlots(tokens, 'basic').length;
  const hardSlotsCount = extractSlots(tokens, 'hard').length;

  const renderCaret = () => (
    <span
      aria-hidden="true"
      className="inline-block w-[2px] h-5 mx-0.5 rounded-full bg-[#2563EB] dark:bg-[#3B82F6] animate-caret shrink-0"
    />
  );

  const renderEditableStructureNode = (token: FormulaToken): React.ReactNode => {
    if (token.type === 'fraction') {
      const isNumActive =
        cursorTarget.kind === 'fraction-num' && cursorTarget.tokenId === token.id;
      const isDenActive =
        cursorTarget.kind === 'fraction-den' && cursorTarget.tokenId === token.id;

      return (
        <div
          key={token.id}
          className="inline-flex flex-col items-center justify-center align-middle mx-1 my-1 p-1.5 rounded-[10px] bg-white/70 dark:bg-[#141413]/90 border border-black/[0.08] dark:border-white/[0.08] shrink-0"
        >
          <button
            type="button"
            onClick={() =>
              setCursorTarget({ kind: 'fraction-num', tokenId: token.id })
            }
            className={`min-w-[64px] min-h-[40px] px-2.5 py-1 rounded-[7px] border text-xs flex flex-nowrap items-center justify-center gap-1 transition-[background-color,border-color,box-shadow] duration-140 ${
              isNumActive
                ? 'border-[#2563EB] dark:border-[#3B82F6] bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA] ring-2 ring-blue-500/20'
                : 'border-dashed border-black/20 dark:border-white/20 hover:border-[#2563EB]/60'
            }`}
          >
            {(token.numerator || []).length > 0 ? (
              <>
                {(token.numerator || []).map((c) => renderEditableStructureNode(c))}
                {isNumActive && renderCaret()}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                <span>Числитель</span>
                {isNumActive && renderCaret()}
              </span>
            )}
          </button>

          <div className="w-full h-[2px] bg-[#141413] dark:bg-[#F2F0E8] my-1 rounded-full" />

          <button
            type="button"
            onClick={() =>
              setCursorTarget({ kind: 'fraction-den', tokenId: token.id })
            }
            className={`min-w-[64px] min-h-[40px] px-2.5 py-1 rounded-[7px] border text-xs flex flex-nowrap items-center justify-center gap-1 transition-[background-color,border-color,box-shadow] duration-140 ${
              isDenActive
                ? 'border-[#2563EB] dark:border-[#3B82F6] bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA] ring-2 ring-blue-500/20'
                : 'border-dashed border-black/20 dark:border-white/20 hover:border-[#2563EB]/60'
            }`}
          >
            {(token.denominator || []).length > 0 ? (
              <>
                {(token.denominator || []).map((c) => renderEditableStructureNode(c))}
                {isDenActive && renderCaret()}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                <span>Знаменатель</span>
                {isDenActive && renderCaret()}
              </span>
            )}
          </button>
        </div>
      );
    }

    if (token.type === 'sqrt') {
      const isRadActive =
        cursorTarget.kind === 'sqrt-rad' && cursorTarget.tokenId === token.id;
      return (
        <div
          key={token.id}
          className="inline-flex items-center align-middle mx-1 my-1 p-1.5 rounded-[10px] bg-white/70 dark:bg-[#141413]/90 border border-black/[0.08] dark:border-white/[0.08] shrink-0"
        >
          <span className="text-2xl font-light px-1 text-[#141413] dark:text-[#F2F0E8]">
            √
          </span>
          <button
            type="button"
            onClick={() => setCursorTarget({ kind: 'sqrt-rad', tokenId: token.id })}
            className={`min-w-[64px] min-h-[40px] px-2.5 py-1 border-t-2 border-t-[#141413] dark:border-t-[#F2F0E8] rounded-b-[7px] border-x border-b text-xs flex flex-nowrap items-center justify-center gap-1 transition-[background-color,border-color,box-shadow] duration-140 ${
              isRadActive
                ? 'border-x-[#2563EB] border-b-[#2563EB] dark:border-x-[#3B82F6] dark:border-b-[#3B82F6] bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA] ring-2 ring-blue-500/20'
                : 'border-x-dashed border-b-dashed border-x-black/20 border-b-black/20 dark:border-x-white/20 dark:border-b-white/20'
            }`}
          >
            {(token.radicand || []).length > 0 ? (
              <>
                {(token.radicand || []).map((c) => renderEditableStructureNode(c))}
                {isRadActive && renderCaret()}
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#9C9A92] dark:text-[#5E5D58]">
                <span>Под корнем</span>
                {isRadActive && renderCaret()}
              </span>
            )}
          </button>
        </div>
      );
    }

    const handleRemoveTokenById = (targetId: string) => {
      const filterRec = (list: FormulaToken[]): FormulaToken[] =>
        list
          .filter((item) => item.id !== targetId)
          .map((item) => {
            if (item.type === 'fraction') {
              return {
                ...item,
                numerator: filterRec(item.numerator || []),
                denominator: filterRec(item.denominator || []),
              };
            }
            if (item.type === 'sqrt') {
              return {
                ...item,
                radicand: filterRec(item.radicand || []),
              };
            }
            return item;
          });
      setTokens((prev) => filterRec(prev));
    };

    const isOp = token.type === 'operator';
    const isFn = isPrefixFunctionToken(token);

    return (
      <button
        key={token.id}
        type="button"
        onClick={() => handleRemoveTokenById(token.id)}
        title={`Нажмите, чтобы убрать ${formatTokenLabel(token)}`}
        aria-label={`Удалить элемент ${formatTokenLabel(token)}`}
        className={`inline-flex items-center justify-center shrink-0 min-h-[38px] px-2.5 py-1 mx-0.5 rounded-[8px] cursor-pointer ${
          isOp
            ? 'tactile-key-op'
            : isFn
              ? 'tactile-key text-[#2563EB] dark:text-[#60A5FA]'
              : 'tactile-key'
        }`}
      >
        <TokenGlyph token={token} size="md" />
      </button>
    );
  };

  return (
    <div className="max-w-5xl mx-auto py-3 sm:py-8 px-3 sm:px-6 w-full min-w-0 overflow-x-clip">
      {/* Compact Top Bar */}
      <div className="flex items-center justify-between gap-2 mb-4 sm:mb-5">
        <button
          type="button"
          onClick={onBackToModules}
          className="inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[36px] px-2.5 py-1 text-xs font-medium rounded-[8px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-black/[0.04] dark:hover:bg-white/[0.04] active:scale-[0.97] transition-[background-color,color,transform] duration-140 shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Модули</span>
        </button>

        {currentModule && (
          <button
            type="button"
            onClick={() => onStartTrainingModule(currentModule.id)}
            className="btn-ink inline-flex items-center gap-1.5 min-h-[40px] md:min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-[10px] min-w-0 max-w-[220px] sm:max-w-none cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current shrink-0" />
            <span className="truncate">Тренировать «{currentModule.title}»</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start min-w-0">
        {/* Main Constructor Card (8 cols) */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <form
            onSubmit={handleSaveFormula}
            className="rounded-[14px] studio-surface p-3.5 sm:p-6 min-w-0 overflow-x-clip"
          >
            {/* Row 1: Module & Formula Name */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 mb-4">
              <div className="sm:col-span-5 flex items-center gap-1.5">
                <select
                  id="constructor-module-select"
                  aria-label="Целевой модуль"
                  value={selectedModuleId}
                  onChange={(e) => setSelectedModuleId(e.target.value)}
                  className="w-full min-h-[44px] md:min-h-[40px] px-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                >
                  {modules.length === 0 ? (
                    <option value="">Создайте модуль (+)</option>
                  ) : (
                    modules.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.formulas.length})
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => setIsCreatingModule((v) => !v)}
                  title="Новый модуль"
                  aria-label="Создать новый модуль"
                  className="tactile-key min-w-[44px] min-h-[44px] md:min-w-[40px] md:min-h-[40px] flex items-center justify-center rounded-[10px] shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="sm:col-span-5">
                <input
                  id="constructor-formula-name"
                  type="text"
                  value={formulaName}
                  onChange={(e) => setFormulaName(e.target.value)}
                  placeholder="Название формулы *"
                  aria-label="Название формулы"
                  className="w-full min-h-[44px] md:min-h-[40px] px-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>

              <div className="sm:col-span-2">
                <input
                  id="constructor-formula-unit"
                  type="text"
                  value={formulaUnit}
                  onChange={(e) => setFormulaUnit(e.target.value)}
                  placeholder="Ед. (Дж)"
                  aria-label="Единица измерения"
                  className="w-full min-h-[44px] md:min-h-[40px] px-2.5 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>
            </div>

            {/* Unified Interactive Formula Canvas + Live Slot Preview Toggle */}
            <div className="mb-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                {/* Segmented Mode Switcher: p-1 rounded-[10px] -> active rounded-[7px] shadow-sm */}
                <div className="inline-flex p-1 rounded-[10px] recessed-well max-w-full">
                  <button
                    type="button"
                    onClick={() => setCanvasMode('edit')}
                    className={`min-h-[34px] md:min-h-[28px] px-2.5 py-0.5 text-[11px] font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 cursor-pointer ${
                      canvasMode === 'edit'
                        ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                        : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                    }`}
                  >
                    Конструктор
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasMode('basic')}
                    className={`min-h-[34px] md:min-h-[28px] px-2.5 py-0.5 text-[11px] font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 cursor-pointer ${
                      canvasMode === 'basic'
                        ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                        : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                    }`}
                  >
                    Слоты ({basicSlotsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasMode('hard')}
                    className={`min-h-[34px] md:min-h-[28px] px-2.5 py-0.5 text-[11px] font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 cursor-pointer ${
                      canvasMode === 'hard'
                        ? 'bg-[#2563EB] dark:bg-[#3B82F6] text-white font-semibold shadow-sm'
                        : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                    }`}
                  >
                    + Знаки ({hardSlotsCount})
                  </button>
                </div>

                {/* Quick canvas actions */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {cursorTarget.kind !== 'root' && (
                    <button
                      type="button"
                      onClick={() => setCursorTarget({ kind: 'root' })}
                      className="inline-flex items-center gap-1 min-h-[38px] md:min-h-[30px] px-2.5 py-0.5 text-[11px] font-medium rounded-[8px] bg-blue-500/10 text-[#2563EB] dark:text-[#60A5FA] border border-[#2563EB]/30"
                    >
                      <CornerDownLeft className="w-3 h-3" />
                      <span>На уровень вверх</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBackspace}
                    title="Удалить последний шаг"
                    className="tactile-key inline-flex items-center gap-1 min-h-[38px] md:min-h-[30px] px-2.5 py-0.5 text-[11px] font-medium rounded-[8px]"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Шаг назад</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearTokens}
                    title="Очистить формулу"
                    aria-label="Очистить формулу"
                    className="tactile-key inline-flex items-center justify-center min-w-[38px] min-h-[38px] md:min-w-[30px] md:min-h-[30px] rounded-[8px] text-[#9C9A92] hover:text-[#E11D48] dark:hover:text-[#F43F5E]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {canvasMode === 'edit' ? (
                <div
                  onClick={(e) => {
                    if (e.target === e.currentTarget) {
                      setCursorTarget({ kind: 'root' });
                    }
                  }}
                  className={`min-h-[112px] p-3.5 rounded-[10px] recessed-well bg-dot-grid flex flex-wrap items-center justify-center gap-1 cursor-text transition-[box-shadow,border-color] duration-140 ${
                    cursorTarget.kind === 'root'
                      ? 'ring-2 ring-blue-500/20'
                      : ''
                  }`}
                >
                  {tokens.length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-[#9C9A92] dark:text-[#5E5D58] select-none">
                      <span>Выберите символы на клавиатуре ниже</span>
                      {cursorTarget.kind === 'root' && renderCaret()}
                    </span>
                  ) : (
                    <>
                      {tokens.map((t) => renderEditableStructureNode(t))}
                      {cursorTarget.kind === 'root' && renderCaret()}
                    </>
                  )}
                </div>
              ) : (
                <div className="min-h-[112px] py-3 px-2 rounded-[10px] recessed-well bg-dot-grid flex items-center justify-center">
                  <InteractiveFormulaCanvas
                    tokens={tokens}
                    mode={canvasMode}
                    placedCards={{}}
                    slotStatuses={{}}
                    activeEmptySlotId={null}
                    onDropCardToSlot={() => {}}
                    onRemoveSlotCard={() => {}}
                    previewMode={true}
                  />
                </div>
              )}
            </div>

            {/* Pinned Core Structural Bar (Fraction, Sqrt, =, +, −, ·, (, ), x₀, x₁, x²) */}
            <div className="flex flex-wrap items-center gap-1.5 pb-3.5 mb-3.5 border-b border-black/[0.06] dark:border-white/[0.06]">
              <button
                type="button"
                onClick={handleInsertFraction}
                className="btn-ink inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-[8px] cursor-pointer"
              >
                <Divide className="w-3.5 h-3.5" />
                <span>Дробь a/b</span>
              </button>
              <button
                type="button"
                onClick={handleInsertSqrt}
                className="tactile-key inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-[8px] text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
              >
                <Radical className="w-3.5 h-3.5" />
                <span>Корень √x</span>
              </button>

              {CORE_OPERATORS.map((opItem) => (
                <button
                  key={opItem.value}
                  type="button"
                  onClick={() =>
                    handleInsertLeafToken({
                      id: makeId(),
                      type: 'operator',
                      value: opItem.value,
                    })
                  }
                  className="tactile-key-op min-w-[38px] min-h-[38px] px-2.5 text-sm font-semibold rounded-[8px] cursor-pointer"
                >
                  {opItem.label}
                </button>
              ))}

              {BRACKET_BUTTONS.map((br) => (
                <button
                  key={br.value}
                  type="button"
                  onClick={() =>
                    handleInsertLeafToken({
                      id: makeId(),
                      type: 'operator',
                      value: br.value,
                    })
                  }
                  title={`Скобка ${br.label}`}
                  className="tactile-key-op min-w-[34px] min-h-[38px] px-2 text-sm font-mono-tabular font-semibold rounded-[8px] cursor-pointer"
                >
                  {br.label}
                </button>
              ))}

              <div className="h-5 w-[1px] bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />

              {SUBSCRIPT_PRESETS.slice(0, 2).map((s) => (
                <button
                  key={s.sub}
                  type="button"
                  onClick={() => handleApplySubscript(s.sub)}
                  className="tactile-key min-w-[38px] min-h-[38px] px-2 text-xs font-medium rounded-[8px] cursor-pointer"
                >
                  {s.label}
                </button>
              ))}

              {POWER_PRESETS.slice(0, 1).map((p) => (
                <button
                  key={p.exp}
                  type="button"
                  onClick={() => handleApplyPower(p.exp)}
                  className="tactile-key min-w-[38px] min-h-[38px] px-2 text-xs font-medium rounded-[8px] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Segmented Keyboard Tabs: p-1 rounded-[10px] -> active rounded-[7px] shadow-sm */}
            <div className="mb-3.5">
              <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto p-1 rounded-[10px] recessed-well mb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('latin')}
                  className={`min-h-[36px] md:min-h-[32px] px-2 sm:px-3.5 py-1 text-[11px] sm:text-xs font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 text-center truncate cursor-pointer ${
                    activeTab === 'latin'
                      ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                      : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <span className="sm:hidden">Переменные</span>
                  <span className="hidden sm:inline">Переменные и числа</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('greek')}
                  className={`min-h-[36px] md:min-h-[32px] px-2 sm:px-3.5 py-1 text-[11px] sm:text-xs font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 text-center truncate cursor-pointer ${
                    activeTab === 'greek'
                      ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                      : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <span className="sm:hidden">Греческие</span>
                  <span className="hidden sm:inline">Греческие и функции</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('ops')}
                  className={`min-h-[36px] md:min-h-[32px] px-2 sm:px-3.5 py-1 text-[11px] sm:text-xs font-medium rounded-[7px] transition-[background-color,color,box-shadow] duration-140 text-center truncate cursor-pointer ${
                    activeTab === 'ops'
                      ? 'bg-white dark:bg-[#1D1D1B] text-[#141413] dark:text-[#F2F0E8] font-semibold shadow-sm'
                      : 'text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <span className="sm:hidden">Знаки</span>
                  <span className="hidden sm:inline">Знаки и индексы</span>
                </button>
              </div>

              {activeTab === 'latin' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {LATIN_VARIABLES.map((letter) => (
                      <button
                        key={letter}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'variable',
                            value: letter,
                          })
                        }
                        className="tactile-key min-w-[40px] min-h-[40px] md:min-w-[38px] md:min-h-[38px] px-2 text-sm font-math italic font-semibold rounded-[8px] cursor-pointer"
                      >
                        {letter}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {NUMBERS.map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'number',
                            value: digit,
                          })
                        }
                        className="tactile-key min-w-[40px] min-h-[40px] md:min-w-[38px] md:min-h-[36px] px-2 text-xs font-mono-tabular font-semibold rounded-[8px] cursor-pointer"
                      >
                        {digit}
                      </button>
                    ))}
                    <div className="h-5 w-[1px] bg-black/[0.08] dark:bg-white/[0.08] mx-0.5" />
                    {PREFIX_FUNCTION_BUTTONS.map((fnName) => (
                      <button
                        key={fnName}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'variable',
                            value: fnName,
                          })
                        }
                        className="tactile-key min-w-[44px] min-h-[40px] md:min-w-[42px] md:min-h-[36px] px-2.5 text-xs font-semibold rounded-[8px] text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
                      >
                        {fnName}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'greek' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {GREEK_SYMBOLS.map((sym) => (
                      <button
                        key={sym}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'variable',
                            value: sym,
                          })
                        }
                        className="tactile-key min-w-[40px] min-h-[38px] px-2.5 text-sm font-math italic font-semibold rounded-[8px] cursor-pointer"
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {PREFIX_FUNCTION_BUTTONS.map((fnName) => (
                      <button
                        key={fnName}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'variable',
                            value: fnName,
                          })
                        }
                        className="tactile-key min-w-[44px] min-h-[38px] px-2.5 text-xs font-semibold rounded-[8px] text-[#2563EB] dark:text-[#60A5FA] cursor-pointer"
                      >
                        {fnName}
                      </button>
                    ))}
                    {DELTA_AND_FN_COMBOS.map((combo) => (
                      <button
                        key={combo}
                        type="button"
                        onClick={() =>
                          handleInsertLeafToken({
                            id: makeId(),
                            type: 'variable',
                            value: combo,
                          })
                        }
                        className="tactile-key min-h-[38px] px-2.5 text-xs font-semibold rounded-[8px] cursor-pointer"
                      >
                        {combo}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeTab === 'ops' && (
                <div className="flex flex-wrap gap-1.5">
                  {EXTRA_OPERATORS.map((opItem) => (
                    <button
                      key={opItem.value}
                      type="button"
                      onClick={() =>
                        handleInsertLeafToken({
                          id: makeId(),
                          type: 'operator',
                          value: opItem.value,
                        })
                      }
                      className="tactile-key-op min-w-[40px] min-h-[38px] px-2.5 text-sm font-semibold rounded-[8px] cursor-pointer"
                    >
                      {opItem.label}
                    </button>
                  ))}
                  {SUBSCRIPT_PRESETS.map((s) => (
                    <button
                      key={s.sub}
                      type="button"
                      onClick={() => handleApplySubscript(s.sub)}
                      className="tactile-key min-w-[40px] min-h-[38px] px-2.5 text-xs font-medium rounded-[8px] cursor-pointer"
                    >
                      {s.label}
                    </button>
                  ))}
                  {POWER_PRESETS.map((p) => (
                    <button
                      key={p.exp}
                      type="button"
                      onClick={() => handleApplyPower(p.exp)}
                      className="tactile-key min-w-[40px] min-h-[38px] px-2.5 text-xs font-medium rounded-[8px] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Responsive Custom Symbol & Custom Operation Inputs */}
            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.06] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center min-w-0">
              <div className="sm:col-span-7 flex flex-wrap sm:flex-nowrap items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={customSymValue}
                  onChange={(e) => setCustomSymValue(e.target.value)}
                  placeholder="Символ (F)"
                  aria-label="Свой символ или переменная"
                  className="flex-1 min-w-[120px] sm:min-w-0 min-h-[42px] md:min-h-[36px] px-2.5 py-1 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
                <input
                  type="text"
                  value={customSymSub}
                  onChange={(e) => setCustomSymSub(e.target.value)}
                  placeholder="Инд."
                  aria-label="Свой нижний индекс"
                  className="w-[68px] sm:w-16 shrink-0 min-h-[42px] md:min-h-[36px] px-2 py-1 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
                <input
                  type="text"
                  value={customSymExp}
                  onChange={(e) => setCustomSymExp(e.target.value)}
                  placeholder="Степ."
                  aria-label="Своя степень"
                  className="w-[68px] sm:w-16 shrink-0 min-h-[42px] md:min-h-[36px] px-2 py-1 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomSymbol}
                  data-testid="add-custom-symbol-btn"
                  className="tactile-key min-h-[42px] md:min-h-[36px] px-3 py-1 text-xs font-medium rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + Символ
                </button>
              </div>

              <div className="sm:col-span-5 flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  value={customOpValue}
                  onChange={(e) => setCustomOpValue(e.target.value)}
                  placeholder="Операция (≈, ±)"
                  aria-label="Своя математическая операция"
                  className="flex-1 min-w-0 min-h-[42px] md:min-h-[36px] px-2.5 py-1 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomOperator}
                  data-testid="add-custom-operator-btn"
                  className="tactile-key-op min-h-[42px] md:min-h-[36px] px-3 py-1 text-xs font-medium rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + Знак
                </button>
              </div>
            </div>

            {savedCustomTokens.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {savedCustomTokens.map((ct, idx) => (
                  <button
                    key={`${ct.id}-${idx}`}
                    type="button"
                    onClick={() => handleInsertLeafToken({ ...ct, id: makeId() })}
                    title={`Вставить ${formatTokenLabel(ct)}`}
                    className={`min-w-[34px] min-h-[32px] px-2 rounded-[8px] ${
                      ct.type === 'operator' ? 'tactile-key-op' : 'tactile-key'
                    }`}
                  >
                    <TokenGlyph token={ct} size="sm" />
                  </button>
                ))}
              </div>
            )}

            {/* Footer Save Bar */}
            <div className="mt-5 pt-4 border-t border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-3">
              <div className="text-xs text-[#059669] dark:text-[#10B981] flex items-center gap-1.5 min-h-[20px]">
                {statusMessage && (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>{statusMessage}</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {editingFormulaId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingFormulaId(null);
                      setFormulaName('');
                      setFormulaUnit('');
                    }}
                    className="tactile-key min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-[8px]"
                  >
                    Отмена
                  </button>
                )}
                <button
                  type="submit"
                  data-testid="save-formula-btn"
                  className="btn-ink min-h-[38px] px-5 py-1.5 text-xs font-semibold rounded-[10px] cursor-pointer whitespace-nowrap"
                >
                  {editingFormulaId ? 'Сохранить' : 'Добавить в модуль'}
                </button>
              </div>
            </div>
          </form>

          {/* Adaptive Create Module Modal (Bottom Sheet <768px, Dialog >=768px) */}
          <ResponsiveModal
            isOpen={isCreatingModule}
            onClose={() => setIsCreatingModule(false)}
            title="Новый учебный модуль"
          >
            <form
              onSubmit={handleCreateNewModuleSubmit}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1">
                  Название нового модуля *
                </label>
                <input
                  type="text"
                  required
                  value={newModTitle}
                  onChange={(e) => setNewModTitle(e.target.value)}
                  placeholder="Название нового модуля *"
                  className="w-full min-h-[44px] md:min-h-[38px] px-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#63625E] dark:text-[#9E9C94] mb-1">
                  Раздел
                </label>
                <input
                  type="text"
                  value={newModCategory}
                  onChange={(e) => setNewModCategory(e.target.value)}
                  placeholder="Раздел"
                  className="w-full min-h-[44px] md:min-h-[38px] px-3 py-1.5 text-base md:text-xs rounded-[10px] recessed-well text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingModule(false)}
                  className="tactile-key min-h-[44px] md:min-h-[38px] px-4 md:px-3.5 py-1.5 text-xs font-medium rounded-[8px]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="btn-ink min-h-[44px] md:min-h-[38px] px-5 md:px-4 py-1.5 text-xs font-semibold rounded-[8px]"
                >
                  Создать
                </button>
              </div>
            </form>
          </ResponsiveModal>
        </div>

        {/* Right Column (4 cols): Module Formulas List */}
        {currentModule && (
          <div className="lg:col-span-4 rounded-[14px] studio-surface p-4 sm:p-5 lg:max-h-[calc(100dvh-140px)] lg:overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-[#63625E] dark:text-[#9E9C94] select-text">
                {currentModule.title}
              </h2>
              <span className="px-2 py-0.5 rounded-[6px] bg-[#ECEAE4] dark:bg-[#080807] text-[11px] font-mono-tabular text-[#63625E] dark:text-[#9E9C94]">
                {currentModule.formulas.length}
              </span>
            </div>

            {currentModule.formulas.length === 0 ? (
              <p className="text-xs text-[#9C9A92] dark:text-[#5E5D58] py-6 text-center">
                Нет формул
              </p>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {currentModule.formulas.map((f, idx) => (
                  <div
                    key={f.id}
                    className="py-1.5 md:py-2.5 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadFormulaForEdit(f)}
                      className="text-left flex-1 min-w-0 min-h-[40px] md:min-h-0 flex items-center group cursor-pointer"
                    >
                      <div className="text-xs font-medium text-[#141413] dark:text-[#F2F0E8] group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] truncate transition-colors duration-120">
                        <span className="font-mono-tabular text-[#9C9A92] dark:text-[#5E5D58] mr-1">
                          {idx + 1}.
                        </span>
                        {f.name}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteFormulaFromModule(currentModule.id, f.id)
                      }
                      aria-label={`Удалить формулу ${f.name}`}
                      className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[28px] md:min-h-[28px] p-1 rounded-[8px] md:rounded-[6px] text-[#9C9A92] dark:text-[#5E5D58] hover:text-[#E11D48] dark:hover:text-[#F43F5E] transition-colors duration-120 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
