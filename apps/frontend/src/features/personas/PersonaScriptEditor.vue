<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Diagnostic } from '@codemirror/lint'
import { CircleAlertIcon, CircleCheckIcon } from '@lucide/vue'
import type { PersonaScriptValidation } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { asSentence, describeError } from '@/utils/errors'
import { CodeEditor } from '@north-foundry/web-ui/code-editor'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { formatDuration } from './format'
import { scriptDiagnostics, scriptExtensions } from './scriptEditor'

const props = defineProps<{
  id: string,
  disabled?: boolean,
  describedBy?: string
}>()
const source = defineModel<string>({ required: true })

/**
 * `null` while a validation request is pending.
 */
const valid = defineModel<boolean | null>('valid', { default: null })
const { t, locale } = useI18n()
const client = useSandpostClient()
const validation = ref<PersonaScriptValidation | null>(null)
const diagnostics = shallowRef<Diagnostic[]>([])
const failure = ref('')
let timer: ReturnType<typeof setTimeout> | null = null
let request = 0

/**
 * Script syntax is not translated, so the example is the same in every language.
 */
const PLACEHOLDER = 'wait 5s;\nopen;\nif (subject contains "Verify") {\n    click link("a.verify");\n}'

const REFERENCE = computed(() => [
  ['open;', t('personas.reference.open')],
  ['wait 500ms; wait 5s; wait 2m;', t('personas.reference.wait')],
  ['click link("a.verify");', t('personas.reference.click')],
  ['click link(text: "Confirm*");', t('personas.reference.clickText')],
  ['click link(href: "*unsubscribe*");', t('personas.reference.clickHref')],
  ['if (from.domain == "example.com") { … } else { … }', t('personas.reference.condition')]
] as const)

const statusError = computed(() => failure.value || (validation.value?.error ? asSentence(validation.value.error.message) : t('personas.script.invalid')))
const summary = computed(() => {
  const result = validation.value
  if (!result?.valid || result.statements === null) return t('personas.script.valid')
  return t('personas.script.summary', {
    statements: result.statements,
    wait: formatDuration(result.longestWaitMilliseconds ?? 0, locale.value)
  })
})

/**
 * Validate on the server after typing pauses, then mark the first problem inline.
 */
function scheduleValidation(): void {
  const current = ++request
  valid.value = null
  if (timer) clearTimeout(timer)
  timer = setTimeout(async () => {
    const checked = source.value
    try {
      const result = await client.personas!.validate(checked)
      if (current !== request) return
      validation.value = result
      failure.value = ''
      valid.value = result.valid
      diagnostics.value = scriptDiagnostics(checked, result.error)
    }
    catch (error) {
      if (current !== request) return
      failure.value = describeError(error, t('personas.script.checkFailed'))
      valid.value = false
      diagnostics.value = []
    }
  }, 250)
}

watch(source, scheduleValidation, { immediate: true })
onBeforeUnmount(() => {
  request += 1
  if (timer) clearTimeout(timer)
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <CodeEditor
      :id="props.id"
      v-model="source"
      :extensions="scriptExtensions"
      :diagnostics="diagnostics"
      :placeholder="PLACEHOLDER"
      :disabled="props.disabled"
      :rows="7"
      :max-rows="15"
      indent-with-tab
      :tab-hint="t('personas.script.tabHint')"
      :aria-invalid="valid === false"
      :aria-describedby="[props.describedBy, `${props.id}-status`].filter(Boolean).join(' ')"
    >
      <template #status="{ line, column }">
        <div
          :id="`${props.id}-status`"
          class="flex min-w-0 items-center gap-1.5"
          aria-live="polite"
        >
          <template v-if="valid === null">
            <Spinner
              size="xs"
              aria-hidden="true"
            /><span>{{ t('personas.script.checking') }}</span>
          </template>
          <template v-else-if="valid">
            <CircleCheckIcon
              class="size-3.5 shrink-0 text-success"
              aria-hidden="true"
            /><span class="truncate">{{ summary }}</span>
          </template>
          <template v-else>
            <CircleAlertIcon
              class="size-3.5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span
              class="truncate text-destructive"
              :title="statusError"
            >
              <template v-if="validation?.error && !failure">{{ t('personas.step.line', { line: validation.error.line }) }} · </template>{{ statusError }}
            </span>
          </template>
        </div>
        <span class="ml-auto shrink-0 font-mono tabular-nums">{{ t('query.status.position', { line, column }) }}</span>
      </template>
    </CodeEditor>
    <Collapsible>
      <CollapsibleTrigger>{{ t('personas.reference.title') }}</CollapsibleTrigger>
      <CollapsibleContent class="flex flex-col gap-3">
        <dl class="flex flex-col gap-2.5 text-control">
          <div
            v-for="[syntax, meaning] in REFERENCE"
            :key="syntax"
            class="flex min-w-0 flex-col gap-0.5"
          >
            <dt class="font-mono break-words">{{ syntax }}</dt>
            <dd class="text-muted-foreground">{{ meaning }}</dd>
          </div>
        </dl>
        <p class="text-micro text-muted-foreground">{{ t('personas.reference.limits') }}</p>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>
