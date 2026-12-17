// Custom fork (UX-30): whether typed input submitted `/clear` on an empty line.
const command = '/clear'

/** Line unknown, and its last key (ESC or a backslash) turns the next Enter into a new line. */
const CONTINUES = -2

/**
 * Feeds typed input into the state of the line being typed: 0 known empty, 1..6 a matched prefix
 * of `/clear`, -1 unknown (other text, history recall, cursor or editing keys), -2 unknown with a
 * pending continuation. Enter on a line that holds exactly `/clear` reports `cleared`. Only this
 * number is kept, never text.
 *
 * Enter (CR) after ESC (Shift/Alt+Enter) or a backslash continues a multi-line input, so the line
 * stays unknown; any other Enter submits and starts an empty line. A lone LF (Ctrl+J) may be a new
 * line, so it leaves the line unknown. Ctrl+U deletes only what is left of the cursor, so it cannot
 * prove the line empty; Ctrl+C can.
 */
export function readClearInput(prefix: number, data: string): { prefix: number; cleared: boolean } {
  if (data === '\x1b[200~/clear\x1b[201~' && prefix === 0) {
    return { prefix: command.length, cleared: false }
  }
  if (data.length > 16) {
    // A long paste or batch: whatever it ends with, the line it leaves is not known to be empty.
    return {
      prefix: data.endsWith('\x1b') || data.endsWith('\\') ? CONTINUES : -1,
      cleared: false
    }
  }
  let cleared = false
  for (const c of data.replace(/\r\n/g, '\r')) {
    cleared = false
    if (c === '\n') {
      // A lone LF is Ctrl+J, which many input boxes bind to a new line rather than a submit.
      prefix = -1
    } else if (c === '\r') {
      if (prefix === CONTINUES) {
        prefix = -1
      } else {
        cleared = prefix === command.length
        prefix = 0
      }
    } else if (c === '\x03') {
      prefix = 0
    } else if (c === '\x1b' || c === '\\') {
      prefix = CONTINUES
    } else {
      prefix = prefix >= 0 && c === command[prefix] ? prefix + 1 : -1
    }
  }
  return { prefix, cleared }
}
