import { describe, expect, it } from 'vitest';
import { EmulatorSession } from './session';
import { DEFAULT_SETTINGS, bindKey } from './settings';

describe('EmulatorSession keys', () => {
  const session = () => new EmulatorSession(document.createElement('canvas'), () => {});

  it('takes no keys until it has a keymap', () => {
    expect(session().keyDown('KeyX')).toBe(false);
  });

  it('takes the keys in its keymap', () => {
    const nes = session();
    nes.configure(DEFAULT_SETTINGS);
    expect(nes.keyDown('KeyX')).toBe(true);
    expect(nes.keyDown('KeyL')).toBe(false);
    expect(nes.keyDown('KeyP')).toBe(false); // pause is the embed's, not a button

    nes.configure({ ...DEFAULT_SETTINGS, keymap: bindKey(DEFAULT_SETTINGS.keymap, 'b', 'KeyX') });
    expect(nes.keyDown('KeyX')).toBe(true);
    nes.configure({ ...DEFAULT_SETTINGS, keymap: { ...DEFAULT_SETTINGS.keymap, a: [], b: [] } });
    expect(nes.keyDown('KeyX')).toBe(false);
  });
});
