<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { BotIcon, KeyRoundIcon, LayersIcon, MailboxIcon, SendIcon, UsersIcon } from '@lucide/vue'
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu } from '@north-foundry/web-ui/sidebar'
import SidebarNavItem from './SidebarNavItem.vue'
import { useWorkspace } from './workspace'

const { t } = useI18n()

const route = useRoute()
const workspace = useWorkspace()

/*
 * Every signed-in user manages their own IMAP accounts and access tokens; the other sections are for owners,
 * and the API refuses everyone else as well.
 */
const sections = computed(() => [
  ...(workspace.canAdminister.value
    ? [
      { name: 'admin-users', label: t('common.users'), icon: UsersIcon, routes: ['admin-users'] },
      { name: 'admin-scopes', label: t('common.scopes'), icon: LayersIcon, routes: ['admin-scopes'] },
      { name: 'admin-smtp-access', label: 'SMTP', icon: KeyRoundIcon, routes: ['admin-smtp-access'], services: ['smtp', 'http'] },
      { name: 'admin-smtp-outbound', label: t('outbound.nav'), icon: SendIcon, routes: ['admin-smtp-outbound'] },
    ]
    : []),
  { name: 'imap', label: 'IMAP', icon: MailboxIcon, routes: ['imap', 'imap-account'], services: ['imap'] },
  { name: 'access-tokens', label: 'MCP', icon: BotIcon, routes: ['access-tokens'] },
])

/**
 * Report whether a service explained in a section is not running.
 */
function hasProblem(services: string[] = []): boolean {
  return workspace.listenerProblems.value.some((problem) => services.includes(problem.service))
}

/**
 * Report whether a section owns the current route.
 */
function isCurrent(routes: string[]): boolean {
  return typeof route.name === 'string' && routes.includes(route.name)
}
</script>

<template>
  <SidebarGroup class="mt-auto">
    <SidebarGroupLabel>{{ t('common.administration') }}</SidebarGroupLabel>
    <SidebarGroupContent>
      <SidebarMenu>
        <SidebarNavItem
          v-for="section in sections"
          :key="section.name"
          :to="{ name: section.name }"
          :icon="section.icon"
          :label="section.label"
          :active="isCurrent(section.routes)"
          :badge="hasProblem(section.services) ? '!' : undefined"
          :badge-label="t('common.listener.notRunning')"
        />
      </SidebarMenu>
    </SidebarGroupContent>
  </SidebarGroup>
</template>
