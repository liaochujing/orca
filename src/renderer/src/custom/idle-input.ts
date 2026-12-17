import { desktopLiteAvailable } from './desktop-lite'

// Chat input marks. Terminals are judged by their host, which sees every client's keystrokes
// (see idle-host-facts.ts); native chats run outside a PTY, so this window marks them itself.
// A zero permanently disqualifies normal input until another clear. Never store input text.
const marks = new Map<string, number>()
const key = 'orca.custom.idleInput.v1:'
const limit = 2048
function put(map: Map<string, number>, scope: string, value: number) {
  if (map.size >= limit && !map.has(scope)) {
    const first = map.keys().next().value
    if (first) {
      map.delete(first)
    }
  }
  map.set(scope, value)
}

if (desktopLiteAvailable) {
  window.addEventListener('storage', (event) => {
    if (event.key?.startsWith(key)) {
      marks.delete(event.key.slice(key.length))
    }
  })
}

export function inputBoundary(scope: string): number | undefined {
  const known = marks.get(scope)
  if (known !== undefined) {
    return known
  }
  try {
    const stored = window.localStorage.getItem(key + scope)
    return stored === null ? undefined : Number(stored)
  } catch {
    return 0
  }
}

export function markDeskInput(scope: string, clearedAt = 0): void {
  if (!desktopLiteAvailable || marks.get(scope) === clearedAt) {
    return
  }
  put(marks, scope, clearedAt)
  queueMicrotask(() => {
    if (marks.get(scope) === clearedAt) {
      try {
        window.localStorage.setItem(key + scope, String(clearedAt))
      } catch {
        // Keep the local guard even if browser storage is unavailable.
      }
    }
  })
}

// Pane → PTY of an unsent multi-line draft. Only presence is kept, never the text.
const heldDrafts = new Map<string, string>()
export function holdDeskDraft(pane: string, pty: string, text: string): void {
  if (text.trim()) {
    heldDrafts.set(pane, pty)
  } else if (heldDrafts.get(pane) === pty) {
    heldDrafts.delete(pane)
  }
}

export function deskDraftHeld(pane: string, pty: string): boolean {
  return heldDrafts.get(pane) === pty
}

/** Chat `/clear` starts the timer only once its Enter is in; a cancelled or uncertain send stays input. */
export function observeDeskChatCommand(
  pane: string | undefined,
  command: string,
  outcome: Promise<string> | undefined
): void {
  if (!desktopLiteAvailable || !pane || !outcome || command.trim() !== '/clear') {
    return
  }
  void outcome.then(
    (result) => {
      if (result === 'submitted') {
        markDeskInput(pane, Date.now())
      }
    },
    () => {}
  )
}
