<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { AppWindowIcon, ArrowLeftIcon, CheckIcon, ChevronDownIcon, CodeXmlIcon, CopyIcon, DownloadIcon, FileTextIcon, LinkIcon, MailIcon, MailOpenIcon, MonitorSmartphoneIcon, PanelBottomIcon, PaperclipIcon, RotateCwIcon, Rows3Icon, SendIcon, ShieldIcon, Share2Icon, ShieldCheckIcon, Trash2Icon } from '@lucide/vue'
import type { MessageDetail, MessageFlags, MessageFlagOperation } from '@/api/contracts'
import { formatBytes, formatFullDate, mailboxName, senderInitial } from '@/utils/format'
import { cn } from '@/lib/utils'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@north-foundry/web-ui/resizable'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import type { MailFolder } from '@/features/shell/workspace'
import MoveToMenu from './MoveToMenu.vue'
import MessageFlagsMenu from './MessageFlagsMenu.vue'
import HtmlMessagePreview from './HtmlMessagePreview.vue'
import HtmlCompatibility from './HtmlCompatibility.vue'
import LinkCheckStatus from './LinkCheckStatus.vue'
import LinkCheckTab from './LinkCheckTab.vue'
import SpamCheckTab from './SpamCheckTab.vue'
import { MINIMUM_INSPECTOR_HEIGHT, MINIMUM_MESSAGE_HEIGHT, useInspectorPlacement } from './useInspectorPlacement'
import { useEmailPreviewDocument } from './useEmailPreviewDocument'
import { useLinkCheck } from './useLinkCheck'
import { useMessageDeliveries } from './useMessageDeliveries'
import MessageDeliveries from './MessageDeliveries.vue'
import { overallDeliveryStatus, deliveryTone } from '@/features/outbound/delivery'
import { TONE_DOT } from '@/features/personas/format'
import { useCopy } from '@/composables/useCopy'
import { useSandpostClient } from '@/runtime/client'
import { useMenuCommands } from '@/runtime/menuCommands'

const props = withDefaults(defineProps<{
  message: MessageDetail | null,
  loading: boolean,
  error: string | null,
  mobile: boolean,
  downloadingAttachment?: number | null,
  deleting?: boolean,
  seen?: boolean,
  seenBusy?: boolean,
  canMutate?: boolean,

  /**
   * Offer a public link to the message.
   */
  canShare?: boolean,
  flags?: MessageFlags,
  folders?: MailFolder[],

  /**
   * The copy destination that already holds the message, null for Inbox; undefined when unknown.
   */
  copySource?: string | null,

  /**
   * The message is in Trash, so Delete removes it permanently instead of moving it to Trash.
   */
  trash?: boolean,

  /**
   * Show outbound delivery status; only Owners may read it, so nothing is requested otherwise.
   */
  showDeliveries?: boolean
}>(), {
  downloadingAttachment: null, deleting: false,

  /**
   * Give each message detail instance its own empty destination list by default.
   */
  folders: () => [], trash: false, seen: false, showDeliveries: false
})
const { t } = useI18n()
const emit = defineEmits<{
  /**
   * Requests navigation back to the message list.
   */
  (event: 'back'): void,

  /**
   * Requests another attempt to load the message.
   */
  (event: 'retry'): void,

  /**
   * Requests downloading the original message.
   */
  (event: 'download'): void,

  /**
   * Requests a public link to the message.
   */
  (event: 'share'): void,

  /**
   * Requests downloading the attachment at this index.
   */
  (event: 'attachment', index: number): void,

  /**
   * Requests deleting the applicable message or messages.
   */
  (event: 'delete'): void,

  /**
   * Requests moving the applicable messages to the destination.
   */
  (event: 'move', folderIdentifier: string | null): void,

  /**
   * Requests copying the applicable messages to the destination.
   */
  (event: 'copy', folderIdentifier: string | null): void,

  /**
   * Requests changing the messages’ seen state.
   */
  (event: 'set-seen', seen: boolean): void,

  /**
   * Requests applying the specified flag operation.
   */
  (event: 'set-flags', operation: MessageFlagOperation, flags: MessageFlags): void
}>()

/*
 * Keep the desktop target mounted but hidden while the next message is being fetched.
 * Browser previews retain their existing unmount-on-loading behavior.
 */
const nativePreviewAvailable = typeof window !== 'undefined' && window.sandpost?.runtime === 'electron' && Boolean(window.sandpost.preview)
const retainedMessage = shallowRef(props.message)
const renderedMessage = computed(() => props.message ?? (nativePreviewAvailable && props.loading ? retainedMessage.value : null))
watch(() => [props.message, props.loading], () => {
  if (props.message) retainedMessage.value = props.message
  else if (!props.loading) retainedMessage.value = null
})

/**
 * Stored link results of the shown message; they load on open, but a check only runs on request.
 */
const linkCheck = useLinkCheck(useSandpostClient(), computed(() => props.message?.id ?? null))

useMenuCommands(() => ({
  'message-check-links': Boolean(linkCheck.report.value?.urls.length) && !linkCheck.running.value && (() => { void linkCheck.start() })
}))

/**
 * Outbound deliveries of the shown message, requested only for Owners; the tab appears only when there is one.
 */
const messageDeliveries = useMessageDeliveries(useSandpostClient(), computed(() => props.message?.id ?? null), computed(() => props.showDeliveries))
const deliveryStatus = computed(() => overallDeliveryStatus(messageDeliveries.deliveries.value))

const activeTab = ref<'html' | 'text' | 'headers' | 'links' | 'attachments' | 'compatibility' | 'spam' | 'deliveries'>('html')
const inspectable = ref(nativePreviewAvailable)

/**
 * The inspector is a tool of the HTML view, below the message or in its own window: opening it shows
 * that view, and leaving the view closes it.
 */
const inspecting = ref(false)
watch(activeTab, (tab) => { if (tab !== 'html') inspecting.value = false })

const { docked: inspectorDocked, height: inspectorHeight } = useInspectorPlacement()
const showsDock = computed(() => inspecting.value && inspectorDocked.value)
const inspectorReady = ref(false)
const inspectorDock = ref<HTMLElement>()
const preview = ref<InstanceType<typeof HtmlMessagePreview>>()
const inspectorPanel = ref<InstanceType<typeof ResizablePanel> & {
  /**
   * Read the panel's current height in percent.
   */
  getSize: () => number,

  /**
   * Give the panel a height in percent, within its limits.
   */
  resize: (size: number) => void,

  /**
   * Close the panel.
   */
  collapse: () => void
}>()

/**
 * How long the room for the docked inspector takes to open or close, in milliseconds; as long as the
 * transition in the template.
 */
const DOCK_ANIMATION_DURATION = 200
const dockAnimating = ref(false)
let dockAnimation: ReturnType<typeof setTimeout> | undefined

/**
 * Slide the room for the docked inspector open or closed. The native inspector appears in it only
 * once it stands still.
 */
watch(showsDock, async (open) => {
  clearTimeout(dockAnimation)
  dockAnimating.value = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  await nextTick()
  if (open) inspectorPanel.value?.resize(inspectorHeight.value)
  else inspectorPanel.value?.collapse()
  dockAnimation = setTimeout(() => { dockAnimating.value = false }, DOCK_ANIMATION_DURATION)
})
onBeforeUnmount(() => clearTimeout(dockAnimation))

/**
 * Open the inspector. Pressed again, close a docked one, and bring one in its own window, which may
 * be lost behind others, to the front.
 */
function pressInspect(): void {
  if (!inspecting.value) {
    activeTab.value = 'html'
    inspecting.value = true
  }
  else if (inspectorDocked.value) inspecting.value = false
  else preview.value?.revealInspector()
}

/**
 * Keep the height reached by dragging the line or with the keyboard; a line dragged to the bottom
 * closes the inspector instead.
 */
function rememberInspectorHeight(): void {
  const size = inspectorPanel.value?.getSize() ?? 0
  if (size >= MINIMUM_INSPECTOR_HEIGHT) inspectorHeight.value = size
  else inspecting.value = false
}

/**
 * A short email fills the height that is left, and a long one scrolls with the panel.
 */
const fillsPanel = computed(() => activeTab.value === 'html')
const panel = ref<HTMLElement>()
const metadataExpanded = ref(false)
const { copied, error: copyError, copy, reset: resetCopy } = useCopy<'headers'>(t('mail.error.copyHeaders'))
const hasHtml = computed(() => Boolean(renderedMessage.value?.html.trim()))

/**
 * Only an HTML part written by the sender can be checked; markup generated from plain text cannot.
 */
const hasOriginalHtml = computed(() => hasHtml.value && !renderedMessage.value?.htmlGenerated)
const formattedDate = computed(() => renderedMessage.value ? formatFullDate(renderedMessage.value.receivedAt) : '')

/**
 * Header lookups are case-insensitive, so the map is keyed by lowercase field name.
 */
const headers = computed(() => {
  const byName = new Map<string, string[]>()
  for (const [name, values] of Object.entries(renderedMessage.value?.headers ?? {})) byName.set(name.toLowerCase(), values)
  return byName
})
const sender = computed(() => header('from') || renderedMessage.value?.from.join(', ') || '—')
const recipient = computed(() => header('to') || renderedMessage.value?.to.join(', ') || '—')
const carbonCopy = computed(() => header('cc') || renderedMessage.value?.cc.join(', ') || '')
const metadata = computed(() => [
  [t('mail.detail.from'), sender.value],
  [t('mail.detail.to'), recipient.value],
  [t('mail.detail.cc'), carbonCopy.value],
  [t('mail.detail.bcc'), header('bcc')],
  [t('mail.detail.replyTo'), header('reply-to')],
  [t('mail.detail.date'), header('date') || formattedDate.value]
].filter(([, value]) => value))

/**
 * Display name and address of the first sender, for the header's primary line.
 */
const senderName = computed(() => mailboxName(renderedMessage.value?.from[0] ?? sender.value))
const senderAddress = computed(() => renderedMessage.value?.from[0] ?? '')
const headerEntries = computed(() => Object.entries(renderedMessage.value?.headers ?? {}))
const copiedHeaders = computed(() => headerEntries.value.flatMap(([name, values]) => values.map((value) => `${name}: ${value}`)).join('\n'))

/**
 * Captured HTML is wrapped once per message in a document with a restrictive policy, together with
 * the attached images it shows.
 */
const client = useSandpostClient()
const htmlDocument = useEmailPreviewDocument(renderedMessage, (id, index) => client.messages.getAttachment(id, index))

watch(() => props.message?.id, () => {
  activeTab.value = hasHtml.value ? 'html' : 'text'
  metadataExpanded.value = false
  if (panel.value) panel.value.scrollTop = 0
  resetCopy()
}, { immediate: true })

/**
 * Returns the joined values of a header field, matched without regard to case.
 */
function header(name: string): string {
  return headers.value.get(name)?.join(', ') ?? ''
}

/**
 * Copies all captured headers, briefly confirming success or exposing clipboard failures.
 */
async function copyAllHeaders(): Promise<void> {
  await copy(copiedHeaders.value, 'headers')
}
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-col bg-background"
    :aria-label="t('mail.detail.label')"
  >
    <template v-if="renderedMessage">
      <Empty
        v-if="!props.message && props.loading"
        role="status"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon"><Spinner aria-hidden="true" /></EmptyMedia>
          <EmptyTitle>{{ t('mail.detail.opening') }}</EmptyTitle>
        </EmptyHeader>
      </Empty>
      <header
        v-show="props.message"
        class="flex h-11 shrink-0 items-center gap-1 border-b px-2 sm:px-3"
      >
        <Button
          v-if="props.mobile"
          class="lg:hidden"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('mail.detail.back')"
          @click="emit('back')"
        >
          <ArrowLeftIcon />
        </Button>
        <span class="min-w-0 flex-1 truncate px-1 text-micro text-muted-foreground select-text">{{ formattedDate }}</span>
        <Button
          v-if="props.canMutate"
          variant="ghost"
          size="icon-sm"
          :disabled="props.seenBusy"
          :aria-label="props.seen ? t('mail.detail.markUnread') : t('mail.detail.markRead')"
          :title="props.seen ? t('mail.detail.markUnread') : t('mail.detail.markRead')"
          @click="emit('set-seen', !props.seen)"
        >
          <MailOpenIcon v-if="props.seen" /><MailIcon v-else />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="text-muted-foreground"
          :aria-label="t('mail.detail.downloadOriginal')"
          :title="t('mail.common.downloadEml')"
          @click="emit('download')"
        >
          <DownloadIcon /><span class="max-sm:sr-only">.eml</span>
        </Button>
        <Button
          v-if="props.canShare"
          variant="ghost"
          size="icon-sm"
          class="text-muted-foreground"
          :aria-label="t('shares.dialogTitle')"
          :title="t('shares.dialogTitle')"
          @click="emit('share')"
        >
          <Share2Icon />
        </Button>
        <MessageFlagsMenu
          v-if="props.canMutate && props.flags"
          collapse-label
          :flags="[props.flags]"
          :disabled="props.deleting"
          @change="(operation, flags) => emit('set-flags', operation, flags)"
        />
        <MoveToMenu
          v-if="props.canMutate && renderedMessage"
          collapse-label
          :folders="props.folders"
          :disabled="props.deleting"
          :trash="!props.trash"
          @move="emit('move', $event)"
          @trash="emit('delete')"
        />
        <MoveToMenu
          v-if="props.canMutate && renderedMessage"
          collapse-label
          :folders="props.folders"
          :disabled="props.deleting"
          copy
          :copy-source="props.copySource"
          @copy="emit('copy', $event)"
        />
        <Button
          v-if="props.canMutate"
          variant="ghost"
          size="icon-sm"
          class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          :aria-label="props.trash ? t('mail.detail.deleteEmail') : t('mail.detail.trashEmail')"
          :title="props.trash ? t('mail.list.deletePermanently') : t('mail.list.moveToTrash')"
          :disabled="props.deleting"
          @click="emit('delete')"
        >
          <Spinner
            v-if="props.deleting"
            aria-hidden="true"
          />
          <Trash2Icon v-else />
        </Button>
      </header>

      <Alert
        v-if="props.error"
        variant="destructive"
        class="mx-4 mt-3 w-auto"
        role="alert"
      >
        <AlertDescription>{{ props.error }}</AlertDescription>
        <AlertAction>
          <Button
            variant="outline"
            size="xs"
            @click="emit('retry')"
          >
            <RotateCwIcon />{{ t('mail.detail.retry') }}
          </Button>
        </AlertAction>
      </Alert>

      <ResizablePanelGroup
        v-show="props.message"
        class="min-h-0 flex-1"
        direction="vertical"
      >
        <ResizablePanel
          id="message-content"
          :order="1"
          :min-size="MINIMUM_MESSAGE_HEIGHT"
          :class="dockAnimating && 'transition-[flex-grow] duration-200 ease-out'"
        >
          <article
            ref="panel"
            class="h-full overflow-y-auto"
          >
            <div class="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-6">
              <div class="flex flex-col gap-4">
                <h2 :class="cn('text-heading/snug font-semibold tracking-tight break-words', renderedMessage.subject && 'select-text')">{{ renderedMessage.subject || t('mail.detail.noSubject') }}</h2>

                <div class="flex items-start gap-3">
                  <span
                    class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-control font-medium text-muted-foreground"
                    aria-hidden="true"
                  >{{ senderInitial(renderedMessage.from) }}</span>
                  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                      <span class="truncate font-medium select-text">{{ senderName }}</span>
                      <span
                        v-if="senderAddress && senderAddress !== senderName"
                        class="truncate text-micro text-muted-foreground select-text"
                      >{{ senderAddress }}</span>
                    </div>
                    <div class="flex min-w-0 items-start gap-1 text-micro text-muted-foreground">
                      <span class="min-w-0 break-all"><span class="text-muted-foreground/70">{{ t('mail.detail.to') }}</span> <span class="select-text">{{ recipient }}</span><template v-if="carbonCopy"> · <span class="text-muted-foreground/70">{{ t('mail.detail.cc') }}</span> <span class="select-text">{{ carbonCopy }}</span></template></span>
                      <button
                        class="flex shrink-0 items-center gap-0.5 rounded-sm px-1 text-micro text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                        type="button"
                        :aria-expanded="metadataExpanded"
                        aria-controls="message-metadata"
                        @click="metadataExpanded = !metadataExpanded"
                      >
                        {{ t('mail.detail.details') }}<ChevronDownIcon
                          :class="cn('size-3.5 transition-transform', metadataExpanded && 'rotate-180')"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                    <dl
                      v-if="metadataExpanded"
                      id="message-metadata"
                      class="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 rounded border bg-muted/30 px-3 py-2 text-micro"
                    >
                      <template
                        v-for="[label, value] in metadata"
                        :key="label"
                      >
                        <dt class="text-muted-foreground">{{ label }}</dt>
                        <dd class="break-all select-text">{{ value }}</dd>
                      </template>
                    </dl>
                  </div>
                </div>
              </div>

              <Tabs
                v-model="activeTab"
                variant="border"
                :class="fillsPanel && 'grow shrink-0'"
              >
                <div class="flex items-center gap-1">
                  <TabsList
                    class="min-w-0 flex-1"
                    overflow="scroll"
                    :aria-label="t('mail.detail.inspection')"
                  >
                    <TabsTrigger
                      v-if="hasHtml"
                      value="html"
                    >
                      HTML
                    </TabsTrigger>
                    <TabsTrigger value="text">{{ t('mail.detail.plainText') }}</TabsTrigger>
                    <TabsTrigger value="headers"><Rows3Icon aria-hidden="true" />{{ t('mail.detail.headers') }}</TabsTrigger>
                    <TabsTrigger
                      v-if="linkCheck.report.value?.urls.length"
                      value="links"
                    >
                      <LinkIcon aria-hidden="true" />{{ t('mail.links.tab') }}
                      <Badge
                        variant="secondary"
                        class="tabular-nums"
                      >
                        {{ linkCheck.report.value.urls.length }}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger
                      v-if="renderedMessage.attachments.length"
                      value="attachments"
                    >
                      <PaperclipIcon aria-hidden="true" />{{ t('mail.detail.attachments') }}
                      <Badge
                        variant="secondary"
                        class="tabular-nums"
                      >
                        {{ renderedMessage.attachments.length }}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger
                      v-if="hasOriginalHtml"
                      value="compatibility"
                    >
                      <MonitorSmartphoneIcon aria-hidden="true" />{{ t('mail.compatibility.tab') }}
                    </TabsTrigger>
                    <TabsTrigger value="spam"><ShieldIcon aria-hidden="true" />{{ t('mail.spam.tab') }}</TabsTrigger>
                    <TabsTrigger
                      v-if="deliveryStatus"
                      value="deliveries"
                    >
                      <SendIcon aria-hidden="true" />{{ t('outbound.message.tab') }}
                      <span
                        :class="cn('size-1.5 rounded-full', TONE_DOT[deliveryTone(deliveryStatus)])"
                        :title="t(`outbound.status.${deliveryStatus}`)"
                        aria-hidden="true"
                      />
                    </TabsTrigger>
                  </TabsList>
                  <template v-if="hasHtml && nativePreviewAvailable">
                    <!-- Always here, or opening the inspector would move the tabs. -->
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      class="shrink-0 text-muted-foreground"
                      :disabled="!inspecting"
                      :aria-label="inspectorDocked ? t('mail.preview.undockInspector') : t('mail.preview.dockInspector')"
                      :title="inspectorDocked ? t('mail.preview.undockInspector') : t('mail.preview.dockInspector')"
                      @click="inspectorDocked = !inspectorDocked"
                    >
                      <AppWindowIcon v-if="inspectorDocked" /><PanelBottomIcon v-else />
                    </Button>
                    <Button
                      :variant="inspecting ? 'secondary' : 'ghost'"
                      size="sm"
                      class="shrink-0"
                      :disabled="!inspectable"
                      :aria-pressed="inspecting"
                      :aria-label="t('mail.preview.inspectEmail')"
                      @click="pressInspect"
                    >
                      <CodeXmlIcon />{{ t('mail.preview.inspect') }}
                    </Button>
                  </template>
                </div>

                <TabsContent
                  v-if="hasHtml"
                  value="html"
                  :class="fillsPanel && 'flex shrink-0 flex-col'"
                >
                  <div class="flex shrink-0 grow flex-col overflow-hidden rounded border">
                    <HtmlMessagePreview
                      ref="preview"
                      v-model:inspecting="inspecting"
                      :docked="inspectorDocked"
                      :dock="dockAnimating ? null : inspectorDock"
                      :document="htmlDocument"
                      :message-identifier="renderedMessage.id"
                      :link-results="linkCheck.results.value"
                      :now="linkCheck.now.value"
                      @inspectable="inspectable = $event"
                      @inspector-ready="inspectorReady = $event"
                    />
                    <div class="flex min-h-9 items-center gap-3 border-t bg-muted/40 px-3 py-1 text-micro text-muted-foreground">
                      <p class="flex min-w-0 flex-1 items-center gap-1.5">
                        <ShieldCheckIcon
                          class="size-3.5 shrink-0 text-success"
                          aria-hidden="true"
                        /><span
                          :class="cn('truncate', linkCheck.report.value?.checkedAt && 'max-sm:sr-only')"
                          :title="t('mail.detail.isolatedPreview')"
                        >{{ t('mail.detail.isolatedPreview') }}</span>
                      </p>
                      <LinkCheckStatus
                        class="max-w-[65%] max-sm:max-w-[calc(100%-1.75rem)]"
                        :report="linkCheck.report.value"
                        :running="linkCheck.running.value"
                        :error="linkCheck.error.value"
                        :now="linkCheck.now.value"
                        @check="linkCheck.start"
                        @details="activeTab = 'links'"
                      />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="text">
                  <pre :class="cn('min-h-90 rounded border bg-muted/30 p-4 font-mono text-caption/relaxed whitespace-pre-wrap break-words', renderedMessage.text && 'select-text')">{{ renderedMessage.text || t('mail.detail.noBody') }}</pre>
                </TabsContent>

                <TabsContent
                  value="headers"
                  class="flex flex-col gap-3"
                >
                  <div class="flex items-center justify-between gap-3">
                    <span class="text-micro text-muted-foreground">{{ t('mail.detail.headerCount', { count: headerEntries.length }) }}</span>
                    <div class="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        :disabled="!copiedHeaders"
                        @click="copyAllHeaders"
                      >
                        <CheckIcon
                          v-if="copied === 'headers'"
                          class="text-success"
                        /><CopyIcon v-else />{{ copied === 'headers' ? t('mail.common.copied') : t('mail.common.copyAll') }}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        @click="emit('download')"
                      >
                        <DownloadIcon />{{ t('mail.common.downloadEml') }}
                      </Button>
                    </div>
                  </div>
                  <Alert
                    v-if="copyError"
                    variant="destructive"
                    role="alert"
                  >
                    <AlertDescription>{{ copyError }}</AlertDescription>
                  </Alert>
                  <dl
                    v-if="headerEntries.length"
                    class="divide-y overflow-hidden rounded border"
                  >
                    <div
                      v-for="[name, values] in headerEntries"
                      :key="name"
                      class="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(8rem,25%)_minmax(0,1fr)] sm:gap-4"
                    >
                      <dt class="text-micro font-medium text-muted-foreground break-all">{{ name }}</dt>
                      <dd class="font-mono text-micro/relaxed whitespace-pre-wrap break-all select-text">{{ values.join(', ') }}</dd>
                    </div>
                  </dl>
                  <p
                    v-else
                    class="py-6 text-center text-muted-foreground"
                  >
                    {{ t('mail.detail.noHeaders') }}
                  </p>
                  <Item
                    variant="muted"
                    size="sm"
                  >
                    <ItemContent>
                      <ItemTitle>{{ t('mail.detail.originalSource') }}</ItemTitle>
                      <ItemDescription>{{ t('mail.detail.rawDescription') }}</ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Button
                        variant="outline"
                        size="sm"
                        @click="emit('download')"
                      >
                        <DownloadIcon />{{ t('mail.common.downloadEml') }}
                      </Button>
                    </ItemActions>
                  </Item>
                </TabsContent>

                <TabsContent
                  v-if="linkCheck.report.value?.urls.length"
                  value="links"
                >
                  <LinkCheckTab
                    :report="linkCheck.report.value"
                    :running="linkCheck.running.value"
                    :error="linkCheck.error.value"
                    :now="linkCheck.now.value"
                    @check="linkCheck.start"
                  />
                </TabsContent>

                <TabsContent
                  v-if="renderedMessage.attachments.length"
                  value="attachments"
                >
                  <ItemGroup>
                    <Item
                      v-for="(attachment, index) in renderedMessage.attachments"
                      :key="`${attachment.filename}-${index}`"
                      variant="outline"
                      size="sm"
                    >
                      <ItemMedia variant="icon"><FileTextIcon /></ItemMedia>
                      <ItemContent>
                        <ItemTitle class="truncate">{{ attachment.filename || t('mail.detail.unnamedAttachment') }}</ItemTitle>
                        <ItemDescription class="break-all">{{ attachment.contentType }} · {{ formatBytes(attachment.size) }}</ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Button
                          variant="outline"
                          size="sm"
                          :disabled="props.downloadingAttachment !== null"
                          @click="emit('attachment', index)"
                        >
                          <Spinner
                            v-if="props.downloadingAttachment === index"
                            aria-hidden="true"
                          />
                          <DownloadIcon v-else />
                          {{ props.downloadingAttachment === index ? t('mail.detail.downloading') : t('mail.common.download') }}
                        </Button>
                      </ItemActions>
                    </Item>
                  </ItemGroup>
                </TabsContent>

                <TabsContent
                  v-if="hasOriginalHtml"
                  value="compatibility"
                >
                  <HtmlCompatibility :message-id="renderedMessage.id" />
                </TabsContent>

                <TabsContent value="spam">
                  <SpamCheckTab :message-id="renderedMessage.id" />
                </TabsContent>

                <TabsContent
                  v-if="deliveryStatus"
                  value="deliveries"
                >
                  <MessageDeliveries
                    :deliveries="messageDeliveries.deliveries.value"
                    @changed="messageDeliveries.refresh"
                  />
                </TabsContent>
              </Tabs>
            </div>
          </article>
        </ResizablePanel>
        <template v-if="nativePreviewAvailable">
          <ResizableHandle
            :class="!showsDock && 'invisible'"
            :disabled="!showsDock"
            :aria-label="t('mail.preview.resizeInspector')"
            @dragging="!$event && rememberInspectorHeight()"
            @keyup="rememberInspectorHeight"
          />
          <ResizablePanel
            id="message-inspector"
            ref="inspectorPanel"
            :order="2"
            :default-size="0"
            :min-size="MINIMUM_INSPECTOR_HEIGHT"
            :class="dockAnimating && 'transition-[flex-grow] duration-200 ease-out'"
            collapsible
          >
            <!-- The native inspector is drawn above this room, once it has started. -->
            <div
              ref="inspectorDock"
              class="flex h-full items-center justify-center"
            >
              <span
                v-if="showsDock && !inspectorReady"
                role="status"
                class="flex items-center gap-2 text-micro text-muted-foreground"
              >
                <Spinner aria-hidden="true" />{{ t('mail.preview.openingInspector') }}
              </span>
            </div>
          </ResizablePanel>
        </template>
      </ResizablePanelGroup>
    </template>

    <Empty
      v-else-if="props.loading"
      role="status"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><Spinner aria-hidden="true" /></EmptyMedia>
        <EmptyTitle>{{ t('mail.detail.opening') }}</EmptyTitle>
      </EmptyHeader>
    </Empty>
    <Empty
      v-else-if="props.error"
      role="alert"
    >
      <EmptyHeader>
        <EmptyMedia variant="destructive"><RotateCwIcon /></EmptyMedia>
        <EmptyTitle>{{ t('mail.detail.openFailed') }}</EmptyTitle>
        <EmptyDescription>{{ props.error }}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          variant="outline"
          size="sm"
          @click="emit('retry')"
        >
          {{ t('mail.common.tryAgain') }}
        </Button>
      </EmptyContent>
    </Empty>
    <Empty v-else>
      <EmptyHeader>
        <EmptyMedia variant="icon"><MailOpenIcon /></EmptyMedia>
        <EmptyTitle>{{ t('mail.detail.noSelection') }}</EmptyTitle>
        <EmptyDescription>{{ t('mail.detail.chooseMessage') }}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  </section>
</template>
