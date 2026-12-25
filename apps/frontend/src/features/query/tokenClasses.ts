import type { QueryTokenKind } from './vocabulary'

/**
 * Utility classes that color each query token kind, as the editor does, for queries shown outside it.
 */
export const QUERY_TOKEN_CLASSES: Record<QueryTokenKind, string> = {
  field: 'text-syntax-property',
  operator: 'text-syntax-operator',
  keyword: 'text-syntax-keyword font-medium',
  string: 'text-syntax-string',
  number: 'text-syntax-number',
  punctuation: 'text-muted-foreground',
  plain: '',
}
