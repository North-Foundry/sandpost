<script setup lang="ts">
import { onMounted, ref, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ImapLocalFolder } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import QueryEditor from '@/features/query/QueryEditor.vue'

/**
 * Create or edit a Smart Folder owned by one Independent account; the owning dialog provides the buttons.
 */
const saving = defineModel<boolean>('saving', { required: true })

/**
 * Whether the draft can be saved, for the owner's submit button.
 */
const valid = defineModel<boolean>('valid', { required: true })
const props = defineProps<{
  accountId: string,

  /**
   * The folder being edited, or null to create one.
   */
  folder: ImapLocalFolder | null
}>()
const emit = defineEmits<{
  /**
   * Return the saved folder definition to its owning account dialog.
   */
  (event: 'saved', folder: ImapLocalFolder): void
}>()
const client = useSandpostClient()
const { t } = useI18n()
const form = ref<HTMLFormElement | null>(null)
const name = ref(props.folder?.name ?? '')
const filter = ref(props.folder?.filter ?? '')
const filterValid = ref<boolean | null>(null)
const error = ref('')

/**
 * Save the folder and report it to the parent.
 */
async function save(): Promise<void> {
  if (saving.value || !name.value.trim() || filterValid.value !== true) return
  saving.value = true
  error.value = ''
  const input = { name: name.value.trim(), filter: filter.value.trim() }
  try {
    const saved = props.folder
      ? await client.imap.folders.update(props.accountId, props.folder.id, input)
      : await client.imap.folders.create(props.accountId, input)
    emit('saved', saved)
  }
  catch (failure) {
    const message = describeError(failure, t('imap.errors.saveFolder'))
    error.value = message === 'Conflict' ? t('imap.errors.folderNameTaken') : message
  }
  finally { saving.value = false }
}

watchEffect(() => { valid.value = Boolean(name.value.trim()) && filterValid.value === true })
onMounted(() => form.value?.querySelector?.<HTMLInputElement>('input')?.focus())
</script>

<template>
  <form
    ref="form"
    class="flex flex-col gap-4"
    @submit.prevent="save"
  >
    <div class="flex flex-col gap-1">
      <h3 class="text-control font-medium">{{ folder ? t('imap.folder.editTitle') : t('imap.folder.newTitle') }}</h3>
      <FieldDescription>{{ t('imap.folder.description') }}</FieldDescription>
    </div>
    <FieldGroup>
      <Field :data-disabled="saving">
        <FieldLabel for="imap-folder-name">{{ t('imap.folder.mailboxName') }}</FieldLabel>
        <Input
          id="imap-folder-name"
          v-model="name"
          :placeholder="t('imap.folder.namePlaceholder')"
          required
          maxlength="100"
          autocomplete="off"
          :disabled="saving"
        />
      </Field>
      <Field
        :data-disabled="saving"
        :data-invalid="filterValid === false"
      >
        <FieldLabel for="imap-folder-query">{{ t('imap.folder.query') }}</FieldLabel>
        <QueryEditor
          id="imap-folder-query"
          v-model="filter"
          v-model:valid="filterValid"
          :disabled="saving"
          :empty-hint="t('imap.folder.emptyQueryHint')"
        />
      </Field>
      <FieldError
        v-if="error"
        role="alert"
      >
        {{ error }}
      </FieldError>
    </FieldGroup>
  </form>
</template>
