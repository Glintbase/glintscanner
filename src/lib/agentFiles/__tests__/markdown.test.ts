import { describe, it, expect } from 'vitest';
import { prefersMarkdown, canonicalFor, MARKDOWN_TWINS, markdownResponse } from '../markdown';

describe('prefersMarkdown', () => {
  it('keeps browsers on HTML', () => {
    expect(prefersMarkdown('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')).toBe(false);
    expect(prefersMarkdown(null)).toBe(false);
    expect(prefersMarkdown('*/*')).toBe(false);
  });

  it('honours q-values and lets explicit HTML win ties', () => {
    expect(prefersMarkdown('text/markdown')).toBe(true);
    expect(prefersMarkdown('text/markdown, text/html;q=0.9')).toBe(true);
    expect(prefersMarkdown('text/html, text/markdown')).toBe(false);
    expect(prefersMarkdown('text/html;q=0.5, text/markdown;q=0.8')).toBe(true);
    expect(prefersMarkdown('text/markdown;q=0, */*')).toBe(false);
    expect(prefersMarkdown('text/markdown, */*')).toBe(true);
  });
});

describe('markdown twins', () => {
  it('maps every twin back to its canonical page', () => {
    for (const [page, twin] of Object.entries(MARKDOWN_TWINS)) {
      expect(canonicalFor(twin)).toBe(`https://scan.glintbase.dev${page}`);
    }
  });

  it('serves Markdown with canonical and Vary headers', () => {
    const res = markdownResponse('# x', '/leaderboard.md');
    expect(res.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('link')).toBe('<https://scan.glintbase.dev/leaderboard>; rel="canonical"');
    expect(res.headers.get('vary')).toBe('Accept');
  });
});
