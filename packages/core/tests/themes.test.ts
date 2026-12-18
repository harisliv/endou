import { describe, expect, test } from 'vite-plus/test';
import { THEMES, alpha, mix, ramp, themeFor, type ThemeFamily } from '../src/story/themes';

describe('catalogue', () => {
  test('one theme, Afterglow, in every family', () => {
    for (const [family, list] of Object.entries(THEMES)) {
      expect(list).toHaveLength(1);
      expect(list[0].name).toBe('Afterglow');
      expect(list[0].id).toBe(`${family}-afterglow`);
      expect(list[0].family).toBe(family);
    }
  });

  test('route families draw the pieces, lap views the line figures', () => {
    for (const f of ['run', 'bike', 'swim'] as const) expect(THEMES[f][0].layout).toBe('pieces');
    for (const f of ['track', 'treadmill', 'indoor', 'pool'] as const) {
      expect(THEMES[f][0].scene).toBe('minimal');
      expect(THEMES[f][0].line).toBeDefined();
    }
  });
});

test('themeFor falls back to the family default', () => {
  expect(themeFor('run', 'run-neon-night')).toBe(THEMES.run[0]);
  expect(themeFor('pool' as ThemeFamily, THEMES.run[0].id)).toBe(THEMES.pool[0]);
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
