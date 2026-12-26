/**
 * Copy text to the system clipboard.
 *
 * Inside Electron the main process writes the clipboard, so the renderer needs no clipboard
 * permission and the copy works even when focus sits in a sandboxed message frame. Browsers use
 * the asynchronous Clipboard API, which exists only over HTTPS and on the computer itself; a server
 * opened over plain HTTP from another computer copies through the older browser command.
 */
export async function copyText(text: string): Promise<void> {
  const bridge = typeof window !== 'undefined' ? window.sandpost : undefined
  if (
    bridge?.runtime === 'electron' &&
    typeof bridge.clipboard?.writeText === 'function'
  ) {
    await bridge.clipboard.writeText(text)
    return
  }
  if (navigator.clipboard) await navigator.clipboard.writeText(text)
  else copyWithCommand(text)
}

/**
 * Copy by answering the browser's own copy command, which leaves focus and selection untouched.
 */
function copyWithCommand(text: string): void {
  let written = false

  /**
   * Replace what the command would copy.
   */
  const write = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
    event.stopImmediatePropagation()
    written = true
  }

  document.addEventListener('copy', write, { capture: true, once: true })
  try {
    // Deprecated, but the only way to copy where the Clipboard API is missing.
    if (!document.execCommand('copy') || !written) throw new Error('Clipboard unavailable')
  }
  finally {
    document.removeEventListener('copy', write, { capture: true })
  }
}
