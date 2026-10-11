// Fonts and small pieces shared by the map story and the lap story.

import { loadFont as loadBarlow } from '@remotion/google-fonts/BarlowCondensed';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { COLORS, garminCredit, type Activity } from '../model';

export const { fontFamily: display } = loadBarlow('normal', { weights: ['500', '700', '800'], subsets: ['latin'] });
export const { fontFamily: body } = loadInter('normal', { weights: ['400', '600'], subsets: ['latin'] });

/** Left and right margin of every panel. */
export const SIDE = 72;

export const smallCaps: React.CSSProperties = { fontSize: 24, fontWeight: 600, letterSpacing: '0.2em', color: 'rgba(255,255,255,0.55)' };

export function Heart({ hr, frame, size }: { hr: number | null; frame: number; size: number }) {
  // Beat at the actual heart rate.
  const phase = ((frame / 30) * ((hr ?? 60) / 60)) % 1;
  const beat = 1 + 0.16 * Math.max(0, Math.sin(phase * Math.PI * 2)) ** 3;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: `scale(${beat})` }}>
      <path
        d="M12 21s-7.5-4.6-10-9.4C.4 8.4 2.2 4.5 6 4.5c2.2 0 3.6 1.3 6 3.6 2.4-2.3 3.8-3.6 6-3.6 3.8 0 5.6 3.9 4 7.1C19.5 16.4 12 21 12 21z"
        fill={COLORS.hr}
      />
    </svg>
  );
}

export function Stat({ label, value, unit, color, style }: { label: string; value: string; unit: string; color?: string; style: React.CSSProperties }) {
  return (
    <div style={style}>
      <div style={smallCaps}>{label}</div>
      <div style={{ fontFamily: display, fontWeight: 700, fontSize: 96, lineHeight: '100px', color: color ?? 'white' }}>
        {value}
        <span style={{ fontSize: 40, fontWeight: 500, color: 'rgba(255,255,255,0.6)', marginLeft: 10 }}>{unit}</span>
      </div>
    </div>
  );
}

/**
 * "Garmin Forerunner 965" under the title, for Garmin-recorded Strava activities. Garmin requires
 * it on every exported frame, next to the heading and never animated, so render it unconditionally.
 */
export function DeviceCredit({ activity, style }: { activity: Activity; style?: React.CSSProperties }) {
  const credit = garminCredit(activity.source);
  if (!credit) return null;
  return <div style={{ ...smallCaps, fontSize: 24, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.6)', ...style }}>{credit.toUpperCase()}</div>;
}

/**
 * Closing-card credit. Strava's brand guidelines allow the plain-text "Powered by Strava", no larger
 * or more prominent than our own name, and never animated, so this stays static at one size.
 */
export function SourceCredits({ activity, bottom }: { activity: Activity; bottom: number }) {
  const parts = ['Made with endou', activity.source.from === 'strava' ? 'Powered by Strava' : null].filter(Boolean);
  return (
    <div style={{ position: 'absolute', left: SIDE, right: SIDE, bottom, textAlign: 'center', fontSize: 24, lineHeight: '36px', color: 'rgba(255,255,255,0.55)' }}>
      {parts.join(' · ')}
    </div>
  );
}
