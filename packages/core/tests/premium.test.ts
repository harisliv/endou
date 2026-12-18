import { describe, expect, test } from 'vite-plus/test';
import { THEMES } from '../src/story/themes';
import { LAP_EFFECTS, TOTALS_EFFECTS } from '../src/story/effects';
import {
  describePremium,
  isPremium,
  lockedItems,
  PREMIUM_ITEMS,
  premiumKey,
  TEST_PREMIUM_ITEMS,
  withoutLocked,
} from '../src/story/premium';

// One theme ships (Afterglow), so the theme lock is tested on a made-up theme id.
const FAKE = ['theme:run:run-neon-night', 'theme:track:track-ink', ...TEST_PREMIUM_ITEMS];

describe('premium catalogue', () => {
  test('nothing is Premium in production until the owner decides', () => {
    expect(PREMIUM_ITEMS).toEqual([]);
    expect(lockedItems({ theme: { family: 'run', id: 'run-neon-night' }, format: 'image', length: 5 })).toEqual([]);
  });

  test('the test entries name real themes and effects', () => {
    for (const key of TEST_PREMIUM_ITEMS) {
      const [kind, a, b] = key.split(':');
      if (kind === 'theme') expect(THEMES[a as keyof typeof THEMES].some((t) => t.id === b)).toBe(true);
      if (kind === 'effect') expect((a === 'laps' ? LAP_EFFECTS : TOTALS_EFFECTS).some((e) => e.id === b)).toBe(true);
    }
  });

  test('keys', () => {
    expect(premiumKey({ kind: 'theme', family: 'run', id: 'x' })).toBe('theme:run:x');
    expect(premiumKey({ kind: 'effect', section: 'totals', id: 'pop' })).toBe('effect:totals:pop');
    expect(premiumKey({ kind: 'format', format: 'image' })).toBe('format:image');
    expect(premiumKey({ kind: 'length', seconds: 5 })).toBe('length:5');
    expect(isPremium({ kind: 'format', format: 'image' }, FAKE)).toBe(true);
    expect(isPremium({ kind: 'format', format: 'video' }, FAKE)).toBe(false);
  });

  test('a story with a Premium theme, effect or format is locked; the free defaults never are', () => {
    expect(
      lockedItems(
        {
          theme: { family: 'run', id: 'run-neon-night' },
          effects: { laps: 'zoom', totals: 'rise' },
          format: 'image',
          length: 30,
        },
        FAKE,
      ).map(premiumKey),
    ).toEqual(['theme:run:run-neon-night', 'effect:laps:zoom', 'format:image']);
    expect(
      lockedItems(
        { theme: { family: 'run', id: 'run-afterglow' }, effects: { laps: 'slide', totals: 'rise' }, format: 'video' },
        FAKE,
      ),
    ).toEqual([]);
  });

  test('withoutLocked puts Premium picks back to the free defaults and keeps the rest', () => {
    const prefs = {
      theme: { run: 'run-neon-night', bike: 'bike-x', track: 'track-paper' },
      storyLength: 5,
      effects: { laps: 'zoom', totals: 'stamp' },
      favorites: ['kept'],
    };
    expect(withoutLocked(prefs, [...FAKE, 'length:5'])).toEqual({
      theme: { bike: 'bike-x', track: 'track-paper' },
      storyLength: 30,
      effects: { laps: 'slide', totals: 'rise' },
      favorites: ['kept'],
    });
    expect(withoutLocked(prefs)).toBe(prefs);
  });

  test('describePremium', () => {
    expect(describePremium(FAKE)).toEqual(['2 Premium themes', '2 Premium animation effects', 'Image export']);
    expect(describePremium()).toEqual([]);
  });
});
