import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KEYMAP,
  DEFAULT_SETTINGS,
  MAX_KEYS_PER_ACTION,
  actionForKey,
  bindKey,
  clearSettings,
  isDefaultSettings,
  describeKeys,
  isBindable,
  keyLabel,
  loadSettings,
  parseSettings,
  saveSettings,
  unbindKey,
} from './settings';

describe('emulator settings storage', () => {
  it('starts with the defaults', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('reads back what it saved', () => {
    const settings = { ...DEFAULT_SETTINGS, volume: 0.4, scanlines: true, keymap: bindKey(DEFAULT_KEYMAP, 'a', 'KeyL') };
    saveSettings(settings);
    expect(loadSettings()).toEqual(settings);
  });

  it('forgets them when cleared', () => {
    saveSettings({ ...DEFAULT_SETTINGS, smoothing: true });
    clearSettings();
    expect(localStorage.getItem('swiftnes-settings')).toBeNull();
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('knows the defaults when it sees them', () => {
    expect(isDefaultSettings(DEFAULT_SETTINGS)).toBe(true);
    expect(isDefaultSettings(parseSettings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS))))).toBe(true);
    expect(isDefaultSettings({ ...DEFAULT_SETTINGS, volume: 0.5 })).toBe(false);
    expect(isDefaultSettings({ ...DEFAULT_SETTINGS, keymap: unbindKey(DEFAULT_KEYMAP, 'pause', 'KeyP') })).toBe(false);
  });

  it('ignores storage that isn’t JSON', () => {
    localStorage.setItem('swiftnes-settings', '{oops');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('replaces anything wrong with the default, and keeps the rest', () => {
    const settings = parseSettings({
      volume: 7,
      scanlines: 'yes',
      smoothing: true,
      keymap: {
        a: ['KeyL', 'KeyL', 42, 'Escape', 'MetaLeft', '../etc', 'KeyM'],
        b: 'KeyZ',
        start: [],
        select: ['KeyL'], // taken by A
      },
    });
    expect(settings.volume).toBe(1);
    expect(settings.scanlines).toBe(false);
    expect(settings.smoothing).toBe(true);
    expect(settings.keymap.a).toEqual(['KeyL', 'KeyM']);
    expect(settings.keymap.b).toEqual(DEFAULT_KEYMAP.b);
    expect(settings.keymap.start).toEqual([]); // cleared on purpose
    expect(settings.keymap.select).toEqual([]);
    expect(settings.keymap.pause).toEqual(DEFAULT_KEYMAP.pause); // missing: a new action gets its default
  });

  it('keeps at most MAX_KEYS_PER_ACTION keys for an action', () => {
    const codes = ['KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU'];
    expect(parseSettings({ keymap: { a: codes } }).keymap.a).toEqual(codes.slice(0, MAX_KEYS_PER_ACTION));
  });
});

describe('changing keys', () => {
  it('moves a key from the action that had it', () => {
    const keymap = bindKey(DEFAULT_KEYMAP, 'a', 'KeyZ');
    expect(keymap.a).toEqual(['KeyX', 'KeyK', 'KeyZ']);
    expect(keymap.b).toEqual(['KeyJ']);
    expect(actionForKey(keymap, 'KeyZ')).toBe('a');
  });

  it("won't bind Escape, Tab, or modifier keys, or more than the limit", () => {
    for (const code of ['Escape', 'Tab', 'MetaLeft', 'ControlRight', 'AltLeft']) {
      expect(isBindable(code)).toBe(false);
      expect(bindKey(DEFAULT_KEYMAP, 'a', code)).toBe(DEFAULT_KEYMAP);
    }
    expect(isBindable('ShiftLeft')).toBe(true);
    expect(bindKey(DEFAULT_KEYMAP, 'select', 'KeyQ').select).toHaveLength(4);
    expect(bindKey(bindKey(DEFAULT_KEYMAP, 'select', 'KeyQ'), 'select', 'KeyE').select).toHaveLength(4);
  });

  it('removes a key', () => {
    expect(unbindKey(DEFAULT_KEYMAP, 'pause', 'KeyP').pause).toEqual([]);
    expect(DEFAULT_KEYMAP.pause).toEqual(['KeyP']); // not changed in place
  });
});

describe('key names', () => {
  it('names keys', () => {
    expect(keyLabel('KeyX')).toBe('X');
    expect(keyLabel('Digit4')).toBe('4');
    expect(keyLabel('Numpad4')).toBe('Num 4');
    expect(keyLabel('ArrowLeft')).toBe('←');
    expect(keyLabel('ShiftLeft')).toBe('Left Shift');
    expect(keyLabel('F13')).toBe('F13');
  });

  it("uses the keyboard's layout when it's known", () => {
    expect(keyLabel('KeyQ', new Map([['KeyQ', 'a']]))).toBe('A');
    expect(keyLabel('ArrowUp', new Map([['KeyQ', 'a']]))).toBe('↑');
  });

  it('describes the keys for the caption', () => {
    expect(describeKeys(DEFAULT_KEYMAP)).toBe('←↑↓→ to move, X for A, Z for B, Enter for Start, Left Shift for Select and P to pause');
    const wasd = { ...DEFAULT_KEYMAP, up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], pause: [] };
    expect(describeKeys(wasd)).toBe('A W S D to move, X for A, Z for B, Enter for Start and Left Shift for Select');
  });
});
