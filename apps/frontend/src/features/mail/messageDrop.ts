import type { MailFolder } from '@/features/shell/workspace'

/**
 * Tell whether messages can be dropped on a folder: Inbox, Trash and manual folders hold mail, the others only
 * filter it. `source` is the place known to hold all of them already, null for Inbox and undefined when unknown;
 * dropping there would change nothing, as would dropping trashed mail on Trash.
 */
export function acceptsMessages(folder: MailFolder, source: string | null | undefined, inTrash: boolean): boolean {
  if (folder.kind === 'trash') return !inTrash
  if (folder.kind === 'inbox') return source !== null
  return folder.kind === 'folder' && folder.id !== source
}
