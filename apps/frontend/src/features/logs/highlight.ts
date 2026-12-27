/**
 * A stretch of text, and whether it is what the user searches for.
 */
export interface TextPart {
  text: string,
  found: boolean
}

/**
 * Split a text around every occurrence of a search, ignoring case like the server does.
 */
export function splitMatches(text: string, search: string): TextPart[] {
  const wanted = search.trim()
  if (!wanted) return [{ text, found: false }]
  const pattern = new RegExp(`(${wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'giu')

  // With one group, the odd pieces of a split are the matches.
  return text.split(pattern).map((part, index) => ({ text: part, found: index % 2 === 1 })).filter((part) => part.text)
}
