export const IDLE_MS = 15 * 60_000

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
