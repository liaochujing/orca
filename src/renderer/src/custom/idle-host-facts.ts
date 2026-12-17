import type { IdleInputAttention } from '../../../shared/custom/idle-input-attention'
import type { RuntimeTerminalAttention } from '../../../shared/terminal/runtime/runtime-terminal-contracts'

/** What a terminal's host knows about typing into it (custom host fields, see idle-input-ledger). */
export type HostInputFacts = {
  typedInputAt: number | null
  clearedAt: number | null
  inputHistoryComplete: boolean
}

function isTime(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value) && value > 0)
}

/** The host's facts, or null from a host without all of them (official servers): never idle then. */
export function hostInputFacts(
  // The host spreads its custom fields into the upstream attention object.
  attention: (RuntimeTerminalAttention & IdleInputAttention) | null | undefined
): HostInputFacts | null {
  if (
    !attention ||
    typeof attention.inputHistoryComplete !== 'boolean' ||
    !isTime(attention.typedInputAt) ||
    !isTime(attention.clearedAt)
  ) {
    return null
  }
  return {
    typedInputAt: attention.typedInputAt,
    clearedAt: attention.clearedAt,
    inputHistoryComplete: attention.inputHistoryComplete
  }
}

/**
 * Whether nobody typed since the terminal opened (watched from its start) or since its last
 * `/clear`. The host keeps a `/clear` only while nothing was typed after it.
 */
export function hostSaysUntouched(facts: HostInputFacts): boolean {
  if (facts.clearedAt !== null) {
    return facts.typedInputAt !== null && facts.typedInputAt <= facts.clearedAt
  }
  return facts.inputHistoryComplete && facts.typedInputAt === null
}

// The last `/clear` each PTY's host reported, so the list can time a pane from it before it asks
// again. Only a cache: every listing and close re-reads the host.
const clears = new Map<string, number | null>()
const LIMIT = 2048

/** `undefined` when this window never asked the host about the PTY. */
export function knownHostClear(pty: string): number | null | undefined {
  return clears.get(pty)
}

/** Records the host's answer; true when it is news to the list (first answer or a moved `/clear`). */
export function rememberHostClear(pty: string, facts: HostInputFacts): boolean {
  const known = clears.has(pty)
  const before = clears.get(pty) ?? null
  if (clears.size >= LIMIT && !known) {
    const first = clears.keys().next().value
    if (first !== undefined) {
      clears.delete(first)
    }
  }
  clears.set(pty, facts.clearedAt)
  return !known || before !== facts.clearedAt
}
