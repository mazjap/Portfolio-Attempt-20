import { describe, expect, it } from 'vitest';
import { embedNameFor } from './embeds';

describe('embedNameFor', () => {
  it('matches a known embed, ignoring case and surrounding space', () => {
    expect(embedNameFor('![SwiftNES]')).toBe('swiftnes');
    expect(embedNameFor('  ![swiftnes] ')).toBe('swiftnes');
  });

  it('ignores unknown names and anything else on the line', () => {
    expect(embedNameFor('![Doom]')).toBeNull();
    expect(embedNameFor('Play ![SwiftNES]')).toBeNull();
    expect(embedNameFor('![SwiftNES](pic.webp)')).toBeNull();
    expect(embedNameFor('[SwiftNES]')).toBeNull();
  });
});
