/**
 * Keyboard / Bluetooth HID input manager, Key-Learn, and YouTube iframe focus protection.
 */

const FRIENDLY_LABELS = {
  Space: 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  Home: 'Home',
  End: 'End',
  Enter: 'Enter',
  Backspace: 'Bksp',
  Tab: 'Tab',
};

/**
 * Returns true if the event target is an editable form element.
 */
export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = (target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return false;
}

/**
 * Normalize a KeyboardEvent into a portable binding object { code, key, label }.
 */
export function normalizeKeyEvent(event) {
  const code = typeof event?.code === 'string' ? event.code : '';
  const key = typeof event?.key === 'string' ? event.key : '';

  let label = FRIENDLY_LABELS[code] || FRIENDLY_LABELS[key];
  if (!label) {
    if (key === ' ') {
      label = 'Space';
    } else if (key.length === 1) {
      label = key.toUpperCase();
    } else if (code.startsWith('Key') && code.length === 4) {
      label = code.slice(3);
    } else if (code.startsWith('Digit') && code.length === 6) {
      label = code.slice(5);
    } else {
      label = key || code || '?';
    }
  }

  return { code, key, label };
}

/**
 * Check if a KeyboardEvent matches a switch's key binding.
 */
export function matchesKeyBinding(event, binding) {
  if (!event || !binding) return false;
  if (binding.code && event.code) {
    return event.code === binding.code;
  }
  if (binding.key && typeof event.key === 'string') {
    return event.key.toLowerCase() === binding.key.toLowerCase();
  }
  return false;
}

export function formatKeyBinding(binding) {
  if (!binding) return 'Unbound';
  if (binding.label) return binding.label;
  return normalizeKeyEvent(binding).label;
}

/**
 * Browser keyboard/HID controller with Key-Learn and YouTube iframe focus monitor.
 */
export class KeyboardManager {
  constructor(options = {}) {
    this.onKeyEvent = options.onKeyEvent || (() => {});
    this.onFocusTrapped = options.onFocusTrapped || (() => {});

    this.enabled = true;
    this.learnCallback = null;
    this.focusTrapped = false;
    this._focusPollTimer = null;

    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onWindowBlur = this._checkFocusTrap.bind(this);
    this._onWindowFocus = this._checkFocusTrap.bind(this);
  }

  start() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this._onKeyDown, { capture: true });
    window.addEventListener('blur', this._onWindowBlur);
    window.addEventListener('focus', this._onWindowFocus);

    this._focusPollTimer = setInterval(() => {
      this._checkFocusTrap();
    }, 300);
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  startLearn(callback) {
    this.learnCallback = typeof callback === 'function' ? callback : null;
  }

  cancelLearn() {
    this.learnCallback = null;
  }

  isLearning() {
    return this.learnCallback !== null;
  }

  returnFocusToPage() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    window.focus();
    this._setFocusTrapped(false);
  }

  _handleKeyDown(event) {
    // Allow Escape to cancel Learn or reclaim focus
    if (event.key === 'Escape') {
      if (this.learnCallback) {
        event.preventDefault();
        const cb = this.learnCallback;
        this.learnCallback = null;
        cb(null, { cancelled: true });
        return;
      }
      if (this.focusTrapped) {
        this.returnFocusToPage();
      }
      return;
    }

    if (this.learnCallback) {
      // Ignore bare modifier keys while learning
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const binding = normalizeKeyEvent(event);
      const cb = this.learnCallback;
      this.learnCallback = null;
      cb(binding, { cancelled: false });
      return;
    }

    if (!this.enabled) return;

    // Never hijack typing inside text inputs, selects, or textareas
    const realTarget = typeof event.composedPath === 'function' ? (event.composedPath()[0] || event.target) : event.target;
    if (isEditableTarget(realTarget)) return;

    // Ignore browser/OS shortcuts with Ctrl/Cmd/Alt
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Ignore auto-repeat while a pedal or key is held down
    if (event.repeat) return;

    const handled = this.onKeyEvent(event);
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  _checkFocusTrap() {
    if (typeof document === 'undefined') return;
    const active = document.activeElement;
    const isIframe = Boolean(active && active.tagName === 'IFRAME');
    this._setFocusTrapped(isIframe);
  }

  _setFocusTrapped(next) {
    if (next !== this.focusTrapped) {
      this.focusTrapped = next;
      this.onFocusTrapped(next);
    }
  }

  destroy() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown, { capture: true });
      window.removeEventListener('blur', this._onWindowBlur);
      window.removeEventListener('focus', this._onWindowFocus);
    }
    if (this._focusPollTimer !== null) {
      clearInterval(this._focusPollTimer);
      this._focusPollTimer = null;
    }
  }
}
