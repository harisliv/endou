// The photos a story can end on: the activity's Strava cover photo and the athlete's own pictures. They live
// in this browser's memory only, are never uploaded or stored, and are dropped when another activity is picked.

import { MAX_PHOTOS, photoCrop, type StoryPhoto } from '@endou/core/story/photos';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Picked } from './feed';

export type Photo = StoryPhoto & { id: string; source: 'strava' | 'phone'; selected: boolean };

/** The most of the athlete's own pictures kept to choose from. */
const MAX_OWN = 12;

type State = {
  /** The activity these photos belong to. */
  key: string | null;
  photos: Photo[];
  cover: 'idle' | 'loading' | 'done' | 'none' | 'error';
  /** Why something couldn't be added or chosen. */
  message: string | null;
  /** Files still being read. */
  adding: number;
};

const NONE: State = { key: null, photos: [], cover: 'idle', message: null, adding: 0 };

/** Reads a picture the way the browser shows it (camera rotation applied) and keeps only what a story can use. */
async function toStoryPhoto(file: Blob): Promise<StoryPhoto> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('Empty picture');
    const crop = photoCrop(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = crop.width;
    canvas.height = crop.height;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.width, crop.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    // Phones cap how much canvas memory a page may hold, so give it back straight away.
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('Could not copy the picture');
    return { src: URL.createObjectURL(blob), width: crop.width, height: crop.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const full = (photos: Photo[]) => photos.filter((p) => p.selected).length >= MAX_PHOTOS;
const LIMIT = `A video takes up to ${MAX_PHOTOS} photos. Take one off to add another.`;

export function usePhotos(picked: Picked | null) {
  const key = picked?.key ?? null;
  const [state, setState] = useState<State>(NONE);
  // Counts activities: whatever was still loading for an earlier one is thrown away.
  const generation = useRef(0);
  const urls = useRef(new Set<string>());
  const coverAsked = useRef(false);

  useEffect(
    () => () => {
      generation.current++;
      coverAsked.current = false;
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
      setState(NONE);
    },
    [key],
  );

  const view = state.key === key ? state : NONE;
  const update = (change: (s: State) => State) => setState((s) => change(s.key === key ? s : { ...NONE, key }));

  /** Takes ownership of a new photo's address, unless the athlete has moved to another activity meanwhile. */
  const keep = (photo: StoryPhoto, from: number) => {
    if (from === generation.current) {
      urls.current.add(photo.src);
      return true;
    }
    URL.revokeObjectURL(photo.src);
    return false;
  };

  /** Asks for the Strava cover photo, once per activity; a failed look-up is tried again next time. */
  const loadCover = async () => {
    if (!picked?.covers || coverAsked.current) return;
    coverAsked.current = true;
    const from = generation.current;
    update((s) => ({ ...s, cover: 'loading' }));
    try {
      const blobs = await picked.covers();
      const settled = await Promise.allSettled(blobs.map(toStoryPhoto));
      const read = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
      // A cover that can't be decoded must not leak the URLs of those that could.
      if (read.length < settled.length) {
        read.forEach((p) => URL.revokeObjectURL(p.src));
        throw new Error('A Strava photo could not be read.');
      }
      const covers = read
        .filter((p) => keep(p, from))
        .map((p): Photo => ({ ...p, id: p.src, source: 'strava', selected: false }));
      if (from !== generation.current) return;
      update((s) => ({ ...s, photos: [...covers, ...s.photos], cover: covers.length ? 'done' : 'none' }));
    } catch {
      if (from !== generation.current) return;
      coverAsked.current = false;
      update((s) => ({ ...s, cover: 'error' }));
    }
  };

  /** The athlete's own pictures, chosen as they arrive while there is room in the video. */
  const addFiles = async (files: File[]) => {
    const from = generation.current;
    const room = MAX_OWN - view.photos.filter((p) => p.source === 'phone').length;
    const list = files.slice(0, Math.max(0, room));
    update((s) => ({
      ...s,
      adding: s.adding + list.length,
      message: list.length < files.length ? `Up to ${MAX_OWN} of your own photos can be added.` : null,
    }));
    const failed: string[] = [];
    // One at a time: decoding several camera pictures at once can run a phone out of memory.
    for (const file of list) {
      const photo = await toStoryPhoto(file).catch(() => null);
      if (from !== generation.current) {
        if (photo) URL.revokeObjectURL(photo.src);
        return;
      }
      if (!photo) failed.push(file.name);
      else keep(photo, from);
      update((s) => {
        const adding = s.adding - 1;
        if (!photo) return { ...s, adding };
        const selected = !full(s.photos);
        return {
          ...s,
          adding,
          photos: [...s.photos, { ...photo, id: photo.src, source: 'phone', selected }],
          message: selected ? s.message : LIMIT,
        };
      });
    }
    if (failed.length)
      update((s) => ({ ...s, message: `Couldn't open ${failed.join(', ')}. Try a JPEG or PNG photo.` }));
  };

  const toggle = (id: string) =>
    update((s) => {
      const photo = s.photos.find((p) => p.id === id);
      if (!photo) return s;
      if (!photo.selected && full(s.photos)) return { ...s, message: LIMIT };
      return { ...s, message: null, photos: s.photos.map((p) => (p === photo ? { ...p, selected: !p.selected } : p)) };
    });

  /** The chosen photos in the order the video plays them. */
  const chosen = useMemo(
    () => view.photos.filter((p) => p.selected).map(({ src, width, height }): StoryPhoto => ({ src, width, height })),
    [view.photos],
  );

  return {
    photos: view.photos,
    chosen,
    cover: view.cover,
    message: view.message,
    adding: view.adding > 0,
    loadCover,
    addFiles,
    toggle,
  };
}

export type PhotosState = ReturnType<typeof usePhotos>;
