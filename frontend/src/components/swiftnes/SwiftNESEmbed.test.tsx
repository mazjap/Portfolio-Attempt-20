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

  describe('settings', () => {
    const openSettings = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
      return screen.getByRole('dialog', { name: 'Emulator settings' });
    };

    it('opens from the toolbar, takes focus, and closes with Escape', () => {
      render(<SwiftNESEmbed />);
      const gear = screen.getByRole('button', { name: 'Settings' });
      expect(gear.getAttribute('aria-expanded')).toBe('false');
      const panel = openSettings();
      expect(gear.getAttribute('aria-expanded')).toBe('true');
      expect(gear.getAttribute('aria-controls')).toBe(panel.id);
      expect(document.activeElement).toBe(panel);
      fireEvent.keyDown(panel, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement).toBe(gear);
    });

    it('closes when something else is clicked', () => {
      render(<SwiftNESEmbed />);
      openSettings();
      fireEvent.pointerDown(document.body);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('adds a key, takes it from where it was, and remembers it', () => {
      const first = render(<SwiftNESEmbed />);
      openSettings();
      const add = screen.getByRole('button', { name: 'Add a key for A' });
      fireEvent.click(add);
      expect(add.textContent).toBe('Press a key…');
      fireEvent.keyDown(add, { key: 'z', code: 'KeyZ' });
      expect(screen.getByRole('button', { name: 'Remove Z from A' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Remove Z from B' })).toBeNull();
      expect(screen.getByText(/X for A, J for B/)).toBeTruthy(); // the caption follows

      first.unmount();
      render(<SwiftNESEmbed />);
      openSettings();
      expect(screen.getByRole('button', { name: 'Remove Z from A' })).toBeTruthy();
    });

    it('cancels adding a key with Escape, leaving the panel open', () => {
      render(<SwiftNESEmbed />);
      openSettings();
      const add = screen.getByRole('button', { name: 'Add a key for Start' });
      fireEvent.click(add);
      fireEvent.keyDown(add, { key: 'Escape', code: 'Escape' });
      expect(add.textContent).toBe('+');
      expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('removes a key and restores the defaults', () => {
      render(<SwiftNESEmbed />);
      openSettings();
      const restore = screen.getByRole('button', { name: 'Restore default keys' });
      expect((restore as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Remove P from Pause' }));
      expect(screen.queryByRole('button', { name: 'Remove P from Pause' })).toBeNull();
      expect((restore as HTMLButtonElement).disabled).toBe(false);
      expect(screen.queryByText(/to pause/)).toBeNull();
      fireEvent.click(restore);
      expect(screen.getByRole('button', { name: 'Remove P from Pause' })).toBeTruthy();
    });

    it('turns on scanlines', () => {
      render(<SwiftNESEmbed />);
      expect(screen.queryByTestId('scanlines')).toBeNull();
      openSettings();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Scanlines' }));
      expect(screen.getByTestId('scanlines')).toBeTruthy();
    });

    it('keeps every setting for the next visit', () => {
      const first = render(<SwiftNESEmbed />);
      openSettings();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Smooth pixels' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'Swap A and B' }));
      fireEvent.change(screen.getByRole('slider', { name: /Volume/ }), { target: { value: '40' } });
      first.unmount();

      render(<SwiftNESEmbed />);
      openSettings();
      expect((screen.getByRole('checkbox', { name: 'Smooth pixels' }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole('checkbox', { name: 'Swap A and B' }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole('slider', { name: /Volume/ }) as HTMLInputElement).value).toBe('40');
    });

    it('resets every setting, and mute, to the default', () => {
      render(<SwiftNESEmbed />);
      openSettings();
      const reset = screen.getByRole('button', { name: 'Reset all settings' });
      expect(reset.getAttribute('aria-disabled')).toBe('true');

      fireEvent.click(screen.getByRole('checkbox', { name: 'Scanlines' }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove P from Pause' }));
      fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
      fireEvent.click(screen.getByRole('button', { name: 'Reset all settings' }));

      expect((screen.getByRole('checkbox', { name: 'Scanlines' }) as HTMLInputElement).checked).toBe(false);
      expect(screen.getByRole('button', { name: 'Remove P from Pause' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Mute' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Reset all settings' }).getAttribute('aria-disabled')).toBe('true');
      expect(localStorage.getItem('swiftnes-settings')).toBeNull();
    });
  });
});
