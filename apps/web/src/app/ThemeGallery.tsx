// Theme gallery, filling the phone screen: every theme of a family as a small card showing its fonts and colours.
// App UI, not a story, so it is HTML; its type is the story's own, the engine's bundled faces (@endou/engine/fonts).

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  alpha,
  casing,
  describeTheme,
  FONTS,
  THEMES,
  type Pattern,
  type Theme,
  type ThemeFamily,
} from '@endou/core/story/themes';
import { faceCss, loadFaces } from '@endou/engine/fonts';
import { kitFaces, storyKit } from '@endou/engine/shell/kit';
import { Dialog, DialogClose, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { FAMILY_LABEL } from '@endou/core/story/select';
import { Icon } from './icons';
import { PremiumTag, usePremium } from './premium';

/** Sample text per family, so a card reads like the story it will make. */
const SAMPLE: Record<ThemeFamily, { title: string; value: string; unit: string; rest: string }> = {
  run: { title: 'Morning Run', value: '10.2', unit: 'km', rest: '4:58 /km' },
  bike: { title: 'Gravel Ride', value: '64.8', unit: 'km', rest: '28.4 km/h' },
  swim: { title: 'Open Water', value: '2.4', unit: 'km', rest: '1:52 /100m' },
  track: { title: 'Track Session', value: '8×400', unit: 'm', rest: '1:21 avg' },
  treadmill: { title: 'Treadmill', value: '8.0', unit: 'km', rest: '5:10 /km' },
  indoor: { title: 'Indoor Ride', value: '212', unit: 'W', rest: '45:00' },
  pool: { title: 'Pool Swim', value: '2,500', unit: 'm', rest: '1:48 /100m' },
};

const ROUTE_FAMILIES: ThemeFamily[] = ['run', 'bike', 'swim'];

export function ThemeGallery({
  open,
  onOpenChange,
  family,
  label,
  theme,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  family: ThemeFamily;
  label: string;
  theme: Theme;
  onPick: (t: Theme) => void;
}) {
  const list = THEMES[family];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogPrimitive.Popup
          className="gallery data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 data-closed:animate-out data-closed:fade-out-0"
          // Open on the current theme rather than the top of the list.
          initialFocus={false}
          ref={(el: HTMLDivElement | null) => {
            el?.querySelector('[data-selected]')?.scrollIntoView({ block: 'center' });
          }}
        >
          <div className="gallery-head">
            <DialogTitle render={<div />} className="flex flex-col text-lg font-bold">
              {label} themes
              <small className="text-xs font-normal text-muted-foreground">
                {list.length} looks · tap one to use it
              </small>
            </DialogTitle>
            <DialogClose className="pill">Done</DialogClose>
          </div>
          <div className="gallery-grid">
            {list.map((t) => (
              <ThemeCard
                key={t.id}
                theme={t}
                selected={t.id === theme.id}
                onPick={() => {
                  onPick(t);
                  onOpenChange(false);
                }}
              />
            ))}
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

function ThemeCard({ theme: t, selected, onPick }: { theme: Theme; selected: boolean; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);

  // Fonts load only for cards that scroll into view, so opening the gallery doesn't fetch every face.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (visible) loadFaces(kitFaces(t)).catch(() => {});
  }, [visible, t]);
  // The faces the story itself would pick for the theme's weights.
  const kit = useMemo(() => storyKit({ theme: t }), [t]);

  const premium = usePremium();
  const locked = premium.isLocked({ kind: 'theme', family: t.family, id: t.id });
  const sample = SAMPLE[t.family];
  const { look, type } = describeTheme(t);
  const font = FONTS[t.font];
  const swatches = [t.accent, ...t.palette.filter((c) => c.toLowerCase() !== t.accent.toLowerCase())].slice(0, 6);

  return (
    <button
      type="button"
      className={`theme-card ${selected ? 'selected' : ''}`}
      data-selected={selected || undefined}
      aria-pressed={selected}
      ref={ref}
      onClick={onPick}
    >
      <div className="theme-swatch" style={swatchStyle(t)}>
        {locked && <PremiumTag className="absolute top-2 right-2 z-10" />}
        <span className="theme-title" style={{ ...faceCss(kit.display('heavy')), fontSize: `${13 * font.scale}cqw` }}>
          {sample.title}
        </span>
        <span className="theme-value" style={{ ...faceCss(kit.body('regular')), color: alpha(t.ink, 0.72) }}>
          <b
            style={{
              ...faceCss(kit.display('bold')),
              fontSize: `${24 * font.scale}cqw`,
              color: t.accent,
            }}
          >
            {sample.value}
          </b>{' '}
          {sample.unit}
          <br />
          {sample.rest}
        </span>
        <Figure theme={t} />
        <span className="theme-dots">
          {swatches.map((c, i) => (
            <i key={c + i} style={{ background: c, boxShadow: `0 0 0 1.5px ${alpha(t.ink, 0.25)}` }} />
          ))}
        </span>
        {selected && (
          <span className="theme-check" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        )}
      </div>
      <span className="theme-meta">
        <strong>{t.name}</strong>
        <small>{look}</small>
        <small>{type}</small>
      </span>
    </button>
  );
}

/** A route cut into palette pieces for route themes; for lap views, the lap line filling in the accent. */
function Figure({ theme: t }: { theme: Theme }) {
  if (!ROUTE_FAMILIES.includes(t.family)) {
    const ground = t.line?.ground ?? 'solid';
    const w = t.scene === 'minimal' ? Math.max(2.5, (t.line?.weight ?? 9) / 3) : 4;
    const dash = ground === 'dashed' ? '6 5' : ground === 'dots' ? `0.1 ${w * 2.2}` : undefined;
    return (
      <svg className="theme-figure" viewBox="0 0 100 40" aria-hidden="true">
        <line
          x1={6}
          y1={22}
          x2={94}
          y2={22}
          stroke={alpha(t.ink, 0.35)}
          strokeWidth={w}
          strokeDasharray={dash}
          strokeLinecap="round"
        />
        <line x1={6} y1={22} x2={62} y2={22} stroke={t.accent} strokeWidth={w} strokeLinecap="round" />
        <circle cx={62} cy={22} r={w * 1.3} fill={t.accent} stroke={t.bg} strokeWidth={1.5} />
      </svg>
    );
  }
  const pts = ROUTE;
  const pieces = Math.max(4, Math.min(6, t.palette.length));
  const per = Math.ceil((pts.length - 1) / pieces);
  const segs = Array.from({ length: pieces }, (_, k) =>
    pts.slice(k * per, Math.min(pts.length, k * per + per + 1)),
  ).filter((s) => s.length > 1);
  const d = (s: number[][]) => 'M' + s.map(([x, y]) => `${x} ${y}`).join('L');
  const route = t.route;
  const width =
    route === 'chunky' ? 6 : route === 'marker' ? 4.5 : route === 'outline' || route === 'double' ? 5.5 : 3.5;
  return (
    <svg
      className="theme-figure"
      viewBox="0 0 100 40"
      aria-hidden="true"
      style={route === 'glow' ? { filter: `drop-shadow(0 0 3px ${alpha(t.accent, 0.8)})` } : undefined}
    >
      <path
        d={d(pts)}
        fill="none"
        stroke={casing(t)}
        strokeOpacity={0.7}
        strokeWidth={width + 2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {segs.map((s, k) => (
        <path
          key={k}
          d={d(s)}
          fill="none"
          stroke={t.palette[k % t.palette.length]}
          strokeWidth={width}
          strokeLinecap={route === 'dashed' ? 'butt' : 'round'}
          strokeLinejoin="round"
          strokeDasharray={route === 'dashed' ? '4 3' : undefined}
          opacity={route === 'marker' ? 0.85 : 1}
        />
      ))}
      {(route === 'outline' || route === 'double') && (
        <path
          d={d(pts)}
          fill="none"
          stroke={t.bg}
          strokeWidth={route === 'outline' ? width - 3 : 1.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/** A loop-ish route in a 100×40 box. */
const ROUTE = [
  [8, 30],
  [16, 22],
  [22, 12],
  [32, 8],
  [42, 14],
  [48, 24],
  [56, 30],
  [66, 28],
  [72, 18],
  [80, 10],
  [90, 12],
  [94, 22],
  [88, 32],
  [76, 34],
];

function swatchStyle(t: Theme): CSSProperties {
  const pattern = patternLayers(t.pattern, t);
  const rest = [`linear-gradient(180deg, ${t.bg}, ${t.bg2})`];
  if (t.glow) rest.unshift(`radial-gradient(60% 50% at 50% 60%, ${alpha(t.accent, 0.28)}, transparent)`);
  return {
    color: t.ink,
    backgroundImage: [...pattern.map((l) => l[0]), ...rest].join(','),
    backgroundSize: [...pattern.map((l) => l[1]), ...rest.map(() => 'auto')].join(','),
    boxShadow: t.pattern === 'frame' ? `inset 0 0 0 5px ${t.bg}, inset 0 0 0 6.5px ${alpha(t.ink, 0.35)}` : undefined,
  };
}

/** A CSS stand-in for the story's background texture, as [image, size] layers; the cards are too small for the real one. */
function patternLayers(p: Pattern, t: Theme): [string, string][] {
  const ink = alpha(t.ink, 0.14);
  const dot = (c: string, r: number) => `radial-gradient(${c} ${r}px, transparent ${r + 0.5}px)`;
  switch (p) {
    case 'dots':
      return [[dot(ink, 1), '10px 10px']];
    case 'stars':
      return [[dot(alpha(t.ink, 0.4), 0.8), '23px 17px']];
    case 'grid':
      return [
        [`linear-gradient(${ink} 1px, transparent 1px)`, '14px 14px'],
        [`linear-gradient(90deg, ${ink} 1px, transparent 1px)`, '14px 14px'],
      ];
    case 'lines':
      return [[`linear-gradient(${ink} 1px, transparent 1px)`, '100% 12px']];
    case 'scanlines':
      return [[`linear-gradient(${alpha(t.ink, 0.08)} 1px, transparent 1px)`, '100% 4px']];
    case 'diagonal':
      return [[`repeating-linear-gradient(45deg, ${alpha(t.ink, 0.08)} 0 6px, transparent 6px 14px)`, 'auto']];
    case 'rings':
      return [[`repeating-radial-gradient(circle at 50% 55%, transparent 0 12px, ${ink} 12px 13px)`, 'auto']];
    case 'topo':
    case 'waves':
      return [[`repeating-radial-gradient(ellipse at 20% 80%, transparent 0 10px, ${ink} 10px 11px)`, 'auto']];
    case 'halftone':
      return [[dot(alpha(t.accent, 0.3), 1.8), '8px 8px']];
    case 'polka':
      return [[dot(alpha(t.palette[0], 0.2), 5), '26px 26px']];
    case 'confetti':
      return [[dot(alpha(t.palette[1 % t.palette.length], 0.45), 1.6), '19px 13px']];
    case 'sunburst':
      return [
        [
          `repeating-conic-gradient(from 0deg at 50% 100%, ${alpha(t.ink, 0.07)} 0 6deg, transparent 6deg 12deg)`,
          'auto',
        ],
      ];
    default:
      return [];
  }
}

/** The theme name opens the full-screen gallery; the arrows flick through themes while the story plays. */
export function ThemePicker({
  family,
  theme,
  onChange,
  disabled,
}: {
  family: ThemeFamily;
  theme: Theme;
  onChange: (t: Theme) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const list = THEMES[family];
  const i = list.findIndex((t) => t.id === theme.id);
  const premium = usePremium();
  const step = (d: number) => onChange(list[(i + d + list.length) % list.length]);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <button
        type="button"
        className="pill w-9 flex-none p-0"
        aria-label="Previous theme"
        disabled={disabled}
        onClick={() => step(-1)}
      >
        <Icon name="prev" />
      </button>
      <button
        type="button"
        className="pill min-w-0 flex-1 justify-between"
        aria-haspopup="dialog"
        aria-label={`${FAMILY_LABEL[family]} theme: ${theme.name}. Show all themes`}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{theme.name}</span>
        {premium.isLocked({ kind: 'theme', family, id: theme.id }) && <PremiumTag className="flex-none" />}
        <Icon name="grid" className="size-3 flex-none" />
      </button>
      <button
        type="button"
        className="pill w-9 flex-none p-0"
        aria-label="Next theme"
        disabled={disabled}
        onClick={() => step(1)}
      >
        <Icon name="next" />
      </button>
      <ThemeGallery
        open={open}
        onOpenChange={setOpen}
        family={family}
        label={FAMILY_LABEL[family]}
        theme={theme}
        onPick={onChange}
      />
    </div>
  );
}
