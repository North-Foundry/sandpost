/**
 * Quote a value for a POSIX shell only when it needs it.
 */
function shellQuoted(value: string): string {
  return /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll('\'', '\'\\\'\'')}'`
}

/**
 * Build the command that adds this server to Claude Code.
 */
export function claudeCodeCommand(url: string, secret: string): string {
  return `claude mcp add --transport http sandpost ${shellQuoted(url)} --header "Authorization: Bearer ${secret}"`
}

/**
 * Build the `mcpServers` configuration that most other clients read from a JSON file.
 */
export function jsonConfiguration(url: string, secret: string): string {
  return JSON.stringify({
    mcpServers: { sandpost: { type: 'http', url, headers: { Authorization: `Bearer ${secret}` } } }
  }, null, 2)
}
