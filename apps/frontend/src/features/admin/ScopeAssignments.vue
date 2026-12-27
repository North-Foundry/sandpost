<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserPlusIcon, XIcon } from '@lucide/vue'
import type { UserAccount } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Avatar } from '@north-foundry/web-ui/avatar'
import { Button } from '@north-foundry/web-ui/button'
import { Combobox } from '@north-foundry/web-ui/combobox'
import { FieldDescription, FieldError } from '@north-foundry/web-ui/field'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from '@north-foundry/web-ui/item'
import { Spinner } from '@north-foundry/web-ui/spinner'

/**
 * Users assigned to one saved scope. Lists only the assigned users and adds others through a
 * searchable picker; every change applies immediately, independently of the scope's form.
 */
const props = defineProps<{ scopeId: string, users: UserAccount[], assigned: string[] }>()
const emit = defineEmits<{
  /**
   * Notify the page that an assignment changed.
   */
  (event: 'changed'): void
}>()
const client = useSandpostClient()
const { t } = useI18n()
const busy = ref<string | null>(null)
const error = ref('')

const assignedSet = computed(() => new Set(props.assigned))
const members = computed(() => props.users.filter((user) => assignedSet.value.has(user.id)))
const candidates = computed(() => props.users
  .filter((user) => !assignedSet.value.has(user.id))
  .sort((first, second) => Number(first.mailAccess === 'all') - Number(second.mailAccess === 'all')))
const everyoneAssigned = computed(() => props.users.length > 0 && members.value.length === props.users.length)

/**
 * Grant or revoke the scope for one user.
 */
async function change(user: UserAccount, assign: boolean): Promise<void> {
  if (busy.value) return
  busy.value = user.id
  error.value = ''
  try {
    if (assign) await client.admin.scopes.assign(props.scopeId, user.id)
    else await client.admin.scopes.unassign(props.scopeId, user.id)
    emit('changed')
  }
  catch (failure) {
    error.value = describeError(failure, t('admin.scopes.error.assignment'))
  }
  finally {
    busy.value = null
  }
}

/**
 * Match a user by name or email.
 */
function matches(user: UserAccount, query: string): boolean {
  const needle = query.toLowerCase()
  return user.name.toLowerCase().includes(needle) || user.email.toLowerCase().includes(needle)
}
</script>

<template>
  <p
    v-if="!props.users.length"
    class="text-control text-muted-foreground"
  >
    {{ t('admin.scopes.noUsers') }}
  </p>
  <div
    v-else
    class="flex flex-col gap-4"
  >
    <FieldDescription>{{ everyoneAssigned ? t('admin.scopes.allAssigned') : t('admin.scopes.assignDescription') }}</FieldDescription>
    <Combobox
      v-if="!everyoneAssigned"
      :model-value="null"
      :options="candidates"
      :filter="matches"
      :search-placeholder="t('admin.scopes.searchUsers')"
      :empty-text="t('admin.scopes.noMatchingUsers')"
      :aria-label="t('admin.scopes.addUser')"
      class="w-full"
      @update:model-value="$event && change($event, true)"
    >
      <template #placeholder>
        <Spinner
          v-if="busy && !assignedSet.has(busy)"
          size="sm"
          aria-hidden="true"
        />
        <UserPlusIcon
          v-else
          aria-hidden="true"
        />
        {{ t('admin.scopes.addUser') }}
      </template>
      <template #option="{ option: user }">
        <Avatar
          :name="user.name"
          size="sm"
        />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate font-medium">{{ user.name }}</span>
          <span class="truncate text-micro text-muted-foreground">{{ user.email }}</span>
        </span>
        <span
          v-if="user.mailAccess === 'all'"
          class="shrink-0 text-micro text-muted-foreground"
        >{{ t('admin.scopes.readsAll') }}</span>
      </template>
    </Combobox>

    <p
      v-if="!members.length"
      class="rounded border border-dashed px-3 py-6 text-center text-control text-muted-foreground"
    >
      {{ t('admin.scopes.noAssigned') }}
    </p>
    <ItemGroup
      v-else
      :aria-label="t('admin.scopes.assignedUsers')"
    >
      <Item
        v-for="user in members"
        :key="user.id"
        variant="outline"
        size="sm"
      >
        <Avatar :name="user.name" />
        <ItemContent>
          <ItemTitle>{{ user.name }}</ItemTitle>
          <ItemDescription>{{ user.email }}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <span
            v-if="user.mailAccess === 'all'"
            class="text-micro text-muted-foreground"
          >{{ t('admin.scopes.readsAll') }}</span>
          <Button
            variant="ghost"
            size="icon-sm"
            type="button"
            :disabled="Boolean(busy)"
            :aria-label="t('admin.scopes.unassign', { name: user.name })"
            @click="change(user, false)"
          >
            <Spinner
              v-if="busy === user.id"
              aria-hidden="true"
            />
            <XIcon v-else />
          </Button>
        </ItemActions>
      </Item>
    </ItemGroup>
    <FieldError
      v-if="error"
      role="alert"
    >
      {{ error }}
    </FieldError>
  </div>
</template>
