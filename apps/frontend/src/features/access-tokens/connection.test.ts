import { describe, expect, it } from 'vitest'
import { claudeCodeCommand, jsonConfiguration } from './connection'

describe('MCP client configuration', () => {
  it('builds the Claude Code command, quoting only addresses that need it', () => {
    expect(claudeCodeCommand('http://127.0.0.1:8025/mcp', 'SANDPOST-abc'))
      .toBe('claude mcp add --transport http sandpost http://127.0.0.1:8025/mcp --header "Authorization: Bearer SANDPOST-abc"')
    expect(claudeCodeCommand('http://[::1]:8025/mcp', 'x')).toContain("'http://[::1]:8025/mcp'")
  })

  it('builds valid JSON for other clients', () => {
    expect(JSON.parse(jsonConfiguration('https://mail.example.test/mcp', 'SANDPOST-abc'))).toEqual({
      mcpServers: {
        sandpost: { type: 'http', url: 'https://mail.example.test/mcp', headers: { Authorization: 'Bearer SANDPOST-abc' } },
      },
    })
  })
})
