<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { LinkCheckResult } from '@/api/contracts'
import type { SandpostEmailPreviewBridge } from '@/api/desktop'
import { useTheme } from '@/composables/useTheme'
import { passKeysToPage } from '@/runtime/shortcuts'
import { formatFullDate } from '@/utils/format'
import LinkCheckHoverCard from './LinkCheckHoverCard.vue'
import { describeLinkResult, normalizeLinkHref } from './linkCheck'
import { visiblePreviewRectangle, type PreviewRectangle } from './previewLayout'

const props = withDefaults(defineProps<{
  document: string,
  messageIdentifier: string,

  /**
   * Stored link check results by normalized URL; hovering a link with a result describes it.
   */
  linkResults?: ReadonlyMap<string, LinkCheckResult>,

  /**
   * Current time in milliseconds, so relative check times stay fresh.
   */
  now?: number,

  /**
   * Whether the email's inspector is open; only the desktop app has it.
   */
  inspecting?: boolean,

  /**
   * Whether the inspector is docked in the app instead of in a window of its own.
   */
  docked?: boolean,

  /**
   * The room kept for a docked inspector.
   */
  dock?: HTMLElement | null
}>(), {
  /**
   * Without results no link is described.
   */
  linkResults: () => new Map(),
  now: () => Date.now(),
  inspecting: false,
  docked: false,
  dock: null
})
const emit = defineEmits<{
  /**
   * Reports that the inspector closed by itself, or cannot open.
   */
  (event: 'update:inspecting', inspecting: boolean): void,

  /**
   * Tells whether the open inspector has finished starting.
   */
  (event: 'inspector-ready', ready: boolean): void,

  /**
   * Tells whether the email can be inspected: not after its native view has failed.
   */
  (event: 'inspectable', inspectable: boolean): void
}>()
const { t, locale } = useI18n()
const { isDark } = useTheme()
const inspectorTheme = computed(() => isDark.value ? 'dark' as const : 'light' as const)
const bridge: SandpostEmailPreviewBridge | undefined = typeof window !== 'undefined' && window.sandpost?.runtime === 'electron'
  ? window.sandpost.preview : undefined
const previewRegion = ref<HTMLElement>()
const nativeReady = ref(false)
const nativeVisible = ref(false)
const nativeFailed = ref(false)
const inspectorOpen = computed(() => Boolean(bridge) && props.inspecting && !nativeFailed.value)
const previewError = ref('')
let previewIdentifier = ''
let revision = 0
let inspectorOperation = 0
let inspectorConfirmed = false
let animationFrame = 0
let lastLayout = ''
let stopped = false
let stopSubscription: (() => void) | undefined
let stopLinkSubscription: (() => void) | undefined
let stopScrollSubscription: (() => void) | undefined
const frame = shallowRef<HTMLIFrameElement>()

/**
 * Height of the whole email in the iframe, once it has loaded; the panel around it scrolls.
 */
const emailHeight = ref<number>()
let emailObserver: ResizeObserver | undefined

/**
 * How often the browser preview's hovered or focused link is read, and how long a link must stay
 * targeted before its result appears.
 */
const LINK_POLL_INTERVAL = 100
const LINK_SHOW_DELAY = 250
const hoveredLink = shallowRef<{ url: string, anchor: PreviewRectangle } | null>(null)
let linkCandidate: { url: string, since: number } | null = null
let linkTimer: ReturnType<typeof setInterval> | undefined

/**
 * Describe the targeted link's stored result for the browser hover card.
 */
const hoveredDescription = computed(() => {
  const result = hoveredLink.value ? props.linkResults.get(hoveredLink.value.url) : undefined
  return result ? describeLinkResult(result, t, props.now, locale.value, formatFullDate) : null
})

/**
 * Give the iframe the height of the whole email, so the panel scrolls and the email does not.
 *
 * The email is measured in a frame without height, or it would never report less than it already
 * has. Its container keeps the last height meanwhile, so the panel does not jump. An email sized
 * on the frame itself, such as with `100vh`, can stay taller than any frame: that one keeps its own
 * scrolling, or its end could not be reached.
 */
async function measureEmail(): Promise<void> {
  const element = frame.value
  const email = element?.contentDocument?.documentElement
  if (!element || !email) return
  element.style.height = '0px'
  email.style.overflowY = 'hidden'
  const scrollbar = element.clientHeight - email.clientHeight
  emailHeight.value = Math.ceil(email.scrollHeight + Math.max(0, scrollbar))
  element.style.height = ''
  await nextTick()
  if (email.scrollHeight > email.clientHeight + 1) email.style.overflowY = ''
}

/**
 * Keep a followed link from replacing the email with a blocked page; links to a place in the email
 * itself still work.
 */
function keepEmail(event: Event): void {
  const link = (event.target as Element | null)?.closest?.('a, area')
  if (link && !link.getAttribute('href')?.startsWith('#')) event.preventDefault()
}

/**
 * Let the shortcuts of the page work after a click inside the email too.
 */
function passEmailKeys(event: KeyboardEvent): void {
  if (frame.value) passKeysToPage(event, frame.value)
}

/**
 * Measure each loaded email, and again when its content or the width of its frame changes.
 */
function followEmail(): void {
  emailObserver?.disconnect()
  const email = frame.value?.contentDocument?.documentElement
  if (!frame.value || !email) return
  email.ownerDocument.addEventListener('click', keepEmail)
  email.ownerDocument.addEventListener('keydown', passEmailKeys)
  emailObserver = new ResizeObserver(() => { void measureEmail() })
  emailObserver.observe(frame.value)
  if (email.ownerDocument.body) emailObserver.observe(email.ownerDocument.body)
  void measureEmail()
}

/**
 * Find the link under the pointer, or the keyboard-focused link, in the browser preview.
 *
 * The preview document is same-origin but runs no script: the application reads its hover and
 * focus state and geometry from outside.
 * Only links with a stored result are reported, with their box in viewport coordinates.
 */
function targetedPreviewLink(): { url: string, anchor: PreviewRectangle } | null {
  const element = frame.value
  let preview: Document | null
  try {
    preview = element?.contentDocument ?? null
  }
  catch {
    return null
  }
  if (!element || !preview || nativeVisible.value) return null
  const hovered = preview.querySelectorAll(':hover')
  let link = hovered[hovered.length - 1]?.closest('a[href], area[href]') ?? null
  if (!link && document.activeElement === element) {
    const focused = preview.activeElement
    if (focused?.matches('a[href]:focus-visible, area[href]:focus-visible')) link = focused
  }
  const url = normalizeLinkHref(link?.getAttribute('href'))
  if (!link || !url || !props.linkResults.has(url)) return null
  const frameBounds = element.getBoundingClientRect()
  const bounds = link.getBoundingClientRect()
  const anchor = {
    x: frameBounds.x + element.clientLeft + bounds.x,
    y: frameBounds.y + element.clientTop + bounds.y,
    width: bounds.width,
    height: bounds.height
  }
  const visible = bounds.width > 0 && bounds.height > 0
    && anchor.y + anchor.height > frameBounds.y && anchor.y < frameBounds.bottom
  return visible ? { url, anchor } : null
}

/**
 * Follow the targeted link, showing its result after a short delay and switching immediately
 * between links once a result is visible.
 */
function trackPreviewLink(): void {
  const targeted = targetedPreviewLink()
  if (!targeted) {
    linkCandidate = null
    hoveredLink.value = null
    return
  }
  if (hoveredLink.value) {
    hoveredLink.value = targeted
    return
  }
  if (linkCandidate?.url !== targeted.url) linkCandidate = { url: targeted.url, since: Date.now() }
  else if (Date.now() - linkCandidate.since >= LINK_SHOW_DELAY) hoveredLink.value = targeted
}

/**
 * Read the browser preview's targeted link only while some link has a stored result.
 */
watch(() => props.linkResults.size > 0, (active) => {
  if (linkTimer !== undefined) clearInterval(linkTimer)
  linkTimer = undefined
  hoveredLink.value = null
  linkCandidate = null
  if (active && !stopped) linkTimer = setInterval(trackPreviewLink, LINK_POLL_INTERVAL)
}, { immediate: true })

/**
 * Show or hide the native popover for a link targeted in the native preview.
 */
function describeNativeLink(event: { id: string, url: string | null }): void {
  if (!bridge?.linkPopover || event.id !== previewIdentifier || stopped) return
  const url = normalizeLinkHref(event.url)
  const result = url ? props.linkResults.get(url) : undefined
  const description = result ? describeLinkResult(result, t, props.now, locale.value, formatFullDate) : null
  void bridge.linkPopover({
    id: event.id,
    popover: description && {
      tone: description.tone,
      title: description.title,
      status: description.status,
      explanation: description.explanation,
      destination: description.destination,
      checked: `${description.checked} · ${description.checkedAbsolute}`
    }
  }).catch(() => { })
}

/**
 * Fall back to the browser sandbox if the native target cannot be loaded.
 */
function failPreview(error: unknown): void {
  nativeFailed.value = true
  nativeReady.value = false
  nativeVisible.value = false
  inspectorConfirmed = false
  previewError.value = error instanceof Error ? error.message : String(error)
  void bridge?.release(previewIdentifier).catch(() => { })
  emit('inspectable', false)
  if (props.inspecting) emit('update:inspecting', false)
}

/**
 * Load the same document in a stable native target, ignoring obsolete load completions.
 */
watch(() => [props.messageIdentifier, props.document], async () => {
  if (!bridge || stopped || nativeFailed.value) return
  const identifier = `${props.messageIdentifier}:${++revision}:${crypto.randomUUID()}`
  previewIdentifier = identifier
  nativeReady.value = false
  nativeVisible.value = false
  lastLayout = ''
  try {
    await bridge.show({ id: identifier, html: props.document })
    if (stopped || previewIdentifier !== identifier) return
    nativeReady.value = true
    lastLayout = ''
  }
  catch (error) {
    if (!stopped && previewIdentifier === identifier) failPreview(error)
  }
}, { immediate: true, flush: 'sync' })

/**
 * Tell whether an overlay is open or still leaving the screen: a closed one stays in the page, and
 * in sight, until its closing animation ends.
 */
function isOverlayShown(element: HTMLElement): boolean {
  if (element.dataset.state === 'closed' && !element.getAnimations().some((animation) => animation.playState === 'running')) return false
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden'
}

/**
 * Native children sit above DOM content, so hide them while application overlays are present, and
 * while the message list is resized: they would take the pointer from the line being dragged.
 */
function hasApplicationOverlay(): boolean {
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dialog-overlay"], [data-slot="alert-dialog-overlay"], [data-slot="draggable-replica"], [data-slot="resizable-handle"][data-state="drag"]')]
    .some(isOverlayShown)
}

/**
 * Place the native email on the part of its region in sight, and tell how much of the email is
 * scrolled out above it. Without a rectangle the iframe draws the email.
 */
function visiblePart(element: HTMLElement | undefined): { preview: PreviewRectangle | null, offset: number } {
  const bounds = element?.getBoundingClientRect()
  const preview = visibleBounds(element)
  return { preview, offset: bounds && preview ? Math.max(0, preview.y - bounds.y) : 0 }
}

/**
 * Return what the panel leaves in sight of the region, or null while nothing native may be drawn.
 */
function visibleBounds(element: HTMLElement | undefined): PreviewRectangle | null {
  if (!element || document.hidden || hasApplicationOverlay()) return null
  const bounds = element.getBoundingClientRect()
  if (!element.getClientRects().length) return null
  const clipping = [{ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }]
  for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor)
    if (style.visibility === 'hidden' || style.display === 'none') return null
    if (ancestor !== element && /(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
      const rectangle = ancestor.getBoundingClientRect()
      clipping.push({ x: rectangle.x + ancestor.clientLeft, y: rectangle.y + ancestor.clientTop, width: ancestor.clientWidth, height: ancestor.clientHeight })
    }
  }
  return visiblePreviewRectangle({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }, clipping)
}

/**
 * Return the room for an inspector docked in the app, or null without one.
 */
function dockBounds(): PreviewRectangle | null {
  return inspectorOpen.value && props.docked ? visibleBounds(props.dock ?? undefined) : null
}

/**
 * Follow geometry and the resolved app theme, sending IPC only when either changes.
 */
function synchronizeLayout(): void {
  if (stopped) return
  if (bridge && !nativeFailed.value && previewIdentifier) {
    /*
     * Only the inspector needs the native email, which is drawn above the page.
     */
    const part = visiblePart(inspectorOpen.value ? previewRegion.value : undefined)
    nativeVisible.value = Boolean(part.preview && nativeReady.value)
    const layout = { id: previewIdentifier, ...part, devtools: dockBounds(), theme: inspectorTheme.value }
    const serialized = JSON.stringify(layout)
    if (serialized !== lastLayout) {
      lastLayout = serialized
      const identifier = previewIdentifier
      void bridge.layout(layout).catch((error: unknown) => {
        if (!stopped && previewIdentifier === identifier) failPreview(error)
      })
    }
  }
  animationFrame = requestAnimationFrame(synchronizeLayout)
}

/**
 * Scroll the panel around the email when the user scrolls inside its native view.
 */
function scrollPanel(event: { id: string, distance: number }): void {
  if (event.id !== previewIdentifier || stopped || !inspectorOpen.value) return
  let panel = previewRegion.value?.parentElement
  while (panel && !/(auto|scroll)/.test(getComputedStyle(panel).overflowY)) panel = panel.parentElement
  panel?.scrollBy({ top: event.distance, behavior: 'instant' })
  // The email moved by itself: place it again even where the panel could not follow.
  lastLayout = ''
}

/**
 * Open, move or close the inspector, placing the native email it inspects first.
 */
async function applyInspector(): Promise<void> {
  if (!bridge || !nativeReady.value) return
  const operation = ++inspectorOperation
  const identifier = previewIdentifier
  const open = inspectorOpen.value
  await nextTick()
  if (stopped || operation !== inspectorOperation || identifier !== previewIdentifier) return
  lastLayout = ''
  try {
    await bridge.layout({ id: identifier, ...visiblePart(open ? previewRegion.value : undefined), devtools: dockBounds(), theme: inspectorTheme.value })
    if (stopped || operation !== inspectorOperation || identifier !== previewIdentifier) return
    await bridge.inspect({ id: identifier, open, placement: props.docked ? 'docked' : 'window' })
  }
  catch (error) {
    if (!stopped && operation === inspectorOperation && identifier === previewIdentifier) failPreview(error)
  }
}

watch(inspectorOpen, () => {
  inspectorConfirmed = false
  emit('inspector-ready', false)
  void applyInspector()
})

watch(() => props.docked, () => { if (inspectorOpen.value) void applyInspector() })

/**
 * Bring the inspector's own window to the front.
 */
function revealInspector(): void {
  if (inspectorOpen.value && !props.docked) void bridge?.reveal(previewIdentifier).catch(() => { })
}

defineExpose({ revealInspector })

/**
 * A view that was still loading when the inspector was asked for opens it as soon as it is ready.
 */
watch(nativeReady, (ready) => { if (ready && inspectorOpen.value) void applyInspector() })

onMounted(() => {
  if (!bridge) return
  emit('inspectable', true)
  stopLinkSubscription = bridge.subscribeLinks?.(describeNativeLink)
  stopScrollSubscription = bridge.subscribeScroll?.(scrollPanel)
  stopSubscription = bridge.subscribe((state) => {
    if (state.id !== previewIdentifier || stopped) return
    if (state.error) { failPreview(state.error); return }
    lastLayout = ''
    const closed = inspectorConfirmed && !state.open
    inspectorConfirmed = state.open
    emit('inspector-ready', state.open && state.ready === true)
    if (closed && props.inspecting) emit('update:inspecting', false)
  })
  animationFrame = requestAnimationFrame(synchronizeLayout)
  window.addEventListener('resize', invalidateLayout)
  document.addEventListener('visibilitychange', invalidateLayout)
})

/**
 * Force bounds delivery after a host window state change, even if its dimensions match.
 */
function invalidateLayout(): void {
  lastLayout = ''
}

onBeforeUnmount(() => {
  stopped = true
  cancelAnimationFrame(animationFrame)
  if (linkTimer !== undefined) clearInterval(linkTimer)
  emailObserver?.disconnect()
  stopSubscription?.()
  stopLinkSubscription?.()
  stopScrollSubscription?.()
  window.removeEventListener('resize', invalidateLayout)
  document.removeEventListener('visibilitychange', invalidateLayout)
  if (bridge && previewIdentifier) void bridge.release(previewIdentifier).catch(() => { })
})
</script>

<template>
  <div class="flex grow shrink-0 flex-col">
    <div
      class="relative min-h-60 grow"
      :style="{ minHeight: emailHeight ? `max(15rem, ${emailHeight}px)` : undefined }"
    >
      <!--
        Out of the flow, so its container alone decides the height: the whole email, also while its
        inspector is open.
      -->
      <div
        ref="previewRegion"
        class="absolute inset-0 bg-white [color-scheme:light]"
      >
        <!--
          Same-origin without allow-scripts: the email still runs no script, while the application
          can read hover and focus state from outside to describe checked links.
        -->
        <iframe
          ref="frame"
          class="block size-full border-0 bg-white [color-scheme:light]"
          :style="{ visibility: nativeVisible ? 'hidden' : 'visible' }"
          :srcdoc="props.document"
          sandbox="allow-same-origin"
          :title="t('mail.preview.title')"
          referrerpolicy="no-referrer"
          @load="followEmail"
        />
        <LinkCheckHoverCard
          :description="hoveredDescription"
          :anchor="hoveredLink?.anchor ?? null"
        />
      </div>
    </div>
    <p
      v-if="previewError"
      role="status"
      class="px-3 py-2 text-micro text-muted-foreground"
    >
      {{ t('mail.preview.unavailable', { error: previewError }) }}
    </p>
  </div>
</template>
