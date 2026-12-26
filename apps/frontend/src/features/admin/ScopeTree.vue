<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PlusIcon, UsersIcon } from '@lucide/vue'
import type { Scope } from '@/api/contracts'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { TreeView } from '@north-foundry/web-ui/tree-view'
import { ancestors, nestScopes, type ScopeBranch } from './scopeTree'

/**
 * The scope hierarchy, to choose a scope or start one inside another; the other actions are in the
 * editor's header. The page decides what is selected, since unsaved edits can hold a change back.
 */
const props = defineProps<{ scopes: Scope[], assignments: Record<string, string[]>, selectedId?: string }>()
const emit = defineEmits<{
  /**
   * Ask to open a scope in the editor.
   */
  (event: 'select', id: string): void,

  /**
   * Ask to start a new scope inside this one.
   */
  (event: 'new-child', id: string): void
}>()
const { t } = useI18n()
const collapsed = ref(new Set<string>())
const choices = ref(0)

const branches = computed(() => nestScopes(props.scopes))
const parentIds = computed(() => [...new Set(props.scopes.flatMap((scope) => scope.parentId ?? []))])
const expanded = computed(() => parentIds.value.filter((id) => !collapsed.value.has(id)))
const selected = computed(() => {
  void choices.value
  const scope = props.scopes.find((candidate) => candidate.id === props.selectedId)
  return scope && { scope, children: [] }
})

/**
 * Ask for the chosen scope, ignoring clicks on the one already open. The tree also toggles the
 * branch it selects, so the branch is opened again rather than hiding its children, and marks the
 * choice at once, so it is given the selection anew in case the page keeps the current scope.
 */
function choose(value: ScopeBranch | ScopeBranch[] | undefined): void {
  if (!value || Array.isArray(value) || value.scope.id === props.selectedId) return
  open([value.scope.id])
  emit('select', value.scope.id)
  void nextTick(() => { choices.value += 1 })
}

/**
 * Open the given branches and leave the others as they are.
 */
function open(ids: string[]): void {
  if (ids.some((id) => collapsed.value.has(id))) collapsed.value = new Set([...collapsed.value].filter((id) => !ids.includes(id)))
}

/**
 * Remember which branches are closed, so new ones start open.
 */
function toggle(expandedIds: string[]): void {
  collapsed.value = new Set(parentIds.value.filter((id) => !expandedIds.includes(id)))
}

/**
 * Keep the selected scope in sight by opening the branches above it.
 */
watch(() => props.selectedId, () => open(ancestors(props.scopes, selected.value?.scope.parentId ?? null).map((scope) => scope.id)))
</script>

<template>
  <TreeView
    size="lg"
    :items="branches"
    :get-key="(branch: ScopeBranch) => branch.scope?.id ?? ''"
    :get-children="(branch: ScopeBranch) => branch.children?.length ? branch.children : undefined"
    :get-label="(branch: ScopeBranch) => branch.scope.name"
    :get-description="(branch: ScopeBranch) => branch.scope.filter.trim() || t('admin.scopes.allMail')"
    :model-value="selected"
    :expanded="expanded"
    selection-behavior="replace"
    :aria-label="t('admin.scopes.title')"
    @update:model-value="choose"
    @update:expanded="toggle"
  >
    <template #actions="{ item: { scope } }">
      <Badge
        v-if="props.assignments[scope.id]?.length"
        variant="secondary"
        class="tabular-nums"
      >
        <UsersIcon aria-hidden="true" />
        <span aria-hidden="true">{{ props.assignments[scope.id]!.length }}</span>
        <span class="sr-only">{{ t('admin.scopes.assignedCount', { count: props.assignments[scope.id]!.length }) }}</span>
      </Badge>
      <Button
        variant="ghost"
        size="icon-sm"
        type="button"
        :aria-label="t('admin.scopes.newInside', { name: scope.name })"
        :title="t('admin.scopes.newChild')"
        @click="emit('new-child', scope.id)"
      >
        <PlusIcon />
      </Button>
    </template>
  </TreeView>
</template>
