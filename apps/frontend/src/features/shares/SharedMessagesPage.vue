<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CopyIcon, EllipsisIcon, ExternalLinkIcon, Link2OffIcon, Share2Icon } from '@lucide/vue'
import type { MessageShareSummary } from '@/api/contracts'
import { useCopy } from '@/composables/useCopy'
import { useWorkspace } from '@/features/shell/workspace'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { formatFullDate, formatListDate, sendersLabel } from '@/utils/format'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import RevokeShareDialog from './RevokeShareDialog.vue'
import { shareLink, type RevocableShare } from './shareLink'

const client = useSandpostClient()
const { t } = useI18n()
const workspace = useWorkspace()
const shares = ref<MessageShareSummary[]>([])
const loading = ref(true)
const error = ref('')
const revokeTarget = ref<RevocableShare | null>(null)
const { copied, error: copyError, copy } = useCopy()

/**
 * Owners see everyone's links, so only they need to know whose each one is.
 */
const showsOwner = computed(() => workspace.canAdminister.value)

/**
 * Load the links this user manages.
 */
async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    shares.value = await client.shares?.list() ?? []
  }
  catch (failure) {
    error.value = describeError(failure, t('shares.loadError'))
  }
  finally {
    loading.value = false
  }
}

/**
 * Return a share's subject, or what stands for a missing one.
 */
function subjectOf(share: MessageShareSummary): string {
  return share.subject || t('mail.detail.noSubject')
}

/**
 * Return the public address of a share.
 */
function linkOf(share: MessageShareSummary): string {
  return shareLink(workspace.messageSharing.value, share.token)
}

/**
 * Forget a revoked link.
 */
function revoked(id: string): void {
  shares.value = shares.value.filter((share) => share.id !== id)
}

onMounted(load)
</script>

<template>
  <section
    class="h-full overflow-y-auto"
    aria-labelledby="shares-title"
  >
    <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div class="flex flex-col gap-1">
        <h1
          id="shares-title"
          class="font-redaction text-heading font-semibold tracking-tight"
        >
          {{ t('shares.title') }}
        </h1>
        <p class="text-control text-muted-foreground">{{ t('shares.description') }}</p>
      </div>

      <Alert
        v-if="error || copyError"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ error || copyError }}</AlertDescription>
        <AlertAction v-if="error">
          <Button
            variant="outline"
            size="sm"
            @click="load"
          >
            {{ t('shares.retry') }}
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
          class="h-14 w-full"
        />
      </div>
      <Empty
        v-else-if="!error && !shares.length"
        variant="outline"
      >
        <EmptyHeader>
          <EmptyMedia variant="icon"><Share2Icon /></EmptyMedia>
          <EmptyTitle>{{ t('shares.emptyTitle') }}</EmptyTitle>
          <EmptyDescription>{{ t('shares.emptyDescription') }}</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Table
        v-else-if="shares.length"
        striped
        :aria-label="t('shares.title')"
      >
        <TableHeader>
          <TableRow>
            <TableHead>{{ t('shares.message') }}</TableHead>
            <TableHead
              v-if="showsOwner"
              class="max-sm:hidden"
            >
              {{ t('shares.sharedBy') }}
            </TableHead>
            <TableHead class="max-md:hidden">{{ t('shares.sharedAt') }}</TableHead>
            <TableHead class="w-24"><span class="sr-only">{{ t('shares.actions') }}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="share in shares"
            :key="share.id"
          >
            <TableRowHeader class="w-full max-w-0">
              <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <a
                  :href="linkOf(share)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="max-w-full truncate rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                >{{ subjectOf(share) }}</a>
                <Badge
                  v-if="share.deletedFromMailbox"
                  variant="outline"
                >
                  {{ t('shares.deleted') }}
                </Badge>
              </div>
              <span class="block truncate text-micro font-normal text-muted-foreground">{{ sendersLabel(share.from) }}</span>
            </TableRowHeader>
            <TableCell
              v-if="showsOwner"
              class="whitespace-nowrap max-sm:hidden"
            >
              {{ share.ownerId === workspace.user.value?.id ? t('shares.you') : share.ownerName }}
            </TableCell>
            <TableCell
              class="whitespace-nowrap text-muted-foreground max-md:hidden"
              :title="formatFullDate(share.createdAt)"
            >
              {{ formatListDate(share.createdAt) }}
            </TableCell>
            <TableCell>
              <div class="flex justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  :aria-label="t('shares.copyLinkOf', { subject: subjectOf(share) })"
                  :title="t('shares.copyLink')"
                  @click="copy(linkOf(share), share.id)"
                >
                  <CheckIcon
                    v-if="copied === share.id"
                    class="text-success"
                  />
                  <CopyIcon v-else />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      :aria-label="t('shares.subjectActions', { subject: subjectOf(share) })"
                    >
                      <EllipsisIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    class="w-48"
                  >
                    <DropdownMenuItem @select="copy(linkOf(share), share.id)">
                      <CopyIcon />{{ t('shares.copyLink') }}
                    </DropdownMenuItem>
                    <DropdownMenuItem as-child>
                      <a
                        :href="linkOf(share)"
                        target="_blank"
                        rel="noopener noreferrer"
                      ><ExternalLinkIcon />{{ t('shares.openPage') }}</a>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      @select="revokeTarget = share"
                    >
                      <Link2OffIcon />{{ t('shares.revokeMenu') }}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <span
        class="sr-only"
        role="status"
      >{{ copied ? t('shares.copied') : '' }}</span>

      <RevokeShareDialog
        v-model:share="revokeTarget"
        @revoked="revoked"
      />
    </div>
  </section>
</template>
