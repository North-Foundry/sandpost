/**
 * Tell whether a press should drop the current selection: a plain main-button press on something
 * that cannot be selected, unless the selection belongs to a field being edited.
 */
export function dropsSelection(
  press: Pick<PointerEvent, 'button' | 'shiftKey'>,
  pressedUserSelect: string,
  editing: boolean,
): boolean {
  return press.button === 0 && !press.shiftKey && pressedUserSelect === 'none' && !editing
}

/**
 * Limit selection in the desktop app to what `style.css` allows. Chromium keeps the old selection
 * when the press lands on text that cannot be selected, so clear it here as a page would.
 */
export function limitTextSelection(): void {
  document.documentElement.dataset.runtime = 'electron'
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Element)) return
    const editing = document.activeElement?.matches('input, textarea, [contenteditable="true"]') ?? false
    if (dropsSelection(event, getComputedStyle(event.target).userSelect, editing)) getSelection()?.removeAllRanges()
  }, { capture: true })
}
