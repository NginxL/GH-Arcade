import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { builtUrl, intactCopy } from './intact';

const PAGE = 'https://arcade.test/GH-Arcade/index.html';
const THUMB = 'https://arcade.test/GH-Arcade/thumbs/snake.jpg?v=1a2b';
const integrity = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;
const expected = new Map([[PAGE, integrity('built page')], [THUMB, integrity('picture')]]);

describe('intactCopy', () => {
  it('passes on a copy that is the file that was built, still readable', async () => {
    const copy = await intactCopy(new Response('built page'), `${PAGE}?__WB_REVISION__=abc`, expected);
    expect(await copy?.text()).toBe('built page');
    expect(await intactCopy(new Response('picture'), THUMB, expected)).not.toBeNull();
  });

  it('refuses a copy with other bytes, one of an unknown file, and a missing one', async () => {
    expect(await intactCopy(new Response('built page!'), `${PAGE}?__WB_REVISION__=abc`, expected)).toBeNull();
    expect(await intactCopy(new Response('built page'), 'https://arcade.test/GH-Arcade/other.html', expected)).toBeNull();
    expect(await intactCopy(undefined, PAGE, expected)).toBeNull();
  });

  it('knows a file by its address without the version Workbox adds', () => {
    expect(builtUrl(`${THUMB}&__WB_REVISION__=abc`)).toBe(THUMB);
  });
});
