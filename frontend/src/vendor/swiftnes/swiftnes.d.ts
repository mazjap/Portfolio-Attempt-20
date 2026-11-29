// Types for swiftnes.js, which is copied from SwiftNES-Backend/Web by
// scripts/sync-swiftnes.sh. Keep these in step with it when the API changes.

export const FRAME_WIDTH: 256;
export const FRAME_HEIGHT: 240;

export const Button: Readonly<{
  A: number;
  B: number;
  SELECT: number;
  START: number;
  UP: number;
  DOWN: number;
  LEFT: number;
  RIGHT: number;
}>;

export const SUPPORTED_MAPPERS: ReadonlySet<number>;

export class ROMError extends Error {}

/** The core trapped. The instance can't be used again. */
export class CrashError extends Error {}

export interface ROMHeader {
  mapper: number;
  prgBanks: number;
  chrBanks: number;
  mirroring: 'four-screen' | 'vertical' | 'horizontal';
  battery: boolean;
  trainer: boolean;
  format: 'NES 2.0' | 'iNES';
}

export function parseHeader(bytes: Uint8Array): ROMHeader | null;

export class SwiftNES {
  /** Set once the core has crashed; every later call throws it. */
  crashed: CrashError | null;
  static create(options?: {
    wasmURL?: string | URL;
    onLog?: (level: 'log' | 'error', line: string) => void;
  }): Promise<SwiftNES>;
  loadROM(rom: Uint8Array | ArrayBuffer): ROMHeader;
  unload(): void;
  reset(): void;
  setButtons(playerOne: number, playerTwo?: number): void;
  setSampleRate(sampleRate: number): void;
  /** Runs one frame and returns a view of the core's frame buffer. */
  stepFrame(): ImageData;
  readonly frame: ImageData;
  /** The last frame's mono samples, as a view of the core's buffer. */
  readonly audio: Float32Array;
}
