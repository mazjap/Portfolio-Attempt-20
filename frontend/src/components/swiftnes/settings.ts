// The emulator's settings: the keyboard map, volume, gamepad layout, and how the
// screen is drawn. Kept in localStorage (per visitor, per browser), and validated
// when read, since anything can be in there.

/** What a key can do: one of the controller's buttons, or pause. */
export type KeyAction = 'up' | 'down' | 'left' | 'right' | 'a' | 'b' | 'start' | 'select' | 'pause';

export type Keymap = Record<KeyAction, string[]>;

export interface EmulatorSettings {
  /** `KeyboardEvent.code`s for each action, so the keys stay put on any keyboard layout. */
  keymap: Keymap;
  /** 0 to 1. */
  volume: number;
  /** Swap a gamepad's A and B, for pads whose right face button should be B. */
  swapGamepadAB: boolean;
  /** Dark lines between the rows, like a CRT. */
  scanlines: boolean;
  /** Smooth the pixels when scaling up, instead of keeping them sharp. */
  smoothing: boolean;
}

/** In the order the settings list them. */
export const KEY_ACTIONS: readonly { action: KeyAction; label: string }[] = [
  { action: 'up', label: 'Up' },
  { action: 'down', label: 'Down' },
  { action: 'left', label: 'Left' },
  { action: 'right', label: 'Right' },
  { action: 'a', label: 'A' },
  { action: 'b', label: 'B' },
  { action: 'start', label: 'Start' },
  { action: 'select', label: 'Select' },
  { action: 'pause', label: 'Pause' },
];

/** Most keys one action can have. */
export const MAX_KEYS_PER_ACTION = 4;

export const DEFAULT_KEYMAP: Keymap = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  a: ['KeyX', 'KeyK'],
  b: ['KeyZ', 'KeyJ'],
  start: ['Enter', 'NumpadEnter'],
  select: ['ShiftLeft', 'ShiftRight', 'Backspace'],
  pause: ['KeyP'],
};

export const DEFAULT_SETTINGS: EmulatorSettings = {
  keymap: DEFAULT_KEYMAP,
  volume: 1,
  swapGamepadAB: false,
  scanlines: false,
  smoothing: false,
};

const STORAGE_KEY = 'swiftnes-settings';
const KEY_CODE = /^[A-Za-z0-9]{1,32}$/;

/**
 * Keys that can't be bound: Escape and Tab leave the settings and the screen, and the game never
 * sees keys pressed with ⌘, Ctrl or Option (they're left to the browser), so those can't work.
 */
export function isBindable(code: string): boolean {
  return KEY_CODE.test(code) && !/^(Escape|Tab|Meta|OS|Control|Alt|Fn)/.test(code);
}

// MARK: Storage

export function loadSettings(): EmulatorSettings {
  let stored: unknown;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return DEFAULT_SETTINGS;
  }
  return parseSettings(stored);
}

export function saveSettings(settings: EmulatorSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private windows can refuse storage; the settings last until the page closes.
  }
}

/** Forgets the saved settings, so the defaults apply (including any later changes to them). */
export function clearSettings() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was saved, then.
  }
}

/** Settings from untrusted JSON: anything missing or wrong is the default. */
export function parseSettings(value: unknown): EmulatorSettings {
  if (!value || typeof value !== 'object') return DEFAULT_SETTINGS;
  const stored = value as Record<string, unknown>;
  const boolean = (key: 'swapGamepadAB' | 'scanlines' | 'smoothing') =>
    typeof stored[key] === 'boolean' ? stored[key] : DEFAULT_SETTINGS[key];
  const volume = typeof stored.volume === 'number' && Number.isFinite(stored.volume)
    ? Math.min(Math.max(stored.volume, 0), 1)
    : DEFAULT_SETTINGS.volume;
  return {
    keymap: parseKeymap(stored.keymap),
    volume,
    swapGamepadAB: boolean('swapGamepadAB'),
    scanlines: boolean('scanlines'),
    smoothing: boolean('smoothing'),
  };
}

/** An action that's missing gets its default keys (so a new action works for people with saved keys); an empty list stays empty. */
function parseKeymap(value: unknown): Keymap {
  const stored = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const taken = new Set<string>();
  const keymap = {} as Keymap;
  for (const { action } of KEY_ACTIONS) {
    const codes = Array.isArray(stored[action]) ? stored[action] : DEFAULT_KEYMAP[action];
    keymap[action] = [];
    for (const code of codes) {
      // A key does one thing: the first action that has it keeps it.
      if (typeof code !== 'string' || !isBindable(code) || taken.has(code)) continue;
      if (keymap[action].length === MAX_KEYS_PER_ACTION) break;
      keymap[action].push(code);
      taken.add(code);
    }
  }
  return keymap;
}

// MARK: Comparing

export function sameKeymap(a: Keymap, b: Keymap): boolean {
  return KEY_ACTIONS.every(({ action }) => a[action].join() === b[action].join());
}

export function isDefaultSettings(settings: EmulatorSettings): boolean {
  return sameKeymap(settings.keymap, DEFAULT_KEYMAP)
    && settings.volume === DEFAULT_SETTINGS.volume
    && settings.swapGamepadAB === DEFAULT_SETTINGS.swapGamepadAB
    && settings.scanlines === DEFAULT_SETTINGS.scanlines
    && settings.smoothing === DEFAULT_SETTINGS.smoothing;
}

// MARK: Changing keys

/** Adds a key to an action, taking it from any other action that had it. */
export function bindKey(keymap: Keymap, action: KeyAction, code: string): Keymap {
  if (!isBindable(code) || keymap[action].includes(code) || keymap[action].length >= MAX_KEYS_PER_ACTION) return keymap;
  const next = {} as Keymap;
  for (const { action: other } of KEY_ACTIONS) next[other] = keymap[other].filter(c => c !== code);
  next[action] = [...next[action], code];
  return next;
}

export function unbindKey(keymap: Keymap, action: KeyAction, code: string): Keymap {
  return { ...keymap, [action]: keymap[action].filter(c => c !== code) };
}

/** The action a key does, if any. */
export function actionForKey(keymap: Keymap, code: string): KeyAction | null {
  return KEY_ACTIONS.find(({ action }) => keymap[action].includes(code))?.action ?? null;
}

// MARK: Names

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Enter: 'Enter', NumpadEnter: 'Num Enter', Space: 'Space', Backspace: 'Backspace', Delete: 'Delete',
  ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '§',
  Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down', Insert: 'Insert',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷', NumpadDecimal: 'Num .',
};

/**
 * What a key is called. `layout` is the keyboard's layout map, when the browser has one
 * (`navigator.keyboard.getLayoutMap()`, Chromium only), so KeyQ reads "A" on an AZERTY keyboard.
 */
export function keyLabel(code: string, layout?: ReadonlyMap<string, string> | null): string {
  const typed = layout?.get(code);
  if (typed && typed.trim() !== '') return typed.toUpperCase();
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let match: RegExpExecArray | null;
  if ((match = /^Key([A-Z])$/.exec(code))) return match[1];
  if ((match = /^Digit(\d)$/.exec(code))) return match[1];
  if ((match = /^Numpad(\d)$/.exec(code))) return `Num ${match[1]}`;
  return code;
}

/** The caption's sentence about the keys, from the first key of each action ("←↑↓→ to move, X for A, …"). */
export function describeKeys(keymap: Keymap, layout?: ReadonlyMap<string, string> | null): string {
  const first = (action: KeyAction) => keymap[action][0];
  const parts: string[] = [];
  const moves = (['left', 'up', 'down', 'right'] as const).map(first);
  if (moves.every(Boolean)) parts.push(`${moves.map(code => keyLabel(code, layout)).join(moves.every(c => c.startsWith('Arrow')) ? '' : ' ')} to move`);
  const named: [KeyAction, string][] = [['a', 'A'], ['b', 'B'], ['start', 'Start'], ['select', 'Select']];
  for (const [action, name] of named) if (first(action)) parts.push(`${keyLabel(first(action), layout)} for ${name}`);
  if (first('pause')) parts.push(`${keyLabel(first('pause'), layout)} to pause`);
  if (parts.length === 0) return 'no keys are set';
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

let layoutMap: Promise<ReadonlyMap<string, string> | null> | null = null;

/** The keyboard's layout map, where the browser has one (Chromium), or null. Asked for once. */
export function loadKeyboardLayout(): Promise<ReadonlyMap<string, string> | null> {
  const keyboard = (navigator as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
  layoutMap ??= keyboard?.getLayoutMap
    ? keyboard.getLayoutMap().catch(() => null) // refused in some frames
    : Promise.resolve(null);
  return layoutMap;
}
