/**
 * A recording of the application: one for wide screens and one of its phone layout.
 */
export type TourCut = 'wide' | 'narrow'

/**
 * A part of the recording the visitor can jump to.
 */
export interface TourChapter {
  label: string
  /**
   * Second at which the chapter begins, in each recording.
   */
  start: Record<TourCut, number>
  /**
   * Second that shows the chapter best when nothing may move.
   */
  still: Record<TourCut, number>
}

/**
 * The chapters in playing order. Their times belong to the recordings in
 * `theme/assets/tour-*.mp4`, which `apps/marketing/videos/tour.ts` makes together with these numbers.
 */
export const chapters: TourChapter[] = [
  { label: 'Inspect', start: { wide: 0, narrow: 0 }, still: { wide: 3.1, narrow: 3.1 } },
  { label: 'Personas', start: { wide: 10.8, narrow: 10.7 }, still: { wide: 22, narrow: 22 } },
  { label: 'Spam', start: { wide: 23.3, narrow: 23.3 }, still: { wide: 33.6, narrow: 35 } },
  { label: 'Users', start: { wide: 34.8, narrow: 36.2 }, still: { wide: 43, narrow: 44.6 } },
  { label: 'MCP', start: { wide: 45.1, narrow: 46.4 }, still: { wide: 52.8, narrow: 54.9 } },
  { label: 'Themes', start: { wide: 56.4, narrow: 58 }, still: { wide: 66.1, narrow: 70.9 } },
]

/**
 * The index of the chapter playing at a given second.
 */
export function chapterAt(time: number, cut: TourCut): number {
  return Math.max(0, chapters.findLastIndex(({ start }) => time >= start[cut]))
}
