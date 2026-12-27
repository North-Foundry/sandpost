<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCwIcon, SendIcon } from '@lucide/vue'
import type { OutboundDelivery, OutboundDeliveryStatus } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { formatFullDate, formatListDate } from '@/utils/format'
import { cn } from '@/lib/utils'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import SelectField from '@/components/SelectField.vue'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { TONE_DOT } from '@/features/personas/format'
import DeliveryDetailsSheet from '@/features/outbound/DeliveryDetailsSheet.vue'
import { DELIVERY_STATUSES, deliveryTone, recipientCounts } from '@/features/outbound/delivery'

/**
 * Compact list of recent outbound deliveries with a status filter, keyset paging and details.
 */
const { t } = useI18n()
const client = useSandpostClient()
const PAGE_SIZE = 25
const ALL = ''

const deliveries = ref<OutboundDelivery[]>([])
const status = ref<OutboundDeliveryStatus | typeof ALL>(ALL)
const statusOptions = computed(() => [
  { value: ALL, label: t('outbound.deliveries.allStatuses') } as const,
  ...DELIVERY_STATUSES.map((value) => ({ value, label: t(`outbound.status.${value}`) }))
])
const loading = ref(true)
const loadingOlder = ref(false)
const hasOlder = ref(false)
const error = ref('')
const openId = ref<string | null>(null)
let generation = 0

/**
 * Load the newest page for the current filter, ignoring superseded responses.
 */
async function load(): Promise<void> {
  const request = ++generation
  loading.value = true
  error.value = ''
  try {
    const page = await client.admin.deliveries.list({ status: status.value || undefined, limit: PAGE_SIZE })
    if (request !== generation) return
    deliveries.value = page
    hasOlder.value = page.length === PAGE_SIZE
  }
  catch (failure) {
    if (request === generation) error.value = describeError(failure, t('outbound.deliveries.loadError'))
  }
  finally {
    if (request === generation) loading.value = false
  }
}

/**
 * Append the next older page after the last loaded delivery.
 */
async function loadOlder(): Promise<void> {
  const last = deliveries.value.at(-1)
  if (!last || loadingOlder.value) return
  const request = generation
  loadingOlder.value = true
  try {
    const page = await client.admin.deliveries.list({ status: status.value || undefined, before: last.sequence, limit: PAGE_SIZE })
    if (request !== generation) return
    deliveries.value = [...deliveries.value, ...page]
    hasOlder.value = page.length === PAGE_SIZE
  }
  catch (failure) {
    if (request === generation) error.value = describeError(failure, t('outbound.deliveries.loadError'))
  }
  finally {
    loadingOlder.value = false
  }
}

/**
 * Summarize how many recipients were delivered out of the total.
 */
function recipientSummary(delivery: OutboundDelivery): string {
  const counts = recipientCounts(delivery)
  return t('outbound.deliveries.recipientSummary', { delivered: counts.delivered, total: delivery.recipients.length })
}

watch(status, () => { void load() })
onMounted(load)
defineExpose({ load })
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle as="h2">{{ t('outbound.deliveries.title') }}</CardTitle>
      <CardDescription>{{ t('outbound.deliveries.description') }}</CardDescription>
      <CardAction class="flex items-center gap-2">
        <SelectField
          v-model="status"
          :options="statusOptions"
          size="sm"
          :aria-label="t('outbound.deliveries.filter')"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="t('outbound.deliveries.refresh')"
          :disabled="loading"
          @click="load"
        >
          <Spinner
            v-if="loading && deliveries.length"
            aria-hidden="true"
          /><RefreshCwIcon v-else />
        </Button>
      </CardAction>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <Alert
        v-if="error"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ error }}</AlertDescription>
        <AlertAction>
          <Button
            variant="outline"
            size="sm"
            @click="load"
          >
            {{ t('outbound.common.retry') }}
          </Button>
        </AlertAction>
      </Alert>
      <div
        v-if="loading && !deliveries.length"
        class="flex flex-col gap-2"
      >
        <Skeleton
          v-for="index in 3"
          :key="index"
          class="h-10 w-full"
        />
      </div>
      <Empty
        v-else-if="!deliveries.length && !error"
        variant="outline"
        size="sm"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon"><SendIcon /></EmptyMedia>
          <EmptyTitle>{{ t('outbound.deliveries.empty') }}</EmptyTitle>
          <EmptyDescription>{{ t('outbound.deliveries.emptyDescription') }}</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <ItemGroup
        v-else
        joined
      >
        <div
          v-for="delivery in deliveries"
          :key="delivery.id"
          role="listitem"
        >
          <Item
            as="button"
            type="button"
            variant="outline"
            size="sm"
            @click="openId = delivery.id"
          >
            <ItemMedia>
              <span
                :class="cn('size-2 rounded-full', TONE_DOT[deliveryTone(delivery.status)])"
                aria-hidden="true"
              />
            </ItemMedia>
            <ItemContent>
              <ItemTitle class="truncate">{{ delivery.subject || t('outbound.delivery.noSubject') }}</ItemTitle>
              <ItemDescription class="truncate">
                {{ t(`outbound.status.${delivery.status}`) }} · {{ t(`outbound.action.${delivery.actionType}`) }} · {{ delivery.smtpOutboundName }} · {{ recipientSummary(delivery) }}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Badge
                v-if="delivery.attemptCount > 1"
                variant="outline"
                class="tabular-nums max-sm:hidden"
              >
                {{ t('outbound.deliveries.attemptCount', { count: delivery.attemptCount }) }}
              </Badge>
              <time
                class="text-micro text-muted-foreground group-hover/item:text-accent-foreground"
                :title="formatFullDate(delivery.createdAt)"
              >{{ formatListDate(delivery.createdAt) }}</time>
            </ItemActions>
          </Item>
        </div>
      </ItemGroup>
      <Button
        v-if="hasOlder && deliveries.length"
        variant="outline"
        size="sm"
        class="self-center"
        :disabled="loadingOlder"
        @click="loadOlder"
      >
        <Spinner
          v-if="loadingOlder"
          aria-hidden="true"
        />{{ loadingOlder ? t('outbound.deliveries.loadingOlder') : t('outbound.deliveries.loadOlder') }}
      </Button>
    </CardContent>
    <DeliveryDetailsSheet
      :delivery-id="openId"
      @close="openId = null"
      @changed="load"
    />
  </Card>
</template>
