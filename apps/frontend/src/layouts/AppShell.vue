<script setup lang="ts">
import { onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { RouterView, useRoute, useRouter } from 'vue-router'
import type { MessageSummary } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { useMenuCommands } from '@/runtime/menuCommands'
import { createMailNotifier } from '@/runtime/notifications'
import { reserveSidebarShortcut } from '@/runtime/shortcuts'
import { SidebarInset, SidebarProvider } from '@north-foundry/web-ui/sidebar'
import { adminContextKey, createAdminContext } from '@/features/admin/context'
import CrashNotice from '@/features/logs/CrashNotice.vue'
import { crashesKey, createCrashes } from '@/features/logs/crashes'
import SearchBar from '@/features/mail/SearchBar.vue'
import AppSidebar from '@/features/shell/AppSidebar.vue'
import ShellHeader from '@/features/shell/ShellHeader.vue'
import { createWorkspace, DEFAULT_INBOX, TRASH_FOLDER_ID, workspaceKey } from '@/features/shell/workspace'

const client = useSandpostClient()
const route = useRoute()
const router = useRouter()

const { workspace, start, stop } = createWorkspace(client, {
  /**
   * Return to login when the workspace loses its authenticated session.
   */
  onSignedOut: () => router.replace({ name: 'login' })
})

provide(workspaceKey, workspace)
provide(adminContextKey, createAdminContext(workspace.user))
provide(crashesKey, createCrashes(client.admin.logs, workspace.canAdminister))

const search = ref('')

/**
 * Report whether the current route shows the message list.
 */
function onMailRoute(): boolean {
  return route.name === 'mail' || route.name === 'mail-message'
}

/**
 * The applied search, when the message list shows search results.
 */
function appliedSearch(): string {
  return onMailRoute() && typeof route.query.q === 'string' ? route.query.q : ''
}

/**
 * Show every match in the message list, keeping the folder to return to after clearing.
 */
function submitSearch(input: string): void {
  if (!input) { clearSearch(); return }

  const folder = onMailRoute() && typeof route.query.folder === 'string' ? { folder: route.query.folder } : {}
  void router.push({ name: 'mail', query: { ...folder, q: input } })
}

/**
 * Remove an applied search and return to the folder it was started from.
 */
function clearSearch(): void {
  if (!appliedSearch()) return

  const { q: _removed, ...query } = route.query
  void router.replace({ name: route.name ?? 'mail', params: route.params, query })
}

/**
 * Open a search result in the address inbox that received it, falling back to the inbox.
 */
function openResult(message: MessageSummary): void {
  const recipients = (message.envelopeTo || message.to).map((address) => address.toLowerCase())
  const folder = workspace.folders.value.find((candidate) => candidate.kind === 'address' && candidate.address && recipients.includes(candidate.address.toLowerCase()))

  void router.push({
    name: 'mail-message',
    params: { id: message.id },
    query: folder && folder.id !== DEFAULT_INBOX.id ? { folder: folder.id } : {}
  })
}

watch(() => route.fullPath, () => { search.value = appliedSearch() }, { immediate: true })

/**
 * Go to a page from the desktop app's menu.
 */
function open(name: string, query = {}): void {
  void router.push({ name, query })
}

/*
 * Pages wait for the session, and administration for the Owner role, as in the sidebar.
 */
useMenuCommands(() => {
  const owner = workspace.canAdminister.value

  return workspace.user.value ? {
    'settings': () => open('settings'),
    'go-inbox': () => open('mail'),
    'go-trash': () => open('mail', { folder: TRASH_FOLDER_ID }),
    'go-imap': () => open('imap'),
    'go-access-tokens': () => open('access-tokens'),
    'go-users': owner && (() => open('admin-users')),
    'go-scopes': owner && (() => open('admin-scopes')),
    'go-smtp-access': owner && (() => open('admin-smtp-access')),
    'go-smtp-outbound': owner && (() => open('admin-smtp-outbound')),
    'go-spam': owner && (() => open('admin-spam')),
    'go-logs': owner && (() => open('admin-logs'))
  } : {}
})

const notifier = createMailNotifier(client, {
  /**
   * Open the announced message in the Inbox view, or the Inbox itself.
   */
  open: (messageIdentifier) => void router.push(messageIdentifier
    ? { name: 'mail-message', params: { id: messageIdentifier } }
    : { name: 'mail' })
})
workspace.onMailEvent((event) => notifier.receive(event))
useEventListener(window, 'keydown', reserveSidebarShortcut, { capture: true })

onMounted(start)
onBeforeUnmount(() => { notifier.stop(); stop() })
</script>

<template>
  <SidebarProvider class="h-dvh min-h-0 flex-col overflow-hidden">
    <ShellHeader>
      <SearchBar
        v-model:query="search"
        @submit="submitSearch"
        @select="openResult"
        @clear="clearSearch"
      />
    </ShellHeader>
    <div class="flex min-h-0 flex-1">
      <AppSidebar />
      <SidebarInset class="min-h-0 min-w-0 overflow-hidden">
        <CrashNotice />
        <div class="min-h-0 flex-1"><RouterView /></div>
      </SidebarInset>
    </div>
  </SidebarProvider>
</template>
