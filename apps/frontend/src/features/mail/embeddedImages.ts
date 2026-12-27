import { parser as styleSheetParser } from '@lezer/css'
import type { MessageDetail } from '@/api/contracts'

/**
 * Longest preview document with its images, in bytes: the desktop app refuses documents over 16 MiB.
 * It also bounds a small email that repeats one large image many times.
 */
const MAXIMUM_DOCUMENT_BYTES = 15 * 1024 * 1024

/**
 * Attachments read at the same time, because each read decodes the whole captured message again.
 */
const CONCURRENT_READS = 4

const CONTENT_SCHEME = 'cid:'

/**
 * Attributes that load an image, by the elements they work on.
 */
const IMAGE_ATTRIBUTES: readonly { selector: string, attribute: string }[] = [
  { selector: 'img[src], input[src]', attribute: 'src' },
  { selector: '[background]', attribute: 'background' },
  { selector: 'image[href]', attribute: 'href' },
  { selector: 'image', attribute: 'xlink:href' }
]

const declarationParser = styleSheetParser.configure({ top: 'Styles' })

/**
 * Reads one attachment of the message by its zero-based index.
 */
export type AttachmentLoader = (index: number) => Promise<Uint8Array>

/**
 * Returns the replacement of an image address, or null to leave it as written.
 */
type AddressResolver = (address: string) => string | null

/**
 * Return the Content-ID named by a `cid:` URL (RFC 2392), or null for any other address.
 */
export function contentIdentifier(address: string): string | null {
  const trimmed = address.trim()
  if (trimmed.slice(0, CONTENT_SCHEME.length).toLowerCase() !== CONTENT_SCHEME) return null
  const identifier = trimmed.slice(CONTENT_SCHEME.length)
  try {
    return decodeURIComponent(identifier)
  }
  catch {
    // Senders also write a bare percent sign: take the identifier as it is.
    return identifier
  }
}

/**
 * Replace the addresses inside the `url()` values of a style sheet, or of a `style` attribute,
 * leaving everything else exactly as written.
 */
function rewriteStyles(styles: string, parser: typeof styleSheetParser, resolve: AddressResolver): string {
  // Most styles name no attachment and need no parsing.
  if (!styles.toLowerCase().includes(CONTENT_SCHEME)) return styles
  let rewritten = ''
  let position = 0
  parser.parse(styles).iterate({
    /**
     * Copy the text up to each address, then its replacement.
     */
    enter({ name, from, to, node }) {
      const quoted = name === 'StringLiteral'
      if ((!quoted && name !== 'ParenthesizedContent') || node.parent?.name !== 'CallLiteral') return
      const replacement = resolve(quoted ? styles.slice(from + 1, to - 1) : styles.slice(from, to))
      if (replacement === null) return
      rewritten += `${styles.slice(position, from)}"${replacement}"`
      position = to
    }
  })
  return rewritten + styles.slice(position)
}

/**
 * Pass every image address of an email to the resolver and write back its replacements.
 */
function rewriteImageAddresses(email: Document, resolve: AddressResolver): void {
  for (const { selector, attribute } of IMAGE_ATTRIBUTES) {
    for (const element of email.querySelectorAll(selector)) {
      const replacement = resolve(element.getAttribute(attribute) ?? '')
      if (replacement !== null) element.setAttribute(attribute, replacement)
    }
  }
  for (const element of email.querySelectorAll('[style]')) {
    const styles = element.getAttribute('style') ?? ''
    const rewritten = rewriteStyles(styles, declarationParser, resolve)
    if (rewritten !== styles) element.setAttribute('style', rewritten)
  }
  for (const element of email.querySelectorAll('style')) {
    const styles = element.textContent ?? ''
    const rewritten = rewriteStyles(styles, styleSheetParser, resolve)
    if (rewritten !== styles) element.textContent = rewritten
  }
}

/**
 * Tell whether an attachment can be shown as an image. Some senders do not declare the type of their
 * images: browsers recognize those from their content.
 */
function mayBeImage(contentType: string): boolean {
  const normalized = contentType.toLowerCase()
  return normalized.startsWith('image/') || normalized === 'application/octet-stream'
}

/**
 * Encode bytes as a `data:` URL.
 */
function encodeDataUrl(bytes: Uint8Array, contentType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('Unreadable attachment'))
    reader.readAsDataURL(new Blob([new Uint8Array(bytes)], { type: contentType }))
  })
}

/**
 * Put the attached images that an email shows with `cid:` URLs inside its preview document, as
 * `data:` URLs: the only images that the preview policy allows, in the browser and in the desktop app.
 *
 * The markup is parsed into a document that loads and runs nothing. References without a usable
 * attachment, or that no longer fit, stay as written and show as missing images. A document without
 * references to replace is returned unchanged.
 */
export async function embedAttachedImages(
  previewDocument: string,
  message: Pick<MessageDetail, 'attachments' | 'inlineAttachments'>,
  loadAttachment: AttachmentLoader
): Promise<string> {
  if (!message.inlineAttachments.size) return previewDocument
  const email = new DOMParser().parseFromString(previewDocument, 'text/html')

  /**
   * Find the attachment that an address refers to.
   */
  const attachmentIndex = (address: string): number | undefined => {
    const identifier = contentIdentifier(address)
    return identifier === null ? undefined : message.inlineAttachments.get(identifier)
  }

  const referenced = new Set<number>()
  rewriteImageAddresses(email, (address) => {
    const index = attachmentIndex(address)
    const attachment = index === undefined ? undefined : message.attachments[index]
    if (index !== undefined && attachment && mayBeImage(attachment.contentType) && attachment.size <= MAXIMUM_DOCUMENT_BYTES) referenced.add(index)
    return null
  })
  if (!referenced.size) return previewDocument

  const images = new Map<number, string>()
  const pending = referenced.values()

  /**
   * Read the images that are left, one after the other; one that fails does not stop the others.
   */
  const readImages = async (): Promise<void> => {
    for (const index of pending) {
      try {
        images.set(index, await encodeDataUrl(await loadAttachment(index), message.attachments[index].contentType))
      }
      catch {
        // Its references stay as written.
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENT_READS }, readImages))

  let available = MAXIMUM_DOCUMENT_BYTES - new TextEncoder().encode(previewDocument).length
  rewriteImageAddresses(email, (address) => {
    const image = images.get(attachmentIndex(address) ?? -1)
    if (image === undefined || image.length > available) return null
    available -= image.length
    return image
  })
  return `<!doctype html>${email.documentElement.outerHTML}`
}
