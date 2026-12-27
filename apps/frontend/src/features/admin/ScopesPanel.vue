<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { FilterIcon, LayersIcon, PlusIcon, RouteIcon, UsersIcon } from '@lucide/vue'
import type { Scope, ScopeInput, UserAccount } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { DialogFooter } from '@north-foundry/web-ui/dialog'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import SelectField from '@/components/SelectField.vue'
import { Separator } from '@north-foundry/web-ui/separator'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import BusyDialog from '@/components/BusyDialog.vue'
import QueryEditor from '@/features/query/QueryEditor.vue'
import ScopeActionsMenu from './ScopeActionsMenu.vue'
import ScopeAssignments from './ScopeAssignments.vue'
import ScopePreview from './ScopePreview.vue'
import ScopeRoutingActions from './ScopeRoutingActions.vue'
import ScopeTree from './ScopeTree.vue'
import { ancestors, flattenScopes, nextPosition, siblings, subtreeIds } from './scopeTree'

/**
 * A scope being edited; `isNew` drafts have not been saved yet.
 */
interface ScopeDraft extends ScopeInput { isNew: boolean }

/**
 * An editor change that waits for the user to discard unsaved edits.
 */
type PendingChange = { kind: 'select', id: string } | { kind: 'new', parentId: string | null }

/**
 * Editor tabs: the first two edit the scope's form, the others manage collections that apply
 * immediately and exist only once the scope is saved.
 */
type ScopeTab = 'general' | 'filter' | 'users' | 'routing'

const ROOT = ''
const FORM_TABS: readonly ScopeTab[] = ['general', 'filter']
const SAVED_TABS: readonly ScopeTab[] = ['users', 'routing']
const props = defineProps<{
  scopes: Scope[],
  users: UserAccount[],
  assignments: Record<string, string[]>
}>()
const emit = defineEmits<{
  /**
   * Notify the page that scope definitions or assignments changed.
   */
  (event: 'changed'): void
}>()
const client = useSandpostClient()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const draft = ref<ScopeDraft | null>(null)
const filterValid = ref<boolean | null>(null)
const saving = ref(false)
const moving = ref(false)
const error = ref('')
const deleteTarget = ref<Scope | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const pending = ref<PendingChange | null>(null)
const routingCount = ref<number | null>(null)

const rows = computed(() => flattenScopes(props.scopes))
const original = computed(() => draft.value && !draft.value.isNew ? props.scopes.find((scope) => scope.id === draft.value!.id) ?? null : null)
const generalDirty = computed(() => {
  const current = draft.value
  const saved = original.value
  if (!current || current.isNew || !saved) return false
  return saved.name !== current.name || (saved.description ?? '') !== (current.description ?? '') || saved.parentId !== current.parentId
})
const filterDirty = computed(() => Boolean(draft.value && !draft.value.isNew && original.value && original.value.filter !== draft.value.filter))
const dirty = computed(() => Boolean(draft.value?.isNew) || generalDirty.value || filterDirty.value)
const inherited = computed(() => draft.value ? ancestors(props.scopes, draft.value.parentId) : [])
const parentOptions = computed(() => {
  const excluded = draft.value && !draft.value.isNew ? subtreeIds(props.scopes, draft.value.id) : new Set<string>()
  return rows.value.filter(({ scope }) => !excluded.has(scope.id))
})
const parentSelectOptions = computed(() => [
  { value: ROOT, label: t('admin.scopes.rootParent') },
  ...parentOptions.value.map(({ scope, depth }) => ({ value: scope.id, label: scope.name, depth }))
])
const parentValue = computed({
  /**
   * Expose a root parent as the select's empty value.
   */
  get: () => draft.value?.parentId ?? ROOT,

  /**
   * Translate the select's empty value back to a null root identifier.
   */
  set: (value: string) => { if (draft.value) draft.value.parentId = value || null }
})
const canSave = computed(() => Boolean(draft.value?.name.trim()) && filterValid.value === true && dirty.value && !saving.value)
const assigned = computed(() => draft.value ? props.assignments[draft.value.id] ?? [] : [])

const activeTab = computed<ScopeTab>({
  /**
   * Read the tab from the URL, falling back to General for unknown values and for collection
   * tabs of a scope that is not saved yet.
   */
  get: () => {
    const requested = route.query.tab
    const tab = [...FORM_TABS, ...SAVED_TABS].find((candidate) => candidate === requested) ?? 'general'
    return draft.value?.isNew && SAVED_TABS.includes(tab) ? 'general' : tab
  },

  /**
   * Reflect the tab in the URL so reloads and links reopen it.
   */
  set: (tab: ScopeTab) => { void router.replace({ query: { ...route.query, tab: tab === 'general' ? undefined : tab } }) }
})
const onFormTab = computed(() => FORM_TABS.includes(activeTab.value))

/**
 * Position of a scope among its siblings, used to enable moving it up or down.
 */
function siblingSlot(scope: Scope): { index: number, count: number } {
  const list = siblings(props.scopes, scope.parentId)
  return { index: list.findIndex((candidate) => candidate.id === scope.id), count: list.length }
}

/**
 * Whether the scope has child scopes, which prevents deleting it.
 */
function hasChildren(scope: Scope): boolean {
  return props.scopes.some((candidate) => candidate.parentId === scope.id)
}

/**
 * Copy a saved scope into the editor and reflect the selection in the URL.
 */
function edit(scope: Scope): void {
  draft.value = { ...scope, isNew: false }
  error.value = ''
  if (route.query.scope !== scope.id) {
    routingCount.value = null
    void router.replace({ query: { ...route.query, scope: scope.id } })
  }
}

/**
 * Start a new unsaved scope below an optional parent on the General tab.
 */
function startNew(parentId: string | null): void {
  const keepFilter = route.query.tab === 'filter'
  draft.value = { id: crypto.randomUUID(), parentId, name: '', description: null, filter: '', position: 0, isNew: true }
  error.value = ''
  if (!keepFilter) activeTab.value = 'general'
}

/**
 * Apply an editor change now, or ask first when unsaved edits would be lost.
 */
function request(change: PendingChange): void {
  if (change.kind === 'select' && change.id === draft.value?.id && !draft.value.isNew) return
  if (dirty.value) { pending.value = change; return }
  apply(change)
}

/**
 * Perform a selection or creation change.
 */
function apply(change: PendingChange): void {
  pending.value = null
  if (change.kind === 'new') { startNew(change.parentId); return }
  const scope = props.scopes.find((candidate) => candidate.id === change.id)
  if (scope) edit(scope)
}

/**
 * Restore the saved values of the scope being edited.
 */
function revert(): void {
  if (original.value) edit(original.value)
  else draft.value = null
}

/**
 * Save the draft; a new parent places the scope after its new siblings.
 */
async function save(): Promise<void> {
  const current = draft.value
  if (!current || !canSave.value) return
  saving.value = true
  error.value = ''
  try {
    const moved = current.isNew || original.value?.parentId !== current.parentId
    const saved = await client.admin.scopes.save({
      id: current.id,
      parentId: current.parentId,
      name: current.name.trim(),
      description: current.description?.trim() || null,
      filter: current.filter,
      position: moved ? nextPosition(props.scopes, current.parentId, current.id) : current.position
    })
    draft.value = { ...saved, isNew: false }
    void router.replace({ query: { ...route.query, scope: saved.id } })
    emit('changed')
  }
  catch (failure) {
    error.value = describeError(failure, t('admin.scopes.error.save'))
  }
  finally {
    saving.value = false
  }
}

/**
 * Swap a scope with its neighbour and renumber the siblings that changed.
 */
async function move(scope: Scope, offset: -1 | 1): Promise<void> {
  if (moving.value || dirty.value) return
  const list = siblings(props.scopes, scope.parentId)
  const index = list.findIndex((candidate) => candidate.id === scope.id)
  const target = index + offset
  if (target < 0 || target >= list.length) return
  ;[list[index], list[target]] = [list[target], list[index]]
  moving.value = true
  error.value = ''
  try {
    for (const [position, sibling] of list.entries()) {
      if (sibling.position !== position) await client.admin.scopes.save({ ...sibling, position })
    }
    emit('changed')
  }
  catch (failure) {
    error.value = describeError(failure, t('admin.scopes.error.move'))
    emit('changed')
  }
  finally {
    moving.value = false
  }
}

/**
 * Ask to delete a scope.
 */
function confirmDelete(scope: Scope): void {
  deleteError.value = ''
  deleteTarget.value = scope
}

/**
 * Delete the confirmed scope; when it was being edited, select its parent.
 */
async function remove(): Promise<void> {
  const scope = deleteTarget.value
  if (!scope || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await client.admin.scopes.delete(scope.id)
    deleteTarget.value = null
    if (draft.value?.id === scope.id) {
      const parent = props.scopes.find((candidate) => candidate.id === scope.parentId)
      draft.value = null
      void router.replace({ query: { ...route.query, scope: parent?.id } })
    }
    emit('changed')
  }
  catch (failure) {
    deleteError.value = describeError(failure, t('admin.scopes.error.delete'))
  }
  finally {
    deleting.value = false
  }
}

/**
 * Keep the editor on the URL's scope, refreshing clean drafts when definitions reload.
 */
watch(() => [props.scopes, route.query.scope] as const, ([scopes, requested]) => {
  if (draft.value?.isNew || dirty.value) return
  const wanted = typeof requested === 'string' ? scopes.find((scope) => scope.id === requested) : undefined
  const fallback = wanted ?? scopes.find((scope) => scope.id === draft.value?.id) ?? flattenScopes(scopes)[0]?.scope
  if (fallback) edit(fallback)
  else draft.value = null
}, { immediate: true })
</script>

<template>
  <div class="grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
    <Card
      size="sm"
      class="lg:max-h-full lg:overflow-y-auto"
    >
      <CardHeader>
        <CardTitle as="h2">{{ t('admin.scopes.tree') }}</CardTitle>
        <CardDescription>{{ t('admin.scopes.children') }}</CardDescription>
        <CardAction>
          <Button
            variant="outline"
            size="sm"
            @click="request({ kind: 'new', parentId: null })"
          >
            <PlusIcon />{{ t('admin.scopes.root') }}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <p
          v-if="!rows.length"
          class="px-2 py-4 text-center text-micro text-muted-foreground"
        >
          {{ t('admin.scopes.none') }}
        </p>
        <ScopeTree
          v-else
          :scopes="props.scopes"
          :assignments="props.assignments"
          :selected-id="original?.id"
          @select="request({ kind: 'select', id: $event })"
          @new-child="request({ kind: 'new', parentId: $event })"
        />
      </CardContent>
    </Card>

    <Empty
      v-if="!draft"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><LayersIcon /></EmptyMedia>
        <EmptyTitle>{{ t('admin.scopes.none') }}</EmptyTitle>
        <EmptyDescription>
          {{ t('admin.scopes.emptyDescription') }}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button @click="startNew(null)"><PlusIcon />{{ t('admin.scopes.createFirst') }}</Button></EmptyContent>
    </Empty>

    <Card
      v-else
      class="lg:h-full lg:min-h-0"
    >
      <CardHeader>
        <CardTitle as="h2">{{ draft.isNew ? t('admin.scopes.newTitle') : original?.name }}</CardTitle>
        <CardDescription>
          {{ inherited.length ? t('admin.scopes.inside', { path: inherited.map((scope) => scope.name).join(' › ') }) : t('admin.scopes.rootScope') }}
        </CardDescription>
        <CardAction v-if="original">
          <ScopeActionsMenu
            :scope="original"
            :can-move-up="siblingSlot(original).index > 0"
            :can-move-down="siblingSlot(original).index < siblingSlot(original).count - 1"
            :has-children="hasChildren(original)"
            :disabled="moving || dirty"
            @new-child="request({ kind: 'new', parentId: original.id })"
            @move="move(original, $event)"
            @delete="confirmDelete(original)"
          />
        </CardAction>
      </CardHeader>
      <CardContent class="flex min-h-0 flex-1 flex-col">
        <Tabs
          v-model="activeTab"
          variant="border"
          class="min-h-0 flex-1"
        >
          <TabsList
            class="shrink-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
            :aria-label="t('admin.scopes.sections')"
          >
            <TabsTrigger value="general">
              <LayersIcon aria-hidden="true" />{{ t('admin.scopes.tab.general') }}
              <span
                v-if="generalDirty"
                class="size-1.5 rounded-full bg-primary"
                :title="t('admin.scopes.unsavedTab')"
              />
            </TabsTrigger>
            <TabsTrigger value="filter">
              <FilterIcon aria-hidden="true" />{{ t('admin.scopes.filterLabel') }}
              <span
                v-if="filterValid === false"
                class="size-1.5 rounded-full bg-destructive"
                :title="t('admin.scopes.invalidTab')"
              />
              <span
                v-else-if="filterDirty"
                class="size-1.5 rounded-full bg-primary"
                :title="t('admin.scopes.unsavedTab')"
              />
            </TabsTrigger>
            <TabsTrigger
              value="users"
              :disabled="draft.isNew"
              :title="draft.isNew ? t('admin.scopes.saveFirst') : undefined"
            >
              <UsersIcon aria-hidden="true" />{{ t('admin.scopes.tab.users') }}
              <Badge
                v-if="!draft.isNew"
                variant="secondary"
                class="tabular-nums"
              >
                {{ assigned.length }}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="routing"
              :disabled="draft.isNew"
              :title="draft.isNew ? t('admin.scopes.saveFirst') : undefined"
            >
              <RouteIcon aria-hidden="true" />{{ t('outbound.routing.title') }}
              <Badge
                v-if="!draft.isNew && routingCount !== null"
                variant="secondary"
                class="tabular-nums"
              >
                {{ routingCount }}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <div class="-mx-4 -mt-1 min-h-0 flex-1 overflow-y-auto px-4 py-1">
            <form
              id="scope-form"
              class="contents"
              @submit.prevent="save"
            >
              <TabsContent value="general">
                <FieldGroup>
                  <div class="grid gap-4 md:grid-cols-2">
                    <Field :data-disabled="saving">
                      <FieldLabel for="scope-name">{{ t('admin.scopes.name') }}</FieldLabel>
                      <Input
                        id="scope-name"
                        v-model="draft.name"
                        :placeholder="t('admin.scopes.nameExample')"
                        required
                        maxlength="100"
                        :disabled="saving"
                      />
                    </Field>
                    <Field :data-disabled="saving">
                      <FieldLabel for="scope-parent">{{ t('admin.scopes.parent') }}</FieldLabel>
                      <SelectField
                        id="scope-parent"
                        v-model="parentValue"
                        :options="parentSelectOptions"
                        class="w-full"
                        :disabled="saving"
                      />
                    </Field>
                  </div>
                  <Field :data-disabled="saving">
                    <FieldLabel for="scope-description">{{ t('admin.scopes.descriptionLabel') }} <span class="font-normal text-muted-foreground">{{ t('admin.scopes.optional') }}</span></FieldLabel>
                    <Input
                      id="scope-description"
                      :model-value="draft.description ?? ''"
                      :placeholder="t('admin.scopes.descriptionPlaceholder')"
                      maxlength="500"
                      :disabled="saving"
                      @update:model-value="draft.description = String($event)"
                    />
                  </Field>
                </FieldGroup>
              </TabsContent>

              <TabsContent
                value="filter"
                force-mount
                class="flex flex-col gap-6 data-[state=inactive]:hidden"
              >
                <FieldGroup>
                  <div
                    v-if="inherited.length"
                    class="flex flex-col gap-2"
                  >
                    <span class="text-control font-medium">{{ t('admin.scopes.inheritedFilters') }}</span>
                    <ol class="flex flex-col overflow-hidden rounded border bg-muted/30 text-micro">
                      <li
                        v-for="(ancestor, index) in inherited"
                        :key="ancestor.id"
                        class="flex min-w-0 items-baseline gap-2 border-b px-3 py-1.5 last:border-b-0"
                      >
                        <span class="shrink-0 font-medium">{{ ancestor.name }}</span>
                        <code class="min-w-0 flex-1 truncate font-mono text-muted-foreground">{{ ancestor.filter.trim() || t('admin.scopes.allMail') }}</code>
                        <span
                          v-if="index < inherited.length - 1"
                          class="shrink-0 text-muted-foreground"
                        >{{ t('admin.scopes.and') }}</span>
                      </li>
                    </ol>
                    <FieldDescription>{{ t('admin.scopes.inheritedDescription') }}</FieldDescription>
                  </div>
                  <Field
                    :data-disabled="saving"
                    :data-invalid="filterValid === false"
                  >
                    <FieldLabel for="scope-filter">{{ t('admin.scopes.filterLabel') }}</FieldLabel>
                    <QueryEditor
                      id="scope-filter"
                      v-model="draft.filter"
                      v-model:valid="filterValid"
                      :disabled="saving"
                    />
                  </Field>
                </FieldGroup>
                <Separator />
                <ScopePreview
                  :parent-id="draft.parentId"
                  :filter="draft.filter"
                  :valid="filterValid"
                />
              </TabsContent>
            </form>

            <template v-if="!draft.isNew">
              <TabsContent value="users">
                <ScopeAssignments
                  :scope-id="draft.id"
                  :users="props.users"
                  :assigned="assigned"
                  @changed="emit('changed')"
                />
              </TabsContent>
              <TabsContent
                value="routing"
                force-mount
                class="data-[state=inactive]:hidden"
              >
                <ScopeRoutingActions
                  :key="draft.id"
                  :scope-id="draft.id"
                  @count="routingCount = $event"
                />
              </TabsContent>
            </template>
            <Alert
              v-if="error"
              variant="destructive"
              class="mt-4"
              role="alert"
            >
              <AlertDescription>{{ error }}</AlertDescription>
            </Alert>
          </div>
        </Tabs>
      </CardContent>
      <CardFooter v-if="onFormTab || dirty">
        <span
          v-if="!onFormTab"
          class="text-micro text-muted-foreground"
        >{{ t('admin.scopes.unsavedElsewhere') }}</span>
        <div class="ml-auto flex gap-2">
          <Button
            v-if="dirty"
            variant="ghost"
            type="button"
            :disabled="saving"
            @click="revert"
          >
            {{ draft.isNew ? t('admin.scopes.cancel') : t('admin.scopes.discardChanges') }}
          </Button>
          <Button
            type="submit"
            form="scope-form"
            :disabled="!canSave"
          >
            <Spinner
              v-if="saving"
              aria-hidden="true"
            />{{ saving ? t('admin.scopes.saving') : draft.isNew ? t('admin.scopes.create') : t('admin.scopes.save') }}
          </Button>
        </div>
      </CardFooter>
    </Card>

    <BusyDialog
      :open="Boolean(pending)"
      size="sm"
      :title="t('admin.scopes.unsavedTitle')"
      :description="t('admin.scopes.unsavedDescription')"
      @update:open="!$event && (pending = null)"
    >
      <DialogFooter>
        <Button
          variant="outline"
          @click="pending = null"
        >
          {{ t('admin.scopes.keepEditing') }}
        </Button>
        <Button
          variant="destructive"
          @click="pending && apply(pending)"
        >
          {{ t('admin.scopes.discard') }}
        </Button>
      </DialogFooter>
    </BusyDialog>

    <BusyDialog
      :open="Boolean(deleteTarget)"
      size="sm"
      :title="t('admin.scopes.deleteTitle', { name: deleteTarget?.name ?? t('admin.scopes.title') })"
      :description="t('admin.scopes.deleteDescription')"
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
          {{ t('admin.scopes.cancel') }}
        </Button>
        <Button
          variant="destructive"
          :disabled="deleting"
          @click="remove"
        >
          <Spinner
            v-if="deleting"
            aria-hidden="true"
          />{{ deleting ? t('admin.users.deleting') : t('admin.scopes.deleteScope') }}
        </Button>
      </DialogFooter>
    </BusyDialog>
  </div>
</template>
