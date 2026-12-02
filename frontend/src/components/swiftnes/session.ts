// One running emulator: the SwiftNES core, its 60 Hz loop, sound, and input.
// SwiftNESEmbed is the window around it. Nothing here touches React, and
// nothing is downloaded until the first ROM loads.
import wasmURL from '../../vendor/swiftnes/swiftnes.wasm?url';
import workletURL from '../../vendor/swiftnes/audio-worklet.js?url&no-inline';
import type { SwiftNES as Core } from '../../vendor/swiftnes/swiftnes.js';
import type { KeyAction, Keymap } from './settings';

type CoreModule = typeof import('../../vendor/swiftnes/swiftnes.js');

const FRAME_MS = 1000 / 60;
const MAX_CATCH_UP = 3; // frames run in one tick at most, after a stall
const MUTED_KEY = 'swiftnes-muted';

export type SessionStatus = 'idle' | 'loading' | 'running' | 'paused' | 'crashed' | 'error';

export interface SessionState {
  status: SessionStatus;
  /** The loaded game's name. */
  title: string | null;
  /** Why it stopped (error, crash), or a warning about the loaded ROM. */
  message: string | null;
  muted: boolean;
}

/** Bits of a controller byte, as `Button` in swiftnes.js. Duplicated so the UI doesn't load the core. */
export const NESButton = {
  A: 1 << 0,
  B: 1 << 1,
  SELECT: 1 << 2,
  START: 1 << 3,
  UP: 1 << 4,
  DOWN: 1 << 5,
  LEFT: 1 << 6,
  RIGHT: 1 << 7,
} as const;

/** The controller button each key action presses. Pause isn't one: the embed handles it. */
const ACTION_BUTTONS: Partial<Record<KeyAction, number>> = {
  up: NESButton.UP, down: NESButton.DOWN, left: NESButton.LEFT, right: NESButton.RIGHT,
  a: NESButton.A, b: NESButton.B, start: NESButton.START, select: NESButton.SELECT,
};

/** The settings the session itself uses (see settings.ts). */
export interface SessionOptions {
  keymap: Keymap;
  /** 0 to 1. */
  volume: number;
  swapGamepadAB: boolean;
}

export function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(muted: boolean) {
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Private windows can refuse storage; the setting just isn't remembered.
  }
}

/** Buttons held on a standard-mapping gamepad. The bottom and left face buttons are B, like an NES pad. */
function gamepadButtons(pad: Gamepad | null | undefined, swapAB: boolean): number {
  if (!pad) return 0;
  const pressed = (i: number) => pad.buttons[i]?.pressed === true;
  const [x = 0, y = 0] = pad.axes;
  const [a, b] = swapAB ? [NESButton.B, NESButton.A] : [NESButton.A, NESButton.B];
  let buttons = 0;
  if (pressed(1) || pressed(3)) buttons |= a;
  if (pressed(0) || pressed(2)) buttons |= b;
  if (pressed(8)) buttons |= NESButton.SELECT;
  if (pressed(9)) buttons |= NESButton.START;
  if (pressed(12) || y < -0.5) buttons |= NESButton.UP;
  if (pressed(13) || y > 0.5) buttons |= NESButton.DOWN;
  if (pressed(14) || x < -0.5) buttons |= NESButton.LEFT;
  if (pressed(15) || x > 0.5) buttons |= NESButton.RIGHT;
  return buttons;
}

let coreModule: Promise<CoreModule> | null = null;
function loadCoreModule(): Promise<CoreModule> {
  coreModule ??= import('../../vendor/swiftnes/swiftnes.js').catch((error) => {
    coreModule = null; // let a later attempt retry
    throw error;
  });
  return coreModule;
}

export class EmulatorSession {
  #canvas: HTMLCanvasElement;
  #context: CanvasRenderingContext2D | null;
  #onChange: (state: SessionState) => void;
  #state: SessionState;

  #module: CoreModule | null = null;
  #nes: Core | null = null;
  #rom: { bytes: Uint8Array; name: string } | null = null;

  #frameRequest = 0;
  #lastTime: number | null = null;
  #backlog = 0;
  #visible = true;
  #destroyed = false;

  #keys = new Set<string>();
  #keyButtons = new Map<string, number>();
  #volume = 1;
  #swapGamepadAB = false;
  #touch = 0;
  #tapped = 0; // pressed since the last frame, so a tap shorter than a frame still counts

  #audio: AudioContext | null = null;
  #worklet: AudioWorkletNode | null = null;

  constructor(canvas: HTMLCanvasElement, onChange: (state: SessionState) => void) {
    this.#canvas = canvas;
    this.#context = canvas.getContext('2d', { alpha: false });
    this.#onChange = onChange;
    this.#state = { status: 'idle', title: null, message: null, muted: readMuted() };
    this.#clearScreen();
  }

  get state(): SessionState {
    return this.#state;
  }

  // MARK: Loading

  /** Loads a ROM and starts it. Call from a click or drop, so sound is allowed to start. */
  async loadROM(bytes: Uint8Array, name: string) {
    this.#startAudio();
    this.#stopLoop();
    this.#update({ status: 'loading', title: name, message: null });

    try {
      this.#module ??= await loadCoreModule();
      if (!this.#nes || this.#nes.crashed) {
        this.#nes = await this.#module.SwiftNES.create({ wasmURL });
      }
    } catch (error) {
      console.error(error);
      return this.#update({ status: 'error', message: "The emulator couldn't be downloaded. Check your connection and try again." });
    }
    if (this.#destroyed) return;

    const header = this.#module.parseHeader(bytes);
    try {
      this.#nes.loadROM(bytes);
    } catch (error) {
      if (error instanceof this.#module.ROMError || error instanceof this.#module.CrashError) {
        return this.#update({ status: 'error', message: error.message });
      }
      throw error;
    }

    this.#rom = { bytes, name };
    if (this.#audio) this.#nes.setSampleRate(this.#audio.sampleRate);
    this.#clearScreen();
    this.#flushAudio();
    const warning = header && !this.#module.SUPPORTED_MAPPERS.has(header.mapper)
      ? `Mapper ${header.mapper} isn't supported, so this game may not run correctly.`
      : null;
    this.#update({ status: 'running', message: warning });
    this.#resumeAudio();
    this.#startLoop();
  }

  async loadURL(url: string, name: string) {
    this.#startAudio();
    this.#update({ status: 'loading', title: name, message: null });
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await this.loadROM(new Uint8Array(await response.arrayBuffer()), name);
    } catch (error) {
      console.error(error);
      this.#update({ status: 'error', message: `${name} couldn't be downloaded.` });
    }
  }

  /** Shows a problem with something the visitor did. A running game keeps going, with the message under it. */
  showError(message: string) {
    const running = this.#state.status === 'running' || this.#state.status === 'paused';
    this.#update(running ? { message } : { status: 'error', message });
  }

  /** Starts the last game again from power-on (after a crash, say). */
  async restart() {
    if (this.#rom) await this.loadROM(this.#rom.bytes, this.#rom.name);
  }

  // MARK: Controls

  setPaused(paused: boolean) {
    const { status } = this.#state;
    if (paused && status === 'running') {
      this.#update({ status: 'paused' });
      this.#suspendAudio();
    } else if (!paused && status === 'paused') {
      this.#lastTime = null;
      this.#update({ status: 'running' });
      this.#resumeAudio();
    }
  }

  reset() {
    if (!this.#nes || (this.#state.status !== 'running' && this.#state.status !== 'paused')) return;
    this.#guard(() => this.#nes!.reset());
    this.#flushAudio();
  }

  setMuted(muted: boolean) {
    saveMuted(muted);
    this.#update({ muted });
    this.#syncGain();
  }

  /** Applies the visitor's settings. Keys no longer bound to anything are let go. */
  configure({ keymap, volume, swapGamepadAB }: SessionOptions) {
    this.#keyButtons.clear();
    for (const [action, codes] of Object.entries(keymap) as [KeyAction, string[]][]) {
      const button = ACTION_BUTTONS[action];
      if (button === undefined) continue;
      for (const code of codes) this.#keyButtons.set(code, (this.#keyButtons.get(code) ?? 0) | button);
    }
    for (const code of this.#keys) if (!this.#keyButtons.has(code)) this.#keys.delete(code);
    this.#volume = Math.min(Math.max(volume, 0), 1);
    this.#swapGamepadAB = swapGamepadAB;
    this.#syncGain();
  }

  /** Whether the emulator is on screen. Off screen it stops, so nobody hears a game they can't see. */
  setVisible(visible: boolean) {
    this.#visible = visible;
    this.#lastTime = null;
    if (visible) this.#resumeAudio();
    else this.#suspendAudio();
  }

  // MARK: Input

  /** Returns whether the key is one of the controller's, so the caller can stop it scrolling the page. */
  keyDown(code: string): boolean {
    const button = this.#keyButtons.get(code);
    if (button === undefined) return false;
    this.#keys.add(code);
    this.#tapped |= button;
    return true;
  }

  keyUp(code: string) {
    this.#keys.delete(code);
  }

  /** The on-screen buttons held now. */
  setTouchButtons(buttons: number) {
    this.#tapped |= buttons & ~this.#touch;
    this.#touch = buttons;
  }

  releaseAll() {
    this.#keys.clear();
    this.#touch = 0;
    this.#tapped = 0;
  }

  #readControllers(): [number, number] {
    let one = this.#tapped | this.#touch;
    this.#tapped = 0;
    for (const code of this.#keys) one |= this.#keyButtons.get(code) ?? 0;

    const pads = [...(navigator.getGamepads?.() ?? [])].filter((pad): pad is Gamepad => pad?.connected === true);
    one |= gamepadButtons(pads[0], this.#swapGamepadAB);
    return [one, gamepadButtons(pads[1], this.#swapGamepadAB)];
  }

  // MARK: Running

  #startLoop() {
    this.#lastTime = null;
    this.#backlog = 0;
    this.#frameRequest = requestAnimationFrame(this.#tick);
  }

  #stopLoop() {
    cancelAnimationFrame(this.#frameRequest);
    this.#frameRequest = 0;
  }

  #tick = (time: number) => {
    this.#frameRequest = requestAnimationFrame(this.#tick);
    if (this.#state.status !== 'running' || !this.#visible || document.hidden || !this.#nes) {
      this.#lastTime = null;
      return;
    }

    // Whole frames at 60 Hz whatever the display's refresh rate, catching up a
    // little after a hiccup but never trying to make up a long stall.
    this.#backlog += this.#lastTime === null ? FRAME_MS : Math.min(time - this.#lastTime, FRAME_MS * MAX_CATCH_UP);
    this.#lastTime = time;

    let ran = 0;
    const nes = this.#nes;
    const ok = this.#guard(() => {
      while (this.#backlog >= FRAME_MS - 0.5 && ran < MAX_CATCH_UP) {
        const [one, two] = this.#readControllers();
        nes.setButtons(one, two);
        nes.stepFrame();
        this.#queueAudio(nes.audio);
        this.#backlog -= FRAME_MS;
        ran++;
      }
    });
    if (!ok) return;
    if (ran === MAX_CATCH_UP) this.#backlog = 0;
    if (ran > 0) this.#context?.putImageData(nes.frame, 0, 0);
  };

  /** Runs `body`, turning a crash in the core into the crashed state. Returns false if it crashed. */
  #guard(body: () => void): boolean {
    try {
      body();
      return true;
    } catch (error) {
      if (this.#module && error instanceof this.#module.CrashError) {
        console.error(error);
        this.#stopLoop();
        this.#suspendAudio();
        this.#update({ status: 'crashed', message: error.message });
        return false;
      }
      throw error;
    }
  }

  #clearScreen() {
    if (!this.#context) return;
    this.#context.fillStyle = '#000';
    this.#context.fillRect(0, 0, this.#canvas.width, this.#canvas.height);
  }

  // MARK: Sound

  /** Creates the audio context. Browsers only allow that during a click or key press. */
  #startAudio() {
    if (this.#audio) {
      this.#resumeAudio();
      return;
    }
    const AudioContextType = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextType) return;
    try {
      this.#audio = new AudioContextType();
    } catch (error) {
      console.warn('SwiftNES: no Web Audio', error);
      return;
    }
    void this.#setUpWorklet(this.#audio);
  }

  async #setUpWorklet(context: AudioContext) {
    if (!context.audioWorklet) return;
    try {
      await context.audioWorklet.addModule(workletURL);
      if (this.#destroyed) return;
      this.#worklet = new AudioWorkletNode(context, 'swiftnes-audio', { outputChannelCount: [2] });
      this.#worklet.connect(context.destination);
      this.#syncGain();
      this.#nes?.setSampleRate(context.sampleRate);
    } catch (error) {
      console.warn('SwiftNES: no sound', error);
    }
  }

  #queueAudio(samples: Float32Array) {
    if (!this.#worklet || samples.length === 0 || this.#state.muted) return;
    const copy = new Float32Array(samples); // the core reuses its buffer next frame
    this.#worklet.port.postMessage({ type: 'samples', samples: copy }, [copy.buffer]);
  }

  #flushAudio() {
    this.#worklet?.port.postMessage({ type: 'clear' });
  }

  #syncGain() {
    // Squared, so the volume slider sounds even: loudness isn't linear in amplitude.
    const gain = this.#state.muted ? 0 : this.#volume ** 2;
    this.#worklet?.port.postMessage({ type: 'gain', gain });
  }

  #suspendAudio() {
    this.#flushAudio();
    if (this.#audio?.state === 'running') this.#audio.suspend().catch(() => {});
  }

  #resumeAudio() {
    if (this.#audio?.state === 'suspended' && this.#state.status === 'running' && this.#visible) {
      this.#audio.resume().catch(() => {});
    }
  }

  // MARK: Lifecycle

  #update(changes: Partial<SessionState>) {
    if (this.#destroyed) return;
    this.#state = { ...this.#state, ...changes };
    this.#onChange(this.#state);
  }

  destroy() {
    this.#destroyed = true;
    this.#stopLoop();
    this.#worklet?.disconnect();
    this.#audio?.close().catch(() => {});
    this.#nes = null;
  }
}
