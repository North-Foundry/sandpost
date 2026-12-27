<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  CheckIcon, CircleCheckIcon, CircleXIcon, CopyIcon, EllipsisIcon, KeyRoundIcon, LockIcon, PencilIcon, PlusIcon, PowerIcon, PowerOffIcon,
  RefreshCwIcon, ServerIcon, ShieldCheckIcon, Trash2Icon
} from '@lucide/vue'
import type { IssuedSmtpCredentials, SmtpAccess, SmtpMechanism, SmtpServer } from '@/api/contracts'
import { SMTP_MECHANISMS } from '@/api/admin'
import { useSandpostClient } from '@/runtime/client'
import { asSentence, describeError } from '@/utils/errors'
import { formatFullDate, formatListDate } from '@/utils/format'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import BusyDialog from '@/components/BusyDialog.vue'
import ListenerBadge from '@/features/admin/ListenerBadge.vue'
import SmtpAccessRulesFields from '@/features/admin/SmtpAccessRulesFields.vue'
import SmtpCredentialsDialog from '@/features/admin/SmtpCredentialsDialog.vue'
import { useAdminContext } from '@/features/admin/context'
import { connectionProtection, credentialProtection } from '@/features/admin/encryption'
import { configuredListenerAddress, connectionAddress } from '@/features/admin/listenAddress'
import ListenerProblems from '@/features/shell/ListenerProblems.vue'
import { useWorkspace } from '@/features/shell/workspace'
import { useCopy } from '@/composables/useCopy'

const client = useSandpostClient()
const { t } = useI18n()
const { isGlobalAdmin } = useAdminContext()
const { listenerProblems } = useWorkspace()
const route = useRoute()
const router = useRouter()
const accesses = ref<SmtpAccess[]>([])
const server = ref<SmtpServer | null>(null)
const loading = ref(true)
const error = ref('')
const rowError = ref('')

/**
 * The single create/edit dialog; `editTarget` is the access being edited, or null while creating.
 */
const editorOpen = ref(false)
const editTarget = ref<SmtpAccess | null>(null)
const saving = ref(false)
const formError = ref('')
const name = ref('')
const username = ref('')
const requiresEncryption = ref(false)
const mechanisms = ref<SmtpMechanism[]>([...SMTP_MECHANISMS])

/**
 * Credentials shown once by the dialog; cleared as soon as it closes.
 */
const issued = ref<IssuedSmtpCredentials | null>(null)
const regenerated = ref(false)
const regenerateTarget = ref<SmtpAccess | null>(null)
const regenerating = ref(false)
const regenerateError = ref('')
const deleteTarget = ref<SmtpAccess | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const toggling = ref<string | null>(null)
const { copied: copiedUsername, copy } = useCopy()

const listener = computed(() => server.value?.listener ?? null)
const waitingForAddress = computed(() => listenerProblems.value.some((problem) => problem.service === 'smtp'))
const configuredBindAddress = computed(() => server.value ? configuredListenerAddress(server.value) : null)
const connection = computed(() => {
  const address = listener.value?.boundAddress ?? listener.value?.configuredAddress ?? server.value?.listenAddress
  return address ? connectionAddress(address) : null
})

/**
 * Whether the listener can encrypt sessions, which TLS-only accesses depend on.
 */
const encryptionAvailable = computed(() => (listener.value?.encryption ?? 'none') !== 'none')
const rulesChanged = computed(() => Boolean(editTarget.value) && (
  requiresEncryption.value !== editTarget.value?.requiresEncryption
  || mechanisms.value.join() !== editTarget.value?.allowedMechanisms.join()
))
const canSubmit = computed(() => !saving.value && mechanisms.value.length > 0 && (editTarget.value ? rulesChanged.value : Boolean(name.value.trim())))

/**
 * Page tab: the access list, or the read-only SMTP server status.
 */
const activeTab = computed<'accesses' | 'server'>({
  /**
   * Read the tab from the URL, defaulting to the access list.
   */
  get: () => route.query.tab === 'server' ? 'server' : 'accesses',

  /**
   * Reflect the tab in the URL so reloads and links reopen it.
   */
  set: (tab) => { void router.replace({ query: { ...route.query, tab: tab === 'server' ? 'server' : undefined } }) }
})

/**
 * Summarize how an access may authenticate for the table.
 */
function rulesSummary(access: SmtpAccess): string {
  const mechanisms = access.allowedMechanisms.map((mechanism) => mechanism.toUpperCase()).join(' · ')
  return access.requiresEncryption ? `${mechanisms} · ${t('admin.smtp.tlsOnly')}` : mechanisms
}

/**
 * Load the global server and its accesses.
 */
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [loadedServer, loadedAccesses] = await Promise.all([client.admin.smtp.server(), client.admin.smtp.list()])
    server.value = loadedServer
    accesses.value = loadedAccesses
  }
  catch (failure) {
    error.value = describeError(failure, t('admin.smtp.loadError'))
  }
  finally {
    loading.value = false
  }
}

/**
 * Reread the server alone, keeping the shown status when that fails.
 */
async function refreshServer(): Promise<void> {
  try { server.value = await client.admin.smtp.server() }
  catch (failure) { console.error('SMTP server status not loaded:', failure) }
}

/**
 * Open an empty creation dialog.
 */
function openCreate(): void {
  editTarget.value = null
  name.value = ''
  username.value = ''
  /*
   * New accesses are TLS-only whenever the server can encrypt.
   */
  requiresEncryption.value = encryptionAvailable.value
  mechanisms.value = [...SMTP_MECHANISMS]
  formError.value = ''
  editorOpen.value = true
}

/**
 * Open the dialog on an existing access; only its authentication rules can change.
 */
function openEdit(access: SmtpAccess): void {
  editTarget.value = access
  name.value = access.name
  username.value = access.username
  requiresEncryption.value = access.requiresEncryption
  mechanisms.value = [...access.allowedMechanisms]
  formError.value = ''
  editorOpen.value = true
}

/**
 * Submit the dialog as a creation or as an update of the edited access.
 */
function submit(): void {
  void (editTarget.value ? saveRules() : create())
}

/**
 * Create the access and show its generated password once.
 */
async function create(): Promise<void> {
  if (!canSubmit.value) return
  saving.value = true
  formError.value = ''
  try {
    const credentials = await client.admin.smtp.create({
      name: name.value.trim(),
      username: username.value.trim() || null,
      requiresEncryption: requiresEncryption.value,
      allowedMechanisms: mechanisms.value
    })
    editorOpen.value = false
    regenerated.value = false
    issued.value = credentials
    await load()
  }
  catch (failure) {
    const message = describeError(failure, t('admin.smtp.createError'))
    formError.value = message === 'Conflict' ? t('admin.smtp.createConflict') : message
  }
  finally {
    saving.value = false
  }
}

/**
 * Replace the confirmed access's password and show the new one once.
 */
async function regenerate(): Promise<void> {
  const target = regenerateTarget.value
  if (!target || regenerating.value) return
  regenerating.value = true
  regenerateError.value = ''
  try {
    const credentials = await client.admin.smtp.regeneratePassword(target.id)
    regenerateTarget.value = null
    regenerated.value = true
    issued.value = credentials
    await load()
  }
  catch (failure) {
    regenerateError.value = describeError(failure, t('admin.smtp.regenerateError'))
  }
  finally {
    regenerating.value = false
  }
}

/**
 * Enable or disable an access in place.
 */
async function toggle(access: SmtpAccess): Promise<void> {
  if (toggling.value) return
  toggling.value = access.id
  rowError.value = ''
  try {
    const updated = await client.admin.smtp.setEnabled(access.id, !access.enabled)
    accesses.value = accesses.value.map((candidate) => candidate.id === updated.id ? updated : candidate)
  }
  catch (failure) {
    rowError.value = describeError(failure, t('admin.smtp.updateError'))
  }
  finally {
    toggling.value = null
  }
}

/**
 * Save the edited authentication rules; non-compliant sessions stop delivering at once.
 */
async function saveRules(): Promise<void> {
  const target = editTarget.value
  if (!target || !canSubmit.value) return
  saving.value = true
  formError.value = ''
  try {
    const updated = await client.admin.smtp.updateRules(target.id, {
      requiresEncryption: requiresEncryption.value,
      allowedMechanisms: mechanisms.value
    })
    accesses.value = accesses.value.map((candidate) => candidate.id === updated.id ? updated : candidate)
    editorOpen.value = false
  }
  catch (failure) {
    formError.value = describeError(failure, t('admin.smtp.rulesError'))
  }
  finally {
    saving.value = false
  }
}

/**
 * Delete the confirmed access.
 */
async function remove(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await client.admin.smtp.delete(target.id)
    deleteTarget.value = null
    await load()
  }
  catch (failure) {
    deleteError.value = describeError(failure, t('admin.smtp.deleteError'))
  }
  finally {
    deleting.value = false
  }
}

/**
 * Copy a username, briefly confirming it in the open menu or reporting clipboard failures inline.
 */
async function copyUsername(access: SmtpAccess): Promise<void> {
  rowError.value = ''
  if (!await copy(access.username, access.id)) rowError.value = 'Could not copy the username. Check clipboard permissions and try again.'
}

/**
 * Forget the issued password as soon as its dialog closes.
 */
function credentialsClosed(): void {
  issued.value = null
  regenerated.value = false
}

onMounted(() => { if (isGlobalAdmin.value) void load() })
watch(waitingForAddress, () => { if (isGlobalAdmin.value) void refreshServer() })
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <div class="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
      <div class="flex flex-col gap-1">
        <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ t('admin.smtp.title') }}</h1>
        <p class="text-control text-muted-foreground">{{ t('admin.smtp.description') }}</p>
      </div>
      <Button
        v-if="isGlobalAdmin"
        class="loading-disabled"
        :disabled="loading || Boolean(error)"
        @click="openCreate"
      >
        <PlusIcon />{{ t('admin.smtp.createAccess') }}
      </Button>
    </div>

    <Empty
      v-if="!isGlobalAdmin"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><KeyRoundIcon /></EmptyMedia>
        <EmptyTitle>{{ t('admin.smtp.onlyAdmins') }}</EmptyTitle>
        <EmptyDescription>{{ t('admin.smtp.adminsManage') }}</EmptyDescription>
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
            {{ t('admin.smtp.retry') }}
          </Button>
        </AlertAction>
      </Alert>

      <ListenerProblems :services="['smtp', 'http']" />
      <Alert
        v-if="!loading && listener?.state === 'failed' && !waitingForAddress"
        variant="destructive"
        role="alert"
      >
        <CircleXIcon />
        <AlertTitle>{{ t('admin.smtp.server') }}: {{ t('admin.smtp.notListening') }}</AlertTitle>
        <AlertDescription>{{ asSentence(listener.error ?? t('admin.smtp.listenerStartError')) }}</AlertDescription>
      </Alert>

      <div
        v-if="loading"
        class="flex flex-col gap-3"
      >
        <Skeleton class="h-40 w-full" />
        <Skeleton
          v-for="index in 3"
          :key="index"
          class="h-12 w-full"
        />
      </div>
      <Tabs
        v-else-if="server"
        v-model="activeTab"
        variant="border"
      >
        <TabsList
          class="shrink-0"
          :aria-label="t('admin.smtp.sections')"
        >
          <TabsTrigger value="accesses">
            <KeyRoundIcon aria-hidden="true" />{{ t('admin.smtp.tab.accesses') }}
            <Badge
              variant="secondary"
              class="tabular-nums"
            >
              {{ accesses.length }}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="server">
            <ServerIcon aria-hidden="true" />{{ t('admin.smtp.server') }}
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="accesses"
          class="flex flex-col gap-4"
        >
          <Alert
            v-if="rowError"
            variant="destructive"
            role="alert"
          >
            <AlertDescription>{{ rowError }}</AlertDescription>
          </Alert>
          <Empty
            v-if="!accesses.length"
            variant="outline"
          >
            <EmptyHeader>
              <EmptyMedia variant="icon"><KeyRoundIcon /></EmptyMedia>
              <EmptyTitle>{{ t('admin.smtp.noAccesses') }}</EmptyTitle>
              <EmptyDescription>{{ t('admin.smtp.noAccessDescription') }}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent><Button @click="openCreate"><PlusIcon />{{ t('admin.smtp.createAccess') }}</Button></EmptyContent>
          </Empty>
          <Table
            v-else
            striped
            :aria-label="t('admin.smtp.title')"
          >
            <TableHeader>
              <TableRow>
                <TableHead>{{ t('admin.smtp.name') }}</TableHead>
                <TableHead>{{ t('admin.smtp.username') }}</TableHead>
                <TableHead class="max-lg:hidden">{{ t('admin.smtp.authentication') }}</TableHead>
                <TableHead class="w-24">{{ t('admin.smtp.status') }}</TableHead>
                <TableHead class="max-md:hidden">{{ t('admin.smtp.created') }}</TableHead>
                <TableHead class="max-md:hidden">{{ t('admin.smtp.lastUsed') }}</TableHead>
                <TableHead class="w-12"><span class="sr-only">{{ t('admin.users.actions') }}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow
                v-for="access in accesses"
                :key="access.id"
                class="cursor-pointer"
                @click="openEdit(access)"
              >
                <TableRowHeader class="max-w-48">
                  <button
                    type="button"
                    class="block w-full truncate rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    :aria-label="t('admin.smtp.editTitle', { name: access.name })"
                    @click.stop="openEdit(access)"
                  >
                    {{ access.name }}
                  </button>
                </TableRowHeader>
                <TableCell class="max-w-56"><span class="block truncate font-mono text-micro">{{ access.username }}</span></TableCell>
                <TableCell class="max-lg:hidden">
                  <span class="inline-flex items-center gap-1.5 text-micro text-muted-foreground">
                    <ShieldCheckIcon
                      v-if="access.requiresEncryption"
                      class="size-3.5 text-foreground"
                      aria-hidden="true"
                    />{{ rulesSummary(access) }}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge :variant="access.enabled ? 'secondary' : 'outline'">{{ access.enabled ? t('admin.smtp.active') : t('admin.smtp.disabledStatus') }}</Badge>
                </TableCell>
                <TableCell
                  class="text-muted-foreground max-md:hidden"
                  :title="formatFullDate(access.createdAt)"
                >
                  {{ formatListDate(access.createdAt) }}
                </TableCell>
                <TableCell
                  class="text-muted-foreground max-md:hidden"
                  :title="access.lastUsedAt ? formatFullDate(access.lastUsedAt) : undefined"
                >
                  {{ access.lastUsedAt ? formatListDate(access.lastUsedAt) : t('admin.smtp.never') }}
                </TableCell>
                <TableCell @click.stop>
                  <div class="flex justify-end">
                    <DropdownMenu>
                      <DropdownMenuTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          :aria-label="t('admin.smtp.nameActions', { name: access.name })"
                          :disabled="toggling === access.id"
                        >
                          <Spinner
                            v-if="toggling === access.id"
                            aria-hidden="true"
                          />
                          <EllipsisIcon v-else />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        class="w-52"
                      >
                        <DropdownMenuGroup>
                          <DropdownMenuItem @select="openEdit(access)"><PencilIcon />{{ t('common.editMenu') }}</DropdownMenuItem>
                          <DropdownMenuItem @select="(event: Event) => { event.preventDefault(); void copyUsername(access) }">
                            <CheckIcon
                              v-if="copiedUsername === access.id"
                              class="text-success! *:text-success!"
                            /><CopyIcon v-else />{{ copiedUsername === access.id ? t('admin.smtp.copied') : t('admin.smtp.copyUsername') }}
                          </DropdownMenuItem>
                          <DropdownMenuItem @select="regenerateError = ''; regenerateTarget = access"><RefreshCwIcon />{{ t('admin.smtp.regenerateMenu') }}</DropdownMenuItem>
                          <DropdownMenuItem @select="toggle(access)">
                            <component :is="access.enabled ? PowerOffIcon : PowerIcon" />{{ access.enabled ? t('admin.smtp.disable') : t('admin.smtp.enable') }}
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          <DropdownMenuItem
                            variant="destructive"
                            @select="deleteError = ''; deleteTarget = access"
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
        </TabsContent>

        <TabsContent value="server">
          <Card>
            <CardHeader>
              <CardTitle as="h2">{{ t('admin.smtp.server') }}</CardTitle>
              <CardDescription>
                <template v-if="connection">{{ t('admin.smtp.applicationConnect') }} <span class="font-mono text-foreground">{{ connection.host }}:{{ connection.port }}</span> {{ connectionProtection(listener?.encryption ?? 'none') }}</template>
                <template v-else>{{ t('admin.smtp.disabled') }}</template>
              </CardDescription>
              <CardAction><ListenerBadge :server="server" /></CardAction>
            </CardHeader>
            <CardContent class="flex flex-col gap-4">
              <dl class="flex flex-col gap-1 rounded border px-3 py-2">
                <dt class="text-micro text-muted-foreground">{{ t('admin.smtp.configuredBindAddress') }}</dt>
                <dd class="break-all font-mono text-control">{{ configuredBindAddress ?? '—' }}</dd>
              </dl>
              <Alert v-if="listener?.state === 'listening'">
                <component :is="listener.authenticationRequired ? LockIcon : CircleCheckIcon" />
                <AlertTitle>{{ listener.authenticationRequired ? t('admin.smtp.authenticationRequired') : t('admin.smtp.localMail') }}</AlertTitle>
                <AlertDescription>
                  {{ listener.authenticationRequired
                    ? t('admin.smtp.authRequired', { protection: credentialProtection(listener.encryption) })
                    : t('admin.smtp.noTls') }}
                </AlertDescription>
              </Alert>
              <Alert v-if="listener?.source === 'configuration'">
                <LockIcon />
                <AlertTitle>{{ t('admin.smtp.configuration') }}</AlertTitle>
                <AlertDescription>
                  {{ t('admin.smtp.configurationDescription') }}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </template>

    <BusyDialog
      v-model:open="editorOpen"
      :title="editTarget ? t('admin.smtp.editTitle', { name: editTarget.name }) : t('admin.smtp.createAccess')"
      :description="editTarget ? t('admin.smtp.authDescription') : t('admin.smtp.passwordGenerated')"
      :busy="saving"
    >
      <form
        class="contents"
        @submit.prevent="submit"
      >
        <DialogBody class="flex flex-col gap-4">
          <FieldGroup>
            <Field :data-disabled="saving || Boolean(editTarget)">
              <FieldLabel for="smtp-access-name">{{ t('admin.smtp.name') }}</FieldLabel>
              <Input
                id="smtp-access-name"
                v-model="name"
                :placeholder="t('admin.smtp.laravelPlaceholder')"
                required
                maxlength="100"
                autocomplete="off"
                :disabled="saving || Boolean(editTarget)"
              />
              <FieldDescription v-if="!editTarget">{{ t('admin.smtp.createNameDescription') }}</FieldDescription>
            </Field>
            <Field :data-disabled="saving || Boolean(editTarget)">
              <FieldLabel for="smtp-access-username">
                {{ t('admin.smtp.username') }} <span
                  v-if="!editTarget"
                  class="font-normal text-muted-foreground"
                >{{ t('admin.smtp.optional') }}</span>
              </FieldLabel>
              <Input
                id="smtp-access-username"
                v-model="username"
                class="font-mono"
                maxlength="64"
                autocomplete="off"
                spellcheck="false"
                :disabled="saving || Boolean(editTarget)"
              />
              <FieldDescription>{{ editTarget ? t('admin.smtp.identityFixed') : t('admin.smtp.usernameHint') }}</FieldDescription>
            </Field>
            <SmtpAccessRulesFields
              v-model:requires-encryption="requiresEncryption"
              v-model:mechanisms="mechanisms"
              id-prefix="smtp-access"
              :disabled="saving"
              :encryption-available="encryptionAvailable"
            />
            <FieldError
              v-if="formError"
              role="alert"
            >
              {{ formError }}
            </FieldError>
          </FieldGroup>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            type="button"
            :disabled="saving"
            @click="editorOpen = false"
          >
            {{ t('admin.smtp.cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="!canSubmit"
          >
            <Spinner
              v-if="saving"
              aria-hidden="true"
            />
            <template v-if="editTarget">{{ saving ? t('admin.users.saving') : t('admin.scopes.save') }}</template>
            <template v-else>{{ saving ? t('admin.smtp.creating') : t('admin.smtp.createAccess') }}</template>
          </Button>
        </DialogFooter>
      </form>
    </BusyDialog>

    <BusyDialog
      :open="Boolean(regenerateTarget)"
      size="sm"
      :title="t('admin.smtp.passwordConfirmTitle', { name: regenerateTarget?.name ?? t('admin.smtp.thisAccess') })"
      :description="t('admin.smtp.passwordConfirmDescription')"
      :busy="regenerating"
      @update:open="!$event && (regenerateTarget = null)"
    >
      <FieldError
        v-if="regenerateError"
        role="alert"
      >
        {{ regenerateError }}
      </FieldError>
      <DialogFooter>
        <Button
          variant="outline"
          :disabled="regenerating"
          @click="regenerateTarget = null"
        >
          {{ t('admin.smtp.cancel') }}
        </Button>
        <Button
          :disabled="regenerating"
          @click="regenerate"
        >
          <Spinner
            v-if="regenerating"
            aria-hidden="true"
          />{{ regenerating ? t('admin.smtp.regenerating') : t('admin.smtp.regenerate') }}
        </Button>
      </DialogFooter>
    </BusyDialog>

    <BusyDialog
      :open="Boolean(deleteTarget)"
      size="sm"
      :title="t('admin.smtp.deleteTitle', { name: deleteTarget?.name ?? t('admin.smtp.access') })"
      :description="t('admin.smtp.deleteDescription')"
      :busy="deleting"
      @update:open="!$event && (deleteTarget = null)"
    >
      <FieldError
        v-if="deleteError"
        role="alert"
      >
        {{ deleteError }}
      </FieldError>
      <DialogFooter>
        <Button
          variant="outline"
          :disabled="deleting"
          @click="deleteTarget = null"
        >
          {{ t('admin.smtp.cancel') }}
        </Button>
        <Button
          variant="destructive"
          :disabled="deleting"
          @click="remove"
        >
          <Spinner
            v-if="deleting"
            aria-hidden="true"
          />{{ deleting ? t('admin.users.deleting') : t('admin.smtp.deleteAccess') }}
        </Button>
      </DialogFooter>
    </BusyDialog>

    <SmtpCredentialsDialog
      :credentials="issued"
      :regenerated="regenerated"
      @closed="credentialsClosed"
    />
  </div>
</template>
