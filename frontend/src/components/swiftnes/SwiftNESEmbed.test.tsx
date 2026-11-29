import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import SwiftNESEmbed from './SwiftNESEmbed';

describe('SwiftNESEmbed', () => {
  it("downloads nothing until it's asked to run", () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<SwiftNESEmbed />);
    expect(screen.getByRole('button', { name: '▶ Run BrickBreaker' })).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches the bundled game on Run and reports a failed download', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SwiftNESEmbed />);
    fireEvent.click(screen.getByRole('button', { name: '▶ Run BrickBreaker' }));
    expect(String(fetchSpy.mock.calls[0][0])).toMatch(/brickbreaker.*\.nes/);
    expect(await screen.findByText("BrickBreaker couldn't be downloaded.")).toBeTruthy();
    // The visitor can try again.
    expect(screen.getByRole('button', { name: '▶ Run BrickBreaker' })).toBeTruthy();
  });

  it("refuses a file that's too big to be a ROM", async () => {
    const { container } = render(<SwiftNESEmbed />);
    const input = container.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File([new Uint8Array(1)], 'huge.nes');
    Object.defineProperty(file, 'size', { value: 8 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText('huge.nes is too big to be an NES ROM.')).toBeTruthy();
  });

  it("doesn't take the page's arrow keys before a game is running", () => {
    render(<SwiftNESEmbed />);
    const event = new KeyboardEvent('keydown', { code: 'ArrowDown', bubbles: true, cancelable: true });
    screen.getByRole('application').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('remembers mute', () => {
    const first = render(<SwiftNESEmbed />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(screen.getByRole('button', { name: 'Unmute' }).getAttribute('aria-pressed')).toBe('true');
    first.unmount();
    render(<SwiftNESEmbed />);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeTruthy();
  });
});
