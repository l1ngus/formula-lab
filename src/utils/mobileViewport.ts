import { useEffect, useState } from 'react';

export const THEME_COLORS = {
  dark: '#0C0C0B',
  light: '#F6F5F1',
} as const;

export const MOBILE_BREAKPOINT_PX = 768;

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function getThemeMetaColor(theme: 'dark' | 'light'): string {
  return THEME_COLORS[theme];
}

export function syncThemeColorMeta(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  const color = getThemeMetaColor(theme);
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = color;
  document.documentElement.style.colorScheme = theme;
}

export interface EditableCandidate {
  tagName?: string;
  getAttribute?: (name: string) => string | null;
  isContentEditable?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
}

/**
 * Returns true if the given DOM element can summon an on-screen mobile virtual keyboard.
 * Explicitly excludes readonly/disabled fields and non-text inputs (checkbox, file, button, etc.).
 */
export function isEditableTextElement(el: EditableCandidate | null | undefined): boolean {
  if (!el || !el.tagName) return false;
  if (el.disabled || el.readOnly) return false;

  const tag = el.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;

  if (tag === 'INPUT') {
    const rawType = (el.getAttribute?.('type') || 'text').toLowerCase().trim();
    return !NON_TEXT_INPUT_TYPES.has(rawType);
  }

  return Boolean(el.isContentEditable);
}

export interface MobileKeyboardState {
  viewportWidth: number;
  baselineHeight: number;
  focusedEditable: boolean;
  vvKeyboardObserved: boolean;
  isKeyboardOpen: boolean;
}

export type MobileKeyboardEvent =
  | { type: 'focus-editable'; viewportWidth: number }
  | { type: 'blur-editable'; viewportWidth: number; currentVvHeight?: number }
  | {
      type: 'viewport-resize';
      viewportWidth: number;
      layoutHeight: number;
      vvHeight: number;
    };

const KEYBOARD_OPEN_SHRINK_PX = 120;
const KEYBOARD_CLOSE_SHRINK_PX = 80;

export function createInitialKeyboardState(
  viewportWidth: number,
  baselineHeight: number
): MobileKeyboardState {
  return {
    viewportWidth,
    baselineHeight,
    focusedEditable: false,
    vvKeyboardObserved: false,
    isKeyboardOpen: false,
  };
}

/**
 * Pure state machine that coordinates focus events + VisualViewport height deltas
 * so the mobile floating tab bar hides immediately on text input focus and also
 * recovers if the Android Back button dismisses the keyboard while focus lingers.
 */
export function reduceMobileKeyboardState(
  state: MobileKeyboardState,
  event: MobileKeyboardEvent
): MobileKeyboardState {
  if (event.viewportWidth >= MOBILE_BREAKPOINT_PX) {
    return {
      ...state,
      viewportWidth: event.viewportWidth,
      focusedEditable: false,
      vvKeyboardObserved: false,
      isKeyboardOpen: false,
    };
  }

  if (event.type === 'focus-editable') {
    return {
      ...state,
      viewportWidth: event.viewportWidth,
      focusedEditable: true,
      isKeyboardOpen: true,
    };
  }

  if (event.type === 'blur-editable') {
    const shrink =
      typeof event.currentVvHeight === 'number'
        ? state.baselineHeight - event.currentVvHeight
        : 0;
    const stillShrunk = shrink >= KEYBOARD_OPEN_SHRINK_PX;
    return {
      ...state,
      viewportWidth: event.viewportWidth,
      focusedEditable: false,
      vvKeyboardObserved: stillShrunk,
      isKeyboardOpen: stillShrunk,
    };
  }

  // viewport-resize
  const widthChanged = Math.abs(event.viewportWidth - state.viewportWidth) > 32;
  const nextBaseline = widthChanged
    ? Math.max(event.layoutHeight, event.vvHeight)
    : Math.max(state.baselineHeight, event.layoutHeight, event.vvHeight);

  const shrink = nextBaseline - event.vvHeight;

  if (shrink >= KEYBOARD_OPEN_SHRINK_PX) {
    return {
      viewportWidth: event.viewportWidth,
      baselineHeight: nextBaseline,
      focusedEditable: state.focusedEditable,
      vvKeyboardObserved: true,
      isKeyboardOpen: true,
    };
  }

  if (state.vvKeyboardObserved && shrink < KEYBOARD_CLOSE_SHRINK_PX) {
    // Keyboard was genuinely open via visualViewport and has now closed
    // (e.g., Android Back button dismissed keyboard without blurring input).
    return {
      viewportWidth: event.viewportWidth,
      baselineHeight: nextBaseline,
      focusedEditable: false,
      vvKeyboardObserved: false,
      isKeyboardOpen: false,
    };
  }

  return {
    viewportWidth: event.viewportWidth,
    baselineHeight: nextBaseline,
    focusedEditable: widthChanged ? false : state.focusedEditable,
    vvKeyboardObserved: false,
    isKeyboardOpen: widthChanged ? false : state.focusedEditable,
  };
}

/**
 * Determines whether a bottom-sheet drag gesture should dismiss the sheet,
 * supporting both distance threshold and Emil-style momentum flick dismissal.
 */
export function shouldDismissSheet(
  dragOffsetY: number,
  velocityPxPerMs: number
): boolean {
  if (dragOffsetY <= 0) return false;
  return dragOffsetY >= 72 || (dragOffsetY >= 24 && velocityPxPerMs >= 0.35);
}

/**
 * React hook that reports whether the virtual keyboard is open on mobile (< 768px).
 */
export function useMobileKeyboardOpen(): boolean {
  const [isOpen, setIsOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let state = createInitialKeyboardState(
      window.innerWidth,
      Math.max(window.innerHeight, window.visualViewport?.height ?? window.innerHeight)
    );
    let blurTimer: number | null = null;

    const dispatch = (event: MobileKeyboardEvent) => {
      state = reduceMobileKeyboardState(state, event);
      setIsOpen(state.isKeyboardOpen);
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isEditableTextElement(e.target as EditableCandidate | null)) {
        dispatch({ type: 'focus-editable', viewportWidth: window.innerWidth });
      }
    };

    const handleFocusOut = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        const active = document.activeElement as EditableCandidate | null;
        if (!isEditableTextElement(active)) {
          dispatch({
            type: 'blur-editable',
            viewportWidth: window.innerWidth,
            currentVvHeight: window.visualViewport?.height,
          });
        }
      }, 90);
    };

    const handleViewportResize = () => {
      const vv = window.visualViewport;
      dispatch({
        type: 'viewport-resize',
        viewportWidth: window.innerWidth,
        layoutHeight: window.innerHeight,
        vvHeight: vv ? vv.height : window.innerHeight,
      });
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.addEventListener('resize', handleViewportResize);
    window.visualViewport?.addEventListener('resize', handleViewportResize);

    return () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.removeEventListener('resize', handleViewportResize);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  return isOpen;
}

/* -------------------------------------------------------------------------- */
/*  Reference-Counted iOS-Safe Body Scroll Lock (no scroll-position jump)     */
/* -------------------------------------------------------------------------- */

let activeScrollLocks = 0;
let lockedScrollY = 0;
let savedBodyStyles: {
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  overflow: string;
} | null = null;
let lockedWithFixedBody = false;

export function acquireBodyScrollLock(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  activeScrollLocks += 1;
  if (activeScrollLocks === 1) {
    const body = document.body;
    savedBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    };

    if (window.innerWidth < MOBILE_BREAKPOINT_PX) {
      lockedWithFixedBody = true;
      lockedScrollY = window.scrollY || window.pageYOffset || 0;
      body.style.position = 'fixed';
      body.style.top = `-${lockedScrollY}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overflow = 'hidden';
    } else {
      lockedWithFixedBody = false;
      body.style.overflow = 'hidden';
    }
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);

    if (activeScrollLocks === 0 && savedBodyStyles) {
      const body = document.body;
      body.style.position = savedBodyStyles.position;
      body.style.top = savedBodyStyles.top;
      body.style.left = savedBodyStyles.left;
      body.style.right = savedBodyStyles.right;
      body.style.width = savedBodyStyles.width;
      body.style.overflow = savedBodyStyles.overflow;
      savedBodyStyles = null;

      if (lockedWithFixedBody) {
        lockedWithFixedBody = false;
        window.scrollTo(0, lockedScrollY);
      }
    }
  };
}
