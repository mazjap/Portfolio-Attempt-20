// The emulator's settings popover: the keyboard map, gamepad layout, volume, and
// screen effects. SwiftNESEmbed opens it from the toolbar's gear and owns the
// settings; this only shows them and reports changes.
import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import {
  DEFAULT_KEYMAP,
  KEY_ACTIONS,
  MAX_KEYS_PER_ACTION,
  bindKey,
  isBindable,
  keyLabel,
  sameKeymap,
  unbindKey,
  type EmulatorSettings,
  type KeyAction,
} from './settings';

interface Props {
  id: string;
  settings: EmulatorSettings;
  onChange: (settings: EmulatorSettings) => void;
  /** `returnFocus` is true when closed from the keyboard or the close button. */
  onClose: (returnFocus: boolean) => void;
  layout: ReadonlyMap<string, string> | null;
  /** Whether anything (the settings, or mute) differs from the defaults. */
  canReset: boolean;
  /** Puts every setting, and mute, back to the default. */
  onReset: () => void;
  ref?: Ref<HTMLDivElement>;
}

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-xcode-accent';

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="mt-3 first-of-type:mt-0">
      <legend className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-xcode-text/50">{legend}</legend>
      {children}
    </fieldset>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className={`h-4 w-4 accent-[rgb(var(--xcode-accent))] ${focusRing}`}
      />
    </label>
  );
}

export default function SettingsPanel({ id, settings, onChange, onClose, layout, canReset, onReset, ref }: Props) {
  const [capturing, setCapturing] = useState<KeyAction | null>(null);
  const addButtons = useRef(new Map<KeyAction, HTMLButtonElement>());
  const boundAt = useRef(-Infinity);
  const { keymap } = settings;

  const update = (changes: Partial<EmulatorSettings>) => onChange({ ...settings, ...changes });

  // While capturing, the next key pressed (other than Escape or Tab) is the new key.
  const onCaptureKey = (action: KeyAction, event: KeyboardEvent<HTMLButtonElement>) => {
    if (capturing !== action) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // cancel, but leave the panel open
      setCapturing(null);
      return;
    }
    if (event.code === 'Tab') {
      setCapturing(null);
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey || !isBindable(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    boundAt.current = event.timeStamp;
    update({ keymap: bindKey(keymap, action, event.code) });
    setCapturing(null);
  };

  const onAddClick = (action: KeyAction, event: MouseEvent<HTMLButtonElement>) => {
    // Enter and Space can be the key just bound; their click mustn't start capturing again.
    if (event.detail === 0 && event.timeStamp - boundAt.current < 1000) return;
    if (keymap[action].length >= MAX_KEYS_PER_ACTION) return;
    setCapturing(capturing === action ? null : action);
  };

  const remove = (action: KeyAction, code: string) => {
    update({ keymap: unbindKey(keymap, action, code) });
    addButtons.current.get(action)?.focus(); // the removed key's button is gone
  };

  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-label="Emulator settings"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose(true);
      }}
      className="absolute right-2 top-11 z-20 w-[min(22rem,calc(100%-1rem))] max-h-[calc(100%-3.25rem)] overflow-y-auto overscroll-contain rounded-lg border border-black/60 bg-[#2F2F32] p-3 text-sm text-xcode-text shadow-2xl outline-none"
    >
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold">Settings</p>
        <button
          type="button"
          onClick={() => onClose(true)}
          aria-label="Close settings"
          className={`grid h-6 w-6 place-items-center rounded-md text-xcode-muted hover:bg-white/10 hover:text-xcode-text ${focusRing}`}
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
        </button>
      </div>

      <Group legend="Keyboard">
        <p className="mb-2 text-xs text-xcode-text/60">Press + and then a key to add it. A key does one thing, so adding it here takes it from anything else.</p>
        <ul className="space-y-1">
          {KEY_ACTIONS.map(({ action, label }) => {
            const full = keymap[action].length >= MAX_KEYS_PER_ACTION;
            const listening = capturing === action;
            return (
              <li key={action} className="grid grid-cols-[4rem_1fr] items-start gap-2">
                <span className="pt-0.5 text-xcode-text/80">{label}</span>
                <div className="flex flex-wrap gap-1">
                  {keymap[action].map(code => {
                    const name = keyLabel(code, layout);
                    return (
                      <span key={code} className="inline-flex h-6 items-center rounded border border-white/15 bg-white/5 pl-1.5 text-xs">
                        <kbd className="font-sans">{name}</kbd>
                        <button
                          type="button"
                          onClick={() => remove(action, code)}
                          aria-label={`Remove ${name} from ${label}`}
                          title={`Remove ${name}`}
                          className={`ml-0.5 grid h-full w-5 place-items-center rounded-r text-xcode-text/50 hover:bg-white/10 hover:text-xcode-text ${focusRing}`}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                  <button
                    ref={(button) => {
                      if (button) addButtons.current.set(action, button);
                      else addButtons.current.delete(action);
                    }}
                    type="button"
                    onClick={(event) => onAddClick(action, event)}
                    onKeyDown={(event) => onCaptureKey(action, event)}
                    onBlur={() => listening && setCapturing(null)}
                    aria-disabled={full || undefined}
                    aria-label={listening ? `Press a key for ${label}, or Escape to cancel` : `Add a key for ${label}`}
                    title={full ? `${label} has ${MAX_KEYS_PER_ACTION} keys already` : undefined}
                    className={`h-6 rounded border px-1.5 text-xs ${focusRing} ${
                      listening
                        ? 'border-xcode-accent text-xcode-accent'
                        : full
                          ? 'border-dashed border-white/10 text-xcode-text/30 cursor-not-allowed'
                          : 'border-dashed border-white/25 text-xcode-text/60 hover:border-white/40 hover:text-xcode-text'
                    }`}
                  >
                    {listening ? 'Press a key…' : '+'}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => update({ keymap: DEFAULT_KEYMAP })}
          disabled={sameKeymap(keymap, DEFAULT_KEYMAP)}
          className={`mt-2 rounded-md bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20 disabled:opacity-40 disabled:hover:bg-white/10 ${focusRing}`}
        >
          Restore default keys
        </button>
      </Group>

      <Group legend="Gamepad">
        <Toggle label="Swap A and B" checked={settings.swapGamepadAB} onChange={(swapGamepadAB) => update({ swapGamepadAB })} />
      </Group>

      <Group legend="Sound">
        <label className="flex items-center gap-3 py-1">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(settings.volume * 100)}
            onChange={(event) => update({ volume: Number(event.target.value) / 100 })}
            className={`min-w-0 flex-1 accent-[rgb(var(--xcode-accent))] ${focusRing}`}
          />
          <output className="w-9 text-right tabular-nums text-xcode-text/70">{Math.round(settings.volume * 100)}%</output>
        </label>
      </Group>

      <Group legend="Screen">
        <Toggle label="Scanlines" checked={settings.scanlines} onChange={(scanlines) => update({ scanlines })} />
        <Toggle label="Smooth pixels" checked={settings.smoothing} onChange={(smoothing) => update({ smoothing })} />
      </Group>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
        <p className="text-xs text-xcode-text/50">Saved in this browser for your next visit.</p>
        {/* aria-disabled rather than disabled, so focus stays on it after a reset */}
        <button
          type="button"
          onClick={() => canReset && onReset()}
          aria-disabled={!canReset || undefined}
          className={`shrink-0 rounded-md px-2.5 py-1 text-xs ${focusRing} ${
            canReset ? 'bg-white/10 hover:bg-white/20' : 'bg-white/10 opacity-40 cursor-not-allowed'
          }`}
        >
          Reset all settings
        </button>
      </div>
    </div>
  );
}
