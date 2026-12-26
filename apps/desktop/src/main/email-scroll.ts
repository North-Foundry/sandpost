/**
 * Isolated world of the scrolling code: the email's document runs no script and cannot see it.
 */
const SCROLL_WORLD = 1001

/**
 * The email keeps its native scrolling machinery but shows no bar, since the message panel has its
 * own, and does not move by itself to follow content laid out again.
 */
const SCROLL_STYLE = 'html { scrollbar-width: none !important; overflow-anchor: none !important }'

/**
 * Keeps the email at the position the panel asks for and hands every attempt to scroll it over to
 * the panel: the wheel and the keys before they act, and any other movement, such as a link to a
 * place in the email or DevTools revealing an element, once it has happened.
 */
const SCROLL_SCRIPT = `(() => {
  let wanted = 0;
  let placed = 0;
  let placedWidth = innerWidth;
  let pending = 0;
  let waiting = null;
  const root = document.scrollingElement ?? document.documentElement;
  const reachable = () => Math.max(0, Math.min(wanted, root.scrollHeight - innerHeight));
  const place = () => {
    scrollTo({ left: scrollX, top: reachable(), behavior: 'instant' });
    placed = scrollY;
    placedWidth = innerWidth;
  };
  const deliver = () => {
    if (!pending || !waiting) return;
    const distance = pending;
    const resolve = waiting;
    pending = 0;
    waiting = null;
    resolve(distance);
  };
  const report = (distance) => { pending += distance; deliver(); };
  const scrollsInside = (target, distance) => {
    for (let element = target; element && element !== root && element !== document.body; element = element.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) continue;
      const end = element.scrollHeight - element.clientHeight;
      if (distance < 0 ? element.scrollTop > 0 : element.scrollTop < end - 1) return true;
    }
    return false;
  };
  addEventListener('wheel', (event) => {
    if (event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX) || scrollsInside(event.target, event.deltaY)) return;
    event.preventDefault();
    report(event.deltaY);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.target.closest?.('input, textarea, select, button, [contenteditable]')) return;
    const page = innerHeight * 0.875;
    const distance = event.metaKey
      ? { ArrowUp: -1e7, ArrowDown: 1e7 }[event.key]
      : { ArrowUp: -40, ArrowDown: 40, PageUp: -page, PageDown: page, Home: -1e7, End: 1e7, ' ': event.shiftKey ? -page : page }[event.key];
    if (!distance || scrollsInside(event.target, distance)) return;
    event.preventDefault();
    report(distance);
  });
  // A change of height moves nothing, or only as far as the email still reaches; one of width lays the
  // email out again, so its position says nothing until it is placed.
  const reportMovement = () => {
    const distance = scrollY - reachable();
    if (innerWidth !== placedWidth || Math.abs(distance) <= 1 || Math.abs(scrollY - placed) <= 1) return false;
    wanted = scrollY;
    placed = scrollY;
    report(distance);
    return true;
  };
  addEventListener('scroll', reportMovement);
  addEventListener('resize', () => { if (!reportMovement()) place(); });
  globalThis.sandpostScroll = {
    // A movement not reported yet comes first: the panel follows it, then places the email again.
    place: (offset) => { if (!reportMovement()) { wanted = offset; place(); } },
    next: () => new Promise((resolve) => { waiting = resolve; deliver(); }),
  };
})()`

/**
 * Lets the panel scroll a freshly loaded email: reports each distance asked for inside it, in CSS
 * pixels, until the given check says that the email was replaced.
 */
export async function followEmailScroll(
  contents: Electron.WebContents,
  isCurrent: () => boolean,
  report: (distance: number) => void,
): Promise<void> {
  try {
    await Promise.all([
      contents.insertCSS(SCROLL_STYLE, { cssOrigin: 'user' }),
      contents.executeJavaScriptInIsolatedWorld(SCROLL_WORLD, [{ code: SCROLL_SCRIPT }]),
    ])
    while (isCurrent()) {
      const distance: unknown = await contents.executeJavaScriptInIsolatedWorld(SCROLL_WORLD, [{ code: 'sandpostScroll.next()' }])
      if (!isCurrent()) return
      if (typeof distance === 'number' && Number.isFinite(distance)) report(distance)
    }
  } catch (error) {
    // Loading another email or closing the view ends the wait: only a current email has a problem.
    if (isCurrent()) console.warn('Email scrolling not connected to the panel:', error)
  }
}

/**
 * Shows the part of the email that starts at the given distance from its top, in CSS pixels.
 */
export function placeEmail(contents: Electron.WebContents, offset: number): void {
  void contents.executeJavaScriptInIsolatedWorld(SCROLL_WORLD, [{ code: `sandpostScroll.place(${offset})` }]).catch(() => {})
}
