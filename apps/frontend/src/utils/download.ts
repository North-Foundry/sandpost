/**
 * Downloads bytes with a sanitized filename and releases the temporary browser URL.
 */
export function saveDownload(bytes: Uint8Array, filename: string, contentType: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: contentType }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename.replace(/[\\/\x00-\x1f]/g, '_')
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
