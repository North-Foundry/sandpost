<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CopyIcon, FolderInputIcon, InboxIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@north-foundry/web-ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import type { MailFolder } from '@/features/shell/workspace'
import { folderIcon } from './folderIcons'

/**
 * `trash` offers Trash as a destination too; it is left out inside Trash, where restoring is the only move.
 * `copySource` is the destination known to hold the messages already (null for Inbox), which cannot receive
 * another copy; leave it undefined when that is unknown.
 */
const props = defineProps<{
  folders: MailFolder[],
  disabled?: boolean,
  trash?: boolean,
  copy?: boolean,
  collapseLabel?: boolean,
  copySource?: string | null
}>()
const { t } = useI18n()
const emit = defineEmits<{
  /**
   * Requests moving the applicable messages to the destination.
   */
  (event: 'move', folderIdentifier: string | null): void,

  /**
   * Requests copying the applicable messages to the destination.
   */
  (event: 'copy', folderIdentifier: string | null): void,

  /**
   * Requests moving the applicable messages to Trash.
   */
  (event: 'trash'): void
}>()

/**
 * Lists manual folders as move and copy destinations.
 */
const destinations = () => props.folders.filter((folder) => folder.kind === 'folder')

/**
 * Tells whether copying to this destination is impossible because it already holds the messages.
 */
const alreadyThere = (folderIdentifier: string | null) => Boolean(props.copy) && props.copySource === folderIdentifier
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        variant="outline"
        size="sm"
        :disabled="props.disabled"
      >
        <CopyIcon v-if="props.copy" />
        <FolderInputIcon v-else /><span :class="{ 'max-sm:sr-only': props.collapseLabel }">{{ props.copy ? t('mail.move.copyTo') : t('mail.move.moveTo') }}</span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      class="w-56"
    >
      <DropdownMenuGroup>
        <DropdownMenuItem
          :disabled="alreadyThere(null)"
          @select="props.copy ? emit('copy', null) : emit('move', null)"
        >
          <InboxIcon />{{ t('common.inbox') }}
        </DropdownMenuItem>
        <DropdownMenuItem
          v-for="folder in destinations()"
          :key="folder.id"
          :disabled="alreadyThere(folder.id)"
          @select="props.copy ? emit('copy', folder.id) : emit('move', folder.id)"
        >
          <component :is="folderIcon(folder.manual?.icon, folder.kind)" />{{ folder.name }}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <template v-if="props.trash">
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem @select="emit('trash')"><Trash2Icon />{{ t('mail.move.trash') }}</DropdownMenuItem>
        </DropdownMenuGroup>
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
