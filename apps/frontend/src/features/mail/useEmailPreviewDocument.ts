import { shallowRef, watch, type Ref, type ShallowRef } from 'vue'
import type { MessageDetail } from '@/api/contracts'
import { embedAttachedImages } from './embeddedImages'
import { createEmailPreviewDocument } from './previewLayout'

/**
 * Follow the shown message with the document its preview displays, attached images included.
 *
 * An email with attached images stays empty until they are read, so that it is laid out once and
 * never shows them as broken first. Images of a message left meanwhile are discarded.
 */
export function useEmailPreviewDocument(
  message: Readonly<Ref<MessageDetail | null>>,
  loadAttachment: (messageIdentifier: string, index: number) => Promise<Uint8Array>
): Readonly<ShallowRef<string>> {
  const previewDocument = shallowRef('')
  watch(message, async (current, previous, onCleanup) => {
    const wrapped = current?.html.trim() ? createEmailPreviewDocument(current.html) : ''
    if (!current || !wrapped || !current.inlineAttachments.size) {
      previewDocument.value = wrapped
      return
    }
    let stale = false
    onCleanup(() => { stale = true })
    // The same message read again keeps what is on screen until its new document is ready.
    if (current.id !== previous?.id) previewDocument.value = ''
    const embedded = await embedAttachedImages(wrapped, current, (index) => loadAttachment(current.id, index))
      .catch(() => wrapped)
    if (!stale) previewDocument.value = embedded
  }, { immediate: true })
  return previewDocument
}
