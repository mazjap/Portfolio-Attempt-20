// The emulator a `![SwiftNES]` line in Markdown turns into (see src/lib/embeds.ts):
// a Simulator-style window running SwiftNES, Jordan's NES emulator, compiled to
// WebAssembly. Nothing is downloaded until the visitor presses Run or opens a ROM.
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react';
import demoURL from '../../vendor/swiftnes/brickbreaker.nes?url';
import demoLicenseURL from '../../vendor/swiftnes/brickbreaker.LICENSE.txt?url&no-inline';
import { EmulatorSession, NESButton, readMuted, type SessionState } from './session';
import SettingsPanel from './SettingsPanel';
import {
  DEFAULT_SETTINGS,
  clearSettings,
  describeKeys,
  isDefaultSettings,
  keyLabel,
  loadKeyboardLayout,
  loadSettings,
  saveSettings,
  type EmulatorSettings,
} from './settings';

const DEMO_NAME = 'BrickBreaker';
const MAX_ROM_BYTES = 4 * 1024 * 1024;

const TOUCH_BUTTONS: Record<string, number> = {
  up: NESButton.UP, down: NESButton.DOWN, left: NESButton.LEFT, right: NESButton.RIGHT,
  a: NESButton.A, b: NESButton.B, start: NESButton.START, select: NESButton.SELECT,
};

const maskFor = (names: string) => names.split(' ').reduce((all, name) => all | (TOUCH_BUTTONS[name] ?? 0), 0);

function ToolbarButton({ label, onClick, disabled, pressed, expanded, controls, buttonRef, children }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  /** For a button that opens a popover: whether it's open, and its ID. */
  expanded?: boolean;
  controls?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      title={label}
      className="h-7 min-w-7 px-1.5 rounded-md text-xcode-muted hover:text-xcode-text hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-xcode-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-xcode-accent"
    >
      {children}
    </button>
  );
}

function OverlayButton({ primary, onClick, children }: { primary?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`px-3.5 py-1.5 rounded-md text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-xcode-accent ${
        primary ? 'bg-xcode-accent text-black hover:brightness-110' : 'bg-white/10 text-xcode-text hover:bg-white/20'
      }`}
    >
      {children}
    </button>
  );
}

// Small line icons, drawn with currentColor.
const Icon = {
  play: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M5 3.5v9l7-4.5z" fill="currentColor" /></svg>,
  pause: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M5 3.5h2v9H5zM9 3.5h2v9H9z" fill="currentColor" /></svg>,
  reset: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 0 1.3-3.2M3.5 3v2.3h2.3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  sound: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M3 6.2h2.2L8.5 3.5v9L5.2 9.8H3z" fill="currentColor" /><path d="M10.5 5.8a3 3 0 0 1 0 4.4M12 4.3a5 5 0 0 1 0 7.4" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>,
  muted: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M3 6.2h2.2L8.5 3.5v9L5.2 9.8H3z" fill="currentColor" /><path d="M10.5 6.2l3.3 3.6M13.8 6.2l-3.3 3.6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>,
  open: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M2.5 4.5h4l1.2 1.3h5.8v6.7h-11z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /></svg>,
  settings: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M2.5 4.5h4M9.5 4.5h4M2.5 11.5h7M12.5 11.5h1" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /><circle cx="8" cy="4.5" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><circle cx="11" cy="11.5" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>,
  fullscreen: <svg viewBox="0 0 16 16" className="w-4 h-4" aria-hidden="true"><path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>,
};

export default function SwiftNESEmbed() {
  const rootRef = useRef<HTMLElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sessionRef = useRef<EmulatorSession | null>(null);
  const touchesRef = useRef(new Map<number, number>());
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsPanelRef = useRef<HTMLDivElement>(null);
  const pausedForSettings = useRef(false);
  const settingsId = useId();

  const [state, setState] = useState<SessionState>(() => ({ status: 'idle', title: null, message: null, muted: readMuted() }));
  const [touchHeld, setTouchHeld] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [settings, setSettings] = useState<EmulatorSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [layout, setLayout] = useState<ReadonlyMap<string, string> | null>(null);

  useEffect(() => {
    const session = new EmulatorSession(canvasRef.current!, setState);
    sessionRef.current = session;
    return () => {
      session.destroy();
      sessionRef.current = null;
    };
  }, []);

  useEffect(() => {
    sessionRef.current?.configure(settings);
  }, [settings]);

  // Key names as printed on this keyboard, where the browser can say (Chromium).
  useEffect(() => {
    let current = true;
    void loadKeyboardLayout().then(map => current && setLayout(map));
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    if (settingsOpen) settingsPanelRef.current?.focus({ preventScroll: true });
  }, [settingsOpen]);

  // Stop when scrolled out of view.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => sessionRef.current?.setVisible(entry.isIntersecting), { threshold: 0.15 });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const { status } = state;
  const active = status === 'running' || status === 'paused';
  const focusScreen = () => screenRef.current?.focus({ preventScroll: true });

  const updateSettings = (next: EmulatorSettings) => {
    if (next.volume !== settings.volume && next.volume > 0 && state.muted) sessionRef.current?.setMuted(false);
    setSettings(next);
    saveSettings(next);
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    clearSettings();
    if (state.muted) sessionRef.current?.setMuted(false);
  };

  // The game waits while the settings are open, and carries on when they close.
  const openSettings = () => {
    if (status === 'running') {
      sessionRef.current?.setPaused(true);
      pausedForSettings.current = true;
    }
    setSettingsOpen(true);
  };

  const closeSettings = (returnFocus: boolean) => {
    setSettingsOpen(false);
    const resume = pausedForSettings.current && sessionRef.current?.state.status === 'paused';
    pausedForSettings.current = false;
    if (resume) sessionRef.current?.setPaused(false);
    if (returnFocus) {
      if (resume) focusScreen();
      else settingsButtonRef.current?.focus();
    }
  };

  // A click anywhere else closes the settings.
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node;
      if (settingsPanelRef.current?.contains(target) || settingsButtonRef.current?.contains(target)) return;
      closeSettings(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  });

  const runDemo = () => {
    void sessionRef.current?.loadURL(demoURL, DEMO_NAME);
    focusScreen();
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    const session = sessionRef.current;
    if (!session) return;
    if (file.size > MAX_ROM_BYTES) {
      session.showError(`${file.name} is too big to be an NES ROM.`);
      return;
    }
    focusScreen();
    await session.loadROM(new Uint8Array(await file.arrayBuffer()), file.name.replace(/\.nes$/i, ''));
  };

  const toggleFullscreen = () => {
    const screen = screenRef.current;
    if (!screen) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void screen.requestFullscreen?.().catch(() => {});
    focusScreen();
  };

  // Keys only reach the game while the screen has focus, so the page still scrolls normally.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return; // leave browser shortcuts alone
    const session = sessionRef.current;
    if (!session || !active) return;
    if (settings.keymap.pause.includes(event.code)) {
      session.setPaused(status === 'running');
      event.preventDefault();
      return;
    }
    if (session.keyDown(event.code)) event.preventDefault();
  };

  // On-screen buttons follow the finger, so a thumb can slide from ◀ to ▲ or from B to A.
  const trackTouch = (event: PointerEvent<HTMLDivElement>) => {
    const touches = touchesRef.current;
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture?.(event.pointerId);
    else if (!touches.has(event.pointerId)) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-buttons]');
    touches.set(event.pointerId, target && event.currentTarget.contains(target) ? maskFor(target.dataset.buttons ?? '') : 0);
    syncTouches();
    event.preventDefault();
  };

  const releaseTouch = (event: PointerEvent<HTMLDivElement>) => {
    touchesRef.current.delete(event.pointerId);
    syncTouches();
  };

  const syncTouches = () => {
    let held = 0;
    for (const buttons of touchesRef.current.values()) held |= buttons;
    sessionRef.current?.setTouchButtons(held);
    setTouchHeld(held);
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    void openFile(event.dataTransfer.files[0]);
  };

  const touchKey = (buttons: string, label: string, className: string) => {
    const mask = maskFor(buttons);
    const held = (touchHeld & mask) === mask;
    return (
      <span
        data-buttons={buttons}
        className={`grid place-items-center select-none ${className} ${held ? 'bg-xcode-accent text-black' : ''}`}
      >
        {label}
      </span>
    );
  };

  const title = state.title ? `SwiftNES — ${state.title}` : 'SwiftNES';
  const keys = describeKeys(settings.keymap, layout);
  const pauseKey = settings.keymap.pause[0] ? ` (${keyLabel(settings.keymap.pause[0], layout)})` : '';

  return (
    <figure
      ref={rootRef}
      aria-label="SwiftNES, an NES emulator"
      className="xcode-dark-tokens relative my-6 rounded-xl overflow-hidden border border-black/60 bg-[#28282B] shadow-xl text-xcode-text"
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* Title bar, like a Simulator window */}
      <div className="flex items-center gap-2 px-3 h-10 bg-[#323235] border-b border-black/50">
        <span className="flex gap-1.5 shrink-0" aria-hidden="true">
          <span className="w-3 h-3 rounded-full bg-[#FF5F57]" />
          <span className="w-3 h-3 rounded-full bg-[#FEBC2E]" />
          <span className="w-3 h-3 rounded-full bg-[#28C840]" />
        </span>
        <span className="ml-2 min-w-0 flex-1 truncate text-xs font-medium text-xcode-text/80">{title}</span>
        <div className="flex items-center gap-0.5 shrink-0">
          {status === 'paused' ? (
            <ToolbarButton label={`Resume${pauseKey}`} onClick={() => { sessionRef.current?.setPaused(false); focusScreen(); }}>{Icon.play}</ToolbarButton>
          ) : status === 'running' ? (
            <ToolbarButton label={`Pause${pauseKey}`} onClick={() => sessionRef.current?.setPaused(true)}>{Icon.pause}</ToolbarButton>
          ) : (
            <ToolbarButton label={`Run ${DEMO_NAME}`} onClick={runDemo} disabled={status === 'loading'}>{Icon.play}</ToolbarButton>
          )}
          <ToolbarButton label="Reset" onClick={() => { sessionRef.current?.reset(); focusScreen(); }} disabled={!active}>{Icon.reset}</ToolbarButton>
          <ToolbarButton label={state.muted ? 'Unmute' : 'Mute'} pressed={state.muted} onClick={() => sessionRef.current?.setMuted(!state.muted)}>
            {state.muted ? Icon.muted : Icon.sound}
          </ToolbarButton>
          <ToolbarButton label="Open a ROM" onClick={() => fileRef.current?.click()}>{Icon.open}</ToolbarButton>
          <ToolbarButton label="Full screen" onClick={toggleFullscreen}>{Icon.fullscreen}</ToolbarButton>
          <ToolbarButton
            label="Settings"
            buttonRef={settingsButtonRef}
            expanded={settingsOpen}
            controls={settingsId}
            onClick={() => (settingsOpen ? closeSettings(true) : openSettings())}
          >
            {Icon.settings}
          </ToolbarButton>
        </div>
      </div>

      {/* The screen */}
      <div
        ref={screenRef}
        tabIndex={0}
        role="application"
        aria-label={state.title ? `${state.title}. Keys: ${keys}.` : 'Game screen'}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => sessionRef.current?.keyUp(event.code)}
        onBlur={() => sessionRef.current?.releaseAll()}
        onPointerDown={() => focusScreen()}
        className="relative bg-black outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-xcode-accent [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:justify-center"
      >
        {/* Sized to the canvas, so scanlines line up with its rows; full screen, as big as fits. */}
        <div className="relative [:fullscreen>&]:w-[min(100vw,calc(100vh*16/15))]">
          <canvas
            ref={canvasRef}
            width={256}
            height={240}
            className={`block w-full h-auto ${settings.smoothing ? '' : '[image-rendering:pixelated]'}`}
          />
          {settings.scanlines && (
            <div
              aria-hidden="true"
              data-testid="scanlines"
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage: 'linear-gradient(to bottom, transparent 50%, rgb(0 0 0 / 0.35) 50%)',
                backgroundSize: '100% calc(100% / 240)',
              }}
            />
          )}
        </div>

        {status !== 'running' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-6 text-center bg-black/75" role="status">
            {status === 'idle' && (
              <>
                <p className="text-lg font-semibold">SwiftNES</p>
                <p className="text-sm text-xcode-text/75 max-w-[42ch]">An NES emulator written in Swift, running here as WebAssembly. With sound!</p>
              </>
            )}
            {status === 'loading' && <p className="text-sm text-xcode-text/80">Loading{state.title ? ` ${state.title}` : ''}…</p>}
            {status === 'paused' && <p className="text-lg font-semibold">Paused</p>}
            {status === 'crashed' && <p className="text-lg font-semibold">The emulator crashed.</p>}
            {status === 'error' && <p className="text-base font-semibold">That didn't work.</p>}
            {(status === 'crashed' || status === 'error') && state.message && (
              <p className="text-sm text-xcode-text/75 max-w-[48ch] break-words">{state.message}</p>
            )}

            <div className="flex flex-wrap justify-center gap-2 mt-4">
              {(status === 'idle' || status === 'error') && (
                <>
                  <OverlayButton primary onClick={runDemo}>▶ Run {DEMO_NAME}</OverlayButton>
                  <OverlayButton onClick={() => fileRef.current?.click()}>Open a ROM…</OverlayButton>
                </>
              )}
              {status === 'paused' && (
                <OverlayButton primary onClick={() => { sessionRef.current?.setPaused(false); focusScreen(); }}>Resume</OverlayButton>
              )}
              {status === 'crashed' && (
                <OverlayButton primary onClick={() => void sessionRef.current?.restart()}>Restart</OverlayButton>
              )}
            </div>
            {status === 'idle' && <p className="mt-3 text-xs text-xcode-text/50">Downloads about 2 MB.</p>}
          </div>
        )}

        {dragging && (
          <div className="absolute inset-2 grid place-items-center rounded-lg border-2 border-dashed border-xcode-accent bg-black/80 text-sm pointer-events-none">
            Drop a .nes file to play it
          </div>
        )}
      </div>

      {/* Touch controls, on touch screens only */}
      <div
        aria-hidden="true"
        onPointerDown={trackTouch}
        onPointerMove={trackTouch}
        onPointerUp={releaseTouch}
        onPointerCancel={releaseTouch}
        onContextMenu={(event) => event.preventDefault()}
        className="hidden [@media(pointer:coarse)]:grid grid-cols-[auto_1fr_auto] items-center gap-2 px-3 py-4 touch-none select-none [-webkit-touch-callout:none] text-xcode-text/70"
      >
        <div className="grid grid-cols-[repeat(3,2.5rem)] grid-rows-[repeat(3,2.5rem)]">
          {touchKey('up left', '', '')}
          {touchKey('up', '▲', 'rounded-md bg-white/10')}
          {touchKey('up right', '', '')}
          {touchKey('left', '◀', 'rounded-md bg-white/10')}
          <span />
          {touchKey('right', '▶', 'rounded-md bg-white/10')}
          {touchKey('down left', '', '')}
          {touchKey('down', '▼', 'rounded-md bg-white/10')}
          {touchKey('down right', '', '')}
        </div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-[0.6rem] uppercase tracking-wider">
          {touchKey('select', 'Select', 'h-7 px-2.5 rounded-full bg-white/10')}
          {touchKey('start', 'Start', 'h-7 px-2.5 rounded-full bg-white/10')}
        </div>
        <div className="flex gap-2 font-bold">
          {touchKey('b', 'B', 'w-12 h-12 rounded-full bg-white/10 mt-6')}
          {touchKey('a', 'A', 'w-12 h-12 rounded-full bg-white/10')}
        </div>
      </div>

      <figcaption className="px-3 py-2 text-xs leading-5 text-xcode-text/60 border-t border-black/40 bg-[#2B2B2E]">
        {state.message && active && <span className="block text-xcode-yellow">{state.message}</span>}
        <span className="[@media(pointer:coarse)]:hidden">
          Click the screen, then use {keys}. Gamepads work too, and you can change the keys in Settings.{' '}
        </span>
        Open or drop your own .nes file; it stays on your device.{' '}
        <a href="https://github.com/AleffCorrea/BrickBreaker" target="_blank" rel="noopener noreferrer" className="text-xcode-accent hover:underline">BrickBreaker</a>{' '}
        is by Aleff Correa (<a href={demoLicenseURL} target="_blank" rel="noopener noreferrer" className="text-xcode-accent hover:underline">MIT</a>).
      </figcaption>

      {settingsOpen && (
        <SettingsPanel
          ref={settingsPanelRef}
          id={settingsId}
          settings={settings}
          onChange={updateSettings}
          canReset={state.muted || !isDefaultSettings(settings)}
          onReset={resetSettings}
          onClose={closeSettings}
          layout={layout}
        />
      )}

      <input
        ref={fileRef}
        type="file"
        accept=".nes,application/x-nes-rom"
        hidden
        onChange={(event) => {
          void openFile(event.target.files?.[0]);
          event.target.value = ''; // so picking the same file again still loads it
        }}
      />
    </figure>
  );
}
