<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  ArchiveRestoreIcon, ArrowLeftIcon, CheckIcon, CopyIcon, EllipsisIcon, FolderSearchIcon, InboxIcon, LinkIcon, MailboxIcon,
  PencilIcon, PlugIcon, PlusIcon, PowerIcon, PowerOffIcon, RefreshCwIcon, Settings2Icon, Trash2Icon, XIcon,
} from '@lucide/vue'
import type { ImapAccount, ImapAccountMode, ImapLocalFolder, ImapMailbox, ImapServer } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { formatFullDate } from '@/utils/format'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/ui/alert'
import { Badge } from '@north-foundry/ui/badge'
import { Button } from '@north-foundry/ui/button'
import { Card, CardContent, CardFooter } from '@north-foundry/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/ui/collapsible'
import { DialogFooter } from '@north-foundry/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@north-foundry/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@north-foundry/ui/field'
import { Input } from '@north-foundry/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@north-foundry/ui/input-group'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/ui/item'
import { Separator } from '@north-foundry/ui/separator'
import { Skeleton } from '@north-foundry/ui/skeleton'
import { Spinner } from '@north-foundry/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/ui/tabs'
import BusyDialog from '@/components/BusyDialog.vue'
import ImapAccountDialogs from '@/features/imap/ImapAccountDialogs.vue'
import ImapFolderDialog from '@/features/imap/ImapFolderDialog.vue'
import ImapServerNotice from '@/features/imap/ImapServerNotice.vue'
import ImapSetupInstructions from '@/features/imap/ImapSetupInstructions.vue'
import { describeRestoration, useImapAccountActions } from '@/features/imap/accountActions'
import { imapConnectionFields, imapSecurityDescription, type ImapConnectionField } from '@/features/imap/security'
import { useCopy } from '@/composables/useCopy'
import { useWorkspace } from '@/features/shell/workspace'
import { ToggleGroup, ToggleGroupItem } from '@north-foundry/ui/toggle-group'

const client = useSandpostClient()
const { t, locale } = useI18n()
const workspace = useWorkspace()
const canMutate = computed(() => Boolean(workspace.user?.value && workspace.user.value.role !== 'viewer'))
let unsubscribeEvents: (() => void) | null = null
const route = useRoute()
const router = useRouter()
const account = ref<ImapAccount | null>(null)
const server = ref<ImapServer | null>(null)
const loading = ref(true)
const error = ref('')
const notFound = ref(false)

const name = ref('')
const mode = ref<ImapAccountMode>('mirror')
const saving = ref(false)
const generalError = ref('')
const toggling = ref(false)
const statusError = ref('')

const folderOpen = ref(false)
const editingFolder = ref<ImapLocalFolder | null>(null)
const folderDeleteTarget = ref<ImapLocalFolder | null>(null)
const deletingFolder = ref(false)
const folderDeleteError = ref('')

const instructionsOpen = ref(false)
const { copied, error: copyError, copy: copyValue } = useCopy<ImapConnectionField['key']>()

const accountId = computed(() => String(route.params.id ?? ''))
const connectionFields = computed(() => {
  locale.value
  return account.value && server.value
    ? imapConnectionFields(server.value, account.value, null).filter((field) => field.key !== 'host' || server.value?.enabled)
    : []
})
const nameDirty = computed(() => Boolean(account.value) && name.value.trim() !== account.value?.name)
const mailboxesDirty = computed(() => {
  if (!account.value) return false
  return mode.value !== account.value.mode
})
const generalDirty = computed(() => nameDirty.value || mailboxesDirty.value)

/**
 * Account tabs: the editable name and mode, the connection details, and the exposed mailboxes.
 */
type AccountTab = 'general' | 'connection' | 'mailboxes'
const activeTab = computed<AccountTab>({
  /**
   * Read the tab from the URL, defaulting to General.
   */
  get: () => route.query.tab === 'connection' || route.query.tab === 'mailboxes' ? route.query.tab : 'general',

  /**
   * Reflect the tab in the URL so reloads and links reopen it.
   */
  set: (tab) => { void router.replace({ query: { ...route.query, tab: tab === 'general' ? undefined : tab } }) },
})

/**
 * The Smart Folders exposed as IMAP mailboxes, with the IMAP name each one uses.
 */
const linkedMailboxes = computed(() => (account.value?.mailboxes ?? []).filter((mailbox) => mailbox.source === 'view'))
const sortedFolders = computed(() => [...(account.value?.folders ?? [])].filter((folder) => folder.kind === 'smart').sort((first, second) => first.name.localeCompare(second.name)))

/**
 * The IMAP mailbox name of each local folder, which may carry a collision suffix.
 */
const folderMailboxNames = computed(() => new Map((account.value?.mailboxes ?? [])
  .filter((mailbox) => mailbox.source === 'folder' && mailbox.folderId)
  .map((mailbox) => [mailbox.folderId!, mailbox.name])))

const actions = useImapAccountActions(client, {
  /**
   * Refresh the displayed account only when the changed record is the one being edited.
   */
  changed: (updated) => { if (updated.id === account.value?.id) show(updated) },

  /**
   * Leave the editor after its account has been deleted.
   */
  deleted: async () => { await router.replace({ name: 'imap' }) },
})

/**
 * Show the server's representation and reset the editors that have no unsaved changes.
 */
function show(updated: ImapAccount, resetEditors = true): void {
  const previous = account.value
  account.value = updated
  if (resetEditors || !previous || name.value.trim() === previous.name) name.value = updated.name
  if (resetEditors || !previous || !mailboxesDirtyAgainst(previous)) {
    mode.value = updated.mode
  }
}

/**
 * Report whether the mode editor differs from a given saved account.
 */
function mailboxesDirtyAgainst(saved: ImapAccount): boolean {
  return mode.value !== saved.mode
}

/**
 * Describe where an exposed mailbox takes its messages from.
 */
function mailboxSource(mailbox: ImapMailbox): string {
  switch (mailbox.source) {
    case 'inbox': return account.value?.mode === 'mirror' ? t('imap.mailboxSource.allReadable') : t('imap.mailboxSource.independentMail')
    case 'trash': return t('imap.mailboxSource.trash')
    case 'view': return t('imap.mailboxSource.smartFolder')
    case 'folder': return t('imap.mailboxSource.localFolder')
  }
}

/**
 * Load the account and the IMAP service details.
 */
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  notFound.value = false
  try {
    const [loadedServer, loadedAccount] = await Promise.all([client.imap.server(), client.imap.get(accountId.value)])
    server.value = loadedServer
    show(loadedAccount)
  } catch (failure) {
    const message = describeError(failure, t('imap.errors.loadAccount'))
    if (/not found/i.test(message)) notFound.value = true
    else error.value = message
  } finally {
    loading.value = false
  }
}

/**
 * Refresh the exposed mailboxes after Smart Folders change, keeping unsaved edits.
 */
async function refreshQuietly(): Promise<void> {
  if (!account.value) return
  try {
    show(await client.imap.get(account.value.id), false)
  } catch { /*
   * The previous preview stays visible; the next explicit action reports errors.
   */ }
}

/**
 * Save the changed name and mode in one update; renaming never affects mail clients, and a mode
 * change preserves the account's local folder state.
 */
async function saveGeneral(): Promise<void> {
  if (!canMutate.value || !account.value || saving.value || !generalDirty.value || !name.value.trim()) return
  saving.value = true
  generalError.value = ''
  try {
    const updated = await client.imap.update(account.value.id, {
      ...(nameDirty.value ? { name: name.value.trim() } : {}),
      ...(mailboxesDirty.value ? { mode: mode.value } : {}),
    })
    show(updated)
  } catch (failure) {
    generalError.value = describeError(failure, t(mailboxesDirty.value ? 'imap.errors.saveMode' : 'imap.errors.renameAccount'))
  } finally {
    saving.value = false
  }
}

/**
 * Return the General tab to the saved name and mode.
 */
function resetGeneral(): void {
  if (!account.value) return
  name.value = account.value.name
  mode.value = account.value.mode
  generalError.value = ''
}

/**
 * Enable or disable the account; disabling signs its mail clients out at once.
 */
async function toggle(): Promise<void> {
  if (!canMutate.value || !account.value || toggling.value) return
  toggling.value = true
  statusError.value = ''
  try {
    show(await client.imap.update(account.value.id, { enabled: !account.value.enabled }), false)
  } catch (failure) {
    statusError.value = describeError(failure, t('imap.errors.updateAccount'))
  } finally {
    toggling.value = false
  }
}

/**
 * Open the local folder editor, empty or for an existing folder.
 */
function editFolder(folder: ImapLocalFolder | null): void {
  if (!canMutate.value || account.value?.mode !== 'independent' || folder && folder.kind !== 'smart') return
  editingFolder.value = folder
  folderOpen.value = true
}

/**
 * Delete the confirmed local folder; Sandpost mail and Smart Folders are untouched.
 */
async function deleteFolder(): Promise<void> {
  const target = folderDeleteTarget.value
  if (!canMutate.value || !account.value || !target || account.value.mode !== 'independent' || target.kind !== 'smart' || deletingFolder.value) return
  deletingFolder.value = true
  folderDeleteError.value = ''
  try {
    await client.imap.folders.delete(account.value.id, target.id)
    folderDeleteTarget.value = null
    await refreshQuietly()
  } catch (failure) {
    folderDeleteError.value = describeError(failure, t('imap.errors.deleteFolder'))
  } finally {
    deletingFolder.value = false
  }
}

/**
 * Copy one connection value and briefly confirm it inline.
 */
async function copy(field: ImapConnectionField): Promise<void> {
  await copyValue(field.value, field.key)
}

watch(() => account.value?.mode, (mode) => {
  if (mode !== 'independent') { folderOpen.value = false; folderDeleteTarget.value = null }
})
watch(accountId, (id, previous) => { if (id && id !== previous) void load() })

/**
 * Ignore attempts to deselect the saved mode.
 */
function setMode(value: unknown): void {
  if (!canMutate.value) return
  if (value === 'mirror' || value === 'independent') mode.value = value
}
onMounted(() => {
  void load()
  unsubscribeEvents = workspace.onMailEvent((event) => { if (event.type !== 'disconnected') void refreshQuietly() })
})
onBeforeUnmount(() => unsubscribeEvents?.())
</script>

<template>
  <section class="h-full overflow-y-auto" aria-labelledby="imap-account-title">
    <div class="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6 lg:h-full">
      <Button as-child variant="ghost" size="sm" class="w-fit">
        <RouterLink :to="{ name: 'imap' }"><ArrowLeftIcon />{{ t('imap.accounts.title') }}</RouterLink>
      </Button>

      <div v-if="loading" class="flex flex-col gap-4">
        <Skeleton class="h-7 w-56" />
        <Skeleton class="h-40 w-full" />
        <Skeleton class="h-56 w-full" />
      </div>
      <Empty v-else-if="notFound" variant="outline">
        <EmptyHeader>
          <EmptyMedia variant="icon"><MailboxIcon /></EmptyMedia>
          <EmptyTitle>{{ t('imap.account.notFoundTitle') }}</EmptyTitle>
          <EmptyDescription>{{ t('imap.account.notFoundDescription') }}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button as-child variant="outline"><RouterLink :to="{ name: 'imap' }">{{ t('imap.account.backToAccounts') }}</RouterLink></Button></EmptyContent>
      </Empty>
      <Alert v-else-if="error" variant="destructive" role="alert">
        <AlertDescription>{{ error }}</AlertDescription>
        <AlertAction><Button variant="outline" size="sm" @click="load">{{ t('imap.common.retry') }}</Button></AlertAction>
      </Alert>
      <template v-else-if="account && server">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 flex-col gap-1">
            <div class="flex items-center gap-2">
              <h1 id="imap-account-title" class="truncate text-lg font-semibold tracking-tight">{{ account.name }}</h1>
              <Badge :variant="account.enabled ? 'secondary' : 'outline'">{{ account.enabled ? t('imap.accounts.active') : t('imap.accounts.disabled') }}</Badge>
            </div>
            <p class="text-sm text-muted-foreground">
              {{ t('imap.account.createdAt', { date: formatFullDate(account.createdAt) }) }} · {{ account.lastUsedAt ? t('imap.account.lastUsedAt', { date: formatFullDate(account.lastUsedAt) }) : t('imap.account.neverUsed') }}
            </p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button v-if="canMutate" variant="ghost" size="icon-sm" :aria-label="t('imap.account.moreActions')" :disabled="toggling">
                <Spinner v-if="toggling" aria-hidden="true" />
                <EllipsisIcon v-else />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-60">
              <DropdownMenuGroup>
                <DropdownMenuItem @select="actions.confirmRegenerate(account)"><RefreshCwIcon />{{ t('imap.dialogs.regenerate') }}…</DropdownMenuItem>
                <DropdownMenuItem @select="actions.confirmRestore(account)"><ArchiveRestoreIcon />{{ t('imap.dialogs.restore') }}…</DropdownMenuItem>
                <DropdownMenuItem @select="toggle"><component :is="account.enabled ? PowerOffIcon : PowerIcon" />{{ account.enabled ? t('imap.accounts.disable') : t('imap.accounts.enable') }}</DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem variant="destructive" @select="actions.confirmDelete(account)"><Trash2Icon />{{ t('imap.dialogs.deleteAccount') }}…</DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ImapServerNotice :server="server" />
        <Alert v-if="!account.enabled" role="status">
          <PowerOffIcon />
          <AlertDescription>{{ t('imap.account.disabledDescription') }}</AlertDescription>
        </Alert>
        <Alert v-if="statusError" variant="destructive" role="alert"><AlertDescription>{{ statusError }}</AlertDescription></Alert>
        <Alert v-if="actions.restoreResult.value" role="status">
          <ArchiveRestoreIcon />
          <AlertDescription>{{ describeRestoration(actions.restoreResult.value.restored) }}</AlertDescription>
          <AlertAction>
            <Button variant="ghost" size="icon-xs" :aria-label="t('imap.common.dismiss')" @click="actions.restoreResult.value = null"><XIcon /></Button>
          </AlertAction>
        </Alert>

        <Card class="lg:min-h-0 lg:flex-1">
          <CardContent class="flex min-h-0 flex-1 flex-col">
            <Tabs variant="border" v-model="activeTab" class="min-h-0 flex-1 gap-0">
              <TabsList class="shrink-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none]" :aria-label="t('imap.account.sections')">
                <TabsTrigger value="general">
                  <Settings2Icon aria-hidden="true" />{{ t('imap.account.tab.general') }}
                  <span v-if="generalDirty" class="size-1.5 rounded-full bg-primary" :title="t('admin.scopes.unsavedTab')" />
                </TabsTrigger>
                <TabsTrigger value="connection">
                  <PlugIcon aria-hidden="true" />{{ t('imap.account.connectionTitle') }}
                </TabsTrigger>
                <TabsTrigger value="mailboxes">
                  <InboxIcon aria-hidden="true" />{{ t('imap.account.tab.mailboxes') }}
                  <Badge variant="secondary" class="tabular-nums">{{ account.mailboxes.length }}</Badge>
                </TabsTrigger>
              </TabsList>

              <div class="-mx-4 min-h-0 flex-1 px-4 pt-6 pb-1 lg:overflow-y-auto">
                <TabsContent value="general">
                  <form id="imap-account-general-form" class="flex flex-col gap-6" @submit.prevent="saveGeneral">
                    <FieldGroup>
                      <Field :data-disabled="saving" :data-invalid="Boolean(generalError) && nameDirty">
                        <FieldLabel for="imap-account-edit-name">{{ t('imap.common.name') }}</FieldLabel>
                        <Input id="imap-account-edit-name" v-model="name" required maxlength="100" autocomplete="off" :disabled="!canMutate || saving" :aria-invalid="Boolean(generalError) && nameDirty" />
                        <FieldDescription>{{ t('imap.account.nameDescription') }}</FieldDescription>
                      </Field>
                      <Field :data-disabled="saving">
                        <FieldLabel>{{ t('imap.account.mode') }}</FieldLabel>
                        <ToggleGroup v-if="canMutate" :model-value="mode" @update:model-value="setMode" type="single" :disabled="saving" :aria-label="t('imap.account.mode')">
                          <ToggleGroupItem value="mirror">{{ t('imap.account.mirror') }}</ToggleGroupItem>
                          <ToggleGroupItem value="independent">{{ t('imap.account.independent') }}</ToggleGroupItem>
                        </ToggleGroup>
                        <FieldDescription>{{ t('imap.account.modeDescription') }}</FieldDescription>
                        <FieldDescription>{{ t('imap.account.modeSecurityDescription') }}</FieldDescription>
                      </Field>
                    </FieldGroup>
                    <FieldSet>
                      <FieldLegend variant="label">{{ t('imap.account.deletingTitle') }}</FieldLegend>
                      <FieldDescription>
                        {{ account.mode === 'mirror' ? t('imap.account.deletingMirrorDescription') : t('imap.account.deletingIndependentDescription') }}
                      </FieldDescription>
                    </FieldSet>
                    <FieldError v-if="generalError" role="alert">{{ generalError }}</FieldError>
                  </form>
                </TabsContent>

                <TabsContent value="connection" class="flex flex-col gap-4">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <p class="min-w-0 flex-1 text-sm text-muted-foreground">{{ server.enabled ? imapSecurityDescription(server.security) : t('imap.account.connectionDisabled') }}</p>
                    <Button v-if="canMutate" variant="outline" size="sm" @click="actions.confirmRegenerate(account)"><RefreshCwIcon />{{ t('imap.dialogs.regenerate') }}…</Button>
                  </div>
                  <FieldGroup class="grid sm:grid-cols-2">
                    <Field v-for="field in connectionFields" :key="field.key">
                      <FieldLabel :for="`imap-connection-${field.key}`">{{ field.label }}</FieldLabel>
                      <InputGroup>
                        <InputGroupInput
                          :id="`imap-connection-${field.key}`"
                          :model-value="field.value"
                          readonly
                          class="font-mono"
                          autocomplete="off"
                          spellcheck="false"
                          :aria-describedby="field.key === 'password' ? 'imap-connection-password-hint' : undefined"
                          @focus="($event.target as HTMLInputElement).select()"
                        />
                        <InputGroupAddon v-if="field.key !== 'password'" align="inline-end">
                          <InputGroupButton size="icon-xs" :aria-label="t('imap.credentials.copyField', { field: field.label.toLowerCase() })" @click="copy(field)">
                            <CheckIcon v-if="copied === field.key" class="text-success" />
                            <CopyIcon v-else />
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                      <FieldDescription v-if="field.key === 'password'" id="imap-connection-password-hint">{{ t('imap.account.passwordDescription') }}</FieldDescription>
                    </Field>
                  </FieldGroup>
                  <FieldError v-if="copyError" role="alert">{{ copyError }}</FieldError>
                  <Collapsible v-model:open="instructionsOpen">
                    <CollapsibleTrigger as-child>
                      <Button variant="ghost" size="sm" class="w-fit">{{ instructionsOpen ? t('imap.account.hideInstructions') : t('imap.account.showInstructions') }}</Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent class="flex flex-col gap-3">
                      <ImapSetupInstructions :server="server" :username="account.username" />
                    </CollapsibleContent>
                  </Collapsible>
                </TabsContent>

                <TabsContent value="mailboxes" class="flex flex-col gap-6">
                  <FieldSet v-if="account.mode === 'mirror'" class="min-w-0">
                    <FieldLegend variant="label" class="flex items-center gap-2"><LinkIcon class="size-4 text-muted-foreground" aria-hidden="true" />{{ t('imap.account.linkedFolders') }}</FieldLegend>
                    <FieldDescription>{{ t('imap.account.linkedFoldersDescription') }}</FieldDescription>
                    <p v-if="!linkedMailboxes.length" class="text-sm text-muted-foreground">{{ t('imap.account.noLinkedFolders') }}</p>
                    <ItemGroup v-else>
                      <Item v-for="mailbox in linkedMailboxes" :key="mailbox.viewId ?? mailbox.name" size="xs" variant="muted">
                        <ItemMedia><FolderSearchIcon /></ItemMedia>
                        <ItemContent>
                          <ItemTitle class="font-mono">{{ mailbox.name }}</ItemTitle>
                        </ItemContent>
                      </Item>
                    </ItemGroup>
                  </FieldSet>

                  <FieldSet v-if="account.mode === 'independent'" class="min-w-0">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="flex min-w-0 flex-1 flex-col gap-1">
                        <FieldLegend variant="label" class="flex items-center gap-2"><MailboxIcon class="size-4 text-muted-foreground" aria-hidden="true" />{{ t('imap.account.independentFolders') }}</FieldLegend>
                        <FieldDescription>{{ t('imap.account.independentFoldersDescription') }}</FieldDescription>
                      </div>
                      <Button v-if="canMutate" variant="outline" size="sm" @click="editFolder(null)"><PlusIcon />{{ t('imap.account.addSmartFolder') }}</Button>
                    </div>
                    <p v-if="!sortedFolders.length" class="text-sm text-muted-foreground">{{ t('imap.account.noIndependentFolders') }}</p>
                    <ItemGroup v-else>
                      <Item
                        v-for="folder in sortedFolders"
                        :key="folder.id"
                        size="sm"
                        variant="muted"
                        :class="canMutate && 'cursor-pointer'"
                        @click="canMutate && editFolder(folder)"
                      >
                        <ItemContent>
                          <ItemTitle class="font-mono">{{ folderMailboxNames.get(folder.id) ?? folder.name }}</ItemTitle>
                          <ItemDescription class="truncate font-mono" :title="folder.filter">{{ folder.filter || t('imap.mailboxSource.allReadable') }}</ItemDescription>
                        </ItemContent>
                        <ItemActions v-if="canMutate" @click.stop>
                          <DropdownMenu>
                            <DropdownMenuTrigger as-child>
                              <Button variant="ghost" size="icon-sm" :aria-label="t('imap.account.folderActions', { folder: folder.name })"><EllipsisIcon /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" class="w-48">
                              <DropdownMenuGroup>
                                <DropdownMenuItem @select="editFolder(folder)"><PencilIcon />{{ t('common.editMenu') }}</DropdownMenuItem>
                              </DropdownMenuGroup>
                              <DropdownMenuSeparator />
                              <DropdownMenuGroup>
                                <DropdownMenuItem variant="destructive" @select="folderDeleteError = ''; folderDeleteTarget = folder"><Trash2Icon />{{ t('common.deleteMenu') }}</DropdownMenuItem>
                              </DropdownMenuGroup>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </ItemActions>
                      </Item>
                    </ItemGroup>
                  </FieldSet>

                  <Separator />

                  <FieldSet class="min-w-0">
                    <FieldLegend variant="label" class="flex items-center gap-2"><InboxIcon class="size-4 text-muted-foreground" aria-hidden="true" />{{ t('imap.account.exposedMailboxes') }}</FieldLegend>
                    <FieldDescription>{{ t('imap.account.exposedMailboxesDescription') }}</FieldDescription>
                    <ul class="flex flex-col divide-y rounded-lg border" :aria-label="t('imap.account.exposedMailboxes')">
                      <li v-for="mailbox in account.mailboxes" :key="`${mailbox.source}:${mailbox.name}`" class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
                        <span class="truncate font-mono">{{ mailbox.name }}</span>
                        <span class="truncate text-xs text-muted-foreground">{{ mailboxSource(mailbox) }}</span>
                      </li>
                    </ul>
                  </FieldSet>
                </TabsContent>
              </div>
            </Tabs>
          </CardContent>
          <CardFooter v-if="canMutate && (activeTab === 'general' || generalDirty)">
            <span v-if="activeTab !== 'general'" class="text-xs text-muted-foreground">{{ t('imap.account.unsavedElsewhere') }}</span>
            <div class="ml-auto flex gap-2">
              <Button v-if="generalDirty" variant="ghost" type="button" :disabled="saving" @click="resetGeneral">{{ t('imap.common.discardChanges') }}</Button>
              <Button
                :type="activeTab === 'general' ? 'submit' : 'button'"
                form="imap-account-general-form"
                :disabled="saving || !generalDirty || !name.trim()"
                @click="activeTab !== 'general' && saveGeneral()"
              >
                <Spinner v-if="saving" aria-hidden="true" />{{ saving ? t('imap.common.saving') : t('imap.account.saveChanges') }}
              </Button>
            </div>
          </CardFooter>
        </Card>
      </template>
    </div>

    <ImapFolderDialog
      v-if="canMutate && account?.mode === 'independent'"
      v-model:open="folderOpen"
      :account-id="account.id"
      :folder="editingFolder"
      @saved="refreshQuietly"
    />
    <BusyDialog v-if="canMutate"
      :open="Boolean(folderDeleteTarget)"
      :title="t('imap.account.deleteFolderTitle', { folder: folderDeleteTarget?.name ?? t('imap.account.folder') })"
      :description="t('imap.account.deleteFolderDescription')"
      :busy="deletingFolder"
      @update:open="!$event && (folderDeleteTarget = null)"
    >
      <FieldError v-if="folderDeleteError" role="alert">{{ folderDeleteError }}</FieldError>
      <DialogFooter>
        <Button variant="outline" :disabled="deletingFolder" @click="folderDeleteTarget = null">{{ t('imap.common.cancel') }}</Button>
        <Button variant="destructive" :disabled="deletingFolder" @click="deleteFolder">
          <Spinner v-if="deletingFolder" aria-hidden="true" />{{ deletingFolder ? t('imap.common.deleting') : t('imap.account.deleteFolderAction') }}
        </Button>
      </DialogFooter>
    </BusyDialog>
    <ImapAccountDialogs v-if="canMutate" :actions="actions" />
  </section>
</template>
