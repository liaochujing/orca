// Custom fork (UX-30): an agent's own report that `/clear` emptied its conversation confirms the
// `/clear` for the idle list, however the user picked it (typed, slash menu, history recall).
import { parseAgentHookJson } from '../../shared/agent-hook-listener/request-body'
import { getPtyIdForPaneKey } from '../ipc/pty/pane/key-state'
import { confirmIdleAgentClear, forgetIdleInputHistory } from './idle-input-ledger'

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
/** The pane's PTY, as both registries name it; null while they disagree (a pane being rebound). */
function panePty(paneKey: string): string | null {
  const spawned = getPtyIdForPaneKey(paneKey)
  const held = resolvePanePty(paneKey)
  return spawned && held && spawned !== held ? null : spawned || held || null
}

export function noteIdleAgentCleared(paneKey: string, now = Date.now()): boolean {
  const ptyId = panePty(paneKey)
  return ptyId ? confirmIdleAgentClear(ptyId, now) : false
}

/** A conversation was loaded into the pane: whether it was used is unknown until a `/clear`. */
export function noteIdleAgentLoaded(paneKey: string): void {
  const ptyId = panePty(paneKey)
  if (ptyId) {
    forgetIdleInputHistory(ptyId)
  }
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
  if (!event || event.hookEventName !== 'SessionStart') {
    return
  }
  const payload = hookPayload(body)
  // A child agent's SessionStart (agent_id) leaves the main conversation as it was.
  const start = payload?.agent_id === undefined ? payload?.source : undefined
  // `resume` and `fork` load an existing conversation (`claude --continue` in a command line too),
  // which no typing shows: any agent's report makes the terminal unknown, never more idle.
  const loaded = start === 'resume' || start === 'fork'
  if (!loaded && !(start === 'clear' && CLEARING_SOURCES.has(source))) {
    return
  }
  const accepted = normalized.onAccepted
  normalized.onAccepted = () => {
    accepted?.()
    if (loaded) {
      noteIdleAgentLoaded(event.paneKey)
    } else {
      noteIdleAgentCleared(event.paneKey)
    }
  }
}
