<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DownloadIcon, ExternalLinkIcon } from '@lucide/vue'
import type { LogHour, LogReport } from '@/api/logs'
import BusyDialog from '@/components/BusyDialog.vue'
import SelectField from '@/components/SelectField.vue'
import { useSandpostClient } from '@/runtime/client'
import { saveDownload } from '@/utils/download'
import { describeError } from '@/utils/errors'
import { formatBytes } from '@/utils/format'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { issueAddress, problemIssue } from './issue'

const props = defineProps<{
  /**
   * The hour of the problem; the report also has the one before.
   */
  hour: LogHour | null
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
const client = useSandpostClient()

const report = ref<LogReport | null>(null)
const name = ref('')
const error = ref('')
const downloading = ref(false)
let request = 0

const options = computed(() => report.value?.files.map((file) => ({ value: file.name, label: `${file.name} · ${formatBytes(file.bytes)}` })) ?? [])
const file = computed(() => report.value?.files.find((candidate) => candidate.name === name.value))
const issue = computed(() => report.value ? problemIssue(report.value) : null)

/**
 * Read what the report would contain, each time the dialog opens.
 */
async function load(): Promise<void> {
  const current = ++request
  report.value = null
  error.value = ''
  if (!props.hour) return
  try {
    const loaded = await client.admin.logs.report(props.hour)
    if (current !== request) return
    report.value = loaded
    name.value = loaded.files[0]?.name ?? ''
  }
  catch (failure) {
    if (current === request) error.value = describeError(failure, t('logs.report.loadError'))
  }
}

/**
 * Save the archive on this computer; nothing is sent.
 */
async function download(): Promise<void> {
  if (!props.hour) return
  downloading.value = true
  error.value = ''
  try {
    saveDownload(await client.admin.logs.reportArchive(props.hour), 'sandpost-report.zip', 'application/zip')
  }
  catch (failure) {
    error.value = describeError(failure, t('logs.report.downloadError'))
  }
  finally {
    downloading.value = false
  }
}

/**
 * Open the issue in the system's browser from the desktop app, whose window opens no other page.
 */
async function openIssue(): Promise<void> {
  if (!issue.value) return
  try { await client.admin.logs.openIssue?.(issue.value) }
  catch (failure) { error.value = describeError(failure, t('logs.report.issueError')) }
}

watch(open, (opened) => { if (opened) void load() }, { immediate: true })
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="t('logs.report.title')"
    :description="t('logs.report.description')"
    :busy="downloading"
  >
    <DialogBody class="flex flex-col gap-3">
      <Alert
        v-if="error"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>
      <Skeleton
        v-if="!report && !error"
        class="h-64 w-full"
      />
      <template v-if="report && file">
        <SelectField
          v-model="name"
          :options="options"
          class="w-full"
          :aria-label="t('logs.report.file')"
        />
        <p
          v-if="file.shortened"
          class="text-control text-muted-foreground"
        >
          {{ t('logs.report.shortened') }}
        </p>
        <pre
          class="max-h-80 overflow-auto rounded border p-3 font-mono text-micro"
          tabindex="0"
          role="region"
          :aria-label="file.name"
        >{{ file.text }}</pre>
        <p class="text-control text-muted-foreground">{{ t('logs.report.check') }}</p>
      </template>
    </DialogBody>
    <DialogFooter>
      <Button
        v-if="client.admin.logs.openIssue"
        variant="outline"
        :disabled="!issue"
        @click="openIssue"
      >
        <ExternalLinkIcon />{{ t('logs.report.issue') }}
      </Button>
      <Button
        v-else-if="issue"
        as-child
        variant="outline"
      >
        <a
          :href="issueAddress(issue)"
          target="_blank"
          rel="noopener noreferrer"
        ><ExternalLinkIcon />{{ t('logs.report.issue') }}</a>
      </Button>
      <Button
        :disabled="!report || downloading"
        @click="download"
      >
        <Spinner
          v-if="downloading"
          aria-hidden="true"
        /><DownloadIcon v-else />{{ t('logs.report.download') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
</template>
