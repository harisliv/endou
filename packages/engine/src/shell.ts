// The story shell: what every engine story is built on (the engine's ui.tsx). Import from '@endou/engine/shell'.
//
//   kit.ts       theme, faces, sizes, colours and options in one object (storyKit, kitFaces)
//   css.ts       where CSS would put a line of text (baseline, valueLine, column), margins (LEFT, RIGHT)
//   type.ts      text styles in fixed boxes (caps, displayText, valueUnit, titleBlock)
//   backdrop.ts  the theme's background and patterns, panel fades (backdrop, fadePanel)
//   header.ts    the journey header: caption, date, label, clock, credit row (storyHeader)
//   credits.ts   device and source credits, the weather row, and storyScene, which adds the credits
//   entrance.ts  the totals effects (cardEntrances, entrance)
//   card.ts      the totals card's head and stats row (cardHead, statsRow)
//   route.ts     a route line in the theme's route style, dashed with shapes.ts dashPath (routeStroke, withAlpha)
//   checks.ts    the per-frame checks every story must pass (checkStory)
//
// The rules a story follows are in packages/engine/PORTING.md.

import { endFrame, type StoryLength } from '@endou/core/story/timeline';

export * from './shell/kit';
export * from './shell/css';
export * from './shell/type';
export * from './shell/backdrop';
export * from './shell/header';
export * from './shell/credits';
export * from './shell/entrance';
export * from './shell/card';
export * from './shell/route';
export * from './shell/checks';

/** The frame Image export renders: the closing card, the same at every length (core timeline endFrame). */
export const closingFrame = (length: StoryLength) => endFrame(length);
