// The Photos bottom sheet over the stage: pick the pictures the video ends on, from Strava and the phone.

import { useEffect, useRef } from 'react';
import { Drawer, DrawerContent, DrawerTitle } from '@/components/ui/drawer';
import { Icon } from './icons';
import type { PhotosState } from './usePhotos';

const TILE = 'relative h-[104px] w-20 flex-none overflow-hidden rounded-xl border-2';

export function PhotosSheet({
  open,
  onOpenChange,
  photos,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  photos: PhotosState;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Strava is only asked for the cover photo once the athlete opens this sheet.
  useEffect(() => {
    if (open) void photos.loadCover();
  }, [open]);

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="rounded-t-3xl border-x-0 border-t border-b-0 border-white/12 bg-[rgba(10,13,20,0.94)] backdrop-blur-[16px]">
        <div className="flex flex-col gap-3 overflow-y-auto px-5 pt-2 pb-[calc(24px+env(safe-area-inset-bottom))] text-sm">
          <div className="flex items-center justify-between gap-3">
            <DrawerTitle className="text-lg font-bold">Photos</DrawerTitle>
            <button
              type="button"
              className="pill border-transparent bg-swim text-primary-foreground"
              onClick={() => onOpenChange(false)}
            >
              Done
            </button>
          </div>

          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {photos.photos.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className={`${TILE} ${p.selected ? 'border-swim' : 'border-transparent'}`}
                aria-pressed={p.selected}
                aria-label={`${p.source === 'strava' ? 'Strava photo' : 'Your photo'} ${i + 1}`}
                onClick={() => photos.toggle(p.id)}
              >
                <img src={p.src} alt="" className="size-full object-cover" />
                {p.selected && (
                  <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-swim text-primary-foreground">
                    <Icon name="check" className="size-3.5" />
                  </span>
                )}
                {p.source === 'strava' && (
                  <span className="absolute bottom-1 left-1 rounded bg-strava px-1 text-[10px] leading-4 font-bold text-white">
                    Strava
                  </span>
                )}
              </button>
            ))}
            {(photos.cover === 'loading' || photos.adding) && (
              <span className={`${TILE} flex items-center justify-center border-white/10`}>
                <span
                  className="size-5 animate-spin rounded-full border-2 border-line border-t-swim"
                  aria-label="Loading photos"
                />
              </span>
            )}
            <button
              type="button"
              className={`${TILE} flex items-center justify-center border-dashed border-white/25 text-3xl font-light text-soft`}
              aria-label="Add from your phone"
              onClick={() => input.current?.click()}
            >
              +
            </button>
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                // Clearing it lets the same picture be chosen again.
                e.target.value = '';
                if (files.length) void photos.addFiles(files);
              }}
            />
          </div>

          <p className="text-[13px] text-muted-foreground">
            From Strava and your phone. Used for this video only, never saved.
          </p>
          {photos.cover === 'none' && (
            <p className="text-[13px] text-muted-foreground">This activity has no photo on Strava.</p>
          )}
          {photos.cover === 'error' && (
            <p className="text-[13px] text-rose-200">
              Couldn't get the Strava photo. Close and open Photos to try again.
            </p>
          )}
          {photos.message && (
            <p role="alert" className="text-[13px] text-rose-200">
              {photos.message}
            </p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
