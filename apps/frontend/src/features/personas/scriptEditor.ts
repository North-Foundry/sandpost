/**
 * What the shared code editor needs for PersonaScript: a stream language that highlights statements and, inside
 * `if (...)`, the Sandpost query words with the query editor's classification; statement completion; and inline
 * diagnostics reported by the server.
 */
import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { StreamLanguage, indentUnit, type StringStream } from '@codemirror/language'
import type { Diagnostic } from '@codemirror/lint'
import type { Extension } from '@codemirror/state'
import { tags } from '@lezer/highlight'
import { characterIndexForByteOffset } from '@/api/admin'
import type { PersonaScriptDiagnostic } from '@/api/contracts'
import { asSentence } from '@/utils/errors'
import { classifyQueryWord } from '@/features/query/vocabulary'

type ScriptTokenKind = 'keyword' | 'field' | 'operator' | 'string' | 'number' | 'punctuation' | 'comment'

/**
 * Tokenizer state carried across lines.
 */
interface ScriptState {
  /**
   * The quote character of an unterminated string, or null.
   */
  quote: string | null,
  comment: boolean,

  /**
   * Parenthesis depth inside an `if` condition; zero outside conditions.
   */
  condition: number,

  /**
   * The previous word was `if`, so the next `(` opens a condition.
   */
  afterIf: boolean
}

const KEYWORDS = new Set(['open', 'wait', 'click', 'link', 'if', 'else'])
const TOKEN_TAGS = {
  keyword: tags.keyword,
  field: tags.propertyName,
  operator: tags.operator,
  string: tags.string,
  number: tags.number,
  punctuation: tags.bracket,
  comment: tags.comment
} satisfies Record<ScriptTokenKind, unknown>

/**
 * Read the rest of a string literal, which may continue on later lines.
 */
function readString(stream: StringStream, state: ScriptState): ScriptTokenKind {
  while (!stream.eol()) {
    const character = stream.next()
    if (character === '\\') stream.next()
    else if (character === state.quote) { state.quote = null; break }
  }
  return 'string'
}

/**
 * Classify the next token of PersonaScript source.
 */
export function scriptToken(stream: StringStream, state: ScriptState): ScriptTokenKind | null {
  if (state.comment) {
    if (stream.skipTo('*/')) { stream.match('*/'); state.comment = false }
    else stream.skipToEnd()
    return 'comment'
  }
  if (state.quote) return readString(stream, state)
  if (stream.eatSpace()) return null
  if (stream.match('//')) { stream.skipToEnd(); return 'comment' }
  if (stream.match('/*')) { state.comment = true; return scriptToken(stream, state) ?? 'comment' }
  const quote = stream.peek()
  if (quote === '"' || quote === '\'') { stream.next(); state.quote = quote; return readString(stream, state) }
  if (state.condition > 0) {
    if (stream.eat('(')) { state.condition += 1; return 'punctuation' }
    if (stream.eat(')')) { state.condition -= 1; return 'punctuation' }
    if (stream.match(/^(?:==|!=|>=|<=|<|>)/)) return 'operator'
    if (stream.match(/^-?\d+/)) return 'number'
    const word = stream.match(/^[A-Za-z_][A-Za-z0-9_.-]*/) as RegExpMatchArray | null
    if (word) {
      const kind = classifyQueryWord(word[0])
      return kind === 'plain' ? null : kind === 'number' ? 'number' : kind
    }
    return '[]'.includes(stream.next() ?? '') ? 'punctuation' : null
  }
  if (stream.match(/^\d+(?:ms|s|m)\b/)) return 'number'
  const word = stream.match(/^[A-Za-z_][A-Za-z0-9_]*/) as RegExpMatchArray | null
  if (word) {
    state.afterIf = word[0] === 'if'
    if (KEYWORDS.has(word[0])) return 'keyword'
    return (word[0] === 'text' || word[0] === 'href') && stream.match(/^\s*:/, false) ? 'field' : null
  }
  const character = stream.next() ?? ''
  if (character === '(' && state.afterIf) { state.afterIf = false; state.condition = 1; return 'punctuation' }
  return '(){};:,'.includes(character) ? 'punctuation' : null
}

const scriptLanguage = StreamLanguage.define<ScriptState>({
  name: 'personascript',

  /**
   * Start every document outside strings, comments, and conditions.
   */
  startState: () => ({ quote: null, comment: false, condition: 0, afterIf: false }),

  /**
   * Copy the tokenizer state for incremental reparsing.
   */
  copyState: (state) => ({ ...state }),
  token: scriptToken,
  languageData: { closeBrackets: { brackets: ['(', '{', '"'] }, commentTokens: { line: '//', block: { open: '/*', close: '*/' } } },
  tokenTable: TOKEN_TAGS
})

/**
 * Statement templates offered at the start of a statement.
 */
const STATEMENTS = [
  { label: 'open;', detail: 'open the message' },
  { label: 'wait 5s;', detail: 'pause' },
  { label: 'click link("a");', detail: 'CSS selector' },
  { label: 'click link(text: "");', detail: 'link text' },
  { label: 'click link(href: "**");', detail: 'URL pattern' },
  { label: 'if () {\n}', detail: 'query condition' }
] as const

/**
 * Report whether a position lies inside an `if (...)` condition, where query syntax applies instead of statements.
 * Strings and comments are skipped like the tokenizer skips them.
 */
export function insideCondition(source: string, position: number): boolean {
  let depth = 0
  let afterIf = false
  let index = 0
  while (index < position) {
    const rest = source.slice(index)
    if (rest.startsWith('//')) {
      const end = source.indexOf('\n', index)
      index = end < 0 ? position : end
      continue
    }
    if (rest.startsWith('/*')) {
      const end = source.indexOf('*/', index + 2)
      index = end < 0 ? position : end + 2
      continue
    }
    const character = source[index]
    if (character === '"' || character === '\'') {
      index += 1
      while (index < position && source[index] !== character) index += source[index] === '\\' ? 2 : 1
      index += 1
      continue
    }
    const word = /^[A-Za-z_][A-Za-z0-9_.-]*/.exec(rest)
    if (word) {
      if (depth === 0) afterIf = word[0] === 'if'
      index += word[0].length
      continue
    }
    if (character === '(') {
      if (depth > 0) depth += 1
      else if (afterIf) depth = 1
      afterIf = false
    }
    else if (character === ')') {
      if (depth > 0) depth -= 1
    }
    else if (!/\s/.test(character)) {
      afterIf = false
    }
    index += 1
  }
  return depth > 0
}

/**
 * Offer statement templates outside conditions.
 */
function completeStatement(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[A-Za-z]*/)
  if (!word || (word.from === word.to && !context.explicit)) return null
  if (insideCondition(context.state.doc.toString(), context.pos)) return null
  return {
    from: word.from,
    options: STATEMENTS.map((statement, index) => ({ label: statement.label, detail: statement.detail, type: 'keyword', boost: 99 - index })),
    validFor: /^[A-Za-z]*$/
  }
}

/**
 * Turn the server's diagnostic into an editor diagnostic over the offending word.
 */
export function scriptDiagnostics(source: string, error: PersonaScriptDiagnostic | null): Diagnostic[] {
  if (!error) return []
  const from = Math.min(characterIndexForByteOffset(source, error.position), Math.max(0, source.length - 1))
  const word = /^[^\s;(){}]+/.exec(source.slice(from))
  const to = Math.min(source.length, from + Math.max(1, word?.[0].length ?? 1))
  return [{ from, to: Math.max(to, from + (source.length ? 1 : 0)), severity: 'error', message: asSentence(error.message) }]
}

/**
 * PersonaScript for the shared code editor.
 */
export const scriptExtensions: Extension = [
  scriptLanguage,
  indentUnit.of('    '),
  autocompletion({ override: [completeStatement], icons: false })
]
