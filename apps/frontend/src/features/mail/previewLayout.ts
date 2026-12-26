/**
 * Rectangle geometry used to position native preview tools against the renderer.
 */
export interface PreviewRectangle {
  x: number,
  y: number,
  width: number,
  height: number
}

const PREVIEW_POLICY = 'default-src \'none\'; script-src \'none\'; connect-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src \'none\'; media-src \'none\'; object-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\''

/**
 * Return the part of a rectangle left in sight by every clip. Only its top and bottom may be cut, as
 * by a scrolling panel: one cut at a side counts as out of sight.
 */
export function visiblePreviewRectangle(
  rectangle: PreviewRectangle,
  clippingRectangles: PreviewRectangle[]
): PreviewRectangle | null {
  /**
   * Accept finite rectangle coordinates and strictly positive dimensions before clipping.
   */
  const isValid = ({ x, y, width, height }: PreviewRectangle): boolean =>
    [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0

  if (!isValid(rectangle)) return null

  /*
   * Browsers report the inner size and the borders of a clip in whole pixels, while the rectangle has
   * fractions, above all when the interface is zoomed: each can be off by half a pixel.
   */
  const tolerance = 1.5
  const right = rectangle.x + rectangle.width
  let top = rectangle.y
  let bottom = rectangle.y + rectangle.height
  if (![right, bottom].every(Number.isFinite)) return null
  for (const clipping of clippingRectangles) {
    if (!isValid(clipping)) return null
    const clippingRight = clipping.x + clipping.width
    const clippingBottom = clipping.y + clipping.height
    if (![clippingRight, clippingBottom].every(Number.isFinite)) return null
    if (rectangle.x < clipping.x - tolerance
      || right > clippingRight + tolerance) return null
    if (top < clipping.y - tolerance) top = clipping.y
    if (bottom > clippingBottom + tolerance) bottom = clippingBottom
  }
  return bottom > top ? { ...rectangle, y: top, height: bottom - top } : null
}

/**
 * Wrap captured markup with the restrictive policy shared by browser and native previews.
 */
export function createEmailPreviewDocument(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PREVIEW_POLICY}"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${html}</body></html>`
}
