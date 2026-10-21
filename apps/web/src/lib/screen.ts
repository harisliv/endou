// The whole app lives in one phone-sized screen (#screen). Overlays portal into it so that on
// desktop, where the screen sits in a phone frame, they stay inside the frame.

import type { RefObject } from 'react';

/** A ref that always points at the screen, for Base UI's Portal `container`. */
export const screenElement: RefObject<HTMLElement | null> = {
  get current() {
    return typeof document === 'undefined' ? null : document.getElementById('screen');
  },
};
