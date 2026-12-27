<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { EllipsisIcon, ForwardIcon, PencilIcon, PlusIcon, SendIcon, Trash2Icon, TriangleAlertIcon } from '@lucide/vue'
import type { RoutingAction, RoutingActionType, SmtpOutbound } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import SelectField from '@/components/SelectField.vue'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Switch } from '@north-foundry/web-ui/switch'
import { Textarea } from '@north-foundry/web-ui/textarea'
import BusyDialog from '@/components/BusyDialog.vue'
import {
  MAXIMUM_FORWARD_RECIPIENTS, allowlistCoverage, forwardRecipientIssues, formatRecipientList, hasForwardRecipientIssues, parseRecipientList
} from '@/features/outbound/recipients'

/**
 * Routing actions of one saved scope: relay to the original recipients or forward a copy, each
 * through an existing SMTP Outbound. Actions apply only to mail whose most specific matching
 * scope is this one; child scopes do not inherit them.
 */
const props = defineProps<{ scopeId: string, disabled?: boolean }>()
const emit = defineEmits<{
  /**
   * Report how many routing actions the scope has whenever the list changes.
   */
  (event: 'count', count: number): void
}>()
const client = useSandpostClient()
const { t } = useI18n()

const actions = ref<RoutingAction[]>([])
const outbounds = ref<SmtpOutbound[]>([])
const loading = ref(true)
const error = ref('')
const rowError = ref('')
const toggling = ref<string | null>(null)

/**
 * The action being created or edited; `id` is null for a new action.
 */
const editor = ref<{ id: string | null, actionType: RoutingActionType, smtpOutboundId: string, recipients: string, enabled: boolean } | null>(null)
const submitted = ref(false)
const saving = ref(false)
const saveError = ref('')
const deleteTarget = ref<RoutingAction | null>(null)
const deleting = ref(false)
const deleteError = ref('')
let generation = 0

const outboundsById = computed(() => new Map(outbounds.value.map((outbound) => [outbound.id, outbound])))
const editorOutbound = computed(() => editor.value ? outboundsById.value.get(editor.value.smtpOutboundId) ?? null : null)
const actionTypeOptions = computed(() => (['relay', 'forward'] as const).map((value) => ({ value, label: t(`outbound.action.${value}`) })))
const outboundOptions = computed(() => outbounds.value.map((outbound) => ({
  value: outbound.id,
  label: outbound.enabled ? outbound.name : t('outbound.routing.disabledOption', { name: outbound.name })
})))
const editorRecipients = computed(() => editor.value ? parseRecipientList(editor.value.recipients) : [])
const recipientIssues = computed(() => forwardRecipientIssues(editorRecipients.value, editorOutbound.value?.allowedRecipients ?? []))
const editorValid = computed(() => Boolean(editor.value && editorOutbound.value)
  && (editor.value!.actionType === 'relay' || !hasForwardRecipientIssues(recipientIssues.value)))

/**
 * Explain the first forward recipient problem, once the user tried to save.
 */
const recipientProblem = computed(() => {
  if (!submitted.value || editor.value?.actionType !== 'forward') return ''
  const issues = recipientIssues.value
  if (issues.empty) return t('outbound.routing.recipientsRequired')
  if (issues.tooMany) return t('outbound.routing.tooManyRecipients', { maximum: MAXIMUM_FORWARD_RECIPIENTS })
  if (issues.invalid.length) return t('outbound.routing.invalidRecipients', { addresses: issues.invalid.join(', ') })
  if (issues.refused.length) return t('outbound.routing.refusedRecipients', { addresses: issues.refused.join(', '), name: editorOutbound.value?.name ?? '' })
  return ''
})

/**
 * Load the scope's actions and the outbounds they can use, ignoring responses for a previous scope.
 */
async function load(): Promise<void> {
  const request = ++generation
  loading.value = true
  error.value = ''
  try {
    const [loadedActions, loadedOutbounds] = await Promise.all([client.admin.routing.list(props.scopeId), client.admin.outbound.list()])
    if (request !== generation) return
    actions.value = loadedActions
    outbounds.value = loadedOutbounds
  }
  catch (failure) {
    if (request === generation) error.value = describeError(failure, t('outbound.routing.loadError'))
  }
  finally {
    if (request === generation) loading.value = false
  }
}

/**
 * Name the outbound an action uses, even when it is missing from the loaded list.
 */
function outboundName(action: RoutingAction): string {
  return outboundsById.value.get(action.smtpOutboundId)?.name ?? t('outbound.routing.unknownOutbound')
}

/**
 * Start a new action of the chosen type with the first enabled outbound preselected.
 */
function startNew(actionType: RoutingActionType): void {
  const preferred = outbounds.value.find((outbound) => outbound.enabled) ?? outbounds.value[0]
  editor.value = { id: null, actionType, smtpOutboundId: preferred?.id ?? '', recipients: '', enabled: true }
  submitted.value = false
  saveError.value = ''
}

/**
 * Open an existing action in the editor.
 */
function edit(action: RoutingAction): void {
  editor.value = {
    id: action.id, actionType: action.actionType, smtpOutboundId: action.smtpOutboundId,
    recipients: formatRecipientList(action.forwardRecipients), enabled: action.enabled
  }
  submitted.value = false
  saveError.value = ''
}

/**
 * Create or replace the edited action.
 */
async function save(): Promise<void> {
  const current = editor.value
  submitted.value = true
  if (!current || !editorValid.value || saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    const input = {
      smtpOutboundId: current.smtpOutboundId,
      actionType: current.actionType,
      forwardRecipients: current.actionType === 'forward' ? editorRecipients.value : [],
      enabled: current.enabled
    }
    const saved = current.id
      ? await client.admin.routing.update(current.id, input)
      : await client.admin.routing.create(props.scopeId, input)
    actions.value = current.id
      ? actions.value.map((action) => action.id === saved.id ? saved : action)
      : [...actions.value, saved]
    editor.value = null
  }
  catch (failure) {
    saveError.value = describeError(failure, t('outbound.routing.saveError'))
  }
  finally {
    saving.value = false
  }
}

/**
 * Enable or disable an action in place, keeping its other settings.
 */
async function toggle(action: RoutingAction, enabled: boolean): Promise<void> {
  if (toggling.value) return
  toggling.value = action.id
  rowError.value = ''
  try {
    const saved = await client.admin.routing.update(action.id, {
      smtpOutboundId: action.smtpOutboundId, actionType: action.actionType, forwardRecipients: action.forwardRecipients, enabled
    })
    actions.value = actions.value.map((candidate) => candidate.id === saved.id ? saved : candidate)
  }
  catch (failure) {
    rowError.value = describeError(failure, t('outbound.routing.saveError'))
  }
  finally {
    toggling.value = null
  }
}

/**
 * Delete the confirmed action.
 */
async function remove(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await client.admin.routing.delete(target.id)
    actions.value = actions.value.filter((action) => action.id !== target.id)
    deleteTarget.value = null
  }
  catch (failure) {
    deleteError.value = describeError(failure, t('outbound.routing.deleteError'))
  }
  finally {
    deleting.value = false
  }
}

watch(() => props.scopeId, () => {
  editor.value = null
  deleteTarget.value = null
  rowError.value = ''
  void load()
}, { immediate: true })

/**
 * Keep the parent's routing counter in step with the loaded list.
 */
watch(() => [loading.value, actions.value.length] as const, ([busy, count]) => { if (!busy) emit('count', count) }, { immediate: true })
</script>

<template>
  <div class="flex flex-col gap-4">
    <FieldDescription>{{ t('outbound.routing.description') }}</FieldDescription>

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
          type="button"
          @click="load"
        >
          {{ t('outbound.common.retry') }}
        </Button>
      </AlertAction>
    </Alert>
    <Skeleton
      v-if="loading"
      class="h-12 w-full"
    />
    <template v-else-if="!error">
      <p
        v-if="!outbounds.length"
        class="text-control text-muted-foreground"
      >
        {{ t('outbound.routing.noOutbounds') }}
        <RouterLink
          :to="{ name: 'admin-smtp-outbound' }"
          class="font-medium text-foreground underline underline-offset-4"
        >{{ t('outbound.routing.openOutbounds') }}</RouterLink>
      </p>
      <p
        v-else-if="!actions.length"
        class="text-control text-muted-foreground"
      >
        {{ t('outbound.routing.none') }}
      </p>
      <ItemGroup
        v-if="actions.length"
        :aria-label="t('outbound.routing.title')"
      >
        <Item
          v-for="action in actions"
          :key="action.id"
          variant="outline"
          size="sm"
          class="relative"
        >
          <ItemMedia>
            <component
              :is="action.actionType === 'forward' ? ForwardIcon : SendIcon"
              class="text-muted-foreground"
              aria-hidden="true"
            />
          </ItemMedia>
          <ItemContent>
            <ItemTitle class="flex flex-wrap items-center gap-2">
              <!-- The button covers the whole row; the switch and the menu stay above it. -->
              <button
                type="button"
                class="text-left outline-none after:absolute after:inset-0 after:rounded focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
                :disabled="props.disabled"
                :title="t('outbound.routing.edit')"
                @click="edit(action)"
              >
                {{ t(`outbound.action.${action.actionType}`) }} {{ t('outbound.delivery.via', { name: outboundName(action) }) }}
              </button>
              <Badge
                v-if="outboundsById.get(action.smtpOutboundId)?.enabled === false"
                variant="outline"
              >
                {{ t('outbound.routing.outboundDisabled') }}
              </Badge>
            </ItemTitle>
            <ItemDescription
              v-if="action.actionType === 'forward'"
              class="font-mono"
            >
              {{ action.forwardRecipients.join(', ') }}
            </ItemDescription>
            <ItemDescription v-else>{{ t('outbound.routing.relayHint') }}</ItemDescription>
            <p
              v-if="allowlistCoverage(outboundsById.get(action.smtpOutboundId)?.allowedRecipients ?? []) === 'nobody'"
              class="flex items-center gap-1 text-micro text-warning"
            >
              <TriangleAlertIcon
                class="size-3.5 shrink-0"
                aria-hidden="true"
              />{{ t('outbound.routing.outboundDeliversNobody') }}
            </p>
          </ItemContent>
          <ItemActions class="relative">
            <Switch
              :model-value="action.enabled"
              :disabled="props.disabled || toggling === action.id"
              :aria-label="t('outbound.routing.toggle')"
              @update:model-value="toggle(action, $event)"
            />
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  type="button"
                  :disabled="props.disabled"
                  :aria-label="t('outbound.routing.menu')"
                >
                  <EllipsisIcon />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                class="w-48"
              >
                <DropdownMenuGroup>
                  <DropdownMenuItem @select="edit(action)"><PencilIcon />{{ t('common.editMenu') }}</DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem
                    variant="destructive"
                    @select="deleteError = ''; deleteTarget = action"
                  >
                    <Trash2Icon />{{ t('common.deleteMenu') }}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </ItemActions>
        </Item>
      </ItemGroup>
      <Alert
        v-if="rowError"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ rowError }}</AlertDescription>
      </Alert>
      <div
        v-if="outbounds.length"
        class="flex flex-wrap gap-2"
      >
        <Button
          variant="outline"
          size="sm"
          type="button"
          :disabled="props.disabled"
          @click="startNew('relay')"
        >
          <PlusIcon />{{ t('outbound.routing.addRelay') }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          type="button"
          :disabled="props.disabled"
          @click="startNew('forward')"
        >
          <PlusIcon />{{ t('outbound.routing.addForward') }}
        </Button>
      </div>
    </template>

    <BusyDialog
      :open="Boolean(editor)"
      :title="editor?.id ? t('outbound.routing.editTitle') : editor?.actionType === 'forward' ? t('outbound.routing.addForward') : t('outbound.routing.addRelay')"
      :description="editor?.actionType === 'forward' ? t('outbound.routing.forwardDescription') : t('outbound.routing.relayDescription')"
      :busy="saving"
      @update:open="!$event && (editor = null)"
    >
      <form
        v-if="editor"
        class="contents"
        novalidate
        @submit.prevent="save"
      >
        <DialogBody class="flex flex-col gap-4">
          <FieldGroup>
            <Field :data-disabled="saving">
              <FieldLabel for="routing-action-type">{{ t('outbound.routing.type') }}</FieldLabel>
              <SelectField
                id="routing-action-type"
                v-model="editor.actionType"
                :options="actionTypeOptions"
                class="w-full"
                :disabled="saving"
              />
            </Field>
            <Field :data-disabled="saving">
              <FieldLabel for="routing-action-outbound">{{ t('outbound.routing.outbound') }}</FieldLabel>
              <SelectField
                id="routing-action-outbound"
                v-model="editor.smtpOutboundId"
                :options="outboundOptions"
                class="w-full"
                :disabled="saving"
              />
              <FieldDescription
                v-if="editorOutbound && allowlistCoverage(editorOutbound.allowedRecipients) === 'nobody'"
                class="text-warning"
              >
                {{ t('outbound.routing.outboundDeliversNobody') }}
              </FieldDescription>
            </Field>
            <Field
              v-if="editor.actionType === 'forward'"
              :data-invalid="Boolean(recipientProblem)"
              :data-disabled="saving"
            >
              <FieldLabel for="routing-action-recipients">{{ t('outbound.routing.recipients') }}</FieldLabel>
              <Textarea
                id="routing-action-recipients"
                v-model="editor.recipients"
                class="min-h-16 font-mono"
                placeholder="qa@example.com"
                spellcheck="false"
                :aria-invalid="Boolean(recipientProblem)"
                :disabled="saving"
              />
              <FieldDescription>{{ t('outbound.routing.recipientsDescription') }}</FieldDescription>
              <FieldError v-if="recipientProblem">{{ recipientProblem }}</FieldError>
            </Field>
            <Field
              orientation="horizontal"
              :data-disabled="saving"
            >
              <Switch
                id="routing-action-enabled"
                v-model="editor.enabled"
                :disabled="saving"
              />
              <FieldContent>
                <FieldLabel for="routing-action-enabled">{{ t('outbound.form.enabled') }}</FieldLabel>
              </FieldContent>
            </Field>
          </FieldGroup>
          <Alert
            v-if="saveError"
            variant="destructive"
            role="alert"
          >
            <AlertDescription>{{ saveError }}</AlertDescription>
          </Alert>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            type="button"
            :disabled="saving"
            @click="editor = null"
          >
            {{ t('outbound.common.cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="saving || !editorOutbound || (submitted && !editorValid)"
          >
            <Spinner
              v-if="saving"
              aria-hidden="true"
            />{{ saving ? t('outbound.common.saving') : t('outbound.common.save') }}
          </Button>
        </DialogFooter>
      </form>
    </BusyDialog>

    <BusyDialog
      :open="Boolean(deleteTarget)"
      size="sm"
      :title="t('outbound.routing.deleteTitle')"
      :description="t('outbound.routing.deleteDescription')"
      :busy="deleting"
      @update:open="!$event && (deleteTarget = null)"
    >
      <Alert
        v-if="deleteError"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ deleteError }}</AlertDescription>
      </Alert>
      <DialogFooter>
        <Button
          variant="outline"
          :disabled="deleting"
          @click="deleteTarget = null"
        >
          {{ t('outbound.common.cancel') }}
        </Button>
        <Button
          variant="destructive"
          :disabled="deleting"
          @click="remove"
        >
          <Spinner
            v-if="deleting"
            aria-hidden="true"
          />{{ deleting ? t('outbound.common.deleting') : t('outbound.routing.delete') }}
        </Button>
      </DialogFooter>
    </BusyDialog>
  </div>
</template>
