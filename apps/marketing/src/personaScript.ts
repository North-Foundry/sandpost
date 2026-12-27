type TokenKind = 'comment' | 'text' | 'duration' | 'instruction' | 'operator' | 'field'

const TOKEN_STYLES: Record<TokenKind, string> = {
  comment: 'color:#667;font-style:italic',
  text: 'color:#157a35',
  duration: 'color:#a85b00',
  instruction: 'color:#7038a8;font-weight:700',
  operator: 'color:#c0322b',
  field: 'color:#1d4fa8'
}

// Alternatives are tried in order, so words inside comments and quoted text are never colored.
const TOKENS =
  /(?<comment>\/\/.*)|(?<text>"(?:\\.|[^"\\])*")|(?<duration>\b\d+(?:ms|s|m|h|d)\b)|(?<instruction>\b(?:wait|open|click|link|if|else)\b)|(?<operator>==|!=|\b(?:contains|matches|and|or|not)\b)|(?<field>\b[a-z_]+(?:\.[a-z_]+)*\b)/g

/**
 * Escape text for use in HTML.
 */
function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * Color one line of PersonaScript as HTML. This is only a picture of the code: it does not check it.
 */
export function highlightLine(line: string): string {
  let html = ''
  let position = 0
  for (const match of line.matchAll(TOKENS)) {
    const kind = Object.entries(match.groups ?? {}).find(([, value]) => value !== undefined)?.[0] as TokenKind
    html += escapeHtml(line.slice(position, match.index))
    html += `<span style="${TOKEN_STYLES[kind]}">${escapeHtml(match[0])}</span>`
    position = match.index + match[0].length
  }
  return html + escapeHtml(line.slice(position))
}

/**
 * Draw a script as numbered, colored lines.
 */
export function codeLines(script: string): string {
  return script
    .trim()
    .split('\n')
    .map(
      (line, index) =>
        `<div style="display:flex;font:500 28px/50px 'IBM Plex Mono',monospace;border-bottom:2px solid #f1eee7"><span style="width:76px;padding-right:22px;margin-right:24px;text-align:right;color:#8b8f9c;border-right:2px solid #ece7dc">${index + 1}</span><span style="white-space:pre">${highlightLine(line) || ' '}</span></div>`
    )
    .join('')
}
