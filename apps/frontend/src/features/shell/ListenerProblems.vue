<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { TriangleAlertIcon } from '@lucide/vue'
import type { ListenerProblem, ListenerService } from '@/api/contracts'
import { splitAddress } from '@/features/admin/listenAddress'
import { asSentence } from '@/utils/errors'
import { Alert, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { useWorkspace } from './workspace'

/**
 * Explain which of a page's services are waiting for their address; empty while all of them run.
 */
const props = defineProps<{ services: ListenerService[] }>()
const { t } = useI18n()
const workspace = useWorkspace()

const problems = computed(() => workspace.listenerProblems.value.filter((problem) => props.services.includes(problem.service)))

/**
 * Say why the service is not running, falling back to the runtime's own words.
 */
function explain(problem: ListenerProblem): string {
  const { port } = splitAddress(problem.address)
  if (problem.reason === 'address_in_use') return t('common.listener.addressInUse', { port })
  if (problem.reason === 'permission_denied') return t('common.listener.permissionDenied', { port })
  return asSentence(problem.error)
}
</script>

<template>
  <Alert
    v-for="problem in problems"
    :key="problem.service"
    variant="warning"
  >
    <TriangleAlertIcon />
    <AlertTitle>{{ t('common.listener.title', { service: t(`common.listener.service.${problem.service}`) }) }}</AlertTitle>
    <AlertDescription>
      <span class="block">{{ explain(problem) }}</span>
      <span class="block">{{ t(`common.listener.effect.${problem.service}`) }}</span>
    </AlertDescription>
  </Alert>
</template>
