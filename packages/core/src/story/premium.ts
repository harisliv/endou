// What Premium unlocks, as data. Premium is design, never data: themes, effects, formats and story lengths
// can be Premium; an athlete's activities, their Strava data and the basic story never are (Strava's rules:
// charge for themes, premium renders and formats, never for access to Strava data).
//
// Which items are Premium is not decided yet, so the production list is empty and nothing is locked.
// Plain TypeScript, shared by the website, the apps and Convex (convex/preferences.ts strips locked picks).

import { DEFAULT_EFFECTS, type EffectSection, type StoryEffects } from './effects';

/** The RevenueCat entitlement every store's Premium product unlocks (App Store, Google Play, Paddle). */
export const PREMIUM_ENTITLEMENT = 'premium';

/** One thing Premium can unlock. */
export type PremiumItem =
  | { kind: 'theme'; family: string; id: string }
  | { kind: 'effect'; section: EffectSection; id: string }
  | { kind: 'format'; format: 'video' | 'image' }
  | { kind: 'length'; seconds: number };

/** `theme:run:neon`, `effect:laps:zoom`, `format:image`, `length:5`. */
export type PremiumKey = string;

export function premiumKey(item: PremiumItem): PremiumKey {
  switch (item.kind) {
    case 'theme':
      return `theme:${item.family}:${item.id}`;
    case 'effect':
      return `effect:${item.section}:${item.id}`;
    case 'format':
      return `format:${item.format}`;
    case 'length':
      return `length:${item.seconds}`;
  }
}

/**
 * The production list. Empty until the owner decides what Premium is: then add keys here, e.g.
 * `premiumKey({ kind: 'theme', family: 'run', id: 'neon' })`. Never a key that limits an activity or its data.
 */
export const PREMIUM_ITEMS: readonly PremiumKey[] = [];

/**
 * A made-up Premium theme, effect and format for development and preview builds (`?premium-test`) and tests,
 * so the locks and the Premium sheet can be seen while the production list is empty. Never used in production.
 */
export const TEST_PREMIUM_ITEMS: readonly PremiumKey[] = [
  'theme:run:run-neon-night',
  'theme:track:track-ink',
  'effect:laps:zoom',
  'effect:totals:stamp',
  'format:image',
];

export const isPremium = (item: PremiumItem, items: readonly PremiumKey[] = PREMIUM_ITEMS) =>
  items.includes(premiumKey(item));

/** What one export uses: its theme, effects, format and length. */
export type StoryPicks = {
  theme?: { family: string; id: string } | null;
  effects?: StoryEffects | null;
  format?: 'video' | 'image';
  length?: number;
};

/** The Premium items a story uses, in a stable order; empty means anyone can export it. */
export function lockedItems(picks: StoryPicks, items: readonly PremiumKey[] = PREMIUM_ITEMS): PremiumItem[] {
  const used: PremiumItem[] = [];
  if (picks.theme) used.push({ kind: 'theme', family: picks.theme.family, id: picks.theme.id });
  if (picks.effects) {
    used.push({ kind: 'effect', section: 'laps', id: picks.effects.laps });
    used.push({ kind: 'effect', section: 'totals', id: picks.effects.totals });
  }
  if (picks.format) used.push({ kind: 'format', format: picks.format });
  if (picks.length !== undefined) used.push({ kind: 'length', seconds: picks.length });
  return used.filter((item) => isPremium(item, items));
}

/** The saved preferences Convex keeps (`preferences` table): only the parts Premium can touch. */
export type PremiumPrefs = {
  theme: Record<string, string>;
  storyLength: number;
  effects?: StoryEffects;
};

/**
 * The preferences with every Premium pick put back to the free default: a theme family's pick is dropped
 * (the family's first theme plays), an effect goes back to the default, a length to 30 s. Saved favorites
 * are left alone, so a refund never deletes a look the athlete made.
 */
export function withoutLocked<P extends PremiumPrefs>(prefs: P, items: readonly PremiumKey[] = PREMIUM_ITEMS): P {
  if (items.length === 0) return prefs;
  const theme = Object.fromEntries(
    Object.entries(prefs.theme).filter(([family, id]) => !isPremium({ kind: 'theme', family, id }, items)),
  );
  const effects = prefs.effects && {
    laps: isPremium({ kind: 'effect', section: 'laps', id: prefs.effects.laps }, items)
      ? DEFAULT_EFFECTS.laps
      : prefs.effects.laps,
    totals: isPremium({ kind: 'effect', section: 'totals', id: prefs.effects.totals }, items)
      ? DEFAULT_EFFECTS.totals
      : prefs.effects.totals,
  };
  const storyLength = isPremium({ kind: 'length', seconds: prefs.storyLength }, items) ? 30 : prefs.storyLength;
  return { ...prefs, theme, effects, storyLength };
}

/** "2 themes, 2 effects and image export", for the Premium sheet. */
export function describePremium(items: readonly PremiumKey[] = PREMIUM_ITEMS): string[] {
  const count = (prefix: string) => items.filter((k) => k.startsWith(prefix)).length;
  const lines: string[] = [];
  const themes = count('theme:');
  const effects = count('effect:');
  const lengths = count('length:');
  if (themes) lines.push(`${themes} Premium ${themes === 1 ? 'theme' : 'themes'}`);
  if (effects) lines.push(`${effects} Premium animation ${effects === 1 ? 'effect' : 'effects'}`);
  if (items.includes('format:image')) lines.push('Image export');
  if (items.includes('format:video')) lines.push('Video export');
  if (lengths) lines.push(`${lengths} more story ${lengths === 1 ? 'length' : 'lengths'}`);
  return lines;
}
