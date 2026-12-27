<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { TriangleAlertIcon } from '@lucide/vue'
import type { LogCrash } from '@/api/logs'
import { describeError } from '@/utils/errors'
import { formatFullDate } from '@/utils/format'
import { Alert, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import LogReportDialog from './LogReportDialog.vue'
import { useCrashes } from './crashes'

const { t } = useI18n()
const { crashes, dismiss } = useCrashes()

/**
 * The newest crash; another one shows after this is dismissed.
 */
const crash = computed<LogCrash | undefined>(() => [...crashes.value].sort((first, second) => Date.parse(second.noticed) - Date.parse(first.noticed))[0])
const reporting = ref(false)
const reported = ref<LogCrash | null>(null)
const dismissing = ref(false)
const error = ref('')

/**
 * Show the report of the hour of the crash.
 */
function prepare(): void {
  reported.value = crash.value ?? null
  reporting.value = true
}

/**
 * Take the notice away for every owner.
 */
async function close(): Promise<void> {
  if (!crash.value) return
  dismissing.value = true
  error.value = ''
  try { await dismiss(crash.value) }
  catch (failure) { error.value = describeError(failure, t('logs.crash.dismissError')) }
  finally { dismissing.value = false }
}
</script>

<template>
  <div
    v-if="crash"
    class="shrink-0 p-4 sm:px-6"
  >
    <Alert
      variant="warning"
      role="status"
    >
      <TriangleAlertIcon />
      <AlertTitle>{{ t(`logs.crash.${crash.kind}`) }}</AlertTitle>
      <AlertDescription>
        {{ error || t('logs.crash.hint', { time: formatFullDate(Date.parse(crash.noticed)) }) }}
        <div class="mt-2 flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            :disabled="dismissing"
            @click="close"
          >
            {{ t('logs.crash.dismiss') }}
          </Button>
          <Button
            variant="outline"
            size="sm"
            @click="prepare"
          >
            {{ t('logs.report.prepare') }}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  </div>
  <LogReportDialog
    v-model:open="reporting"
    :hour="reported"
  />
</template>
