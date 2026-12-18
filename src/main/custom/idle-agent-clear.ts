// Custom fork (UX-30): an agent's own report that `/clear` emptied its conversation confirms the
// `/clear` for the idle list, however the user picked it (typed, slash menu, history recall).
import { parseAgentHookJson } from '../../shared/agent-hook-listener/request-body'
import { getPtyIdForPaneKey } from '../ipc/pty/pane/key-state'
import { confirmIdleAgentClear } from './idle-input-ledger'

/**
 * Providers that report `SessionStart` with `source: "clear"` at once when `/clear` empties the
 * conversation. Codex is left out: it holds that report until the next turn starts, so it arrives
 * right after the next prompt's Enter and would vouch for that prompt instead.
 */
const CLEARING_SOURCES = new Set(['claude'])

let resolvePanePty: (paneKey: string) => string | null | undefined = () => undefined

/** The runtime names the PTY it holds for a pane; hooks arrive by pane, the ledger keeps PTYs. */
export function registerIdlePaneResolver(
  resolve: (paneKey: string) => string | null | undefined
): true {
  resolvePanePty = resolve
  return true
}

/** Confirms an agent-reported `/clear` on the pane's PTY; true when it took. */
export function noteIdleAgentCleared(paneKey: string, now = Date.now()): boolean {
  const spawned = getPtyIdForPaneKey(paneKey)
  const held = resolvePanePty(paneKey)
  // While a pane is rebound the two can disagree: the report cannot say which process sent it.
  if (spawned && held && spawned !== held) {
    return false
  }
  const ptyId = spawned || held
  return ptyId ? confirmIdleAgentClear(ptyId, now) : false
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function hookPayload(body: unknown): Record<string, unknown> | null {
  const raw = isRecord(body) ? body.payload : null
  if (typeof raw !== 'string') {
    return isRecord(raw) ? raw : null
  }
  try {
    const parsed = parseAgentHookJson(raw)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * A live hook, before the host weighs it: a main agent's `SessionStart` from `/clear` counts once
 * the host accepts it as the pane's status (its `onAccepted`), so a refused report changes nothing.
 */
export function noteIdleAgentHook(
  source: string,
  body: unknown,
  normalized: {
    event: { hookEventName?: unknown; paneKey: string } | null
    onAccepted?: () => void
  }
): void {
  const { event } = normalized
  if (!event || event.hookEventName !== 'SessionStart' || !CLEARING_SOURCES.has(source)) {
    return
  }
  const payload = hookPayload(body)
  // A child agent's SessionStart (agent_id) leaves the main conversation as it was.
  if (payload?.source !== 'clear' || payload.agent_id !== undefined) {
    return
  }
  const accepted = normalized.onAccepted
  normalized.onAccepted = () => {
    accepted?.()
    noteIdleAgentCleared(event.paneKey)
  }
}
