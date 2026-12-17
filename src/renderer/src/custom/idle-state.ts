export const IDLE_MS = 15 * 60_000

// Keep a prefix length only. An edited or pasted line of unknown provenance cannot prove /clear.
const command = '/clear'
export function readClearInput(prefix: number, data: string): { prefix: number; cleared: boolean } {
  if (data === '\x1b[200~/clear\x1b[201~' && prefix === 0) {
    return { prefix: command.length, cleared: false }
  }
  if (data.length > 16) {
    return { prefix: /[\r\n]$/.test(data) ? 0 : -1, cleared: false }
  }
  let cleared = false
  for (const c of data.replace(/\r\n/g, '\r')) {
    cleared = false
    if (c === '\r' || c === '\n') {
      cleared = prefix === command.length
      prefix = 0
    } else if (c === '\x03' || c === '\x15') {
      prefix = 0
    } else {
      prefix = prefix >= 0 && c === command[prefix] ? prefix + 1 : -1
    }
  }
  return { prefix, cleared }
}

export function idleStart(
  created: number,
  boundary: number | undefined,
  now: number
): number | null {
  const start = boundary ?? created
  return Number.isFinite(start) && created > 0 && start >= created && now - start >= IDLE_MS
    ? start
    : null
}

export function noInputSinceOpenOrClear(lastInput: number | null, clearedAt?: number): boolean {
  if (!clearedAt) {
    return lastInput === null
  }
  // A second check compares the exact host timestamp captured after the command.
  return typeof lastInput === 'number' && Math.abs(lastInput - clearedAt) <= 2000
}

/** Only a proven idle shell may close automatically: no children cannot show work inside the shell or behind wsl.exe. */
// The fields of a terminal process inspection that this decision reads.
type ProcessProof = {
  foregroundProcess: string | null
  verdict?: 'unverifiable'
  childProcessEvidence?: string
  runningWork?: string
  idleShellProven?: boolean
}

export function processAllowsClose(
  process: ProcessProof,
  automatic: boolean,
  agent: string | undefined
): boolean {
  if (
    process.verdict === 'unverifiable' ||
    process.childProcessEvidence === 'unverifiable' ||
    process.runningWork === 'unverifiable' ||
    process.runningWork === 'running'
  ) {
    return false
  }
  if (process.idleShellProven) {
    return true
  }
  // A live CLI at its prompt still has a child process. Only an explicit batch may retire it.
  const foreground = process.foregroundProcess?.toLowerCase().replace(/\.exe$/, '')
  return !automatic && !!agent && !!foreground && foreground === agent.toLowerCase()
}

/** Quick commands and agent launches start work the shell may run in-process. */
export function openedWithCommand(record: {
  quickCommandLabel?: string | null
  launchAgent?: unknown
  agentLaunchPane?: unknown
}): boolean {
  return Boolean(record.quickCommandLabel || record.launchAgent || record.agentLaunchPane)
}
