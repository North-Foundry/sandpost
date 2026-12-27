<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BotIcon, EllipsisIcon, PlusIcon, Trash2Icon } from '@lucide/vue'
import type { AccessToken, IssuedAccessToken, McpServer } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { formatFullDate, formatListDate } from '@/utils/format'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { DialogFooter } from '@north-foundry/web-ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { FieldError } from '@north-foundry/web-ui/field'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import BusyDialog from '@/components/BusyDialog.vue'
import { useWorkspace } from '@/features/shell/workspace'
import AccessTokenCreateDialog from './AccessTokenCreateDialog.vue'
import AccessTokenSecretDialog from './AccessTokenSecretDialog.vue'

const client = useSandpostClient()
const { t } = useI18n()
const workspace = useWorkspace()
const tokens = ref<AccessToken[]>([])
const server = ref<McpServer | null>(null)
const loading = ref(true)
const error = ref('')
const createOpen = ref(false)

/**
 * The secret shown once by its dialog; cleared as soon as it closes.
 */
const issued = ref<IssuedAccessToken | null>(null)
const deleteTarget = ref<AccessToken | null>(null)
const deleting = ref(false)
const deleteError = ref('')

const canOrganize = computed(() => Boolean(workspace.user.value && workspace.user.value.role !== 'viewer'))

/**
 * Load the endpoint's address and the user's tokens.
 */
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const [loadedServer, loadedTokens] = await Promise.all([client.accessTokens.server(), client.accessTokens.list()])
    server.value = loadedServer
    tokens.value = loadedTokens
  }
  catch (failure) {
    error.value = describeError(failure, t('accessTokens.loadError'))
  }
  finally {
    loading.value = false
  }
}

/**
 * Report whether a token has stopped working because of its age.
 */
function isExpired(token: AccessToken): boolean {
  return token.expiresAt !== null && token.expiresAt <= Date.now()
}

/**
 * List a new token and show its secret.
 */
function created(token: IssuedAccessToken): void {
  issued.value = token
  tokens.value = [token.accessToken, ...tokens.value]
}

/**
 * Delete the confirmed token.
 */
async function remove(): Promise<void> {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await client.accessTokens.delete(target.id)
    tokens.value = tokens.value.filter((token) => token.id !== target.id)
    deleteTarget.value = null
  }
  catch (failure) {
    deleteError.value = describeError(failure, t('accessTokens.deleteError'))
  }
  finally {
    deleting.value = false
  }
}

onMounted(load)
</script>

<template>
  <section
    class="h-full overflow-y-auto"
    aria-labelledby="access-tokens-title"
  >
    <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div class="flex flex-col gap-1">
          <h1
            id="access-tokens-title"
            class="font-redaction text-heading font-semibold tracking-tight"
          >
            {{ t('accessTokens.title') }}
          </h1>
          <p class="text-control text-muted-foreground">{{ t('accessTokens.description') }}</p>
        </div>
        <Button
          class="loading-disabled"
          :disabled="loading || Boolean(error)"
          @click="createOpen = true"
        >
          <PlusIcon />{{ t('accessTokens.create') }}
        </Button>
      </div>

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
            {{ t('accessTokens.retry') }}
          </Button>
        </AlertAction>
      </Alert>

      <div
        v-if="loading"
        class="flex flex-col gap-3"
      >
        <Skeleton
          v-for="index in 3"
          :key="index"
          class="h-12 w-full"
        />
      </div>
      <template v-else-if="server">
        <p
          v-if="server.url"
          class="text-control text-muted-foreground"
        >
          {{ t('accessTokens.address') }} <span class="break-all font-mono text-foreground select-text">{{ server.url }}</span>
        </p>
        <Alert v-else>
          <BotIcon />
          <AlertTitle>{{ t('accessTokens.disabledTitle') }}</AlertTitle>
          <AlertDescription>{{ t('accessTokens.disabledDescription') }}</AlertDescription>
        </Alert>

        <Empty
          v-if="!tokens.length"
          variant="outline"
        >
          <EmptyHeader>
            <EmptyMedia variant="icon"><BotIcon /></EmptyMedia>
            <EmptyTitle>{{ t('accessTokens.emptyTitle') }}</EmptyTitle>
            <EmptyDescription>{{ t('accessTokens.emptyDescription') }}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button @click="createOpen = true"><PlusIcon />{{ t('accessTokens.create') }}</Button></EmptyContent>
        </Empty>
        <Table
          v-else
          striped
          :aria-label="t('accessTokens.title')"
        >
          <TableHeader>
            <TableRow>
              <TableHead>{{ t('accessTokens.name') }}</TableHead>
              <TableHead>{{ t('accessTokens.permission') }}</TableHead>
              <TableHead>{{ t('accessTokens.expires') }}</TableHead>
              <TableHead class="max-md:hidden">{{ t('accessTokens.createdAt') }}</TableHead>
              <TableHead class="max-md:hidden">{{ t('accessTokens.lastUsed') }}</TableHead>
              <TableHead class="w-12"><span class="sr-only">{{ t('accessTokens.actions') }}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow
              v-for="token in tokens"
              :key="token.id"
            >
              <TableRowHeader class="max-w-48"><span class="block truncate">{{ token.name }}</span></TableRowHeader>
              <TableCell>
                <Badge :variant="token.permission === 'organize' ? 'secondary' : 'outline'">{{ token.permission === 'organize' ? t('accessTokens.permissions.organize') : t('accessTokens.permissions.read') }}</Badge>
              </TableCell>
              <TableCell
                class="text-muted-foreground"
                :title="token.expiresAt ? formatFullDate(token.expiresAt) : undefined"
              >
                <Badge
                  v-if="isExpired(token)"
                  variant="destructive"
                >
                  {{ t('accessTokens.expired') }}
                </Badge>
                <template v-else>{{ token.expiresAt ? formatFullDate(token.expiresAt) : t('accessTokens.expiry.never') }}</template>
              </TableCell>
              <TableCell
                class="text-muted-foreground max-md:hidden"
                :title="formatFullDate(token.createdAt)"
              >
                {{ formatListDate(token.createdAt) }}
              </TableCell>
              <TableCell
                class="text-muted-foreground max-md:hidden"
                :title="token.lastUsedAt ? formatFullDate(token.lastUsedAt) : undefined"
              >
                {{ token.lastUsedAt ? formatListDate(token.lastUsedAt) : t('accessTokens.neverUsed') }}
              </TableCell>
              <TableCell>
                <div class="flex justify-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger as-child>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        :aria-label="t('accessTokens.nameActions', { name: token.name })"
                      >
                        <EllipsisIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      class="w-48"
                    >
                      <DropdownMenuItem
                        variant="destructive"
                        @select="deleteError = ''; deleteTarget = token"
                      >
                        <Trash2Icon />{{ t('common.deleteMenu') }}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </template>

      <AccessTokenCreateDialog
        v-model:open="createOpen"
        :can-organize="canOrganize"
        @created="created"
      />
      <AccessTokenSecretDialog
        :issued="issued"
        :url="server?.url ?? null"
        @closed="issued = null"
      />

      <BusyDialog
        :open="Boolean(deleteTarget)"
        size="sm"
        :title="t('accessTokens.deleteTitle', { name: deleteTarget?.name ?? '' })"
        :description="t('accessTokens.deleteDescription')"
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
            {{ t('accessTokens.cancel') }}
          </Button>
          <Button
            variant="destructive"
            :disabled="deleting"
            @click="remove"
          >
            <Spinner
              v-if="deleting"
              aria-hidden="true"
            />{{ deleting ? t('accessTokens.deleting') : t('accessTokens.delete') }}
          </Button>
        </DialogFooter>
      </BusyDialog>
    </div>
  </section>
</template>
