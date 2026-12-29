// The Progress image: one slot per activity, laid out by core/story/progress.ts. A still, so no animation; Garmin
// allows its credit once in the footer of an image with several entries, so every watch is named there.

import { Thumbnail } from '@remotion/player';
import type { ProgressLayout, ProgressStyle } from '@endou/core/story/progress';
import { FONTS } from '@endou/core/story/themes';
import { FPS, HEIGHT, WIDTH } from '@endou/core/story/timeline';
import { renderStoryStill, toPngFile } from '../export/exportVideo';
import { loadDisplayFont } from './fonts';

const FONT = 'grotesk';
/** Where the baseline sits in a line as tall as the type, for this face. */
const BASELINE = 0.846;

export type ProgressImageProps = { layout: ProgressLayout; style: ProgressStyle };

function ProgressImage({ layout, style: s }: ProgressImageProps) {
  const face = FONTS[FONT];
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: s.bg,
        color: s.ink,
        fontFamily: `'${face.family}', system-ui, sans-serif`,
        fontWeight: face.bold,
        whiteSpace: 'nowrap',
      }}
    >
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        style={{ position: 'absolute', left: 0, top: 0 }}
      >
        {layout.slots.map((slot) => (
          <g key={slot.id} transform={`translate(${slot.x} ${slot.y})`}>
            <rect width={slot.w} height={slot.h} rx={slot.r} fill={s.tile} />
            {slot.paths.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke={s.months[slot.color]}
                strokeWidth={slot.stroke}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
        ))}
      </svg>
      {layout.slots.map(({ id, x, y, w, h, date, km, kmSize }) => (
        <div key={id}>
          <div
            style={{
              position: 'absolute',
              left: x + date.x,
              top: y + date.y - date.size * BASELINE,
              fontSize: date.size,
              lineHeight: `${date.size}px`,
              color: s.date,
            }}
          >
            {date.text}
          </div>
          {km && (
            <div
              style={{
                position: 'absolute',
                left: x,
                top: y + h - kmSize * 1.5,
                width: w,
                textAlign: 'center',
                fontSize: kmSize,
                lineHeight: `${kmSize * 1.25}px`,
              }}
            >
              {km}
              <span style={{ fontSize: Math.max(18, kmSize * 0.7), marginLeft: kmSize * 0.16 }}>km</span>
            </div>
          )}
        </div>
      ))}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 1860,
          width: WIDTH,
          textAlign: 'center',
          fontSize: layout.credit.size,
          lineHeight: '30px',
          fontWeight: face.medium,
          color: s.soft,
        }}
      >
        {layout.credit.text}
      </div>
    </div>
  );
}

export const loadProgressFont = () => loadDisplayFont(FONT);

export function ProgressPreview(props: ProgressImageProps) {
  return (
    <Thumbnail
      component={ProgressImage}
      inputProps={props}
      fps={FPS}
      durationInFrames={1}
      compositionWidth={WIDTH}
      compositionHeight={HEIGHT}
      frameToDisplay={0}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

export async function exportProgress(props: ProgressImageProps, fileName: string, signal?: AbortSignal): Promise<File> {
  await loadProgressFont();
  return toPngFile(await renderStoryStill(ProgressImage, props, 0, signal), `${fileName}.png`);
}
