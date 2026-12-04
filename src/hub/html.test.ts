import { describe, expect, it } from 'vitest';
import { escapeHtml } from './html';

describe('escapeHtml', () => {
  it('turns each character HTML reads as markup into a numeric entity', () => {
    expect(escapeHtml('&')).toBe('&#38;');
    expect(escapeHtml('<')).toBe('&#60;');
    expect(escapeHtml('>')).toBe('&#62;');
    expect(escapeHtml('"')).toBe('&#34;');
    expect(escapeHtml("'")).toBe('&#39;');
  });

  it('leaves safe text as it is', () => {
    const safe = 'Neon Snake 2: best 7,100 (daily) - 50% off / on!';
    expect(escapeHtml(safe)).toBe(safe);
    expect(escapeHtml('')).toBe('');
  });

  it('escapes every occurrence, not only the first', () => {
    expect(escapeHtml('<<a&&b>>')).toBe('&#60;&#60;a&#38;&#38;b&#62;&#62;');
  });

  it('leaves no tag or quote in hostile text', () => {
    for (const hostile of ['<img src=x onerror=1>', '"><script>alert(1)</script>', "' onmouseover='alert(1)", '</p><a href="javascript:0">x</a>']) {
      const out = escapeHtml(hostile);
      expect(out).not.toMatch(/[<>"']/);
      // Every ampersand left is the start of an entity this function wrote.
      expect(out.replace(/&#\d+;/g, '')).not.toContain('&');
    }
  });

  it('escapes an ampersand that is already part of an entity, so text shows as typed', () => {
    expect(escapeHtml('&lt;b&gt;')).toBe('&#38;lt;b&#38;gt;');
  });
});
