<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DownloadIcon, FileTextIcon, LifeBuoyIcon, RefreshCwIcon, SearchIcon } from '@lucide/vue'
import { logFileName, type LogSource } from '@/api/logs'
import SelectField from '@/components/SelectField.vue'
import { useSandpostClient } from '@/runtime/client'
import { saveDownload } from '@/utils/download'
import { describeError } from '@/utils/errors'
import { formatBytes } from '@/utils/format'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@north-foundry/web-ui/input-group'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import LogEntryRow from './LogEntryRow.vue'
import LogReportDialog from './LogReportDialog.vue'
import { LEVEL_CHOICES, useLogs, type LevelChoice } from './useLogs'

const { t, locale } = useI18n()
const client = useSandpostClient()
const {
  enabled, files, dates, hours, date, hour, current, source, levels, text, entries, hasOlder, loading, loadingOlder, failure, refresh, loadOlder
} = useLogs(client.admin.logs)
const reporting = ref(false)
const downloadError = ref('')

const dateOptions = computed(() => {
  const format = new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' })
  return dates.value.map((value) => ({ value, label: format.format(new Date(`${value}T00:00`)) }))
})
const hourOptions = computed(() => hours.value.map((value) => ({ value: String(value), label: `${String(value).padStart(2, '0')}:00` })))
const chosenHour = computed({ get: () => String(hour.value), set: (value) => { hour.value = Number(value) } })
const levelOptions = computed(() => (Object.keys(LEVEL_CHOICES) as LevelChoice[]).map((value) => ({ value, label: t(`logs.level.${value}`) })))

/**
 * Only the desktop app has two logs; a server has nothing to choose.
 */
const hasApp = computed(() => files.value.some((file) => file.source === 'app'))
const sourceOptions = computed(() => (['', 'runtime', 'app'] as const).map((value) => ({ value, label: t(`logs.source.${value || 'all'}`) })))
const downloads = computed(() => files.value.filter((file) => file.date === date.value && file.hour === hour.value))

/**
 * Save an hour's log as it is on disk.
 */
async function download(chosen: LogSource): Promise<void> {
  if (!current.value) return
  const file = { ...current.value, source: chosen }
  downloadError.value = ''
  try { saveDownload(await client.admin.logs.file(file), logFileName(file), 'text/plain') }
  catch (error) { downloadError.value = describeError(error, t('logs.downloadError')) }
}

const results = useTemplateRef<HTMLElement>('results')

// Another choice starts from its newest entry.
watch([date, hour, source, levels, text], () => { if (results.value) results.value.scrollTop = 0 })
onMounted(refresh)
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6 md:h-full">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex min-w-0 flex-1 basis-80 flex-col gap-1">
        <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ t('logs.title') }}</h1>
        <p class="text-control text-muted-foreground">{{ t('logs.description') }}</p>
      </div>
      <Button
        class="loading-disabled"
        :disabled="!current"
        @click="reporting = true"
      >
        <LifeBuoyIcon />{{ t('logs.report.prepare') }}
      </Button>
    </div>

    <Alert
      v-if="failure || downloadError"
      variant="destructive"
      role="alert"
    >
      <AlertDescription>{{ downloadError || describeError(failure, t('logs.loadError')) }}</AlertDescription>
      <AlertAction v-if="failure">
        <Button
          variant="outline"
          size="sm"
          @click="refresh"
        >
          {{ t('common.tryAgain') }}
        </Button>
      </AlertAction>
    </Alert>

    <div
      v-if="files.length"
      class="z-10 flex flex-wrap items-center gap-2 bg-background max-md:sticky max-md:top-0 max-md:-my-2 max-md:py-2"
      role="group"
      :aria-label="t('logs.filters')"
    >
      <SelectField
        v-model="date"
        :options="dateOptions"
        :aria-label="t('logs.date')"
      />
      <SelectField
        v-model="chosenHour"
        :options="hourOptions"
        :aria-label="t('logs.hour')"
      />
      <SelectField
        v-if="hasApp"
        v-model="source"
        :options="sourceOptions"
        :aria-label="t('logs.source.label')"
      />
      <SelectField
        v-model="levels"
        :options="levelOptions"
        :aria-label="t('logs.level.label')"
      />
      <div class="flex min-w-72 flex-1 items-center gap-2">
        <InputGroup class="min-w-0 flex-1">
          <InputGroupAddon><SearchIcon aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput
            v-model="text"
            type="search"
            maxlength="64"
            :placeholder="t('logs.search')"
            :aria-label="t('logs.search')"
          />
        </InputGroup>
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <Button
              variant="outline"
              size="icon"
              :aria-label="t('logs.download')"
              :title="t('logs.download')"
            >
              <DownloadIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              v-for="file in downloads"
              :key="file.source"
              @select="download(file.source)"
            >
              {{ t(`logs.source.${file.source}`) }} · {{ formatBytes(file.bytes) }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          size="icon"
          :aria-label="t('logs.refresh')"
          :title="t('logs.refresh')"
          :disabled="loading"
          @click="refresh"
        >
          <Spinner
            v-if="loading"
            aria-hidden="true"
          /><RefreshCwIcon v-else />
        </Button>
      </div>
    </div>

    <div
      v-if="loading && !entries.length"
      class="flex flex-col gap-2"
    >
      <Skeleton
        v-for="index in 4"
        :key="index"
        class="h-14 w-full"
      />
    </div>
    <Empty
      v-else-if="!entries.length && !failure"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><FileTextIcon /></EmptyMedia>
        <EmptyTitle>{{ t(enabled ? 'logs.empty' : 'logs.disabled') }}</EmptyTitle>
        <EmptyDescription>{{ t(enabled ? 'logs.emptyDescription' : 'logs.disabledDescription') }}</EmptyDescription>
      </EmptyHeader>
    </Empty>
    <!-- On a wide window only the entries scroll; on a narrow one the page does, under the filters. -->
    <div
      v-else-if="entries.length"
      ref="results"
      class="rounded border md:min-h-64 md:flex-1 md:overflow-y-auto"
      tabindex="0"
      role="region"
      :aria-label="t('logs.title')"
      :aria-busy="loading"
    >
      <ol class="divide-y">
        <LogEntryRow
          v-for="entry in entries"
          :key="`${entry.time} ${entry.position}`"
          :entry="entry"
          :show-source="hasApp && !source"
          :search="text"
        />
      </ol>
      <div
        v-if="hasOlder"
        class="flex justify-center border-t p-3"
      >
        <Button
          variant="outline"
          size="sm"
          :disabled="loadingOlder"
          @click="loadOlder"
        >
          <Spinner
            v-if="loadingOlder"
            aria-hidden="true"
          />{{ t('logs.older') }}
        </Button>
      </div>
    </div>
    <LogReportDialog
      v-model:open="reporting"
      :hour="current"
    />
  </div>
</template>
