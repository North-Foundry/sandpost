<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowDownIcon, ArrowUpIcon, EllipsisIcon, PlusIcon, Trash2Icon } from '@lucide/vue'
import type { Scope } from '@/api/contracts'
import { Button } from '@north-foundry/web-ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'

/**
 * The actions of the scope open in the editor.
 */
const props = defineProps<{
  scope: Scope,
  canMoveUp: boolean,
  canMoveDown: boolean,
  hasChildren: boolean,
  disabled?: boolean
}>()
const emit = defineEmits<{
  /**
   * Start a new scope below this one.
   */
  (event: 'new-child'): void,

  /**
   * Swap this scope with its previous or next sibling.
   */
  (event: 'move', offset: -1 | 1): void,

  /**
   * Ask to delete this scope.
   */
  (event: 'delete'): void
}>()
const { t } = useI18n()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        variant="ghost"
        size="icon-sm"
        type="button"
        :aria-label="t('admin.scopes.actions', { name: props.scope.name })"
      >
        <EllipsisIcon />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      class="w-56"
    >
      <DropdownMenuGroup>
        <DropdownMenuItem @select="emit('new-child')"><PlusIcon />{{ t('admin.scopes.newChild') }}</DropdownMenuItem>
        <DropdownMenuItem
          :disabled="props.disabled || !props.canMoveUp"
          @select="emit('move', -1)"
        >
          <ArrowUpIcon />{{ t('admin.common.moveUp') }}
        </DropdownMenuItem>
        <DropdownMenuItem
          :disabled="props.disabled || !props.canMoveDown"
          @select="emit('move', 1)"
        >
          <ArrowDownIcon />{{ t('admin.common.moveDown') }}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          :disabled="props.hasChildren"
          @select="emit('delete')"
        >
          <Trash2Icon />
          <span class="flex flex-col">
            <span>{{ t('common.deleteMenu') }}</span>
            <span
              v-if="props.hasChildren"
              class="text-micro text-muted-foreground"
            >{{ t('admin.scopes.deleteChildren') }}</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
