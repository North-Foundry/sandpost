<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  CheckIcon, CopyIcon, EllipsisIcon, FolderSearchIcon, InboxIcon, LinkIcon, MailboxIcon, PencilIcon, PlugIcon, PlusIcon, PowerOffIcon,
  RefreshCwIcon, Settings2Icon, Trash2Icon
} from '@lucide/vue'
import type { ImapAccount, ImapAccountMode, ImapLocalFolder, ImapMailbox, ImapServer } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { formatFullDate } from '@/utils/format'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { ChoiceCard } from '@north-foundry/web-ui/choice-card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@north-foundry/web-ui/input-group'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@north-foundry/web-ui/item'
import { RadioGroup } from '@north-foundry/web-ui/radio-group'
import { Separator } from '@north-foundry/web-ui/separator'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import BusyDialog from '@/components/BusyDialog.vue'
import ImapFolderForm from '@/features/imap/ImapFolderForm.vue'
import ImapSetupInstructions from '@/features/imap/ImapSetupInstructions.vue'
import { imapConnectionFields, imapSecurityDescription, type ImapConnectionField } from '@/features/imap/security'
import { useCopy } from '@/composables/useCopy'
import { useWorkspace } from '@/features/shell/workspace'

/**
 * Edit one IMAP account: its name and mode, connection details, and exposed mailboxes.
 */
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  /**
   * The saved account being edited; it stays after closing, until another one opens.
   */
  account: ImapAccount | null,
  server: ImapServer
}>()
const emit = defineEmits<{
  /**
   * Return the server's latest representation to the account list.
   */
  (event: 'changed', account: ImapAccount): void,

  /**
   * Ask the owning page to confirm replacing the account password.
   */
  (event: 'regenerate', account: ImapAccount): void
}>()
const client = useSandpostClient()
const { t, locale } = useI18n()
const workspace = useWorkspace()
const canMutate = computed(() => Boolean(workspace.user.value && workspace.user.value.role !== 'viewer'))
let unsubscribeEvents: (() => void) | null = null

const activeTab = ref<'general' | 'connection' | 'mailboxes'>('general')
const name = ref('')
const mode = ref<ImapAccountMode>('mirror')
const saving = ref(false)
const generalError = ref('')

const folderOpen = ref(false)
const editingFolder = ref<ImapLocalFolder | null>(null)
const folderSaving = ref(false)
const folderValid = ref(false)
const mailboxesPanel = ref<HTMLElement | null>(null)
const folderDeleteTarget = ref<ImapLocalFolder | null>(null)
const deletingFolder = ref(false)
const folderDeleteError = ref('')

const instructionsOpen = ref(false)
const { copied, error: copyError, copy: copyValue } = useCopy<ImapConnectionField['key']>()

const busy = computed(() => saving.value || folderSaving.value)
const connectionFields = computed(() => {
  void locale.value
  return props.account
    ? imapConnectionFields(props.server, props.account, null).filter((field) => field.key !== 'host' || props.server.enabled)
    : []
})
const nameDirty = computed(() => Boolean(props.account) && name.value.trim() !== props.account?.name)
const modeDirty = computed(() => Boolean(props.account) && mode.value !== props.account?.mode)
const generalDirty = computed(() => nameDirty.value || modeDirty.value)

/**
 * Whether the footer belongs to the folder form, which is shown in place of the mailbox lists.
 */
const folderFooter = computed(() => folderOpen.value && activeTab.value === 'mailboxes')

/**
 * The Smart Folders exposed as IMAP mailboxes, with the IMAP name each one uses.
 */
const linkedMailboxes = computed(() => (props.account?.mailboxes ?? []).filter((mailbox) => mailbox.source === 'view'))
const sortedFolders = computed(() => [...(props.account?.folders ?? [])].filter((folder) => folder.kind === 'smart').sort((first, second) => first.name.localeCompare(second.name)))

/**
 * The IMAP mailbox name of each local folder, which may carry a collision suffix.
 */
const folderMailboxNames = computed(() => new Map((props.account?.mailboxes ?? [])
  .filter((mailbox) => mailbox.source === 'folder' && mailbox.folderId)
  .map((mailbox) => [mailbox.folderId!, mailbox.name])))

/**
 * Describe where an exposed mailbox takes its messages from.
 */
function mailboxSource(mailbox: ImapMailbox): string {
  switch (mailbox.source) {
    case 'inbox': return props.account?.mode === 'mirror' ? t('imap.mailboxSource.allReadable') : t('imap.mailboxSource.independentMail')
    case 'trash': return t('imap.mailboxSource.trash')
    case 'view': return t('imap.mailboxSource.smartFolder')
    case 'folder': return t('imap.mailboxSource.localFolder')
  }
}

/**
 * Refresh the exposed mailboxes after folders or mail change, keeping unsaved edits.
 */
async function refreshQuietly(): Promise<void> {
  if (!open.value || !props.account) return
  try {
    emit('changed', await client.imap.get(props.account.id))
  }
  catch { /*
   * The previous preview stays visible; the next explicit action reports errors.
   */ }
}

/**
 * Save the changed name and mode in one update, then close unless a folder draft is still open.
 */
async function saveGeneral(): Promise<void> {
  if (!canMutate.value || !props.account || busy.value || !name.value.trim()) return
  if (generalDirty.value) {
    saving.value = true
    generalError.value = ''
    try {
      const updated = await client.imap.update(props.account.id, {
        ...(nameDirty.value ? { name: name.value.trim() } : {}),
        ...(modeDirty.value ? { mode: mode.value } : {})
      })
      emit('changed', updated)
      if (updated.mode !== 'independent') folderOpen.value = false
    }
    catch (failure) {
      generalError.value = describeError(failure, t(modeDirty.value ? 'imap.errors.saveMode' : 'imap.errors.renameAccount'))
      activeTab.value = 'general'
      return
    }
    finally {
      saving.value = false
    }
  }
  if (folderOpen.value) activeTab.value = 'mailboxes'
  else open.value = false
}

/**
 * Show the folder form in place of the mailbox lists, empty or for an existing folder.
 */
function editFolder(folder: ImapLocalFolder | null): void {
  if (!canMutate.value || props.account?.mode !== 'independent' || folder && folder.kind !== 'smart') return
  editingFolder.value = folder
  folderOpen.value = true
}

/**
 * Return to the mailbox lists and keep keyboard focus inside them.
 */
async function closeFolder(): Promise<void> {
  folderOpen.value = false
  await nextTick()
  mailboxesPanel.value?.querySelector?.<HTMLElement>('button')?.focus()
}

/**
 * Show the saved folder in the lists.
 */
async function folderSaved(): Promise<void> {
  await closeFolder()
  await refreshQuietly()
}

/**
 * Delete the confirmed local folder; Sandpost mail and Smart Folders are untouched.
 */
async function deleteFolder(): Promise<void> {
  const target = folderDeleteTarget.value
  if (!canMutate.value || !props.account || !target || props.account.mode !== 'independent' || target.kind !== 'smart' || deletingFolder.value) return
  deletingFolder.value = true
  folderDeleteError.value = ''
  try {
    await client.imap.folders.delete(props.account.id, target.id)
    folderDeleteTarget.value = null
    await refreshQuietly()
  }
  catch (failure) {
    folderDeleteError.value = describeError(failure, t('imap.errors.deleteFolder'))
  }
  finally {
    deletingFolder.value = false
  }
}

/**
 * Copy one connection value and briefly confirm it inline.
 */
async function copy(field: ImapConnectionField): Promise<void> {
  await copyValue(field.value, field.key)
}

/*
 * Start from the saved account whenever the dialog opens or moves to another account. Closing leaves
 * the content as it is, since it is still visible while the dialog fades out.
 */
watch(() => open.value ? props.account?.id : undefined, (id) => {
  folderDeleteTarget.value = null
  if (!id) return
  activeTab.value = 'general'
  name.value = props.account?.name ?? ''
  mode.value = props.account?.mode ?? 'mirror'
  generalError.value = ''
  folderOpen.value = false
  instructionsOpen.value = false
}, { immediate: true })

/*
 * Adopt changes made elsewhere in the fields that have no unsaved edit.
 */
watch(() => props.account, (account, previous) => {
  if (!account || account.id !== previous?.id) return
  if (name.value.trim() === previous.name) name.value = account.name
  if (mode.value === previous.mode) mode.value = account.mode
  if (account.mode !== 'independent') { folderOpen.value = false; folderDeleteTarget.value = null }
})

/*
 * A folder form removed while saving can no longer report that it finished.
 */
watch(folderOpen, (isOpen) => { if (!isOpen) folderSaving.value = false })

onMounted(() => {
  unsubscribeEvents = workspace.onMailEvent((event) => { if (event.type !== 'disconnected') void refreshQuietly() })
})
onBeforeUnmount(() => unsubscribeEvents?.())
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="canMutate ? t('imap.account.editTitle', { account: account?.name ?? '' }) : account?.name ?? ''"
    :description="account ? `${t('imap.account.createdAt', { date: formatFullDate(account.createdAt) })} · ${account.lastUsedAt ? t('imap.account.lastUsedAt', { date: formatFullDate(account.lastUsedAt) }) : t('imap.account.neverUsed')}` : ''"
    :busy="busy"
  >
    <template v-if="account">
      <Tabs
        v-model="activeTab"
        variant="border"
        class="contents"
      >
        <TabsList
          class="shrink-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
          :aria-label="t('imap.account.sections')"
        >
          <TabsTrigger value="general">
            <Settings2Icon aria-hidden="true" />{{ t('imap.account.tab.general') }}
            <span
              v-if="generalError"
              class="size-1.5 rounded-full bg-destructive"
              :title="t('common.invalidTab')"
            />
          </TabsTrigger>
          <TabsTrigger value="connection">
            <PlugIcon aria-hidden="true" />{{ t('imap.account.connectionTitle') }}
          </TabsTrigger>
          <TabsTrigger value="mailboxes">
            <InboxIcon aria-hidden="true" />{{ t('imap.account.tab.mailboxes') }}
            <Badge
              variant="secondary"
              class="tabular-nums"
            >
              {{ account.mailboxes.length }}
            </Badge>
          </TabsTrigger>
        </TabsList>
        <DialogBody>
          <TabsContent value="general">
            <form
              id="imap-account-general-form"
              class="flex flex-col gap-6"
              @submit.prevent="saveGeneral"
            >
              <FieldGroup>
                <Field
                  :data-disabled="saving"
                  :data-invalid="Boolean(generalError) && nameDirty"
                >
                  <FieldLabel for="imap-account-edit-name">{{ t('imap.common.name') }}</FieldLabel>
                  <Input
                    id="imap-account-edit-name"
                    v-model="name"
                    required
                    maxlength="100"
                    autocomplete="off"
                    :disabled="!canMutate || saving"
                    :aria-invalid="Boolean(generalError) && nameDirty"
                  />
                  <FieldDescription>{{ t('imap.account.nameDescription') }}</FieldDescription>
                </Field>
                <FieldSet>
                  <FieldLegend variant="label">{{ t('imap.account.mode') }}</FieldLegend>
                  <RadioGroup
                    v-model="mode"
                    :disabled="!canMutate || saving"
                    :aria-label="t('imap.account.mode')"
                  >
                    <ChoiceCard
                      value="mirror"
                      :title="t('imap.account.mirror')"
                      :description="t('imap.account.mirrorDescription')"
                    />
                    <ChoiceCard
                      value="independent"
                      :title="t('imap.account.independent')"
                      :description="t('imap.account.independentDescription')"
                    />
                  </RadioGroup>
                  <FieldDescription>{{ t('imap.account.modeDescription') }}</FieldDescription>
                  <FieldDescription>{{ t('imap.account.modeSecurityDescription') }}</FieldDescription>
                </FieldSet>
              </FieldGroup>
              <FieldSet>
                <FieldLegend variant="label">{{ t('imap.account.deletingTitle') }}</FieldLegend>
                <FieldDescription>
                  {{ account.mode === 'mirror' ? t('imap.account.deletingMirrorDescription') : t('imap.account.deletingIndependentDescription') }}
                </FieldDescription>
              </FieldSet>
              <FieldError
                v-if="generalError"
                role="alert"
              >
                {{ generalError }}
              </FieldError>
            </form>
          </TabsContent>

          <TabsContent
            value="connection"
            class="flex flex-col gap-4"
          >
            <Alert
              v-if="!account.enabled"
              role="status"
            >
              <PowerOffIcon />
              <AlertDescription>{{ t('imap.account.disabledDescription') }}</AlertDescription>
            </Alert>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <p class="min-w-0 flex-1 text-control text-muted-foreground">{{ server.enabled ? imapSecurityDescription(server.security) : t('imap.account.connectionDisabled') }}</p>
              <Button
                v-if="canMutate"
                variant="outline"
                size="sm"
                @click="emit('regenerate', account)"
              >
                <RefreshCwIcon />{{ t('imap.dialogs.regenerate') }}…
              </Button>
            </div>
            <FieldGroup class="grid sm:grid-cols-2">
              <Field
                v-for="field in connectionFields"
                :key="field.key"
              >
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
                  <InputGroupAddon
                    v-if="field.key !== 'password'"
                    align="inline-end"
                  >
                    <InputGroupButton
                      size="icon-xs"
                      :aria-label="t('imap.credentials.copyField', { field: field.label.toLowerCase() })"
                      @click="copy(field)"
                    >
                      <CheckIcon
                        v-if="copied === field.key"
                        class="text-success"
                      />
                      <CopyIcon v-else />
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
                <FieldDescription
                  v-if="field.key === 'password'"
                  id="imap-connection-password-hint"
                >
                  {{ t('imap.account.passwordDescription') }}
                </FieldDescription>
              </Field>
            </FieldGroup>
            <FieldError
              v-if="copyError"
              role="alert"
            >
              {{ copyError }}
            </FieldError>
            <Collapsible v-model:open="instructionsOpen">
              <CollapsibleTrigger>{{ t('imap.account.instructions') }}</CollapsibleTrigger>
              <CollapsibleContent class="flex flex-col gap-3">
                <ImapSetupInstructions
                  :server="server"
                  :username="account.username"
                />
              </CollapsibleContent>
            </Collapsible>
          </TabsContent>

          <TabsContent
            value="mailboxes"
            force-mount
            class="data-[state=inactive]:hidden"
          >
            <ImapFolderForm
              v-if="folderOpen"
              id="imap-folder-form"
              v-model:saving="folderSaving"
              v-model:valid="folderValid"
              :account-id="account.id"
              :folder="editingFolder"
              @saved="folderSaved"
            />
            <div
              v-else
              ref="mailboxesPanel"
              class="flex flex-col gap-6"
            >
              <Alert
                v-if="modeDirty"
                role="status"
              >
                <AlertDescription>{{ t('imap.account.modeUnsaved') }}</AlertDescription>
              </Alert>
              <FieldSet
                v-if="account.mode === 'mirror'"
                class="min-w-0"
              >
                <FieldLegend
                  variant="label"
                  class="flex items-center gap-2"
                >
                  <LinkIcon
                    class="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />{{ t('imap.account.linkedFolders') }}
                </FieldLegend>
                <FieldDescription>{{ t('imap.account.linkedFoldersDescription') }}</FieldDescription>
                <p
                  v-if="!linkedMailboxes.length"
                  class="text-control text-muted-foreground"
                >
                  {{ t('imap.account.noLinkedFolders') }}
                </p>
                <ItemGroup v-else>
                  <Item
                    v-for="mailbox in linkedMailboxes"
                    :key="mailbox.viewId ?? mailbox.name"
                    size="xs"
                    variant="muted"
                  >
                    <ItemMedia><FolderSearchIcon /></ItemMedia>
                    <ItemContent>
                      <ItemTitle class="font-mono">{{ mailbox.name }}</ItemTitle>
                    </ItemContent>
                  </Item>
                </ItemGroup>
              </FieldSet>

              <FieldSet
                v-if="account.mode === 'independent'"
                class="min-w-0"
              >
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <FieldLegend
                      variant="label"
                      class="flex items-center gap-2"
                    >
                      <MailboxIcon
                        class="size-4 text-muted-foreground"
                        aria-hidden="true"
                      />{{ t('imap.account.independentFolders') }}
                    </FieldLegend>
                    <FieldDescription>{{ t('imap.account.independentFoldersDescription') }}</FieldDescription>
                    <FieldDescription v-if="canMutate">{{ t('imap.account.foldersImmediate') }}</FieldDescription>
                  </div>
                  <Button
                    v-if="canMutate"
                    variant="outline"
                    size="sm"
                    @click="editFolder(null)"
                  >
                    <PlusIcon />{{ t('imap.account.addSmartFolder') }}
                  </Button>
                </div>
                <p
                  v-if="!sortedFolders.length"
                  class="text-control text-muted-foreground"
                >
                  {{ t('imap.account.noIndependentFolders') }}
                </p>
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
                      <ItemDescription
                        class="truncate font-mono"
                        :title="folder.filter"
                      >
                        {{ folder.filter || t('imap.mailboxSource.allReadable') }}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions
                      v-if="canMutate"
                      @click.stop
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger as-child>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            :aria-label="t('imap.account.folderActions', { folder: folder.name })"
                          >
                            <EllipsisIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          class="w-48"
                        >
                          <DropdownMenuGroup>
                            <DropdownMenuItem @select="editFolder(folder)"><PencilIcon />{{ t('common.editMenu') }}</DropdownMenuItem>
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuGroup>
                            <DropdownMenuItem
                              variant="destructive"
                              @select="folderDeleteError = ''; folderDeleteTarget = folder"
                            >
                              <Trash2Icon />{{ t('common.deleteMenu') }}
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </ItemActions>
                  </Item>
                </ItemGroup>
              </FieldSet>

              <Separator />

              <FieldSet class="min-w-0">
                <FieldLegend
                  variant="label"
                  class="flex items-center gap-2"
                >
                  <InboxIcon
                    class="size-4 text-muted-foreground"
                    aria-hidden="true"
                  />{{ t('imap.account.exposedMailboxes') }}
                </FieldLegend>
                <FieldDescription>{{ t('imap.account.exposedMailboxesDescription') }}</FieldDescription>
                <ul
                  class="flex flex-col divide-y rounded border"
                  :aria-label="t('imap.account.exposedMailboxes')"
                >
                  <li
                    v-for="mailbox in account.mailboxes"
                    :key="`${mailbox.source}:${mailbox.name}`"
                    class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2 text-control"
                  >
                    <span class="truncate font-mono">{{ mailbox.name }}</span>
                    <span class="truncate text-micro text-muted-foreground">{{ mailboxSource(mailbox) }}</span>
                  </li>
                </ul>
              </FieldSet>
            </div>
          </TabsContent>
        </DialogBody>
        <DialogFooter>
          <template v-if="folderFooter">
            <Button
              key="folder-back"
              variant="outline"
              type="button"
              :disabled="busy"
              @click="closeFolder"
            >
              {{ t('imap.account.backToFolders') }}
            </Button>
            <Button
              key="folder-save"
              type="submit"
              form="imap-folder-form"
              :disabled="busy || !folderValid"
            >
              <Spinner
                v-if="folderSaving"
                aria-hidden="true"
              />{{ folderSaving ? t('imap.common.saving') : editingFolder ? t('imap.folder.save') : t('imap.folder.create') }}
            </Button>
          </template>
          <template v-else-if="canMutate">
            <Button
              key="account-cancel"
              variant="outline"
              type="button"
              :disabled="busy"
              @click="open = false"
            >
              {{ t('imap.common.cancel') }}
            </Button>
            <Button
              key="account-save"
              type="button"
              :disabled="busy || !name.trim()"
              @click="saveGeneral"
            >
              <Spinner
                v-if="saving"
                aria-hidden="true"
              />{{ saving ? t('imap.common.saving') : t('imap.common.saveChanges') }}
            </Button>
          </template>
          <Button
            v-else
            key="account-close"
            variant="outline"
            type="button"
            @click="open = false"
          >
            {{ t('common.close') }}
          </Button>
        </DialogFooter>
      </Tabs>
    </template>
  </BusyDialog>

  <BusyDialog
    v-if="canMutate"
    :open="Boolean(folderDeleteTarget)"
    size="sm"
    :title="t('imap.account.deleteFolderTitle', { folder: folderDeleteTarget?.name ?? t('imap.account.folder') })"
    :description="t('imap.account.deleteFolderDescription')"
    :busy="deletingFolder"
    @update:open="!$event && (folderDeleteTarget = null)"
  >
    <FieldError
      v-if="folderDeleteError"
      role="alert"
    >
      {{ folderDeleteError }}
    </FieldError>
    <DialogFooter>
      <Button
        variant="outline"
        :disabled="deletingFolder"
        @click="folderDeleteTarget = null"
      >
        {{ t('imap.common.cancel') }}
      </Button>
      <Button
        variant="destructive"
        :disabled="deletingFolder"
        @click="deleteFolder"
      >
        <Spinner
          v-if="deletingFolder"
          aria-hidden="true"
        />{{ deletingFolder ? t('imap.common.deleting') : t('imap.account.deleteFolderAction') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
</template>
