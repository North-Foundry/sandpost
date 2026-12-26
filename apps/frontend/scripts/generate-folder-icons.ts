/**
 * Write the names of the folder icons where the MCP server embeds them.
 *
 * The interface's own list decides which icons exist. Every build that compiles the server runs
 * this first; the result is committed because Cargo alone, without Node.js, must build it too.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { FOLDER_ICON_OPTIONS } from '../src/features/mail/folderIcons.ts'

const destination = path.resolve(import.meta.dirname, '../../../crates/sandpost-mcp/src/tools/folder-icons.txt')
const names = FOLDER_ICON_OPTIONS.map(({ id }) => `${id}\n`).join('')

// An untouched file keeps its date, so Cargo does not compile the server again for nothing.
if (!existsSync(destination) || readFileSync(destination, 'utf8') !== names) {
  mkdirSync(path.dirname(destination), { recursive: true })
  writeFileSync(destination, names)
  console.log(`Wrote ${FOLDER_ICON_OPTIONS.length} folder icon names to ${destination}`)
}
