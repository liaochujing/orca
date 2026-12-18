import { toast } from 'sonner'
import { classifyWindowDropRelease } from '@/lib/workspace/ownership/window-drop'
import { sidebarWorkspaceClaims } from '@/components/sidebar/worktree-list/drag/sidebar-window-drop'
import type { DraggedWorktreeCopies } from '@/components/sidebar/worktree-list/drag/dragged-worktree-copies'
import type { WindowClaim } from '../../../shared/window-ownership/window-claims'
import type { DropHint } from '../../../shared/window-ownership/desktop-tools'
import { dropVerdict, type DropVerdict } from './desk-drop'
import { headerVerdict } from './desk-drop-headers'
import type { HeaderDrag } from './desk-drop-projects'
import { dropCopy } from './desk-drop-copy'
import { tellWindow } from './desk-requests'

// While a sidebar card or project header is dragged outside its window, ask which Orca window is
// under the pointer and say what a release there does: a frame over that window, and a pill in the
// window it came from.
type DragSource = DraggedWorktreeCopies | HeaderDrag

function isHeaderDrag(source: DragSource): source is HeaderDrag {
  return !Array.isArray(source)
}

const REFRESH_MS = 120
// A pointer held still sends no moves; refresh so the target's overlay outlives its expiry.
const KEEPALIVE_MS = 500
const TARGET_TTL_MS = 1500
const TONES = new Set<DropHint['tone']>(['ok', 'refuse', 'muted'])
const RGB: Record<DropHint['tone'], string> = {
  ok: '37 99 235',
  refuse: '220 38 38',
  muted: '82 82 91'
}

type Point = { clientX: number; clientY: number; screenX: number; screenY: number }
type Decision = ReturnType<typeof classifyWindowDropRelease>

let latest: { point: Point; copies: DragSource } | null = null
let cached: { copies: DraggedWorktreeCopies; claims: readonly WindowClaim[] } | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let lastRun = 0
let generation = 0
let lookups = 0
let shownTarget: string | null = null
let verdict: DropVerdict | null = null
// Where and when the shown verdict was looked up; a release elsewhere gets no stale toast.
let verdictPoint: Point | null = null
let verdictAt = 0
// A release toast must describe the spot the pointer was released on.
const FRESH_PX = 24
const FRESH_MS = 600
let pill: HTMLElement | null = null
let frame: HTMLElement | null = null
let frameExpiry: ReturnType<typeof setTimeout> | undefined

function paint(
  node: HTMLElement | null,
  hint: DropHint | null,
  whole: boolean
): HTMLElement | null {
  if (!hint) {
    node?.remove()
    return null
  }
  const el = node ?? document.body.appendChild(document.createElement('div'))
  const rgb = RGB[hint.tone]
  el.dataset.deskDropHint = whole ? 'target' : 'source'
  el.style.cssText = whole
    ? `position:fixed;inset:0;z-index:2147483600;pointer-events:none;box-sizing:border-box;border:3px solid rgb(${rgb});background:rgb(${rgb} / 0.06);display:flex;align-items:center;justify-content:center`
    : 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483600;pointer-events:none;display:flex'
  const label = document.createElement('span')
  label.textContent = hint.text
  label.style.cssText = `max-width:70vw;padding:8px 16px;border-radius:999px;font:500 14px/1.35 system-ui,sans-serif;color:#fff;background:rgb(${rgb} / 0.92);box-shadow:0 6px 24px rgb(0 0 0 / 0.25)`
  el.replaceChildren(label)
  return el
}

/** Drawn in the window under the pointer when another window asks; clears itself if that window stops. */
export function showDropHint(hint: DropHint | null): boolean {
  clearTimeout(frameExpiry)
  const valid =
    hint &&
    TONES.has(hint.tone) &&
    typeof hint.text === 'string' &&
    hint.text.length > 0 &&
    hint.text.length <= 200
  frame = paint(frame, valid ? hint : null, true)
  if (frame) {
    frameExpiry = setTimeout(() => showDropHint(null), TARGET_TTL_MS)
  }
  return true
}

function hintOf(next: DropVerdict): DropHint {
  return { tone: next.tone, text: dropCopy(next.word) }
}

function apply(next: DropVerdict | null, target: string | null): void {
  const where = next?.where === 'target' ? target : null
  if (shownTarget && shownTarget !== where) {
    tellWindow(shownTarget, { kind: 'dropHint', hint: null })
  }
  if (where && next) {
    tellWindow(where, { kind: 'dropHint', hint: hintOf(next) })
  }
  shownTarget = where
  verdict = next
  pill = paint(pill, next ? hintOf(next) : null, false)
}

function claimsOf(copies: DraggedWorktreeCopies): readonly WindowClaim[] {
  if (cached?.copies !== copies) {
    cached = { copies, claims: sidebarWorkspaceClaims(copies) ?? [] }
  }
  return cached.claims
}

function decide(point: Point): Decision {
  return classifyWindowDropRelease({
    clientX: point.clientX,
    clientY: point.clientY,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight
  })
}

function schedule(delay: number): void {
  clearTimeout(timer)
  timer = setTimeout(() => void run(), delay)
}

async function run(): Promise<void> {
  timer = undefined
  const current = latest
  const resolve = window.api?.ownership?.dropTarget
  if (!current || !resolve) {
    return
  }
  lastRun = performance.now()
  const drag = generation
  const lookup = ++lookups
  const decision = decide(current.point)
  if (decision === 'local') {
    apply(null, null)
    return
  }
  const target = await resolve(current.point.screenX, current.point.screenY).catch(() => null)
  // A later lookup or the end of the drag supersedes this answer.
  if (drag !== generation || lookup !== lookups) {
    return
  }
  const source = current.copies
  apply(
    isHeaderDrag(source)
      ? (headerVerdict(source, target, decision) ??
          dropVerdict('project' in source ? [source.project] : [], target, decision))
      : dropVerdict(claimsOf(source), target, decision),
    target
  )
  verdictPoint = current.point
  verdictAt = performance.now()
  if (timer === undefined) {
    schedule(KEEPALIVE_MS)
  }
}

/** Called on every move of an active sidebar card or project header drag. */
export function updateSidebarDropHint(event: PointerEvent, copies: DragSource): void {
  if (!window.api?.ownership?.dropTarget || event.pointerType === 'touch') {
    return
  }
  latest = {
    point: {
      clientX: event.clientX,
      clientY: event.clientY,
      screenX: event.screenX,
      screenY: event.screenY
    },
    copies
  }
  if (decide(latest.point) === 'local') {
    // Back inside: drop the hint at once instead of after the next lookup.
    generation += 1
    clearTimeout(timer)
    timer = undefined
    apply(null, null)
    return
  }
  const since = performance.now() - lastRun
  schedule(Math.min(REFRESH_MS, Math.max(0, REFRESH_MS - since)))
}

/**
 * Ends the hint with the drag. A release outside the window that the hint said does nothing gets a
 * toast, since the drop itself stays silent there; refused windows already explain themselves.
 */
export function endSidebarDropHint(release: PointerEvent | null): void {
  generation += 1
  clearTimeout(timer)
  timer = undefined
  latest = null
  cached = null
  lastRun = 0
  const last = verdict
  const lookedAt = verdictPoint
  const fresh = performance.now() - verdictAt <= FRESH_MS
  verdictPoint = null
  apply(null, null)
  if (
    release &&
    last &&
    lookedAt &&
    fresh &&
    last.tone !== 'ok' &&
    last.word !== 'dropRefusedHint' &&
    Math.hypot(release.screenX - lookedAt.screenX, release.screenY - lookedAt.screenY) <=
      FRESH_PX &&
    decide(release) !== 'local' &&
    // A release across the edge margin from the lookup lands on another rule.
    decide(release) === decide(lookedAt)
  ) {
    toast.info(dropCopy(last.word))
  }
}
