import { describe, expect, test } from 'vite-plus/test';
import { THEMES, alpha, describeTheme, mix, ramp, themeFor, type ThemeFamily } from '../src/story/themes';

describe('catalogue', () => {
  test('36 route themes per sport', () => {
    for (const f of ['run', 'bike', 'swim'] as const) expect(THEMES[f]).toHaveLength(36);
  });

  test('every lap view starts with the 14 minimal themes', () => {
    for (const f of ['track', 'treadmill', 'indoor', 'pool'] as const) {
      expect(THEMES[f].slice(0, 14).every((t) => t.scene === 'minimal')).toBe(true);
    }
    expect(THEMES.treadmill).toHaveLength(14);
  });

  test('ids are unique and themes know their family', () => {
    const all = Object.entries(THEMES).flatMap(([family, ts]) => ts.map((t) => ({ family, t })));
    expect(new Set(all.map(({ t }) => t.id)).size).toBe(all.length);
    expect(all.every(({ family, t }) => t.family === family)).toBe(true);
  });

  test('every theme describes itself', () => {
    for (const t of Object.values(THEMES).flat()) {
      const d = describeTheme(t);
      expect(d.look.length).toBeGreaterThan(0);
      expect(d.type.length).toBeGreaterThan(0);
    }
  });
});

test('themeFor falls back to the family default', () => {
  const runTheme = THEMES.run[5];
  expect(themeFor('run', runTheme.id)).toBe(runTheme);
  expect(themeFor('pool' as ThemeFamily, runTheme.id)).toBe(THEMES.pool[0]);
  expect(themeFor('bike', undefined)).toBe(THEMES.bike[0]);
});

test('colour helpers', () => {
  expect(alpha('#ff8000', 0.5)).toBe('rgba(255,128,0,0.5)');
  expect(alpha('#fff', 1)).toBe('rgba(255,255,255,1)');
  expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  const t = { ...THEMES.run[0], palette: ['#000000', '#ffffff'] };
  expect(ramp(t, 0)).toBe('#000000');
  expect(ramp(t, 2)).toBe('#ffffff');
});
