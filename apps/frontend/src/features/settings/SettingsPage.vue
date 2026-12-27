<script setup lang="ts">
import { computed } from 'vue'
import { MonitorIcon, MoonIcon, SunIcon } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import LanguageSelector from '@/components/LanguageSelector.vue'
import { LOGIN_STARTS } from '@/api/desktop'
import SelectField from '@/components/SelectField.vue'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { NumberField, NumberFieldContent, NumberFieldDecrement, NumberFieldIncrement, NumberFieldInput } from '@north-foundry/web-ui/number-field'
import { Switch } from '@north-foundry/web-ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@north-foundry/web-ui/toggle-group'
import { availableThemes, COLOR_MODES, useTheme } from '@/composables/useTheme'
import { useZoom, ZOOM_RANGE } from '@/composables/useZoom'
import { useBackgroundSetting } from '@/runtime/background'
import { useNotificationSetting } from '@/runtime/notifications'
import { SPLASH_STORAGE_KEY } from '@/features/splash/playSplash'
import SettingRow from './SettingRow.vue'

const { locale, t } = useI18n()
const { accent, chooseAccent, chooseMode, chooseTheme, mode, theme } = useTheme()

/**
 * Only the desktop app has an opening animation and a size of its own; browsers have their zoom.
 */
const isDesktop = window.sandpost !== undefined
const zoom = isDesktop ? useZoom() : null
const splash = useStorage(SPLASH_STORAGE_KEY, true)

const { enabled: notificationsEnabled, obstacle: notificationObstacle, setEnabled: setNotificationsEnabled } = useNotificationSetting()

const { state: background, failed: backgroundFailed, setKeepRunning, chooseLoginStart } = useBackgroundSetting()

const modeIcons = { auto: MonitorIcon, light: SunIcon, dark: MoonIcon }
const themeOptions = availableThemes.map(({ value, name }) => ({ value, label: name }))
const accentOptions = computed(() => (theme.value.accents ?? []).map(({ value, name }) => ({ value, label: name })))

/**
 * Take the size picked.
 */
function chooseZoom(size: number | null | undefined): void {
  if (zoom && size) zoom.level.value = size
}
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
      <div class="flex flex-col gap-1">
        <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ t('settings.title') }}</h1>
        <p class="text-control text-muted-foreground">{{ t('settings.description') }}</p>
      </div>

      <section
        class="flex flex-col gap-2"
        aria-labelledby="settings-appearance"
      >
        <h2
          id="settings-appearance"
          class="text-control font-medium text-muted-foreground"
        >
          {{ t('settings.appearance') }}
        </h2>
        <div class="divide-y rounded border bg-card text-card-foreground">
          <SettingRow
            v-slot="{ hintIdentifier }"
            :title="t('settings.mode')"
            :hint="theme.schemes === false ? t('settings.modeFixed', { theme: theme.name }) : t('settings.modeHint')"
          >
            <ToggleGroup
              type="single"
              :model-value="mode"
              :disabled="theme.schemes === false"
              :aria-label="t('settings.mode')"
              :aria-describedby="hintIdentifier"
              @update:model-value="chooseMode"
            >
              <ToggleGroupItem
                v-for="option in COLOR_MODES"
                :key="option"
                :value="option"
              >
                <component
                  :is="modeIcons[option]"
                  aria-hidden="true"
                />{{ t(`settings.modes.${option}`) }}
              </ToggleGroupItem>
            </ToggleGroup>
          </SettingRow>
          <SettingRow :title="t('settings.theme')">
            <SelectField
              :model-value="theme.value"
              :options="themeOptions"
              class="w-52"
              :aria-label="t('settings.theme')"
              @update:model-value="chooseTheme"
            >
              <template #option="{ option }">
                <span class="flex items-center gap-2">
                  <span
                    :data-theme-sample="option.value"
                    class="grid h-5 w-6 shrink-0 place-items-center rounded-sm border bg-(--sample-ground) text-micro leading-none font-semibold text-(--sample-ink)"
                    aria-hidden="true"
                  >Aa</span>
                  {{ option.label }}
                </span>
              </template>
            </SelectField>
          </SettingRow>
          <SettingRow
            v-if="accent"
            :title="t('settings.accent')"
          >
            <SelectField
              :model-value="accent.value"
              :options="accentOptions"
              class="w-52"
              :aria-label="t('settings.accent')"
              @update:model-value="chooseAccent"
            >
              <template #option="{ option }">
                <span class="flex items-center gap-2">
                  <span
                    :data-theme-sample="theme.value"
                    :data-accent-sample="option.value"
                    class="mx-1 size-4 shrink-0 rounded-full border bg-(--sample-accent)"
                    aria-hidden="true"
                  />
                  {{ option.label }}
                </span>
              </template>
            </SelectField>
          </SettingRow>
          <SettingRow
            v-if="zoom"
            v-slot="{ hintIdentifier }"
            :title="t('settings.zoom')"
            :hint="t('settings.zoomHint')"
          >
            <NumberField
              v-bind="ZOOM_RANGE"
              :model-value="zoom.level.value"
              variant="joined"
              steps-only
              class="w-36"
              :format-options="{ style: 'unit', unit: 'percent' }"
              :locale="locale"
              disable-wheel-change
              @update:model-value="chooseZoom"
            >
              <NumberFieldContent>
                <NumberFieldDecrement :aria-label="t('settings.zoomOut')" />
                <NumberFieldInput
                  :aria-label="t('settings.zoom')"
                  :aria-describedby="hintIdentifier"
                />
                <NumberFieldIncrement :aria-label="t('settings.zoomIn')" />
              </NumberFieldContent>
            </NumberField>
          </SettingRow>
          <SettingRow
            v-if="isDesktop"
            v-slot="{ hintIdentifier }"
            :title="t('settings.splash')"
            :hint="t('settings.splashHint')"
          >
            <Switch
              v-model="splash"
              :aria-label="t('settings.splash')"
              :aria-describedby="hintIdentifier"
            />
          </SettingRow>
        </div>
      </section>

      <section
        class="flex flex-col gap-2"
        aria-labelledby="settings-general"
      >
        <h2
          id="settings-general"
          class="text-control font-medium text-muted-foreground"
        >
          {{ t('settings.general') }}
        </h2>
        <Alert
          v-if="backgroundFailed"
          variant="destructive"
        >
          <AlertDescription>{{ t('settings.backgroundFailed') }}</AlertDescription>
        </Alert>
        <div class="divide-y rounded border bg-card text-card-foreground">
          <SettingRow
            v-slot="{ hintIdentifier }"
            :title="t('settings.notifications')"
            :hint="t(`settings.notificationHints.${notificationObstacle ?? 'available'}`)"
          >
            <Switch
              :model-value="notificationsEnabled"
              :disabled="notificationObstacle !== null"
              :aria-label="t('settings.notifications')"
              :aria-describedby="hintIdentifier"
              @update:model-value="setNotificationsEnabled"
            />
          </SettingRow>
          <SettingRow
            v-if="background"
            v-slot="{ hintIdentifier }"
            :title="t('settings.background')"
            :hint="t('settings.backgroundHint')"
          >
            <Switch
              :model-value="background.keepRunning"
              :aria-label="t('settings.background')"
              :aria-describedby="hintIdentifier"
              @update:model-value="setKeepRunning"
            />
          </SettingRow>
          <SettingRow
            v-if="background"
            v-slot="{ hintIdentifier }"
            :title="t('settings.loginStart')"
            :hint="t(`settings.loginStartHints.${background.loginStart}`)"
          >
            <ToggleGroup
              type="single"
              :model-value="background.loginStart"
              :aria-label="t('settings.loginStart')"
              :aria-describedby="hintIdentifier"
              @update:model-value="chooseLoginStart"
            >
              <ToggleGroupItem
                v-for="choice in LOGIN_STARTS"
                :key="choice"
                :value="choice"
                :disabled="choice === 'background' && !background.keepRunning"
              >
                {{ t(`settings.loginStarts.${choice}`) }}
              </ToggleGroupItem>
            </ToggleGroup>
          </SettingRow>
          <SettingRow :title="t('common.language')"><LanguageSelector /></SettingRow>
        </div>
      </section>
    </div>
  </div>
</template>
