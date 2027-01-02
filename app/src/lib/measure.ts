import type { ViewInstance } from 'react-native';

export type Box = { x: number; y: number; w: number; h: number };

/* Where a view is on the screen, or null if it can't be measured. */
export const measure = (v: ViewInstance | null | undefined) => new Promise<Box | null>(done => {
  if (!v) return done(null);
  v.measureInWindow((x, y, w, h) => done(w > 0 && h > 0 ? { x, y, w, h } : null));
});
