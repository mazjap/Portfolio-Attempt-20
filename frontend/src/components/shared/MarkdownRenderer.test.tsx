import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MarkdownRenderer from './MarkdownRenderer';

const renderMarkdown = (content: string) =>
  render(<MemoryRouter><MarkdownRenderer content={content} /></MemoryRouter>).container;

describe('MarkdownRenderer', () => {
  it('keeps the start number of ordered lists', () => {
    expect(renderMarkdown('3. three\n4. four').querySelector('ol')?.getAttribute('start')).toBe('3');
  });

  it('renders a fence without a language as a code block, not inline code', () => {
    const code = renderMarkdown('```\nplain block\n```').querySelector('pre > code');
    expect(code?.className).toContain('block');
    expect(code?.className).not.toContain('text-xcode-pink');
  });

  it('opens only other sites in a new tab', () => {
    const links = renderMarkdown('[post](/blog/x) [anchor](#part) [ext](https://example.com) [feed](/feed.xml)').querySelectorAll('a');
    const byText = (t: string) => [...links].find(a => a.textContent === t)!;
    expect(byText('post').getAttribute('href')).toBe('/blog/x');
    expect(byText('post').getAttribute('target')).toBeNull();
    expect(byText('anchor').getAttribute('target')).toBeNull();
    expect(byText('ext').getAttribute('target')).toBe('_blank');
    expect(byText('feed').getAttribute('target')).toBeNull();
  });

  it('gives headings anchors and wraps tables so they scroll', () => {
    const container = renderMarkdown('## Getting Started\n\n| a | b |\n|---|---|\n| 1 | 2 |');
    const heading = container.querySelector('h2');
    expect(heading?.id).toBe('getting-started');
    expect(heading?.querySelector('a')?.getAttribute('href')).toBe('#getting-started');
    expect(container.querySelector('table')?.parentElement?.className).toContain('overflow-x-auto');
  });

  it('turns ![SwiftNES] on its own line into the emulator', async () => {
    const container = renderMarkdown('Try it:\n\n![SwiftNES]\n\nThanks for playing.');
    expect(await screen.findByRole('figure', { name: /SwiftNES/ })).toBeTruthy();
    expect(container.textContent).not.toContain('![SwiftNES]');
    expect(container.querySelectorAll('p')[0].textContent).toBe('Try it:');
  });

  it('leaves the marker as text inside a sentence, in code, or with an unknown name', () => {
    const container = renderMarkdown('Type ![SwiftNES] to embed it.\n\n`![SwiftNES]`\n\n```\n![SwiftNES]\n```\n\n![Doom]');
    expect(container.querySelector('figure')).toBeNull();
    expect(container.querySelector('site-embed')).toBeNull();
    expect(container.textContent?.match(/!\[SwiftNES\]/g)).toHaveLength(3);
    expect(container.textContent).toContain('![Doom]');
  });

  it('still renders real images', () => {
    expect(renderMarkdown('![A screenshot](/media/x.webp)').querySelector('img')?.getAttribute('alt')).toBe('A screenshot');
  });
});

