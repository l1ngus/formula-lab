import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  acquireBodyScrollLock,
  shouldDismissSheet,
} from '../utils/mobileViewport';

export interface ResponsiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  panelHeightClass?: string;
  testId?: string;
}

/**
 * Adaptive Overlay Component (ResponsiveModal / AdaptiveSheet):
 * - Mobile (< 768px): Bottom Sheet with 16px top radius, drag handle, safe-area
 *   top/bottom/side clearance, iOS-safe scroll lock, and momentum swipe-down to close.
 * - Desktop (>= 768px): Centered Dialog (default max-width: 480px, customizable via maxWidthClass)
 *   with Escape key and backdrop click dismissal.
 */
export const ResponsiveModal: React.FC<ResponsiveModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  maxWidthClass = 'md:max-w-[480px]',
  panelHeightClass = '',
  testId,
}) => {
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);
  const [isDraggingSheet, setIsDraggingSheet] = useState<boolean>(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) {
      setDragOffsetY(0);
      setIsDraggingSheet(false);
      return;
    }

    const releaseScrollLock = acquireBodyScrollLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseScrollLock();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartYRef.current = e.touches[0].clientY;
    touchStartTimeRef.current = performance.now();
    setIsDraggingSheet(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null || e.touches.length !== 1) return;
    const deltaY = e.touches[0].clientY - touchStartYRef.current;
    if (deltaY > 0) {
      setDragOffsetY(deltaY);
    } else {
      setDragOffsetY(0);
    }
  };

  const handleTouchEnd = () => {
    const elapsedMs = Math.max(1, performance.now() - touchStartTimeRef.current);
    const velocity = dragOffsetY / elapsedMs;
    if (shouldDismissSheet(dragOffsetY, velocity)) {
      onClose();
    }
    setDragOffsetY(0);
    setIsDraggingSheet(false);
    touchStartYRef.current = null;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center pl-[var(--safe-left)] pr-[var(--safe-right)] pt-[calc(var(--safe-top)+16px)] md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/40 dark:bg-black/65 backdrop-blur-xs animate-modal-backdrop"
      />

      {/* Sheet on Mobile (<768px) / Centered Dialog on Desktop (>=768px) */}
      <div
        data-testid={testId ? `${testId}-surface` : undefined}
        style={
          dragOffsetY > 0
            ? {
                transform: `translate3d(0, ${dragOffsetY}px, 0)`,
                transition: isDraggingSheet
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1)',
              }
            : undefined
        }
        className={`relative z-10 w-full ${maxWidthClass} ${panelHeightClass} max-h-[calc(100dvh-var(--safe-top)-16px)] md:max-h-[86dvh] flex flex-col rounded-t-[16px] md:rounded-[14px] studio-surface animate-modal-panel overflow-hidden`}
      >
        {/* Mobile Drag Handle (< 768px) */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0 cursor-grab active:cursor-grabbing touch-none"
          aria-hidden="true"
        >
          <div className="w-9 h-1.5 rounded-full bg-[#9C9A92]/40 dark:bg-[#5E5D58]/60" />
        </div>

        {/* Header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          className="flex items-center justify-between gap-3 px-4 md:px-6 py-2.5 md:py-4 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0 touch-none md:touch-auto"
        >
          <h2 className="text-base font-semibold tracking-tight text-[#141413] dark:text-[#F2F0E8] truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="inline-flex items-center justify-center w-11 h-11 -mr-1.5 md:mr-0 md:w-8 md:h-8 rounded-[10px] md:rounded-[8px] text-[#63625E] dark:text-[#9E9C94] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE4] dark:hover:bg-[#1D1D1B] active:scale-[0.96] transition-[background-color,color,transform] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div
          className={`flex-1 min-h-0 p-4 md:p-6 overflow-y-auto overscroll-contain custom-scrollbar ${
            footer ? '' : 'pb-[max(16px,var(--safe-bottom))] md:pb-6'
          }`}
        >
          {children}
        </div>

        {/* Optional Anchored Footer */}
        {footer && (
          <div className="px-4 md:px-6 pt-3.5 pb-[max(16px,var(--safe-bottom))] md:py-4 border-t border-black/[0.06] dark:border-white/[0.07] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'danger';
  onClick: () => void;
}

interface ResponsiveActionMenuProps {
  triggerLabel: string;
  triggerIcon: React.ReactNode;
  title?: string;
  items: ActionMenuItem[];
}

export const ResponsiveActionMenu: React.FC<ResponsiveActionMenuProps> = ({
  triggerLabel,
  triggerIcon,
  title,
  items,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const releaseScrollLock =
      typeof window !== 'undefined' && window.innerWidth < 768
        ? acquireBodyScrollLock()
        : () => {};

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
      releaseScrollLock();
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((v) => !v);
        }}
        aria-label={triggerLabel}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title={triggerLabel}
        className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] md:min-w-[30px] md:min-h-[30px] p-1.5 rounded-[8px] text-[#9C9A92] dark:text-[#5E5D58] hover:text-[#141413] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE4] dark:hover:bg-[#1D1D1B] active:scale-[0.96] transition-[background-color,color,transform] duration-120 ease-[cubic-bezier(0.16,1,0.3,1)]"
      >
        {triggerIcon}
      </button>

      {isOpen && (
        <>
          {/* Desktop Popover / Dropdown Menu (>= 768px) */}
          <div
            role="menu"
            aria-label={title || triggerLabel}
            className="hidden md:block absolute right-0 top-full mt-1.5 z-40 w-48 py-1 rounded-[10px] studio-surface backdrop-blur-md origin-top-right"
          >
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                  item.onClick();
                }}
                className={`w-full h-[34px] px-3 text-left text-xs font-medium flex items-center gap-2 transition-colors duration-120 ${
                  item.variant === 'danger'
                    ? 'text-[#E11D48] dark:text-[#F43F5E] hover:bg-rose-500/10'
                    : 'text-[#141413] dark:text-[#F2F0E8] hover:bg-[#ECEAE4] dark:hover:bg-[#1D1D1B]'
                }`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>

          {/* Mobile Action Sheet (< 768px) */}
          <div
            className="md:hidden fixed inset-0 z-50 flex flex-col justify-end pt-[calc(var(--safe-top)+16px)] pl-[max(12px,var(--safe-left))] pr-[max(12px,var(--safe-right))] pb-[max(16px,var(--safe-bottom))]"
            role="dialog"
            aria-modal="true"
            aria-label={title || triggerLabel}
          >
            <div
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            />
            <div className="relative z-10 space-y-2">
              <div className="rounded-[14px] studio-surface overflow-hidden divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                {title && (
                  <div className="px-4 py-2.5 text-center text-[11px] font-medium text-[#9C9A92] dark:text-[#5E5D58]">
                    {title}
                  </div>
                )}
                {items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsOpen(false);
                      item.onClick();
                    }}
                    className={`w-full min-h-[48px] px-4 text-sm font-medium flex items-center justify-center gap-2 active:bg-[#ECEAE4] dark:active:bg-[#1D1D1B] ${
                      item.variant === 'danger'
                        ? 'text-[#E11D48] dark:text-[#F43F5E]'
                        : 'text-[#141413] dark:text-[#F2F0E8]'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                className="w-full min-h-[48px] rounded-[14px] studio-surface text-sm font-semibold text-[#141413] dark:text-[#F2F0E8] active:scale-[0.98] transition-transform duration-120"
              >
                Отмена
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const AdaptiveSheet = ResponsiveModal;
