<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { DownloadIcon, FileTextIcon, MoonIcon, PaperclipIcon, Rows3Icon, ShieldCheckIcon, SunIcon } from '@lucide/vue'
import type { MessageDetail } from '@/api/contracts'
import mark from '@/assets/sandpost-mark.svg'
import BrandMark from '@/components/BrandMark.vue'
import { useTheme } from '@/composables/useTheme'
import HtmlMessagePreview from '@/features/mail/HtmlMessagePreview.vue'
import { useEmailPreviewDocument } from '@/features/mail/useEmailPreviewDocument'
import { useSandpostClient } from '@/runtime/client'
import { saveDownload } from '@/utils/download'
import { describeError } from '@/utils/errors'
import { formatBytes, formatFullDate, mailboxName, senderInitial } from '@/utils/format'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'

/**
 * The public page of a link: one message, for anyone, without an account or the rest of the app.
 */
const client = useSandpostClient()
const route = useRoute()
const { t } = useI18n()
const { darkMode, theme, toggleMode } = useTheme()
const token = String(route.params.token)
const message = shallowRef<MessageDetail | null>(null)
const status = ref<'loading' | 'ready' | 'unavailable' | 'failed'>('loading')
const activeTab = ref<'html' | 'text' | 'headers' | 'attachments'>('html')
const downloading = ref<'raw' | number | null>(null)
const downloadError = ref('')

const hasHtml = computed(() => Boolean(message.value?.html.trim()))
const htmlDocument = useEmailPreviewDocument(message, async (_, index) => {
  if (!client.shares) throw new Error('Sharing is unavailable')
  return client.shares.openAttachment(token, index)
})
const headerEntries = computed(() => Object.entries(message.value?.headers ?? {}))
const senderAddress = computed(() => message.value?.from[0] ?? '')
const senderName = computed(() => senderAddress.value ? mailboxName(senderAddress.value) : '—')

/**
 * Report whether the server answered that this link does not, or no longer, exist.
 */
function isMissing(failure: unknown): boolean {
  return Boolean(failure && typeof failure === 'object' && 'status' in failure && failure.status === 404)
}

/**
 * Load the message behind the link. Every link that does not work looks the same.
 */
async function load(): Promise<void> {
  status.value = 'loading'
  if (!client.shares) { status.value = 'unavailable'; return }
  try {
    message.value = await client.shares.open(token)
    activeTab.value = hasHtml.value ? 'html' : 'text'
    status.value = 'ready'
  }
  catch (failure) {
    status.value = isMissing(failure) ? 'unavailable' : 'failed'
  }
}

/**
 * Download the original message or one attachment; a link revoked meanwhile closes the page.
 */
async function download(target: 'raw' | number): Promise<void> {
  if (!client.shares || !message.value || downloading.value !== null) return
  downloading.value = target
  downloadError.value = ''
  try {
    if (target === 'raw') saveDownload(await client.shares.openRaw(token), 'sandpost.eml', 'message/rfc822')
    else {
      const attachment = message.value.attachments[target]
      saveDownload(await client.shares.openAttachment(token, target), attachment.filename || `attachment-${target + 1}`, attachment.contentType)
    }
  }
  catch (failure) {
    if (isMissing(failure)) status.value = 'unavailable'
    else downloadError.value = describeError(failure, t('shares.public.downloadError'))
  }
  finally {
    downloading.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-background text-foreground">
    <div
      class="h-1.5 shrink-0 bg-[repeating-linear-gradient(115deg,var(--stripe-blue,var(--primary))_0_16px,transparent_16px_24px,var(--nf-sandpost-gold-400,var(--primary))_24px_40px,transparent_40px_48px)]"
      aria-hidden="true"
    />
    <main
      v-if="status === 'unavailable'"
      class="flex flex-1 items-center justify-center p-6"
    >
      <Empty>
        <EmptyHeader>
          <img
            :src="mark"
            class="mb-4 h-[132px] w-[156px]"
            alt=""
            draggable="false"
          >
          <EmptyTitle
            as="h1"
            class="font-redaction text-xl"
          >
            {{ t('shares.public.unavailableTitle') }}
          </EmptyTitle>
          <EmptyDescription>{{ t('shares.public.unavailableDescription') }}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </main>
    <template v-else>
      <header class="border-b">
        <div class="mx-auto flex w-full max-w-5xl items-center gap-2 px-4 py-2 sm:px-6">
          <BrandMark compact />
          <div class="ml-auto flex items-center gap-1">
            <Button
              v-if="status === 'ready'"
              variant="outline"
              size="sm"
              :disabled="downloading !== null"
              :aria-label="t('mail.detail.downloadOriginal')"
              :title="t('mail.common.downloadEml')"
              @click="download('raw')"
            >
              <DownloadIcon />.eml
            </Button>
            <Button
              v-if="theme.schemes !== false"
              variant="ghost"
              size="icon-sm"
              :aria-label="darkMode ? t('auth.theme.light') : t('auth.theme.dark')"
              @click="toggleMode()"
            >
              <SunIcon v-if="darkMode" />
              <MoonIcon v-else />
            </Button>
          </div>
        </div>
      </header>
      <main class="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        <Empty
          v-if="status === 'loading'"
          role="status"
        >
          <EmptyHeader>
            <Spinner aria-hidden="true" />
            <EmptyTitle>{{ t('mail.detail.opening') }}</EmptyTitle>
          </EmptyHeader>
        </Empty>
        <Empty
          v-else-if="status === 'failed'"
          role="alert"
        >
          <EmptyHeader>
            <EmptyTitle>{{ t('mail.detail.openFailed') }}</EmptyTitle>
            <EmptyDescription>{{ t('shares.public.failedDescription') }}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              size="sm"
              @click="load"
            >
              {{ t('shares.retry') }}
            </Button>
          </EmptyContent>
        </Empty>
        <template v-else-if="message">
          <h1 class="font-redaction text-xl/snug font-semibold tracking-tight break-words">{{ message.subject || t('mail.detail.noSubject') }}</h1>
          <div class="flex items-start gap-3">
            <span
              class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground"
              aria-hidden="true"
            >{{ senderInitial(message.from) }}</span>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span class="font-medium break-all">{{ senderName }}</span>
                <span
                  v-if="senderAddress !== senderName"
                  class="text-xs text-muted-foreground break-all"
                >{{ senderAddress }}</span>
              </div>
              <p class="text-xs text-muted-foreground break-all">{{ t('mail.detail.to') }} {{ message.to.join(', ') || '—' }}<template v-if="message.cc.length"> · {{ t('mail.detail.cc') }} {{ message.cc.join(', ') }}</template></p>
              <time
                class="text-xs text-muted-foreground"
                :datetime="new Date(message.receivedAt).toISOString()"
              >{{ formatFullDate(message.receivedAt) }}</time>
            </div>
          </div>
          <Alert
            v-if="downloadError"
            variant="destructive"
            role="alert"
          >
            <AlertDescription>{{ downloadError }}</AlertDescription>
          </Alert>
          <Tabs
            v-model="activeTab"
            variant="border"
          >
            <TabsList
              class="max-w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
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
                v-if="message.attachments.length"
                value="attachments"
              >
                <PaperclipIcon aria-hidden="true" />{{ t('mail.detail.attachments') }}
                <Badge
                  variant="secondary"
                  class="tabular-nums"
                >
                  {{ message.attachments.length }}
                </Badge>
              </TabsTrigger>
            </TabsList>
            <TabsContent
              v-if="hasHtml"
              value="html"
            >
              <div class="overflow-hidden rounded border">
                <HtmlMessagePreview
                  :document="htmlDocument"
                  :message-identifier="message.id"
                />
              </div>
            </TabsContent>
            <TabsContent value="text">
              <pre class="min-h-90 rounded border bg-muted/30 p-4 font-mono text-[0.8125rem]/relaxed whitespace-pre-wrap break-words">{{ message.text || t('mail.detail.noBody') }}</pre>
            </TabsContent>
            <TabsContent value="headers">
              <dl
                v-if="headerEntries.length"
                class="divide-y overflow-hidden rounded border"
              >
                <div
                  v-for="[name, values] in headerEntries"
                  :key="name"
                  class="grid gap-1 px-3 py-2 sm:grid-cols-[minmax(8rem,25%)_minmax(0,1fr)] sm:gap-4"
                >
                  <dt class="text-xs font-medium text-muted-foreground break-all">{{ name }}</dt>
                  <dd class="font-mono text-xs/relaxed whitespace-pre-wrap break-all">{{ values.join(', ') }}</dd>
                </div>
              </dl>
              <p
                v-else
                class="py-6 text-center text-muted-foreground"
              >
                {{ t('mail.detail.noHeaders') }}
              </p>
            </TabsContent>
            <TabsContent
              v-if="message.attachments.length"
              value="attachments"
            >
              <ItemGroup>
                <Item
                  v-for="(attachment, index) in message.attachments"
                  :key="`${attachment.filename}-${index}`"
                  variant="outline"
                  size="sm"
                >
                  <ItemMedia variant="icon"><FileTextIcon /></ItemMedia>
                  <ItemContent>
                    <ItemTitle class="break-all">{{ attachment.filename || t('mail.detail.unnamedAttachment') }}</ItemTitle>
                    <ItemDescription class="break-all">{{ attachment.contentType }} · {{ formatBytes(attachment.size) }}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="downloading !== null"
                      @click="download(index)"
                    >
                      <Spinner
                        v-if="downloading === index"
                        aria-hidden="true"
                      />
                      <DownloadIcon v-else />{{ t('mail.common.download') }}
                    </Button>
                  </ItemActions>
                </Item>
              </ItemGroup>
            </TabsContent>
          </Tabs>
        </template>
      </main>
      <footer class="border-t">
        <p class="mx-auto flex w-full max-w-5xl items-start gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6">
          <ShieldCheckIcon
            class="size-3.5 shrink-0 translate-y-px text-success"
            aria-hidden="true"
          />{{ t('shares.public.footer') }}
        </p>
      </footer>
    </template>
  </div>
</template>
