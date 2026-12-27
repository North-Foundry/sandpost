<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { EllipsisIcon, MailIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, UserIcon, UsersIcon } from '@lucide/vue'
import type { GlobalRole, MailAccess, Scope, UserAccount, UserUpdate } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { ancestors, flattenScopes, siblings, subtreeIds } from './scopeTree'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@north-foundry/web-ui/input-group'
import SelectField from '@/components/SelectField.vue'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import { TreeView } from '@north-foundry/web-ui/tree-view'
import BusyDialog from '@/components/BusyDialog.vue'
import { useAdminContext } from '@/features/admin/context'

const ROLES: GlobalRole[] = ['owner', 'member', 'viewer']
const MAIL_ACCESS: MailAccess[] = ['all', 'scoped']
const MINIMUM_PASSWORD_BYTES = 12
/** The least an email address needs, as the browser asks of an email field. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/

const client = useSandpostClient()
const { t } = useI18n()
const router = useRouter()
const { isGlobalAdmin, user } = useAdminContext()
const users = ref<UserAccount[]>([])
const loading = ref(true)
const error = ref('')

/**
 * The account being edited, or `'new'` while creating one.
 */
const editing = ref<UserAccount | 'new' | null>(null)

/**
 * Dialog tab: account identity and role, or mail access and scope memberships.
 */
const activeTab = ref<'account' | 'access'>('account')
const name = ref('')
const email = ref('')
const password = ref('')
const role = ref<GlobalRole>('member')
const mailAccess = ref<MailAccess>('scoped')
const scopes = ref<Scope[]>([])
const selectedScopeIdentifiers = ref<string[]>([])
const savedScopeIdentifiers = ref(new Set<string>())
const scopesLoaded = ref(false)
const loadingScopes = ref(false)
const scopesError = ref('')
const scopeSearch = ref('')
const expandedScopeIdentifiers = ref<string[]>([])
let scopeRequest = 0
const saving = ref(false)
const formError = ref('')
const deleteTarget = ref<UserAccount | null>(null)
const deleting = ref(false)
const deleteError = ref('')

const editingSelf = computed(() => editing.value !== 'new' && editing.value?.id === user.value?.id)
/**
 * Whether a new account's email cannot be an address; checked here because the browser skips the fields of a closed tab.
 */
const emailInvalid = computed(() => editing.value === 'new' && Boolean(email.value.trim()) && !EMAIL_SHAPE.test(email.value.trim()))
const passwordTooShort = computed(() => password.value.length > 0 && new TextEncoder().encode(password.value).length < MINIMUM_PASSWORD_BYTES)
const grantableRoles = ROLES
const roleDescription = computed(() => t(`admin.users.role.${role.value}Description`))
const mailAccessDescription = computed(() => t(`admin.users.access.${mailAccess.value}Description`))

const accessInvalid = computed(() => mailAccess.value === 'scoped' && Boolean(scopesError.value))
const formValid = computed(() => name.value.trim() && (editing.value !== 'new' || (email.value.trim() && password.value)) && !emailInvalid.value && !passwordTooShort.value && (mailAccess.value !== 'scoped' || scopesLoaded.value))

const filteredScopes = computed(() => {
  const query = scopeSearch.value.trim().toLocaleLowerCase()
  return scopes.value.filter((scope) => scope.name.toLocaleLowerCase().includes(query))
})
const selectedScopes = computed(() => scopes.value.filter((scope) => selectedScopeIdentifiers.value.includes(scope.id)))
const scopeTreeScopes = computed(() => {
  if (!scopeSearch.value.trim()) return scopes.value
  const visible = new Set<string>()
  for (const scope of filteredScopes.value) {
    visible.add(scope.id)
    for (const parent of ancestors(scopes.value, scope.parentId)) visible.add(parent.id)
  }
  return scopes.value.filter((scope) => visible.has(scope.id))
})
const scopeRoots = computed(() => flattenScopes(scopeTreeScopes.value).filter((row) => row.depth === 0).map((row) => row.scope))

/**
 * Identify a tree item without tying selection to its object identity.
 */
function scopeIdentifier(scope: Scope): string {
  return scope.id
}

/**
 * Return visible children in hierarchy order; leaves have no child collection.
 */
function scopeChildren(scope: Scope): Scope[] | undefined {
  const children = siblings(scopeTreeScopes.value, scope.id)
  return children.length ? children : undefined
}

/**
 * Report whether a collapsed branch hides any selected descendant.
 */
function hasSelectedDescendant(scope: Scope): boolean {
  const descendants = subtreeIds(scopeTreeScopes.value, scope.id)
  descendants.delete(scope.id)
  return selectedScopeIdentifiers.value.some((identifier) => descendants.has(identifier))
}

/**
 * Reflect keyboard or row selection without implicitly assigning any descendants.
 */
function updateScopeSelection(selection: Scope[] | Scope | undefined): void {
  if (!saving.value && scopesLoaded.value) selectedScopeIdentifiers.value = Array.isArray(selection) ? selection.map((scope) => scope.id) : []
}

/**
 * Reveal matching descendants even when their ancestors were previously collapsed.
 */
watch(scopeSearch, () => {
  if (scopeSearch.value.trim()) {
    const parents = filteredScopes.value.flatMap((scope) => ancestors(scopes.value, scope.parentId).map((parent) => parent.id))
    expandedScopeIdentifiers.value = [...new Set([...expandedScopeIdentifiers.value, ...parents])]
  }
})

/**
 * Load current memberships without letting responses from a previously opened form replace its draft.
 */
async function loadUserScopes(account: UserAccount | 'new'): Promise<void> {
  const request = ++scopeRequest
  loadingScopes.value = true
  scopesLoaded.value = false
  scopesError.value = ''
  try {
    const loaded = await client.admin.scopes.list()
    const memberships = account === 'new' ? [] : await Promise.all(loaded.map((scope) => client.admin.scopes.assignments(scope.id)))
    if (request !== scopeRequest || editing.value === null) return
    scopes.value = [...loaded].sort((first, second) => first.name.localeCompare(second.name))
    const assigned = account === 'new' ? [] : loaded.filter((_, index) => memberships[index]?.includes(account.id)).map((scope) => scope.id)
    selectedScopeIdentifiers.value = assigned
    savedScopeIdentifiers.value = new Set(assigned)
    expandedScopeIdentifiers.value = loaded.filter((scope) => loaded.some((child) => child.parentId === scope.id)).map((scope) => scope.id)
    scopesLoaded.value = true
  }
  catch (failure) {
    if (request === scopeRequest && editing.value !== null) scopesError.value = describeError(failure, t('admin.users.scopesLoadError'))
  }
  finally {
    if (request === scopeRequest && editing.value !== null) loadingScopes.value = false
  }
}

/**
 * Show ancestors to distinguish scopes with the same title without changing inherited access.
 */
function scopeParentPath(scope: Scope): string {
  return ancestors(scopes.value, scope.parentId).map((parent) => parent.name).join(' › ')
}

/**
 * Save only membership differences, retaining each success so a partial failure can be retried. New
 * scopes come first: the user keeps the access both sides give, and with it their public links.
 */
async function saveScopeAssignments(identifier: string): Promise<void> {
  const desired = new Set(selectedScopeIdentifiers.value)
  for (const scope of desired) {
    if (!savedScopeIdentifiers.value.has(scope)) {
      await client.admin.scopes.assign(scope, identifier)
      savedScopeIdentifiers.value.add(scope)
    }
  }
  for (const scope of [...savedScopeIdentifiers.value]) {
    if (!desired.has(scope)) {
      await client.admin.scopes.unassign(scope, identifier)
      savedScopeIdentifiers.value.delete(scope)
    }
  }
}

/**
 * Load every account, owners first.
 */
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const order: Record<GlobalRole, number> = { owner: 0, member: 1, viewer: 2 }
    users.value = (await client.admin.users.list()).sort((first, second) => order[first.role] - order[second.role] || first.name.localeCompare(second.name))
  }
  catch (failure) {
    error.value = describeError(failure, t('admin.users.loadError'))
  }
  finally {
    loading.value = false
  }
}

/**
 * Open the account form for a new or existing account.
 */
function openForm(account: UserAccount | 'new'): void {
  editing.value = account
  activeTab.value = 'account'
  name.value = account === 'new' ? '' : account.name
  email.value = account === 'new' ? '' : account.email
  role.value = account === 'new' ? 'member' : account.role
  mailAccess.value = account === 'new' ? 'scoped' : account.mailAccess
  password.value = ''
  formError.value = ''
  scopes.value = []
  selectedScopeIdentifiers.value = []
  savedScopeIdentifiers.value = new Set()
  scopeSearch.value = ''
  void loadUserScopes(account)
}

/**
 * Create the account, or apply the changed fields of an existing one.
 */
async function save(): Promise<void> {
  let target = editing.value
  if (!target || saving.value || !formValid.value) return
  saving.value = true
  formError.value = ''
  let savingAssignments = false
  try {
    let changes: UserUpdate = {}
    if (target === 'new') {
      target = await client.admin.users.create({
        name: name.value.trim(), email: email.value.trim(), password: password.value, role: role.value, mailAccess: mailAccess.value
      })
      // Keep a successfully created account open if assigning its scopes fails, avoiding duplicate creation.
      editing.value = target
      password.value = ''
    }
    else {
      changes = {
        ...(name.value.trim() !== target.name ? { name: name.value.trim() } : {}),
        ...(role.value !== target.role ? { role: role.value } : {}),
        ...(mailAccess.value !== target.mailAccess ? { mailAccess: mailAccess.value } : {}),
        ...(password.value ? { password: password.value } : {})
      }
    }
    // All access keeps persisted memberships unchanged for a later switch back to Scoped.
    if (mailAccess.value === 'scoped') {
      savingAssignments = true
      await saveScopeAssignments(target.id)
      savingAssignments = false
    }
    // Memberships must be saved before an account update can revoke the current Owner's session.
    const accountUpdated = Object.keys(changes).length > 0
    if (accountUpdated) await client.admin.users.update(target.id, changes)
    const signedOut = accountUpdated && editingSelf.value
    editing.value = null
    if (signedOut) { await router.replace({ name: 'login' }); return }
    await load()
  }
  catch (failure) {
    const message = describeError(failure, t('admin.users.saveError'))
    formError.value = savingAssignments
      ? `${t('admin.users.scopesSaveError')} ${message}`
      : message === 'Conflict' ? t('admin.users.conflict') : message
  }
  finally {
    saving.value = false
  }
}

/**
 * Delete the confirmed account.
 */
async function remove(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await client.admin.users.delete(target.id)
    deleteTarget.value = null
    await load()
  }
  catch (failure) {
    deleteError.value = describeError(failure, t('admin.users.deleteError'))
  }
  finally {
    deleting.value = false
  }
}

onBeforeUnmount(() => { scopeRequest += 1 })
onMounted(load)
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <div class="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
      <div class="flex flex-col gap-1">
        <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ t('admin.users.title') }}</h1>
        <p class="text-control text-muted-foreground">{{ t('admin.users.description') }}</p>
      </div>
      <Button
        v-if="isGlobalAdmin"
        @click="openForm('new')"
      >
        <PlusIcon />{{ t('admin.users.new') }}
      </Button>
    </div>

    <Empty
      v-if="!isGlobalAdmin"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><UsersIcon /></EmptyMedia>
        <EmptyTitle>{{ t('admin.users.onlyAdmins') }}</EmptyTitle>
        <EmptyDescription>{{ t('admin.users.adminsManage') }}</EmptyDescription>
      </EmptyHeader>
    </Empty>
    <template v-else>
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
            {{ t('admin.users.retry') }}
          </Button>
        </AlertAction>
      </Alert>
      <div
        v-if="loading"
        class="flex flex-col gap-2"
      >
        <Skeleton
          v-for="index in 4"
          :key="index"
          class="h-12 w-full"
        />
      </div>
      <Table
        v-else
        striped
        :aria-label="t('admin.users.title')"
      >
        <TableHeader>
          <TableRow>
            <TableHead>{{ t('admin.users.name') }}</TableHead>
            <TableHead class="max-sm:hidden">{{ t('admin.users.email') }}</TableHead>
            <TableHead class="w-28">{{ t('admin.users.roleLabel') }}</TableHead>
            <TableHead class="w-28 max-sm:hidden">{{ t('admin.users.mailAccess') }}</TableHead>
            <TableHead class="w-12"><span class="sr-only">{{ t('admin.users.actions') }}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="account in users"
            :key="account.id"
            class="cursor-pointer"
            @click="openForm(account)"
          >
            <TableRowHeader class="max-w-48">
              <button
                type="button"
                class="flex w-full min-w-0 flex-col rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                :aria-label="t('admin.users.editName', { name: account.name })"
                @click.stop="openForm(account)"
              >
                <span class="truncate">{{ account.name }}<span
                  v-if="account.id === user?.id"
                  class="font-normal text-muted-foreground"
                >{{ ' ' + t('admin.users.you') }}</span></span>
                <span class="truncate text-micro font-normal text-muted-foreground sm:hidden">{{ account.email }}</span>
              </button>
            </TableRowHeader>
            <TableCell class="text-muted-foreground max-sm:hidden">{{ account.email }}</TableCell>
            <TableCell><Badge :variant="account.role === 'member' || account.role === 'viewer' ? 'outline' : 'secondary'">{{ t(`admin.users.role.${account.role}`) }}</Badge></TableCell>
            <TableCell class="text-muted-foreground max-sm:hidden">{{ t(`admin.users.${account.mailAccess === 'all' ? 'allMail' : 'scoped'}`) }}</TableCell>
            <TableCell @click.stop>
              <div class="flex justify-end">
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      :aria-label="t('admin.users.actionsName', { name: account.name })"
                    >
                      <EllipsisIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    class="w-48"
                  >
                    <DropdownMenuGroup>
                      <DropdownMenuItem @select="openForm(account)"><PencilIcon />{{ t('common.editMenu') }}</DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        variant="destructive"
                        :disabled="account.id === user?.id"
                        @select="deleteError = ''; deleteTarget = account"
                      >
                        <Trash2Icon />{{ t('common.deleteMenu') }}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </template>

    <BusyDialog
      :open="Boolean(editing)"
      :title="editing === 'new' ? t('admin.users.new') : t('admin.users.editTitle')"
      :description="editing === 'new' ? t('admin.users.newDescription') : t('admin.users.editDescription')"
      :busy="saving"
      @update:open="!$event && (editing = null)"
    >
      <form
        class="contents"
        @submit.prevent="save"
      >
        <Tabs
          v-model="activeTab"
          variant="border"
          class="contents"
        >
          <TabsList :aria-label="t('admin.users.sections')">
            <TabsTrigger value="account">
              <UserIcon aria-hidden="true" />{{ t('admin.users.tab.account') }}
              <span
                v-if="emailInvalid || passwordTooShort"
                class="size-1.5 rounded-full bg-destructive"
                :title="t('common.invalidTab')"
              />
            </TabsTrigger>
            <TabsTrigger value="access">
              <MailIcon aria-hidden="true" />{{ t('admin.users.mailAccess') }}
              <span
                v-if="accessInvalid"
                class="size-1.5 rounded-full bg-destructive"
                :title="t('common.invalidTab')"
              />
            </TabsTrigger>
          </TabsList>
          <DialogBody class="flex flex-col gap-4">
            <TabsContent value="account">
              <FieldGroup>
                <Field :data-disabled="saving">
                  <FieldLabel for="user-name">{{ t('admin.users.name') }}</FieldLabel>
                  <Input
                    id="user-name"
                    v-model="name"
                    required
                    maxlength="100"
                    autocomplete="off"
                    :disabled="saving"
                  />
                </Field>
                <Field
                  :data-disabled="saving || editing !== 'new'"
                  :data-invalid="emailInvalid"
                >
                  <FieldLabel for="user-email">{{ t('admin.users.email') }}</FieldLabel>
                  <Input
                    id="user-email"
                    v-model="email"
                    type="email"
                    required
                    autocomplete="off"
                    :disabled="saving || editing !== 'new'"
                    :aria-invalid="emailInvalid"
                  />
                  <FieldError v-if="emailInvalid">{{ t('admin.users.invalidEmail') }}</FieldError>
                  <FieldDescription v-if="editing !== 'new'">{{ t('admin.users.emailImmutable') }}</FieldDescription>
                </Field>
                <Field
                  :data-disabled="saving"
                  :data-invalid="passwordTooShort"
                >
                  <FieldLabel for="user-password">{{ t(editing === 'new' ? 'admin.users.password' : 'admin.users.newPassword') }}</FieldLabel>
                  <Input
                    id="user-password"
                    v-model="password"
                    type="password"
                    autocomplete="new-password"
                    :required="editing === 'new'"
                    :placeholder="editing === 'new' ? '' : t('admin.users.leavePassword')"
                    :disabled="saving"
                    :aria-invalid="passwordTooShort"
                  />
                  <FieldError v-if="passwordTooShort">{{ t('admin.users.minPassword', { count: MINIMUM_PASSWORD_BYTES }) }}</FieldError>
                </Field>
                <Field :data-disabled="saving">
                  <FieldLabel for="user-role">{{ t('admin.users.roleLabel') }}</FieldLabel>
                  <SelectField
                    id="user-role"
                    v-model="role"
                    :options="grantableRoles.map((option) => ({ value: option, label: t(`admin.users.role.${option}`) }))"
                    :disabled="saving"
                  />
                  <FieldDescription>{{ roleDescription }}</FieldDescription>
                </Field>
              </FieldGroup>
            </TabsContent>
            <TabsContent value="access">
              <FieldGroup>
                <Field :data-disabled="saving">
                  <FieldLabel for="user-mail-access">{{ t('admin.users.mailAccess') }}</FieldLabel>
                  <SelectField
                    id="user-mail-access"
                    v-model="mailAccess"
                    :options="MAIL_ACCESS.map((option) => ({ value: option, label: t(`admin.users.${option === 'all' ? 'allMail' : 'scoped'}`) }))"
                    :disabled="saving"
                  />
                  <FieldDescription>{{ mailAccessDescription }}</FieldDescription>
                </Field>
                <Field
                  v-if="mailAccess === 'scoped'"
                  :data-disabled="saving || loadingScopes"
                >
                  <div class="flex items-baseline justify-between gap-2">
                    <FieldLabel for="user-scopes">{{ t('admin.users.scopes') }}</FieldLabel>
                    <span
                      v-if="scopesLoaded && selectedScopes.length"
                      class="text-micro text-muted-foreground"
                      aria-live="polite"
                    >{{ t('admin.users.selectedScopes', { count: selectedScopes.length }) }}</span>
                  </div>
                  <p
                    v-if="loadingScopes"
                    class="flex items-center gap-2 text-control text-muted-foreground"
                    role="status"
                  >
                    <Spinner aria-hidden="true" />{{ t('admin.users.loadingScopes') }}
                  </p>
                  <FieldError
                    v-else-if="scopesError"
                    role="alert"
                  >
                    {{ scopesError }}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      :disabled="saving"
                      @click="editing && loadUserScopes(editing)"
                    >
                      {{ t('admin.users.retry') }}
                    </Button>
                  </FieldError>
                  <template v-else-if="scopesLoaded">
                    <InputGroup>
                      <InputGroupAddon><SearchIcon aria-hidden="true" /></InputGroupAddon>
                      <InputGroupInput
                        id="user-scopes"
                        v-model="scopeSearch"
                        type="search"
                        :placeholder="t('admin.users.searchScopes')"
                        :disabled="saving"
                        aria-describedby="user-scopes-hint"
                      />
                    </InputGroup>
                    <div class="rounded border">
                      <TreeView
                        v-model:expanded="expandedScopeIdentifiers"
                        :items="scopeRoots"
                        :model-value="selectedScopes"
                        :get-key="scopeIdentifier"
                        :get-children="scopeChildren"
                        :disabled="saving"
                        multiple
                        class="max-h-72 overflow-y-auto"
                        :aria-label="t('admin.users.scopes')"
                        @update:model-value="updateScopeSelection"
                      >
                        <template #item="{ item: scope, hasChildren, isExpanded, isSelected }">
                          <!-- The row is the control; the checkbox only shows its state. -->
                          <Checkbox
                            :id="`user-scope-${scope.id}`"
                            :model-value="isSelected"
                            :disabled="saving"
                            :tabindex="-1"
                            aria-hidden="true"
                            class="pointer-events-none"
                          />
                          <span
                            class="min-w-0 flex-1 truncate"
                            :title="scopeParentPath(scope)"
                          >{{ scope.name }}</span>
                          <span
                            v-if="hasChildren && !isExpanded"
                            class="flex items-center gap-1.5 text-micro tabular-nums"
                            aria-hidden="true"
                          >
                            <span
                              v-if="hasSelectedDescendant(scope)"
                              class="size-1.5 rounded-full bg-primary"
                              data-selected-descendant
                            />
                            {{ scopeChildren(scope)?.length }}
                          </span>
                        </template>
                      </TreeView>
                      <p
                        v-if="!filteredScopes.length"
                        class="px-3 py-4 text-center text-control text-muted-foreground"
                        role="status"
                      >
                        {{ t(scopes.length ? 'admin.users.noMatchingScopes' : 'admin.users.noScopes') }}
                      </p>
                    </div>
                  </template>
                  <FieldDescription id="user-scopes-hint">{{ t('admin.users.scopesHint') }}</FieldDescription>
                </Field>
              </FieldGroup>
            </TabsContent>
            <Alert v-if="editingSelf"><AlertDescription>{{ t('admin.users.selfEdit') }}</AlertDescription></Alert>
            <FieldError
              v-if="formError"
              role="alert"
            >
              {{ formError }}
            </FieldError>
          </DialogBody>
          <DialogFooter>
            <Button
              variant="outline"
              type="button"
              :disabled="saving"
              @click="editing = null"
            >
              {{ t('admin.users.cancel') }}
            </Button>
            <Button
              type="submit"
              :disabled="saving || !formValid"
            >
              <Spinner
                v-if="saving"
                aria-hidden="true"
              />{{ saving ? t('admin.users.saving') : editing === 'new' ? t('admin.users.new') : t('admin.users.save') }}
            </Button>
          </DialogFooter>
        </Tabs>
      </form>
    </BusyDialog>

    <BusyDialog
      :open="Boolean(deleteTarget)"
      size="sm"
      :title="t('admin.users.deleteTitle', { name: deleteTarget?.name ?? t('admin.users.title') })"
      :description="t('admin.users.deleteDescription')"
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
          {{ t('admin.users.cancel') }}
        </Button>
        <Button
          variant="destructive"
          :disabled="deleting"
          @click="remove"
        >
          <Spinner
            v-if="deleting"
            aria-hidden="true"
          />{{ deleting ? t('admin.users.deleting') : t('admin.users.deleteUser') }}
        </Button>
      </DialogFooter>
    </BusyDialog>
  </div>
</template>
