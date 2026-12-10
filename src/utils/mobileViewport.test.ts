import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialKeyboardState,
  getThemeMetaColor,
  isEditableTextElement,
  reduceMobileKeyboardState,
  shouldDismissSheet,
} from './mobileViewport';

test('getThemeMetaColor returns exact Tactile Scientific Studio canvas colors', () => {
  assert.equal(getThemeMetaColor('dark'), '#0C0C0B');
  assert.equal(getThemeMetaColor('light'), '#F6F5F1');
});

test('isEditableTextElement accurately identifies keyboard-summoning controls', () => {
  assert.equal(isEditableTextElement({ tagName: 'INPUT', getAttribute: () => 'text' }), true);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', getAttribute: () => 'search' }), true);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', getAttribute: () => null }), true);
  assert.equal(isEditableTextElement({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableTextElement({ tagName: 'DIV', isContentEditable: true }), true);

  // Non-text & readonly/disabled controls should NOT summon keyboard
  assert.equal(isEditableTextElement({ tagName: 'INPUT', getAttribute: () => 'checkbox' }), false);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', getAttribute: () => 'file' }), false);
  assert.equal(isEditableTextElement({ tagName: 'TEXTAREA', readOnly: true }), false);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', disabled: true }), false);
  assert.equal(isEditableTextElement({ tagName: 'SELECT' }), false);
  assert.equal(isEditableTextElement({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableTextElement(null), false);
});

test('reduceMobileKeyboardState tracks focus, visualViewport shrink, Android back-dismiss, and desktop ignore', () => {
  let st = createInitialKeyboardState(390, 844);
  assert.equal(st.isKeyboardOpen, false);

  // Focusing a search input hides tab bar immediately on mobile
  st = reduceMobileKeyboardState(st, { type: 'focus-editable', viewportWidth: 390 });
  assert.equal(st.isKeyboardOpen, true);

  // VisualViewport shrinks when OS keyboard appears
  st = reduceMobileKeyboardState(st, {
    type: 'viewport-resize',
    viewportWidth: 390,
    layoutHeight: 844,
    vvHeight: 520,
  });
  assert.equal(st.isKeyboardOpen, true);
  assert.equal(st.vvKeyboardObserved, true);

  // Android Back button dismisses keyboard without blurring input: vvHeight restores
  st = reduceMobileKeyboardState(st, {
    type: 'viewport-resize',
    viewportWidth: 390,
    layoutHeight: 844,
    vvHeight: 830,
  });
  assert.equal(st.isKeyboardOpen, false);
  assert.equal(st.focusedEditable, false);

  // Desktop viewport (>= 768) never hides tab bar
  st = reduceMobileKeyboardState(st, { type: 'focus-editable', viewportWidth: 1024 });
  assert.equal(st.isKeyboardOpen, false);
});

test('reduceMobileKeyboardState resets cleanly on orientation change and blur', () => {
  let st = createInitialKeyboardState(390, 844);
  st = reduceMobileKeyboardState(st, { type: 'focus-editable', viewportWidth: 390 });
  assert.equal(st.isKeyboardOpen, true);

  // Blur closes keyboard state when viewport is not shrunk
  st = reduceMobileKeyboardState(st, {
    type: 'blur-editable',
    viewportWidth: 390,
    currentVvHeight: 844,
  });
  assert.equal(st.isKeyboardOpen, false);

  // Rotate from portrait (390x844) to landscape (844x390 -> wait, test phone 740x360 < 768)
  st = reduceMobileKeyboardState(st, {
    type: 'viewport-resize',
    viewportWidth: 740,
    layoutHeight: 360,
    vvHeight: 360,
  });
  assert.equal(st.baselineHeight, 360);
  assert.equal(st.isKeyboardOpen, false);
});

test('shouldDismissSheet supports distance threshold and fast flick velocity', () => {
  assert.equal(shouldDismissSheet(0, 0), false);
  assert.equal(shouldDismissSheet(50, 0.1), false);
  assert.equal(shouldDismissSheet(72, 0.05), true);
  assert.equal(shouldDismissSheet(30, 0.4), true);
  assert.equal(shouldDismissSheet(12, 0.9), false);
});
