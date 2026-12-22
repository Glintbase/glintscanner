import { describe, expect, it } from 'vitest';
import { publicUrl, redactUrlSecrets } from '../url';

const SECRET = 'abcDEF123456ghiJKL';
const RAW = `https://www.example.org/?bypass=${SECRET}`;

describe('publicUrl', () => {
  it('drops the query string and fragment', () => {
    expect(publicUrl(RAW)).toBe('https://www.example.org/');
    expect(publicUrl('https://a.dev/docs?x=1#top')).toBe('https://a.dev/docs');
  });
  it('keeps a plain URL as is', () => {
    expect(publicUrl('https://a.dev/docs')).toBe('https://a.dev/docs');
  });
});

describe('redactUrlSecrets', () => {
  it('removes the query, encoded copies and the token value everywhere', () => {
    const payload = {
      url: RAW,
      nested: [{ href: `https://www.example.org/llms.txt?bypass=${SECRET}` }, `share=${encodeURIComponent(RAW)}`],
      note: `token ${SECRET} seen`,
    };
    const text = JSON.stringify(redactUrlSecrets(payload, RAW));
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('bypass');
  });
  it('leaves values untouched when the URL has no query', () => {
    const payload = { a: 'https://a.dev/', b: 1 };
    expect(redactUrlSecrets(payload, 'https://a.dev/')).toEqual(payload);
  });
});
