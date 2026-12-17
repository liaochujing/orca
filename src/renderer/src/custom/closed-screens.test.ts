// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  WindowClaim,
  WindowOwnershipSnapshot
} from '../../../shared/window-ownership/window-claims'
import type { DeskWindow } from '../../../shared/window-ownership/desktop-tools'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../shared/workspace/identity/floating-workspace-id'

const ownership = vi.hoisted(() => {
  const state: {
    snapshot: WindowOwnershipSnapshot
    listener: (() => void) | null
    claimWindowItem: ReturnType<typeof vi.fn>
  } = {
    snapshot: { claims: [], ownerByWorkspace: {} },
    listener: null,
    claimWindowItem: vi.fn()
  }
  return state
})
const desk = vi.hoisted(() => ({ askWindow: vi.fn(), deskWindows: vi.fn() }))
const toasts = vi.hoisted(() => {
  const show = vi.fn()
  return { show, error: vi.fn(), warning: vi.fn() }
})

vi.mock('sonner', () => ({
  toast: Object.assign(toasts.show, { error: toasts.error, warning: toasts.warning })
}))
vi.mock('./desk-drop-copy', () => ({ dropCopy: (key: string) => key }))
vi.mock('./desk-requests', () => desk)
vi.mock('@/lib/workspace/ownership/window-ownership-client', () => ({
  claimWindowItem: ownership.claimWindowItem,
  getWindowOwnershipSnapshot: () => ownership.snapshot,
  hasWindowOwnershipSnapshotHydrated: () => true,
  subscribeWindowOwnershipSnapshot: (listener: () => void) => {
    ownership.listener = listener
    return () => {
      ownership.listener = null
    }
  }
}))

import {
  RECENT_MS,
  closedSince,
  offerOnStart,
  restorableClaims,
  restoreClosedScreen,
  skipClosedScreen,
  watchClosedScreens,
  type ClosedScreen
} from './closed-screens'

const ws = (workspaceKey: string): WindowClaim => ({
  kind: 'workspace',
  hostId: 'local',
  workspaceKey
})
const windows = (...entries: [string, WindowClaim[]][]): WindowOwnershipSnapshot => ({
  claims: entries.map(([windowKey, claims]) => ({ windowKey, claims })),
  ownerByWorkspace: {}
})
const rect = { x: 3440, y: 0, width: 1920, height: 1040 }
const side: DeskWindow = {
  key: 'side',
  main: false,
  display: 2,
  screen: rect,
  area: rect,
  bounds: rect,
  maximized: true
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) {
    await Promise.resolve()
  }
}

beforeEach(() => {
  window.localStorage.clear()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the watcher only checks that deskWindows exists
  window.api = { ownership: { deskWindows: vi.fn() } } as unknown as typeof window.api
  desk.deskWindows.mockResolvedValue([side])
  desk.askWindow.mockResolvedValue(true)
})

afterEach(() => {
  ownership.snapshot = windows()
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('closed window detection', () => {
  it('keeps whole items only; tab windows and the floating terminal do not come back', () => {
    expect(restorableClaims([ws('a::/a'), ws(FLOATING_TERMINAL_WORKTREE_ID)])).toEqual([
      ws('a::/a')
    ])
    expect(
      restorableClaims([{ kind: 'group', hostId: 'local', workspaceKey: 'a::/a', groupId: 'g' }])
    ).toEqual([])
  })

  it('reports a window whose items went back, not one emptied into another window', () => {
    const known = new Map<string, WindowClaim[]>([
      ['gone', [ws('a::/a'), ws('b::/b')]],
      ['moved', [ws('c::/c')]],
      ['live', [ws('d::/d')]]
    ])
    const snapshot = windows(['live', [ws('d::/d')]], ['other', [ws('c::/c')]])
    expect(closedSince(known, snapshot)).toEqual([
      { key: 'gone', claims: [ws('a::/a'), ws('b::/b')] }
    ])
  })

  it('offers on start only for a window closed shortly before Orca last ran', () => {
    const saved: ClosedScreen = { claims: [ws('a::/a')], win: null, at: 1_000_000 }
    const empty = windows()
    expect(offerOnStart(saved, 1_000_000 + RECENT_MS - 1, 2_000_000, empty)).toBe(true)
    expect(offerOnStart(saved, 1_000_000 + RECENT_MS + 1, 2_000_000, empty)).toBe(false)
    expect(offerOnStart(saved, null, 2_000_000, empty)).toBe(false)
    expect(offerOnStart(saved, 1_000_000, 2_000_000, windows(['x', [ws('a::/a')]]))).toBe(false)
  })
})

describe('restoreClosedScreen', () => {
  it('reopens the items in one window and puts it back in place', async () => {
    ownership.claimWindowItem
      .mockResolvedValueOnce({ ok: true, windowKey: 'new' })
      .mockResolvedValueOnce({ ok: true, windowKey: 'new' })
    window.localStorage.setItem('orca.custom.closedScreen.v1', '{}')
    const ok = await restoreClosedScreen({ claims: [ws('a::/a'), ws('b::/b')], win: side, at: 1 })
    expect(ok).toBe(true)
    expect(ownership.claimWindowItem).toHaveBeenNthCalledWith(1, ws('a::/a'), 'new-window', {
      select: true,
      dropPoint: { x: 4400, y: 18 }
    })
    expect(ownership.claimWindowItem).toHaveBeenNthCalledWith(
      2,
      ws('b::/b'),
      { windowKey: 'new' },
      { select: false, dropPoint: { x: 4400, y: 18 } }
    )
    expect(desk.askWindow).toHaveBeenCalledWith('new', { kind: 'bounds', win: side }, 1500)
    expect(window.localStorage.getItem('orca.custom.closedScreen.v1')).toBeNull()
  })

  it('skips items another window holds now and reports when nothing reopened', async () => {
    ownership.snapshot = windows(['x', [ws('a::/a')]])
    ownership.claimWindowItem.mockResolvedValue({ ok: false, code: 'item_not_found' })
    expect(
      await restoreClosedScreen({ claims: [ws('a::/a'), ws('b::/b')], win: null, at: 1 })
    ).toBe(false)
    expect(ownership.claimWindowItem).toHaveBeenCalledTimes(1)
    expect(toasts.error).toHaveBeenCalledWith('screenRestoreFailed')
  })
})

describe('watchClosedScreens', () => {
  it('offers a secondary window closed by its own button, unless it was sent back on purpose', async () => {
    ownership.snapshot = windows(['main', []], ['side', [ws('a::/a')]], ['other', [ws('b::/b')]])
    const stop = watchClosedScreens()
    await settle()
    ownership.snapshot = windows(['main', []], ['other', [ws('b::/b')]])
    ownership.listener?.()
    expect(toasts.show).toHaveBeenCalledWith(
      'screenClosed',
      expect.objectContaining({ action: expect.objectContaining({ label: 'screenRestore' }) })
    )
    const saved = JSON.parse(window.localStorage.getItem('orca.custom.closedScreen.v1') ?? 'null')
    expect(saved.claims).toEqual([ws('a::/a')])
    expect(saved.win.key).toBe('side')

    toasts.show.mockClear()
    skipClosedScreen('other')
    ownership.snapshot = windows(['main', []])
    ownership.listener?.()
    expect(toasts.show).not.toHaveBeenCalled()
    stop()
  })

  it('offers again on start when the window closed just before the last quit', () => {
    vi.useFakeTimers()
    const now = Date.now()
    window.localStorage.setItem('orca.custom.mainAlive.v1', String(now - 5_000))
    window.localStorage.setItem(
      'orca.custom.closedScreen.v1',
      JSON.stringify({ claims: [ws('a::/a')], win: null, at: now - 20_000 })
    )
    const stop = watchClosedScreens()
    vi.advanceTimersByTime(8_000)
    expect(toasts.show).toHaveBeenCalledWith('screenClosedBefore', expect.anything())
    stop()
  })

  it('asks on start only once per closed window and ignores a damaged record', () => {
    vi.useFakeTimers()
    const now = Date.now()
    window.localStorage.setItem('orca.custom.mainAlive.v1', String(now - 5_000))
    window.localStorage.setItem(
      'orca.custom.closedScreen.v1',
      JSON.stringify({ claims: [ws('a::/a')], win: { key: 'x' }, at: now - 20_000 })
    )
    let stop = watchClosedScreens()
    vi.advanceTimersByTime(8_000)
    stop()
    expect(toasts.show).toHaveBeenCalledTimes(1)
    const saved = JSON.parse(window.localStorage.getItem('orca.custom.closedScreen.v1') ?? '{}')
    expect(saved.offered).toBe(true)
    // An unusable place is dropped, not kept.
    expect(saved.win).toBeNull()

    stop = watchClosedScreens()
    vi.advanceTimersByTime(8_000)
    stop()
    expect(toasts.show).toHaveBeenCalledTimes(1)

    window.localStorage.setItem(
      'orca.custom.closedScreen.v1',
      JSON.stringify({ claims: [{ kind: 'workspace' }], win: null, at: now - 20_000 })
    )
    window.localStorage.setItem('orca.custom.mainAlive.v1', String(now))
    stop = watchClosedScreens()
    vi.advanceTimersByTime(8_000)
    stop()
    expect(toasts.show).toHaveBeenCalledTimes(1)
  })
})

describe('partial restore', () => {
  it('says so when some workspaces stay behind', async () => {
    ownership.claimWindowItem
      .mockResolvedValueOnce({ ok: true, windowKey: 'new' })
      .mockResolvedValueOnce({ ok: false, code: 'busy' })
    expect(
      await restoreClosedScreen({ claims: [ws('a::/a'), ws('b::/b')], win: null, at: 1 })
    ).toBe(true)
    expect(toasts.warning).toHaveBeenCalledWith('screenRestorePartial')
  })
})
