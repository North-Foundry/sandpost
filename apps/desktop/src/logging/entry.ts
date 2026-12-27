/**
 * How much an entry matters, named as in the runtime's log.
 */
export type LogLevel = 'ERROR' | 'WARN' | 'INFO' | 'DEBUG'

/**
 * Values shown after the message; absent ones are left out.
 */
export type LogValues = Record<string, string | number | boolean | null | undefined>

const INDENTATION = '    '
const LONGEST_TEXT = 8 * 1024

/**
 * Write a number with at least this many digits.
 */
function digits(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}

/**
 * Write an instant in the computer's time, with its offset from UTC.
 */
export function localTime(instant: Date): string {
  const offset = -instant.getTimezoneOffset()
  const distance = Math.abs(offset)
  return `${instant.getFullYear()}-${digits(instant.getMonth() + 1)}-${digits(instant.getDate())}`
    + `T${digits(instant.getHours())}:${digits(instant.getMinutes())}:${digits(instant.getSeconds())}.${digits(instant.getMilliseconds(), 3)}`
    + `${offset < 0 ? '-' : '+'}${digits(Math.floor(distance / 60))}:${digits(distance % 60)}`
}

/**
 * Prepare text from anywhere: limited, with control characters escaped and web addresses reduced to
 * their host, because the rest often holds tokens. Line breaks stay for the caller to indent.
 */
export function printable(text: string): string {
  const limited = text.length > LONGEST_TEXT ? `${text.slice(0, LONGEST_TEXT)}…` : text
  return limited
    .replace(/\r/g, '')
    .replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, (character) => `\\u{${character.charCodeAt(0).toString(16)}}`)
    .replace(/\b(https?|wss?):\/\/([^\s"'<>`/?#]*)([/?#][^\s"'<>`]*)?/gi, (_address, scheme: string, authority: string, details = '') => (
      `${scheme}://${authority.slice(authority.lastIndexOf('@') + 1)}${details.length > 1 ? '/…' : ''}`
    ))
}

/**
 * Write an error's stack and those of its causes.
 */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const stack = error.stack ?? `${error.name}: ${error.message}`
  return error.cause === undefined ? stack : `${stack}\ncaused by: ${describeError(error.cause)}`
}

/**
 * Write one entry in the format of the runtime's log: a header line, then indented details, so that
 * text from outside can never look like another entry.
 */
export function formatEntry(instant: Date, level: LogLevel, target: string, message: string, values: LogValues, error?: unknown): string {
  const [first = '', ...rest] = printable(message).split('\n')
  const written = Object.entries(values).filter(([, value]) => value !== undefined).map(([name, value]) => {
    const text = printable(String(value)).replace(/\n/g, ' ')
    return ` ${name}=${text === '' || /\s/.test(text) ? JSON.stringify(text) : text}`
  }).join('')
  const details = [...rest, ...(error === undefined ? [] : printable(describeError(error)).split('\n'))]
  return [`${localTime(instant)} ${level} [${target}] ${first}${written}`, ...details.map((line) => INDENTATION + line.trimEnd())].join('\n') + '\n'
}
