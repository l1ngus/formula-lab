import React, { useEffect } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import { acquireBodyScrollLock } from '../../utils/mobileViewport';

/* -------------------------------------------------------------------------- */
/*  Studio Switch (51x31px, #059669 / #10B981 active)                         */
/* -------------------------------------------------------------------------- */
interface IOSSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  id?: string;
}

export const IOSSwitch: React.FC<IOSSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  id,
}) => {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
        checked
          ? 'bg-[#059669] dark:bg-[#10B981]'
          : 'bg-[#ECEAE4] dark:bg-[#1D1D1B]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        }`}
      />
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/*  Tactile Segmented Control (p-1 rounded-[10px] -> active rounded-[7px])    */
/* -------------------------------------------------------------------------- */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface IOSSegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function IOSSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: IOSSegmentedControlProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const count = options.length;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative grid rounded-[10px] recessed-well p-1 select-none ${className}`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {/* Sliding active pill (rounded-[7px] shadow-sm) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-[7px] bg-white dark:bg-[#1D1D1B] shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translateX(${activeIndex * 100}%)`,
        }}
      />

      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex items-center justify-center whitespace-nowrap rounded-[7px] px-2.5 transition-colors duration-150 cursor-pointer ${
              size === 'sm' ? 'min-h-[28px] text-xs' : 'min-h-[32px] text-xs'
            } ${
              isActive
                ? 'font-semibold text-[#141413] dark:text-[#F2F0E8]'
                : 'font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8]'
            }`}
          >
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recessed Search Bar (36px height, 10px radius)                            */
/* -------------------------------------------------------------------------- */
interface IOSSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}

export const IOSSearchBar: React.FC<IOSSearchBarProps> = ({
  value,
  onChange,
  placeholder = 'Поиск',
  ariaLabel = 'Поиск',
}) => {
  return (
    <div className="relative flex items-center h-[36px] rounded-[10px] recessed-well px-2.5">
      <Search
        className="w-[16px] h-[16px] text-[#9C9A92] dark:text-[#5E5D58] shrink-0 mr-1.5 pointer-events-none"
        strokeWidth={2}
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full bg-transparent border-none outline-none text-base md:text-sm text-[#141413] dark:text-[#F2F0E8] placeholder:text-[#9C9A92] dark:placeholder:text-[#5E5D58]"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Очистить поиск"
          className="ml-1 flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full text-[#9C9A92] cursor-pointer"
        >
          <span className="flex h-[16px] w-[16px] items-center justify-center rounded-full bg-[#9C9A92] text-white dark:text-[#141413]">
            <X className="h-[10px] w-[10px]" strokeWidth={2.75} />
          </span>
        </button>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  Inset Grouped Container & List Row                                        */
/* -------------------------------------------------------------------------- */
interface IOSInsetGroupProps {
  header?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
}

export const IOSInsetGroup: React.FC<IOSInsetGroupProps> = ({
  header,
  footer,
  children,
  className = '',
}) => {
  return (
    <section className={`mx-4 ${className}`}>
      {header && (
        <h2 className="px-3 pb-1.5 text-[11px] font-mono-tabular uppercase tracking-wider text-[#9C9A92] dark:text-[#5E5D58]">
          {header}
        </h2>
      )}
      <div className="rounded-[14px] overflow-hidden studio-surface">
        {children}
      </div>
      {footer && (
        <p className="px-3 pt-1.5 text-xs leading-relaxed text-[#63625E] dark:text-[#9E9C94]">
          {footer}
        </p>
      )}
    </section>
  );
};

interface IOSListRowProps {
  children: React.ReactNode;
  leadingIcon?: React.ReactNode;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  isLast?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  destructive?: boolean;
  className?: string;
}

export const IOSListRow: React.FC<IOSListRowProps> = ({
  children,
  leadingIcon,
  trailing,
  showChevron = false,
  isLast = false,
  onClick,
  ariaLabel,
  destructive = false,
  className = '',
}) => {
  const dividerMargin = leadingIcon ? 'ml-[52px]' : 'ml-[16px]';

  const content = (
    <>
      <div
        className={`flex w-full min-h-[44px] items-center gap-3 px-4 py-[11px] ${className}`}
      >
        {leadingIcon && <div className="shrink-0">{leadingIcon}</div>}
        <div
          className={`flex-1 min-w-0 text-sm leading-[20px] ${
            destructive
              ? 'text-[#E11D48] dark:text-[#F43F5E]'
              : 'text-[#141413] dark:text-[#F2F0E8]'
          }`}
        >
          {children}
        </div>
        {trailing && <div className="shrink-0 flex items-center gap-2">{trailing}</div>}
        {showChevron && (
          <ChevronRight
            className="w-[16px] h-[16px] shrink-0 text-[#9C9A92] dark:text-[#5E5D58]"
            strokeWidth={2.25}
          />
        )}
      </div>
      {!isLast && (
        <div
          aria-hidden="true"
          className={`${dividerMargin} h-[1px] bg-black/[0.06] dark:bg-white/[0.06]`}
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className="block w-full text-left cursor-pointer hover:bg-[#ECEAE4]/50 dark:hover:bg-[#1D1D1B]/60 active:bg-[#ECEAE4] dark:active:bg-[#1D1D1B] transition-colors duration-120"
      >
        {content}
      </button>
    );
  }

  return <div className="w-full">{content}</div>;
};

/* -------------------------------------------------------------------------- */
/*  Bottom Sheet                                                              */
/* -------------------------------------------------------------------------- */
interface IOSBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  leftActionLabel?: string;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}

export const IOSBottomSheet: React.FC<IOSBottomSheetProps> = ({
  isOpen,
  onClose,
  title,
  leftActionLabel = 'Отмена',
  rightAction,
  children,
  testId,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const releaseScrollLock = acquireBodyScrollLock();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      releaseScrollLock();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center pt-[calc(var(--safe-top)+16px)] pl-[var(--safe-left)] pr-[var(--safe-right)]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-black/40 dark:bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet surface */}
      <div className="relative z-10 flex w-full max-w-[430px] max-h-[calc(100dvh-var(--safe-top)-16px)] flex-col rounded-t-[14px] bg-[#F6F5F1] dark:bg-[#141413] shadow-[0_-10px_40px_rgba(0,0,0,0.28)]">
        {/* Grabber Handle */}
        <div className="flex justify-center pt-[8px] pb-[4px] shrink-0">
          <div className="h-[5px] w-[36px] rounded-full bg-[#9C9A92]/40 dark:bg-[#5E5D58]/60" />
        </div>

        {/* Sheet Navigation Header */}
        <div className="flex items-center justify-between px-4 h-[44px] border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[64px] text-left text-sm font-medium text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] cursor-pointer"
          >
            {leftActionLabel}
          </button>
          <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F2F0E8] truncate px-2">
            {title}
          </h3>
          <div className="min-w-[64px] flex justify-end">
            {rightAction || <span className="w-[64px]" />}
          </div>
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain pt-4 pb-[max(24px,calc(var(--safe-bottom)+16px))]">
          {children}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  System Alert Dialog (270px centered modal with backdrop-blur)             */
/* -------------------------------------------------------------------------- */
interface IOSAlertProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const IOSAlert: React.FC<IOSAlertProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Отмена',
  destructive = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const releaseScrollLock = acquireBodyScrollLock();
    return () => releaseScrollLock();
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-60 flex items-center justify-center px-6 pt-[var(--safe-top)] pb-[var(--safe-bottom)]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ios-alert-title"
      aria-describedby="ios-alert-desc"
    >
      <div
        className="fixed inset-0 bg-black/40 dark:bg-black/65"
        onClick={onCancel}
        aria-hidden="true"
      />
      <div className="relative z-10 w-[270px] overflow-hidden rounded-[14px] studio-surface backdrop-blur-2xl">
        <div className="px-4 pt-5 pb-4 text-center">
          <h3
            id="ios-alert-title"
            className="text-sm font-semibold leading-[20px] text-[#141413] dark:text-[#F2F0E8]"
          >
            {title}
          </h3>
          <p
            id="ios-alert-desc"
            className="mt-1 text-xs leading-[18px] text-[#63625E] dark:text-[#9E9C94]"
          >
            {message}
          </p>
        </div>

        <div className="grid grid-cols-2 border-t border-black/[0.06] dark:border-white/[0.07]">
          <button
            type="button"
            onClick={onCancel}
            className="flex h-[44px] items-center justify-center text-xs font-medium text-[#63625E] dark:text-[#9E9C94] border-r border-black/[0.06] dark:border-white/[0.07] hover:bg-[#ECEAE4]/50 dark:hover:bg-[#1D1D1B] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex h-[44px] items-center justify-center text-xs font-semibold cursor-pointer hover:bg-[#ECEAE4]/50 dark:hover:bg-[#1D1D1B] ${
              destructive
                ? 'text-[#E11D48] dark:text-[#F43F5E]'
                : 'text-[#141413] dark:text-[#F2F0E8]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
