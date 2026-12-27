<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CircleCheckIcon, CircleIcon, DownloadIcon, PackageIcon, TriangleAlertIcon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import { hasUpdate } from '@/api/spamEngines'
import FadeSwap from '@/components/FadeSwap.vue'
import { formatBytes } from '@/utils/format'
import { Button } from '@north-foundry/web-ui/button'
import { Collapsible, CollapsibleContent } from '@north-foundry/web-ui/collapsible'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import { Progress } from '@north-foundry/web-ui/progress'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { INSTALLATION_STEPS, type InstallationFailure, type InstallationStep } from './useInstallationSteps'

const props = defineProps<{
  engine: SpamEngineDetails,

  /**
   * The installation on screen, which `open` shows and hides.
   */
  open: boolean,
  step: InstallationStep,
  failure: InstallationFailure | null,
  percentage: number,
  busy: boolean,

  /**
   * Whether a request is on its way, so nothing else can be asked.
   */
  disabled: boolean
}>()
const emit = defineEmits<{ install: [] }>()
const { t } = useI18n()

const release = computed(() => props.engine.installed ?? props.engine.available)

/**
 * What the row says under the name; the action beside it follows the same state.
 */
const state = computed<'installing' | 'unavailable' | 'missing' | 'updatable' | 'installed'>(() => {
  if (props.busy) return 'installing'
  if (hasUpdate(props.engine)) return 'updatable'
  if (props.engine.installed) return 'installed'
  return props.engine.available ? 'missing' : 'unavailable'
})
const description = computed(() => t(`spam.package.${state.value}`, {
  size: formatBytes(props.engine.available?.size ?? 0),
  version: props.engine.available ? `${props.engine.available.version}-${props.engine.available.revision}` : ''
}))

/**
 * Tell a finished step from the current one and those still to come.
 */
function progressOf(step: typeof INSTALLATION_STEPS[number]): 'done' | 'current' | 'waiting' {
  if (props.step === 'ready') return 'done'
  const distance = INSTALLATION_STEPS.indexOf(step) - INSTALLATION_STEPS.indexOf(props.step)
  return distance < 0 ? 'done' : distance === 0 ? 'current' : 'waiting'
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <section
      class="rounded border"
      :aria-label="t('spam.tab.package')"
    >
      <Item class="max-sm:flex-wrap">
        <ItemMedia variant="icon"><PackageIcon /></ItemMedia>
        <ItemContent>
          <ItemTitle>
            {{ engine.name }}
            <span class="font-normal text-muted-foreground tabular-nums">{{ release?.version }}</span>
          </ItemTitle>
          <FadeSwap>
            <ItemDescription :key="state">{{ description }}</ItemDescription>
          </FadeSwap>
        </ItemContent>
        <ItemActions class="max-sm:w-full">
          <FadeSwap>
            <Button
              v-if="state !== 'installed' && state !== 'unavailable'"
              key="install"
              class="max-sm:w-full"
              :disabled="busy || disabled"
              @click="emit('install')"
            >
              <Spinner
                v-if="busy"
                aria-hidden="true"
              /><DownloadIcon v-else />{{ t(busy ? 'spam.installing' : failure ? 'spam.retry' : engine.installed ? 'spam.update' : 'spam.install') }}
            </Button>
            <span
              v-else-if="state === 'installed'"
              key="installed"
              class="flex items-center gap-2 text-sm text-muted-foreground"
            ><CircleCheckIcon
              class="size-4"
              aria-hidden="true"
            />{{ t('spam.installed') }}</span>
          </FadeSwap>
        </ItemActions>
      </Item>
      <Collapsible :open="open">
        <CollapsibleContent>
          <div class="flex flex-col gap-3 border-t px-4 py-3">
            <Progress
              :model-value="percentage"
              :status="failure ? 'error' : 'normal'"
              :aria-label="t('spam.progress', { name: engine.name })"
            />
            <ol class="flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <li
                v-for="name in INSTALLATION_STEPS"
                :key="name"
                class="flex items-center gap-2 transition-colors duration-200"
                :class="progressOf(name) === 'current' ? 'text-foreground' : 'text-muted-foreground'"
                :aria-current="progressOf(name) === 'current' ? 'step' : undefined"
              >
                <CheckIcon
                  v-if="progressOf(name) === 'done'"
                  class="size-4"
                  aria-hidden="true"
                />
                <CircleIcon
                  v-else-if="progressOf(name) === 'waiting'"
                  class="size-4 opacity-50"
                  aria-hidden="true"
                />
                <TriangleAlertIcon
                  v-else-if="failure"
                  class="size-4 text-destructive"
                  aria-hidden="true"
                />
                <Spinner
                  v-else
                  aria-hidden="true"
                />
                {{ t(`spam.step.${name}`) }}
              </li>
            </ol>
            <p
              v-if="failure"
              role="alert"
              class="text-sm text-destructive"
            >
              {{ t(`spam.failed.${failure}`) }}
            </p>
          </div>
        </CollapsibleContent>
      </Collapsible>
      <p
        role="status"
        class="sr-only"
      >
        {{ open && !failure ? t(`spam.step.${step}`) : '' }}
      </p>
    </section>

    <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-4 text-sm">
      <template v-if="engine.license">
        <dt class="text-muted-foreground">{{ t('spam.license') }}</dt>
        <dd>{{ engine.license }}</dd>
      </template>
      <template v-if="engine.homepage">
        <dt class="text-muted-foreground">{{ t('spam.website') }}</dt>
        <dd class="min-w-0 wrap-anywhere">
          <a
            :href="engine.homepage"
            target="_blank"
            rel="noreferrer"
            class="underline underline-offset-4"
          >{{ engine.homepage }}</a>
        </dd>
      </template>
    </dl>
  </div>
</template>
