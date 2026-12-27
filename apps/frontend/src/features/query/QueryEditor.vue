<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Diagnostic } from '@codemirror/lint'
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, PlusIcon } from '@lucide/vue'
import type { QueryDiagnostic } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { asSentence, describeError } from '@/utils/errors'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { CodeEditor } from '@north-foundry/web-ui/code-editor'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import { Kbd } from '@north-foundry/web-ui/kbd'
import { Spinner } from '@north-foundry/web-ui/spinner'
import QueryHighlight from './QueryHighlight.vue'
import { hasAnyInequality, queryDiagnostics, queryExtensions } from './editor'

const props = defineProps<{
  id: string,
  disabled?: boolean,
  describedBy?: string,

  /**
   * What an empty query means where it is used, such as "matches every message the parent allows".
   */
  emptyHint?: string
}>()
const source = defineModel<string>({ required: true })
const { t } = useI18n()

/**
 * `null` while a validation request is pending.
 */
const valid = defineModel<boolean | null>('valid', { default: null })
const client = useSandpostClient()
const editor = useTemplateRef<{ focus: () => void }>('editor')
const diagnostic = ref<QueryDiagnostic | null>(null)
const diagnostics = shallowRef<Diagnostic[]>([])
const failure = ref('')
let timer: ReturnType<typeof setTimeout> | null = null
let request = 0

const FIELDS = computed(() => [
  ['envelope.from', t('query.reference.fields.smtpSender')],
  ['envelope.to', t('query.reference.fields.smtpRecipients')],
  ['from · to · cc', t('query.reference.fields.mailboxes')],
  ['subject · text · html', t('query.reference.fields.messageContent')],
  ['content', t('query.reference.fields.anyContent')],
  ['header["X-Name"]', t('query.reference.fields.headerValues')],
  ['size · attachment_count · received_at', t('query.reference.fields.numbers')],
  ['has_attachments', t('query.reference.fields.boolean')]
] as const)

const OPERATORS = computed(() => [
  ['== != contains starts_with ends_with', t('query.reference.operators.text')],
  ['matches', t('query.reference.operators.glob')],
  ['< <= > >=', t('query.reference.operators.numbers')],
  ['and · or · not · ( )', t('query.reference.operators.combine')]
] as const)

/**
 * Query syntax is not translated, so the example is the same in every language.
 */
const PLACEHOLDER = 'envelope.to.domain == "example.test"'

const EXAMPLES = [
  'envelope.to.domain == "example.test"',
  'from.address matches "*@billing.example.test"',
  'subject contains "invoice"',
  'not (to.domain == "internal.test")',
  'header["X-App"] == "payments"'
] as const

const anyWarning = computed(() => hasAnyInequality(source.value))
const emptyHint = computed(() => props.emptyHint ?? t('query.emptyHint'))
const statusError = computed(() => failure.value || (diagnostic.value ? asSentence(diagnostic.value.message) : t('query.status.invalid')))

/**
 * Validate the current source on the server after typing pauses, then mark problems inline.
 */
function scheduleValidation(): void {
  const current = ++request
  valid.value = null
  if (timer) clearTimeout(timer)
  timer = setTimeout(async () => {
    const checked = source.value
    try {
      const result = await client.admin.validateQuery(checked)
      if (current !== request) return
      diagnostic.value = result.error
      failure.value = ''
      valid.value = result.valid
      diagnostics.value = queryDiagnostics(checked, result.error)
    }
    catch (error) {
      if (current !== request) return
      failure.value = describeError(error, t('query.status.checkFailed'))
      valid.value = false
      diagnostics.value = queryDiagnostics(checked, null)
    }
  }, 250)
}

/**
 * Append an example, joining it to an existing filter with `and`.
 */
function insertExample(example: string): void {
  source.value = source.value.trim() ? `(${source.value.trim()}) and ${example}` : example
  editor.value?.focus()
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
      ref="editor"
      v-model="source"
      :extensions="queryExtensions"
      :diagnostics="diagnostics"
      :placeholder="PLACEHOLDER"
      :disabled="props.disabled"
      :max-rows="14"
      line-wrapping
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
            /><span>{{ t('query.status.checking') }}</span>
          </template>
          <template v-else-if="valid && !source.trim()">
            <InfoIcon
              class="size-3.5 shrink-0"
              aria-hidden="true"
            /><span
              class="truncate"
              :title="emptyHint"
            >{{ emptyHint }}</span>
          </template>
          <template v-else-if="valid">
            <CircleCheckIcon
              class="size-3.5 shrink-0 text-success"
              aria-hidden="true"
            /><span>{{ t('query.status.valid') }}</span>
          </template>
          <template v-else>
            <CircleAlertIcon
              class="size-3.5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span
              class="truncate text-destructive"
              :title="statusError"
            >{{ statusError }}</span>
          </template>
        </div>
        <span class="ml-auto shrink-0 font-mono tabular-nums">{{ t('query.status.position', { line, column }) }}</span>
        <span
          class="flex shrink-0 items-center gap-1 max-sm:hidden"
          aria-hidden="true"
        ><Kbd>Ctrl</Kbd><Kbd>Space</Kbd></span>
      </template>
    </CodeEditor>
    <Alert v-if="anyWarning">
      <InfoIcon />
      <AlertDescription>{{ t('query.warning.collectionInequality') }}</AlertDescription>
    </Alert>

    <Collapsible>
      <CollapsibleTrigger>{{ t('query.reference.title') }}</CollapsibleTrigger>
      <CollapsibleContent class="@container">
        <div class="flex flex-col gap-4 text-control">
          <section
            class="flex flex-col gap-2"
            :aria-label="t('query.reference.fields.title')"
          >
            <span class="font-medium">{{ t('query.reference.fields.title') }}</span>
            <dl class="grid gap-x-6 gap-y-2.5 @lg:grid-cols-2">
              <div
                v-for="[field, meaning] in FIELDS"
                :key="field"
                class="flex min-w-0 flex-col gap-0.5"
              >
                <dt class="font-mono break-words">{{ field }}</dt>
                <dd class="text-muted-foreground">{{ meaning }}</dd>
              </div>
            </dl>
          </section>
          <section
            class="flex flex-col gap-2 border-t pt-3"
            :aria-label="t('query.reference.operators.title')"
          >
            <span class="font-medium">{{ t('query.reference.operators.title') }}</span>
            <dl class="grid gap-x-6 gap-y-2.5 @lg:grid-cols-2">
              <div
                v-for="[operators, meaning] in OPERATORS"
                :key="operators"
                class="flex min-w-0 flex-col gap-0.5"
              >
                <dt class="font-mono break-words">{{ operators }}</dt>
                <dd class="text-muted-foreground">{{ meaning }}</dd>
              </div>
            </dl>
          </section>
          <section
            class="flex flex-col gap-2 border-t pt-3"
            :aria-label="t('query.reference.examples.title')"
          >
            <span class="font-medium">{{ t('query.reference.examples.title') }}</span>
            <ul class="flex flex-col gap-1">
              <li
                v-for="example in EXAMPLES"
                :key="example"
                class="flex items-start gap-2"
              >
                <code class="min-w-0 flex-1 py-0.5 font-mono break-words"><QueryHighlight :source="example" /></code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  :aria-label="t('query.reference.examples.add', { example })"
                  :disabled="props.disabled"
                  @click="insertExample(example)"
                >
                  <PlusIcon />
                </Button>
              </li>
            </ul>
          </section>
        </div>
      </CollapsibleContent>
    </Collapsible>
  </div>
</template>
