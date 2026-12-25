/**
 * What the shared code editor needs for queries: a stream language sharing the tokenizer's word classification,
 * grammar-aware completion, hover documentation and inline diagnostics.
 */
import {
  autocompletion, acceptCompletion, insertBracket, pickedCompletion, startCompletion,
  type Completion, type CompletionContext, type CompletionResult,
} from '@codemirror/autocomplete'
import { StreamLanguage, type StringStream } from '@codemirror/language'
import type { Diagnostic } from '@codemirror/lint'
import { Prec, type Extension } from '@codemirror/state'
import { EditorView, hoverTooltip, keymap } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { characterIndexForByteOffset } from '@/api/admin'
import type { QueryDiagnostic } from '@/api/contracts'
import { asSentence } from '@/utils/errors'
import { i18n } from '@/i18n'
import { completionContext, describeTokenAt, positionedTokens, suggestionsFor, type QuerySuggestion } from './completion'
import { classifyQueryWord, type QueryTokenKind } from './vocabulary'

/**
 * Collection fields compare with ANY semantics, so `!=` rarely means "exclude".
 */
const ANY_INEQUALITY = /\b(?:envelope\.to|to|from|cc|content)(?:\.(?:address|domain))?\s*!=|\bheader\[[^\]]*\]\s*!=/gi
const CLOSING: Record<string, string> = { '[': ']', '(': ')', '"': '"' }
type StyledTokenKind = Exclude<QueryTokenKind, 'plain'>
const TOKEN_TAGS = {
  field: tags.propertyName,
  operator: tags.operator,
  keyword: tags.keyword,
  string: tags.string,
  number: tags.number,
  punctuation: tags.bracket,
} satisfies Record<StyledTokenKind, unknown>

/**
 * Report whether a query uses `!=` on a collection field.
 */
export function hasAnyInequality(source: string): boolean {
  return source.search(ANY_INEQUALITY) >= 0
}

/**
 * Turn the server's diagnostic and local warnings into editor diagnostics for one source text.
 */
export function queryDiagnostics(source: string, error: QueryDiagnostic | null): Diagnostic[] {
  const diagnostics: Diagnostic[] = []
  if (error) {
    const index = Math.min(characterIndexForByteOffset(source, error.position), source.length)
    /*
     * Unknown words share a token with neighboring whitespace, so the range is trimmed to the visible text.
     */
    const token = positionedTokens(source).find((candidate) => candidate.from <= index && index < candidate.to && candidate.text.trim())
    const from = token
      ? Math.max(index, token.from + token.text.length - token.text.trimStart().length)
      : index >= source.length ? Math.max(0, source.length - 1) : index
    const to = token ? Math.max(from + 1, token.to - (token.text.length - token.text.trimEnd().length)) : Math.min(source.length, from + 1)
    diagnostics.push({ from, to, severity: 'error', message: asSentence(error.message) })
  }
  for (const match of source.matchAll(ANY_INEQUALITY)) {
    const from = match.index + match[0].lastIndexOf('!=')
    diagnostics.push({
      from, to: from + 2, severity: 'warning',
      message: i18n.global.t('query.warning.diagnostic'),
    })
  }
  return diagnostics
}

/**
 * Read the rest of a string literal, which may continue on later lines.
 */
function readString(stream: StringStream, state: { inString: boolean }): StyledTokenKind {
  state.inString = true
  while (!stream.eol()) {
    const character = stream.next()
    if (character === '\\') stream.next()
    else if (character === '"') { state.inString = false; break }
  }
  return 'string'
}

/**
 * The query grammar as a CodeMirror language, classifying words like the shared tokenizer so the editor and
 * static highlighting color the same tokens.
 */
const queryLanguage = StreamLanguage.define<{ inString: boolean }>({
  name: 'sandpost-query',

  /**
   * Start tokenization outside a string literal for each fresh parser state.
   */
  startState: () => ({ inString: false }),

  /**
   * Classifies the next source token using the shared query vocabulary.
   */
  token(stream, state): StyledTokenKind | null {
    if (state.inString) return readString(stream, state)
    if (stream.eatSpace()) return null
    if (stream.eat('"')) return readString(stream, state)
    if (stream.match(/^(?:==|!=|>=|<=|<|>)/)) return 'operator'
    if (stream.match(/^-?\d+/)) return 'number'
    const word = stream.match(/^[A-Za-z_][A-Za-z0-9_.]*/) as RegExpMatchArray | null
    if (word) {
      const kind = classifyQueryWord(word[0])
      return kind === 'plain' ? null : kind
    }
    return '()[]'.includes(stream.next() ?? '') ? 'punctuation' : null
  },
  languageData: { closeBrackets: { brackets: ['(', '[', '"'] } },
  tokenTable: TOKEN_TAGS,
})

/**
 * Convert a suggestion into a completion that inserts its text, opens its brackets, and may chain.
 */
function toCompletion(suggestion: QuerySuggestion, index: number): Completion {
  return {
    label: suggestion.label,
    /*
     * Equal-scoring matches keep the curated order instead of sorting alphabetically.
     */
    boost: Math.max(-99, 99 - index),
    detail: suggestion.detail,
    info: suggestion.info,
    type: suggestion.kind,

    /**
     * Applies the suggestion, opens requested brackets, and may continue completion.
     */
    apply(view, completion, from, to) {
      const insert = suggestion.insert ?? suggestion.label
      view.dispatch({
        changes: { from, to, insert },
        selection: { anchor: from + insert.length },
        userEvent: 'input.complete',
        annotations: pickedCompletion.of(completion),
      })
      /*
       * Brackets opened through closeBrackets are tracked, so typing the closing character steps over it.
       */
      for (const bracket of suggestion.open ?? '') {
        const spec = insertBracket(view.state, bracket)
        const head = view.state.selection.main.head
        view.dispatch(spec ?? { changes: { from: head, insert: bracket + CLOSING[bracket] }, selection: { anchor: head + 1 } })
      }
      if (suggestion.chain) startCompletion(view)
    },
  }
}

/**
 * Offer what the grammar allows at the caret; operators open by themselves after a field.
 */
function completeQuery(context: CompletionContext): CompletionResult | null {
  const { from, prefix, expectation } = completionContext(context.state.doc.toString(), context.pos)
  if (!prefix && !context.explicit && expectation.kind !== 'operator') return null
  const options = suggestionsFor(expectation).map(toCompletion)
  return options.length ? { from, options, validFor: /^(?:[A-Za-z_][A-Za-z0-9_.]*|[=!<>]*)$/ } : null
}

/**
 * Explain the field, operator, or keyword under the pointer.
 */
const documentation = hoverTooltip((view, pos, side) => {
  const doc = describeTokenAt(view.state.doc.toString(), side < 0 ? pos - 1 : pos)
  if (!doc) return null
  return {
    pos: doc.from,
    end: doc.to,
    above: true,

    /**
     * Builds the DOM content for the token's hover documentation.
     */
    create() {
      const dom = document.createElement('div')
      dom.className = 'cm-query-doc'
      const heading = dom.appendChild(document.createElement('div'))
      heading.className = 'cm-query-doc-heading'
      heading.append(Object.assign(document.createElement('code'), { textContent: doc.title }))
      heading.append(Object.assign(document.createElement('span'), { textContent: doc.detail }))
      dom.append(Object.assign(document.createElement('p'), { textContent: doc.info }))
      return { dom }
    },
  }
}, { hoverTime: 350 })

/**
 * Styles of what only the query editor has: suggestions colored by kind, unless their row is the picked one,
 * and the hover documentation.
 */
const queryStyles = EditorView.theme({
  '& .cm-query-field:not([aria-selected]) .cm-completionLabel': { color: 'var(--syntax-property)' },
  '& .cm-query-operator:not([aria-selected]) .cm-completionLabel': { color: 'var(--syntax-operator)' },
  '& :is(.cm-query-keyword, .cm-query-value):not([aria-selected]) .cm-completionLabel': { color: 'var(--syntax-keyword)' },
  '.cm-query-doc': { display: 'flex', flexDirection: 'column', gap: '2px', padding: '6px 8px', maxWidth: '20rem', lineHeight: '1.45' },
  '.cm-query-doc-heading': { display: 'flex', alignItems: 'baseline', gap: '8px' },
  '.cm-query-doc-heading > code': { fontFamily: 'var(--font-family-mono)', fontWeight: '500' },
  '.cm-query-doc-heading > span, .cm-query-doc > p': { color: 'var(--muted-foreground)', margin: '0' },
})

/**
 * The query language for the shared code editor.
 */
export const queryExtensions: Extension = [
  queryLanguage,
  autocompletion({
    override: [completeQuery],
    icons: false,
    /*
     * Prefix matches only: field paths are long, and loose matching would mix unrelated fields in.
     */
    filterStrict: true,

    /**
     * Select the suggestion's styling class, using the value style when its type is absent.
     */
    optionClass: (completion) => `cm-query-${completion.type ?? 'value'}`,
  }),
  documentation,
  queryStyles,
  /*
   * Tab accepts an open suggestion; otherwise it keeps moving focus, as in any form field.
   */
  Prec.high(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
]
