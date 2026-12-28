import { describe, expect, it } from 'vitest';
import { trophySection, type TrophySectionData } from './trophies-panel';

const TODAY = '2026-11-13';

function section(game: string, over: Partial<TrophySectionData> = {}): string {
  return trophySection(game, {
    title: 'Neon Snake',
    stats: { plays: 0, scoredPlays: 0, best: 0, totalScore: 0 },
    trophies: [],
    unlocked: {},
    counters: {},
    topScores: [],
    assistScores: [],
    ...over,
  });
}

describe('trophySection', () => {
  it('shows the average only when there are scored plays', () => {
    const unscored = section('snake', { stats: { plays: 3, scoredPlays: 0, best: 0, totalScore: 300 } });
    expect(unscored).toContain('<small>Played 3</small>');
    expect(unscored).not.toContain('Average');

    const scored = section('snake', { stats: { plays: 4, scoredPlays: 2, best: 0, totalScore: 300 } });
    expect(scored).toContain('Average 150');
    expect(scored).toContain('<small>Played 4 · Average 150</small>');

    const withBest = section('snake', { stats: { plays: 4, scoredPlays: 2, best: 200, totalScore: 300 } });
    expect(withBest).toContain('<small>Played 4 · Best 200 · Average 150</small>');
    expect(section('snake', { stats: { plays: 0, scoredPlays: 0, best: 120, totalScore: 0 } })).toContain('<small>Best 120</small>');
    expect(section('snake')).toContain('<small>Not played yet</small>');
  });

  it('shows the daily streak only from two days in a row, with replay and missed-day links', () => {
    const oneDay = section('snake', {
      stats: { plays: 1, scoredPlays: 1, best: 50, totalScore: 50 },
      daily: { history: { [TODAY]: 50 }, streak: 1, today: TODAY },
    });
    expect(oneDay).not.toContain('in a row');
    expect(oneDay).toContain('Daily: ');
    expect(oneDay).toContain('replays');
    expect(oneDay).toContain('Missed:');
    expect(oneDay).toContain('href="games/snake/?mode=daily&#38;day=2026-11-12"');

    const threeDays = section('snake', {
      stats: { plays: 3, scoredPlays: 3, best: 90, totalScore: 210 },
      daily: { history: { [TODAY]: 90, '2026-11-12': 70, '2026-11-11': 50 }, streak: 3, today: TODAY },
    });
    expect(threeDays).toContain('Daily, 3 days in a row: ');
    expect(threeDays).not.toContain(`day=${TODAY}`);
    expect(threeDays).toContain('href="games/snake/?mode=daily&#38;day=2026-11-12"');

    const fullWeek = section('snake', {
      stats: { plays: 7, scoredPlays: 7, best: 90, totalScore: 400 },
      daily: {
        history: {
          '2026-11-13': 90,
          '2026-11-12': 80,
          '2026-11-11': 70,
          '2026-11-10': 60,
          '2026-11-09': 50,
          '2026-11-08': 40,
          '2026-11-07': 30,
        },
        streak: 7,
        today: TODAY,
      },
    });
    expect(fullWeek).toContain('replays');
    expect(fullWeek).not.toContain('Missed:');
  });

  it('skips the daily line for an unplayed game and shows missed days once played', () => {
    const unplayed = section('snake', { daily: { history: {}, streak: 0, today: TODAY } });
    expect(unplayed).not.toContain('daily-history');

    const played = section('snake', {
      stats: { plays: 2, scoredPlays: 2, best: 40, totalScore: 60 },
      daily: { history: {}, streak: 0, today: TODAY },
    });
    expect(played).not.toContain('Daily:');
    expect(played).toContain('Missed:');
  });

  it('renders the arcade section counts, daily line and game progress', () => {
    const one = section('arcade', {
      title: 'Arcade',
      counters: { 'arcade.plays': 1 },
      arcadeDaily: { total: 5, played: 2, streak: 1 },
      games: { total: 24, played: 3 },
      trophies: [{ id: 'arcade.all', game: 'arcade', title: 'Arcade Regular', description: 'Play every game' }],
      topScores: [{ score: 100, at: 1 }, { score: 80, at: 2 }],
    });
    expect(one).toContain('<small>1 game played</small>');
    expect(one).toContain('<p class="daily-history">Dailies today: 2 of 5 played</p>');
    expect(one).not.toContain('in a row');
    expect(one).toContain('Play every game (3/24)');
    expect(one).not.toContain('Top scores');

    const many = section('arcade', {
      title: 'Arcade',
      counters: { 'arcade.plays': 3 },
      arcadeDaily: { total: 5, played: 5, streak: 3 },
      games: { total: 24, played: 24 },
      trophies: [{ id: 'arcade.all', game: 'arcade', title: 'Arcade Regular', description: 'Play every game' }],
      unlocked: { 'arcade.all': Date.UTC(2026, 10, 13) },
    });
    expect(many).toContain('<small>3 games played</small>');
    expect(many).toContain('<p class="daily-history">Dailies today: all 5 played, a daily 3 days in a row</p>');
    expect(many).not.toContain('Locked');
  });

  it('escapes HTML in trophy titles, descriptions, game slugs and section titles', () => {
    const html = section('sn<ake', {
      title: '<b>Snake</b>',
      trophies: [
        { id: 'snake.x', game: 'snake', title: '<img src=x onerror=1>', description: '<script>alert(1)</script>' },
      ],
    });
    const strong = html.match(/<strong>([\s\S]*?)<\/strong>/)?.[1] ?? '';
    expect(strong).toBe('&#60;img src=x onerror=1&#62;');
    expect(strong).not.toContain('<');
    expect(html).not.toContain('<img');
    expect(html).toContain('<span>&#60;script&#62;alert(1)&#60;/script&#62;</span>');
    expect(html).toContain('id="trophy-game-sn&#60;ake"');
    expect(html).toContain('&#60;b&#62;Snake&#60;/b&#62;');
  });

  it('shows counter progress before and after unlocking, and omits empty grids', () => {
    const locked = section('stack', {
      counters: { 'stack.lines': 120 },
      trophies: [{ id: 'stack.lines', game: 'stack', title: 'Line Clearer', description: 'Clear 100 lines', counter: 'stack.lines', target: 100 }],
    });
    expect(locked).toContain('Clear 100 lines (100/100)');
    expect(locked).toContain('<em>Locked</em>');

    const unlocked = section('stack', {
      counters: { 'stack.lines': 120 },
      unlocked: { 'stack.lines': Date.UTC(2026, 10, 13) },
      trophies: [{ id: 'stack.lines', game: 'stack', title: 'Line Clearer', description: 'Clear 100 lines', counter: 'stack.lines', target: 100 }],
    });
    expect(unlocked).toContain('Clear 100 lines (120 so far)');
    expect(section('empty')).not.toContain('trophy-grid');
  });

  it('shows the top score table from two scores and assist scores when present', () => {
    const single = section('snake', { topScores: [{ score: 100, at: 0 }] });
    expect(single).not.toContain('top-scores');

    const both = section('snake', {
      topScores: [{ score: 200, at: 0 }, { score: 100, at: Date.UTC(2026, 10, 13) }],
      assistScores: [{ score: 300, at: 0 }],
    });
    expect(both).toContain('aria-label="Top scores"');
    expect(both).toContain('Assist runs, slowed in Settings:');
    expect(both).toContain('aria-label="Top scores of assist runs"');
  });
});
