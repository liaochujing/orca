import { toast } from 'sonner'
import {
  claimWindowItem,
  currentWindowKey,
  ownerWindowKeyOfTab,
  ownerWindowKeyOfWorkspace,
  releaseWindowItem
} from '@/lib/workspace/ownership/window-ownership-client'
import {
  MAIN_WINDOW_KEY as MAIN,
  type WindowClaim,
  type WindowOwnershipSnapshot
} from '../../../shared/window-ownership/window-claims'
import type {
  DeskLayoutInfo,
  DeskQuery,
  DeskWindow,
  ExchangeResult
} from '../../../shared/window-ownership/desktop-tools'
import { deskPanelOpen } from './DeskPanel'
import { desktopCopy } from './desktop-copy'
import { askWindow, deskWindows } from './desk-requests'
import { groupIds } from './layout-model'
import { skipClosedScreen, unskipClosedScreen } from './closed-screens'

type Request = Extract<DeskQuery, { kind: 'exchange' }>
type Snapshot = WindowOwnershipSnapshot
let exchanging = false

async function snapshot() {
  const api = window.api.ownership
  if (!api) {
    throw new Error('Missing window ownership')
  }
  return api.get()
}

function claims(snapshot: Snapshot, key: string) {
  return snapshot.claims.find((entry) => entry.windowKey === key)?.claims ?? []
}

function ownsTabs(snapshot: Snapshot, key: string, info: DeskLayoutInfo) {
  const { workspaceKey, hostId } = info.workspace
  const tabs = info.state.shape.tabs.flat()
  return (
    tabs.length > 0 &&
    tabs.every((tab) => ownerWindowKeyOfTab(workspaceKey, tab, hostId, snapshot) === key)
  )
}

function canReturn(snapshot: Snapshot, key: string, info: DeskLayoutInfo) {
  const entry = snapshot.claims.find((item) => item.windowKey === key)
  if (
    !entry ||
    (entry.parentWindowKey && entry.parentWindowKey !== MAIN) ||
    !ownsTabs(snapshot, key, info)
  ) {
    return false
  }
  const first = entry.claims[0]
  const { workspaceKey, hostId } = info.workspace
  const owner = ownerWindowKeyOfWorkspace(workspaceKey, hostId, snapshot)
  if (first?.kind === 'group') {
    const ids = groupIds(info.state.shape.tree)
    return (
      owner === MAIN &&
      entry.claims.length === ids.length &&
      entry.claims.every(
        (c) =>
          c.kind === 'group' &&
          c.hostId === hostId &&
          c.workspaceKey === workspaceKey &&
          ids.includes(c.groupId)
      )
    )
  }
  return (
    entry.claims.length === 1 &&
    owner === key &&
    first?.hostId === hostId &&
    (first.kind === 'project' ||
      (first.kind === 'workspace' && first.workspaceKey === workspaceKey))
  )
}

async function inspect(key: string) {
  const result = await askWindow(key, { kind: 'layout' }, 1200)
  return result && typeof result === 'object' && 'state' in result ? result : null
}

function matches(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function select(info: DeskLayoutInfo, focus: boolean) {
  return window.api.ownership?.select(info.workspace, { focus, tabId: info.activeTab ?? undefined })
}

// A replacement window may have registered before its layout subscription draws all groups.
async function place(key: string, info: DeskLayoutInfo, win?: DeskWindow) {
  const stop = Date.now() + 12000
  const expected = info.state.shape.tabs.flat()
  const ids = groupIds(info.state.shape.tree)
  do {
    const live = await inspect(key)
    if (live && live.state.scope === info.state.scope) {
      const state = live.state
      const present = new Set(state.shape.tabs.flat())
      if (expected.every((id) => present.has(id))) {
        const current = groupIds(state.shape.tree)
        const intact = ids.length === current.length && ids.every((id) => current.includes(id))
        // A returned tab may have rejoined its old strip. Never reshape unrelated tabs.
        if (!intact && !win) {
          return true
        }
        const shape = intact
          ? {
              tree: info.state.shape.tree,
              tabs: ids.map((id) => state.shape.tabs[current.indexOf(id)]!)
            }
          : state.shape
        if (!win && matches(shape.tree, state.shape.tree)) {
          return true
        }
        return (
          (await askWindow(
            key,
            { kind: 'restore', expected: state, shape, win, template: false },
            5000
          )) === true
        )
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 150))
  } while (Date.now() < stop)
  return false
}

function outboundClaims(main: DeskLayoutInfo, side: DeskLayoutInfo): WindowClaim[] {
  if (main.state.scope !== side.state.scope) {
    return [{ kind: 'workspace', ...main.workspace }]
  }
  // Claiming the workspace would also change where its popped-out tabs return.
  const ids = groupIds(main.state.shape.tree)
  if (main.state.shape.tabs.some((tabs) => !tabs.length)) {
    return []
  }
  return ids.map((groupId) => ({ kind: 'group', ...main.workspace, groupId }))
}

async function restoreMain(main: DeskLayoutInfo, key: string) {
  const state = await snapshot()
  const held = claims(state, key)
  if (
    held.length &&
    held.every(
      (c) =>
        (c.kind === 'workspace' || c.kind === 'group') &&
        c.hostId === main.workspace.hostId &&
        c.workspaceKey === main.workspace.workspaceKey &&
        (c.kind !== 'group' || main.panes.some((p) => p.id === c.groupId))
    )
  ) {
    // Taking the replacement back is part of the swap, not a window the user closed.
    skipClosedScreen(key)
    await releaseWindowItem(key)
  }
  if (!ownsTabs(await snapshot(), MAIN, main)) {
    return false
  }
  return (await select(main, true))?.ok && (await place(MAIN, main))
}

async function exchange(request: Request): Promise<ExchangeResult> {
  const { sideKey } = request
  const [main, side, windows, initial] = await Promise.all([
    inspect(MAIN),
    inspect(sideKey),
    deskWindows(),
    snapshot()
  ])
  const win = windows.find((w) => !w.main && w.key === sideKey)
  if (
    !main ||
    !side ||
    !win ||
    !matches(main.state, request.main) ||
    !matches(side.state, request.side)
  ) {
    return 'changedLayout'
  }
  const items = outboundClaims(main, side)
  if (
    !items.length ||
    !canReturn(initial, sideKey, side) ||
    !ownsTabs(initial, MAIN, main) ||
    ownerWindowKeyOfWorkspace(main.workspace.workspaceKey, main.workspace.hostId, initial) !== MAIN
  ) {
    return 'exchangeRefused'
  }
  const unchanged = (s: Snapshot) =>
    matches(claims(s, sideKey), claims(initial, sideKey)) && canReturn(s, sideKey, side)
  const frame = win.maximized ? win.area : win.bounds
  const dropPoint = { x: Math.round(frame.x + frame.width / 2), y: Math.round(frame.y + 18) }
  let replacement: string | undefined
  let releaseRequested = false
  try {
    for (const item of items) {
      const result = await claimWindowItem(
        item,
        replacement ? { windowKey: replacement } : 'new-window',
        { dropPoint }
      )
      if (!result.ok) {
        throw new Error('Window claim refused')
      }
      replacement = result.windowKey
    }
    if (
      !replacement ||
      !ownsTabs(await snapshot(), replacement, main) ||
      !(await select(main, false))?.ok ||
      !(await place(replacement, main, win))
    ) {
      throw new Error('New window not ready')
    }
    const current = await inspect(sideKey)
    const ready = await snapshot()
    if (
      !matches(current?.state, side.state) ||
      current?.activeTab !== side.activeTab ||
      !unchanged(ready) ||
      !ownsTabs(ready, replacement, main)
    ) {
      throw new Error('Window ownership changed')
    }
    releaseRequested = true
    skipClosedScreen(sideKey)
    await releaseWindowItem(sideKey)
    const after = await snapshot()
    if (claims(after, sideKey).length) {
      unskipClosedScreen(sideKey)
      throw new Error('Window release refused')
    }
    return ownsTabs(after, MAIN, side) &&
      ownsTabs(after, replacement, main) &&
      (await select(side, true))?.ok &&
      (await place(MAIN, side))
      ? 'exchanged'
      : 'exchangePartial'
  } catch {
    const live = await snapshot()
    if (releaseRequested && !unchanged(live)) {
      return 'exchangePartial'
    }
    if (replacement && !(await restoreMain(main, replacement))) {
      return 'exchangePartial'
    }
    return unchanged(live) ? 'exchangeFailed' : 'exchangePartial'
  }
}

// Always coordinate in the main renderer. The invoking secondary may disappear during release.
export async function exchangeWindows(
  request: Request,
  from: string
): Promise<{ exchange: ExchangeResult }> {
  if (currentWindowKey() !== MAIN || request.sideKey === MAIN) {
    return { exchange: 'exchangeRefused' }
  }
  if (exchanging || (from !== MAIN && deskPanelOpen())) {
    return { exchange: 'exchangeBusy' }
  }
  exchanging = true
  try {
    const result = await exchange(request).catch(() => 'exchangePartial' as const)
    if (from !== MAIN) {
      if (result === 'exchanged') {
        toast.success(desktopCopy(result))
      } else {
        toast.error(desktopCopy(result))
      }
    }
    return { exchange: result }
  } finally {
    exchanging = false
  }
}
