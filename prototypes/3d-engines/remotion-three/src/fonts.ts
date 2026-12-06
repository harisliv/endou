// Barlow and Barlow Condensed (SIL Open Font License), the same faces the current app loads.
import { loadFont as loadBody } from '@remotion/google-fonts/Barlow';
import { loadFont as loadDisplay } from '@remotion/google-fonts/BarlowCondensed';

const opts = { subsets: ['latin'] as 'latin'[], ignoreTooManyRequestsWarning: true };
const body = loadBody('normal', { ...opts, weights: ['500', '600', '700', '800'] });
const display = loadDisplay('normal', { ...opts, weights: ['600', '700', '800'] });

export const BODY = body.fontFamily;
export const DISPLAY = display.fontFamily;
export const fontsReady = () => Promise.all([body.waitUntilDone(), display.waitUntilDone()]);
