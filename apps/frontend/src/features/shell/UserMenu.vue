<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { BellIcon, BellOffIcon, ChevronsUpDownIcon, LanguagesIcon, LogOutIcon, PaletteIcon, SettingsIcon } from '@lucide/vue'
import { describeError } from '@/utils/errors'
import { cn } from '@/lib/utils'
import { Avatar } from '@north-foundry/web-ui/avatar'
import {
  DropdownMenu, DropdownMenuAccount, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@north-foundry/web-ui/sidebar'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { LOCALE_NAMES, SUPPORTED_LOCALES, setLocale } from '@/i18n'
import { COLOR_MODES, useTheme } from '@/composables/useTheme'
import { useNotificationSetting } from '@/runtime/notifications'
import { settingsShortcutLabel } from '@/runtime/settingsShortcut'
import { useWorkspace } from './workspace'

const { t, locale } = useI18n()

const router = useRouter()
const workspace = useWorkspace()
const { chooseMode, mode, theme } = useTheme()
const { setEnabled: setNotificationsEnabled, undecided: notificationsUndecided } = useNotificationSetting()
const loggingOut = ref(false)
const logoutError = ref('')

/**
 * A live connection is the normal state, so only connecting and offline are shown.
 */
const status = computed(() => ({
  connected: null,
  connecting: { label: t('common.connecting'), detail: t('common.waitingServer'), dot: 'bg-warning animate-pulse' },
  disconnected: { label: t('common.offline'), detail: t('common.reconnecting'), dot: 'bg-destructive' }
})[workspace.connection.value])

/**
 * Name the menu, with the question it holds: the dot that points to it is hidden from screen readers.
 */
const menuLabel = computed(() => notificationsUndecided.value
  ? `${t('common.accountAppearance')}. ${t('settings.notificationRequest.title')}`
  : t('common.accountAppearance'))

/**
 * Revoke the session; the workspace returns to the login page.
 */
async function logout(): Promise<void> {
  if (loggingOut.value) return
  loggingOut.value = true
  logoutError.value = ''
  try {
    await workspace.logout()
  }
  catch (error) {
    logoutError.value = describeError(error, t('common.logoutFailed'))
  }
  finally {
    loggingOut.value = false
  }
}
</script>

<template>
  <div
    v-if="status"
    class="flex items-center gap-2 px-2 pb-1 text-micro text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden"
    role="status"
    :title="status.detail"
  >
    <span
      :class="cn('size-1.5 shrink-0 rounded-full', status.dot)"
      aria-hidden="true"
    />
    <span class="shrink-0">{{ status.label }}</span>
    <span class="min-w-0 truncate text-sidebar-foreground/50">· {{ status.detail }}</span>
  </div>
  <p
    v-if="logoutError"
    class="px-2 text-micro text-destructive"
    role="alert"
  >
    {{ logoutError }}
  </p>
  <SidebarMenu>
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger
          as-child
          data-slot="sidebar-menu-button"
        >
          <SidebarMenuButton
            size="lg"
            :aria-label="menuLabel"
          >
            <!--
              On the icon rail the avatar fills the button, as the library asks of a large row's picture.
            -->
            <Avatar
              :name="workspace.user.value?.name ?? ''"
              class="group-data-[collapsible=icon]:size-full"
            />
            <span class="grid min-w-0 flex-1">
              <span class="truncate">{{ workspace.user.value?.name ?? '…' }}</span>
              <span class="truncate text-micro">{{ workspace.user.value?.email }}</span>
            </span>
            <ChevronsUpDownIcon aria-hidden="true" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          class="w-(--reka-dropdown-menu-trigger-width) min-w-56"
        >
          <DropdownMenuAccount
            :name="workspace.user.value?.name ?? ''"
            :description="workspace.user.value?.email"
          >
            <span class="truncate capitalize">{{ workspace.user.value ? t(`common.roles.${workspace.user.value.role}`) : '' }}</span>
          </DropdownMenuAccount>
          <!--
            Asked only in browsers, until the user answers; the settings can change it later.
          -->
          <template v-if="notificationsUndecided">
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>{{ t('settings.notificationRequest.title') }}</DropdownMenuLabel>
              <DropdownMenuItem @select="setNotificationsEnabled(true)"><BellIcon />{{ t('settings.notificationRequest.accept') }}</DropdownMenuItem>
              <DropdownMenuItem @select="setNotificationsEnabled(false)"><BellOffIcon />{{ t('settings.notificationRequest.decline') }}</DropdownMenuItem>
            </DropdownMenuGroup>
          </template>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><LanguagesIcon />{{ t('common.language') }}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  :model-value="locale"
                  @update:model-value="setLocale"
                >
                  <DropdownMenuRadioItem
                    v-for="language in SUPPORTED_LOCALES"
                    :key="language"
                    :value="language"
                    :lang="language"
                  >
                    {{ LOCALE_NAMES[language] }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub v-if="theme.schemes !== false">
              <DropdownMenuSubTrigger><PaletteIcon />{{ t('settings.appearance') }}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  :model-value="mode"
                  @update:model-value="chooseMode"
                >
                  <DropdownMenuRadioItem
                    v-for="option in COLOR_MODES"
                    :key="option"
                    :value="option"
                  >
                    {{ t(`settings.modes.${option}`) }}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuItem @select="router.push({ name: 'settings' })">
              <SettingsIcon />{{ t('settings.title') }}
              <DropdownMenuShortcut v-if="settingsShortcutLabel">{{ settingsShortcutLabel }}</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              :disabled="loggingOut"
              :aria-label="t('common.signOut')"
              @select="logout"
            >
              <Spinner
                v-if="loggingOut"
                aria-hidden="true"
              /><LogOutIcon v-else />{{ loggingOut ? t('common.signingOut') : t('common.signOut') }}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <!--
        The icon rail hides the status line, so a dot at the avatar's corner stands in for it.
      -->
      <span
        v-if="status"
        :class="cn('pointer-events-none absolute top-0 right-0 hidden size-2 rounded-full group-data-[collapsible=icon]:block', status.dot)"
        aria-hidden="true"
      />
      <!--
        Tells that the menu holds a question about notifications.
      -->
      <span
        v-else-if="notificationsUndecided"
        class="pointer-events-none absolute top-1 right-1 size-2 rounded-full bg-primary"
        aria-hidden="true"
      />
    </SidebarMenuItem>
  </SidebarMenu>
</template>
