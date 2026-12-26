<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import { CodeIcon, InfoIcon, Settings2Icon } from '@lucide/vue'
import type { Persona } from '@/api/contracts'
import { describeError } from '@/utils/errors'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import BusyDialog from '@/components/BusyDialog.vue'
import FolderIconPicker from '@/features/mail/FolderIconPicker.vue'
import { folderIcon } from '@/features/mail/folderIcons'
import { useWorkspace } from '@/features/shell/workspace'
import PersonaScriptEditor from './PersonaScriptEditor.vue'

/** The least an email address needs, as the browser asks of an email field. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/

const open = defineModel<boolean>('open', { required: true })

/**
 * The Persona being edited, or null to create one.
 */
const props = defineProps<{ persona: Persona | null }>()
const emit = defineEmits<{ (event: 'saved', persona: Persona): void }>()
const { t } = useI18n()
const workspace = useWorkspace()
const name = ref('')
const icon = ref<string | null>(null)
const address = ref('')
const script = ref('')
const scriptValid = ref<boolean | null>(null)
const enabled = ref(true)
const saving = ref(false)
const error = ref('')
const editing = computed(() => props.persona !== null)

/**
 * Dialog tab: identity and delivery settings, or the PersonaScript.
 */
const activeTab = ref<'general' | 'script'>('general')

/**
 * The browser cannot check the address while the script tab hides its field, so the dialog checks its shape itself.
 */
const addressInvalid = computed(() => Boolean(address.value.trim()) && !EMAIL_SHAPE.test(address.value.trim()))
const formValid = computed(() => Boolean(name.value.trim() && address.value.trim()) && !addressInvalid.value && scriptValid.value === true)

/**
 * Explain an address whose access is not covered for every message.
 */
const accessNotice = computed(() => {
  const persona = props.persona
  if (!persona || persona.address !== address.value.trim().toLowerCase()) return ''
  if (persona.addressAccess === 'perMessage') return t('personas.access.perMessage')
  if (persona.addressAccess === 'denied') return t('personas.access.denied')
  return ''
})

/**
 * Create or update the Persona, keeping the dialog open with the server's explanation on failure.
 */
async function save(): Promise<void> {
  if (saving.value || !formValid.value) return
  saving.value = true
  error.value = ''
  try {
    const saved = await workspace.savePersona(props.persona?.id ?? null, {
      name: name.value.trim(),
      icon: icon.value,
      address: address.value.trim(),
      script: script.value,
      enabled: enabled.value
    })
    open.value = false
    emit('saved', saved)
  }
  catch (failure) {
    error.value = describeError(failure, t('personas.saveFailed'))
  }
  finally { saving.value = false }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.persona?.name ?? ''
  icon.value = props.persona?.icon ?? null
  address.value = props.persona?.address ?? ''
  script.value = props.persona?.script ?? 'wait 5s;\nopen;\n'
  enabled.value = props.persona?.enabled ?? true
  error.value = ''
  activeTab.value = 'general'
}, { immediate: true })
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="editing ? t('personas.dialog.editTitle') : t('personas.dialog.createTitle')"
    :description="t('personas.dialog.description')"
    :busy="saving"
  >
    <form
      class="contents"
      @submit.prevent="save"
    >
      <Tabs
        v-model="activeTab"
        variant="border"
        class="contents"
      >
        <TabsList :aria-label="t('personas.dialog.sections')">
          <TabsTrigger value="general">
            <Settings2Icon aria-hidden="true" />{{ t('personas.dialog.tab.general') }}
            <span
              v-if="addressInvalid"
              class="size-1.5 rounded-full bg-destructive"
              :title="t('common.invalidTab')"
            />
          </TabsTrigger>
          <TabsTrigger value="script">
            <CodeIcon aria-hidden="true" />{{ t('personas.field.script') }}
            <span
              v-if="scriptValid === false"
              class="size-1.5 rounded-full bg-destructive"
              :title="t('common.invalidTab')"
            />
          </TabsTrigger>
        </TabsList>
        <DialogBody class="flex flex-col gap-4">
          <TabsContent value="general">
            <FieldGroup>
              <div class="grid gap-4 sm:grid-cols-2">
                <Field :data-disabled="saving">
                  <FieldLabel for="persona-name">{{ t('personas.field.name') }}</FieldLabel>
                  <Input
                    id="persona-name"
                    v-model="name"
                    :placeholder="t('personas.field.namePlaceholder')"
                    required
                    maxlength="100"
                    autocomplete="off"
                    :disabled="saving"
                  />
                </Field>
                <Field
                  :data-disabled="saving"
                  :data-invalid="addressInvalid"
                >
                  <FieldLabel for="persona-address">{{ t('personas.field.address') }}</FieldLabel>
                  <Input
                    id="persona-address"
                    v-model="address"
                    type="email"
                    :placeholder="t('personas.field.addressPlaceholder')"
                    required
                    maxlength="254"
                    autocomplete="off"
                    spellcheck="false"
                    class="font-mono"
                    :disabled="saving"
                    aria-describedby="persona-address-hint"
                    :aria-invalid="addressInvalid"
                  />
                  <FieldError v-if="addressInvalid">{{ t('personas.field.invalidAddress') }}</FieldError>
                </Field>
              </div>
              <FieldDescription id="persona-address-hint">{{ t('personas.field.addressHint') }}</FieldDescription>
              <Field :data-disabled="saving">
                <FieldLabel for="persona-icon">{{ t('mail.icon.label') }}</FieldLabel>
                <FolderIconPicker
                  id="persona-icon"
                  v-model="icon"
                  :default-icon="folderIcon(null, 'persona')"
                  :disabled="saving"
                />
              </Field>
              <Alert v-if="accessNotice">
                <InfoIcon />
                <AlertDescription>{{ accessNotice }}</AlertDescription>
              </Alert>
              <Field
                orientation="horizontal"
                :data-disabled="saving"
              >
                <Checkbox
                  id="persona-enabled"
                  v-model="enabled"
                  :disabled="saving"
                />
                <FieldContent>
                  <FieldLabel for="persona-enabled">{{ t('personas.field.enabled') }}</FieldLabel>
                  <FieldDescription>{{ t('personas.field.enabledHint') }}</FieldDescription>
                </FieldContent>
              </Field>
            </FieldGroup>
          </TabsContent>
          <TabsContent
            value="script"
            force-mount
            class="data-[state=inactive]:hidden"
          >
            <Field
              :data-disabled="saving"
              :data-invalid="scriptValid === false"
            >
              <FieldLabel
                for="persona-script"
                class="sr-only"
              >
                {{ t('personas.field.script') }}
              </FieldLabel>
              <PersonaScriptEditor
                id="persona-script"
                v-model="script"
                v-model:valid="scriptValid"
                :disabled="saving"
              />
            </Field>
          </TabsContent>
          <FieldError
            v-if="error"
            role="alert"
          >
            {{ error }}
          </FieldError>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            type="button"
            :disabled="saving"
            @click="open = false"
          >
            {{ t('common.cancel') }}
          </Button>
          <Button
            type="submit"
            :disabled="saving || !formValid"
          >
            <Spinner
              v-if="saving"
              aria-hidden="true"
            />{{ saving ? t('personas.saving') : editing ? t('personas.save') : t('personas.create') }}
          </Button>
        </DialogFooter>
      </Tabs>
    </form>
  </BusyDialog>
</template>
