<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AccessTokenPermission, IssuedAccessToken } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Button } from '@north-foundry/web-ui/button'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { Spinner } from '@north-foundry/web-ui/spinner'
import BusyDialog from '@/components/BusyDialog.vue'
import SelectField from '@/components/SelectField.vue'

/**
 * Ask what a new token is for, what it may do and how long it lasts.
 */
const props = defineProps<{ canOrganize: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{
  /**
   * Hand the created token and its one-time secret to the page.
   */
  (event: 'created', issued: IssuedAccessToken): void
}>()

const client = useSandpostClient()
const { t } = useI18n()
const name = ref('')
const permission = ref<AccessTokenPermission>('read')
const expiry = ref<'30' | '90' | '365' | 'never'>('90')
const saving = ref(false)
const error = ref('')

const permissions = computed(() => [
  { value: 'read' as const, label: t('accessTokens.permissions.read') },
  ...(props.canOrganize ? [{ value: 'organize' as const, label: t('accessTokens.permissions.organize') }] : [])
])
const expiries = computed(() => [
  ...(['30', '90', '365'] as const).map((days) => ({ value: days, label: t('accessTokens.expiry.days', { days }) })),
  { value: 'never' as const, label: t('accessTokens.expiry.never') }
])

/**
 * Create the token and pass it on; the dialog keeps no copy of the secret.
 */
async function create(): Promise<void> {
  if (saving.value || !name.value.trim()) return
  saving.value = true
  error.value = ''
  try {
    const issued = await client.accessTokens.create({
      name: name.value.trim(),
      permission: permission.value,
      expiresInDays: expiry.value === 'never' ? null : Number(expiry.value)
    })
    open.value = false
    emit('created', issued)
  }
  catch (failure) {
    error.value = describeError(failure, t('accessTokens.createError'))
  }
  finally {
    saving.value = false
  }
}

watch(open, (opened) => {
  if (!opened) return
  name.value = ''
  permission.value = 'read'
  expiry.value = '90'
  error.value = ''
})
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="t('accessTokens.create')"
    :description="t('accessTokens.createDescription')"
    :busy="saving"
  >
    <form
      class="contents"
      @submit.prevent="create"
    >
      <DialogBody class="flex flex-col gap-4">
        <FieldGroup>
          <Field :data-disabled="saving">
            <FieldLabel for="access-token-name">{{ t('accessTokens.name') }}</FieldLabel>
            <Input
              id="access-token-name"
              v-model="name"
              placeholder="Claude Code"
              required
              maxlength="100"
              autocomplete="off"
              :disabled="saving"
            />
            <FieldDescription>{{ t('accessTokens.nameDescription') }}</FieldDescription>
          </Field>
          <Field :data-disabled="saving">
            <FieldLabel for="access-token-permission">{{ t('accessTokens.permission') }}</FieldLabel>
            <SelectField
              id="access-token-permission"
              v-model="permission"
              :options="permissions"
              :disabled="saving"
              aria-describedby="access-token-permission-description"
            />
            <FieldDescription id="access-token-permission-description">
              {{ permission === 'organize' ? t('accessTokens.permissions.organizeDescription') : t('accessTokens.permissions.readDescription') }}
              <template v-if="!canOrganize">{{ t('accessTokens.permissions.viewer') }}</template>
            </FieldDescription>
          </Field>
          <Field :data-disabled="saving">
            <FieldLabel for="access-token-expiry">{{ t('accessTokens.expires') }}</FieldLabel>
            <SelectField
              id="access-token-expiry"
              v-model="expiry"
              :options="expiries"
              :disabled="saving"
            />
          </Field>
          <FieldError
            v-if="error"
            role="alert"
          >
            {{ error }}
          </FieldError>
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="outline"
          type="button"
          :disabled="saving"
          @click="open = false"
        >
          {{ t('accessTokens.cancel') }}
        </Button>
        <Button
          type="submit"
          :disabled="saving || !name.trim()"
        >
          <Spinner
            v-if="saving"
            aria-hidden="true"
          />{{ saving ? t('accessTokens.creating') : t('accessTokens.create') }}
        </Button>
      </DialogFooter>
    </form>
  </BusyDialog>
</template>
