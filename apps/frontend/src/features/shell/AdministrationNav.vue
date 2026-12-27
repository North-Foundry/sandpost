<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { BotIcon, FileTextIcon, KeyRoundIcon, LayersIcon, MailboxIcon, SendIcon, ServerIcon, ShieldIcon, UsersIcon } from '@lucide/vue'
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu } from '@north-foundry/web-ui/sidebar'
import SidebarNavGroup from './SidebarNavGroup.vue'
import SidebarNavItem from './SidebarNavItem.vue'
import { useWorkspace } from './workspace'

const { t } = useI18n()

const route = useRoute()
const workspace = useWorkspace()

/*
 * Every signed-in user manages their own IMAP accounts and access tokens; the other sections are for owners,
 * and the API refuses everyone else as well.
 */
const ownerSections = computed(() => workspace.canAdminister.value
  ? [
    { name: 'admin-users', label: t('common.users'), icon: UsersIcon, routes: ['admin-users'] },
    { name: 'admin-scopes', label: t('common.scopes'), icon: LayersIcon, routes: ['admin-scopes'] }
  ]
  : [])
const smtpSections = computed(() => [
  {
    name: 'admin-smtp-access',
    to: { name: 'admin-smtp-access' },
    label: t('admin.smtp.nav'),
    icon: KeyRoundIcon,
    active: isCurrent(['admin-smtp-access']),
    badge: hasProblem(['smtp', 'http']) ? '!' : undefined
  },
  {
    name: 'admin-smtp-outbound',
    to: { name: 'admin-smtp-outbound' },
    label: t('outbound.nav'),
    icon: SendIcon,
    active: isCurrent(['admin-smtp-outbound'])
  }
])
const personalSections = [
  { name: 'imap', label: 'IMAP', icon: MailboxIcon, routes: ['imap', 'imap-account'], services: ['imap'] },
  { name: 'access-tokens', label: 'MCP', icon: BotIcon, routes: ['access-tokens'] }
]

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
          v-for="section in ownerSections"
          :key="section.name"
          :to="{ name: section.name }"
          :icon="section.icon"
          :label="section.label"
          :active="isCurrent(section.routes)"
        />
        <SidebarNavGroup
          v-if="workspace.canAdminister.value"
          label="SMTP"
          :icon="ServerIcon"
          :items="smtpSections"
          :badge-label="t('common.listener.notRunning')"
        />
        <SidebarNavItem
          v-if="workspace.canAdminister.value"
          :to="{ name: 'admin-spam' }"
          :icon="ShieldIcon"
          :label="t('spam.nav')"
          :active="isCurrent(['admin-spam', 'admin-spam-engine'])"
        />
        <SidebarNavItem
          v-for="section in personalSections"
          :key="section.name"
          :to="{ name: section.name }"
          :icon="section.icon"
          :label="section.label"
          :active="isCurrent(section.routes)"
          :badge="hasProblem(section.services) ? '!' : undefined"
          :badge-label="t('common.listener.notRunning')"
        />
        <SidebarNavItem
          v-if="workspace.canAdminister.value"
          :to="{ name: 'admin-logs' }"
          :icon="FileTextIcon"
          :label="t('logs.nav')"
          :active="isCurrent(['admin-logs'])"
        />
      </SidebarMenu>
    </SidebarGroupContent>
  </SidebarGroup>
</template>
