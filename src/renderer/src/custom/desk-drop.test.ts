// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  WindowClaim,
  WindowOwnershipSnapshot,
  WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'
import type { WindowMoveDestinationsResult } from '../../../shared/window-ownership/window-ownership-contracts'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../shared/workspace/identity/floating-workspace-id'

const client = vi.hoisted(() => {
  const state: {
    snapshot: WindowOwnershipSnapshot
    windowKey: string
    destinations: (claim: WindowClaim, options?: unknown) => WindowMoveDestinationsResult | null
    projectOwner: string
    claimWindowItems: ReturnType<typeof vi.fn>
    releaseWindowItems: ReturnType<typeof vi.fn>
  } = {
    snapshot: { claims: [], ownerByWorkspace: {} },
    windowKey: 'main',
    destinations: () => null,
    projectOwner: 'main',
    claimWindowItems: vi.fn(),
    releaseWindowItems: vi.fn()
  }
  return state
})
const toastError = vi.hoisted(() => vi.fn())

vi.mock('sonner', () => ({ toast: { error: toastError } }))
vi.mock('./desk-drop-copy', () => ({ dropCopy: (key: string) => key }))
vi.mock('@/lib/bot-catalog-snapshot', () => ({ readHostBots: () => [] }))
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({}) } }))
vi.mock('@/components/sidebar/worktree-list/drag/dragged-worktree-copies', () => ({
  dropWriteRows: () => ({
    status: (id: string) => [{ id, hostId: 'local', isArchived: false }]
  })
}))
vi.mock('@/lib/workspace/ownership/window-ownership-client', () => ({
  getWindowOwnershipSnapshot: () => client.snapshot,
  currentWindowKey: () => client.windowKey,
  getWindowMoveDestinations: (claim: WindowClaim, options?: unknown) =>
    client.destinations(claim, options),
  ownerWindowKeyOfProject: () => client.projectOwner,
  ownerWindowKeyOfWorkspace: (key: string, _host: string, snapshot: WindowOwnershipSnapshot) =>
    snapshot.ownerByWorkspace[key] ?? 'main',
  claimWindowItems: client.claimWindowItems,
  releaseWindowItems: client.releaseWindowItems
}))

import {
  dropIntoWindow,
  dropVerdict,
  planSidebarMove,
  windowHoldsTheirProject,
  windowTakesWorkspaces
} from './desk-drop'
import {
  dropProjectOutsideWindow,
  dropWorkspacesOutsideWindow
} from '@/components/sidebar/worktree-list/drag/sidebar-window-drop'
import type { Repo } from '../../../shared/repository/repo-types'

const workspace = (workspaceKey: string): WorkspaceWindowClaim => ({
  kind: 'workspace',
  hostId: 'local',
  workspaceKey
})
const project = (repoId: string): WindowClaim => ({ kind: 'project', hostId: 'local', repoId })
const SIDE = 'side'
const point = { x: 2400, y: 300 }
const owned = (owners: Record<string, string>): WindowOwnershipSnapshot => ({
  claims: [],
  ownerByWorkspace: owners
})
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

function windows(...entries: [string, WindowClaim[]][]): WindowOwnershipSnapshot {
  return {
    claims: entries.map(([windowKey, claims]) => ({ windowKey, claims })),
    ownerByWorkspace: {}
  }
}

const get = vi.fn()
const select = vi.fn()
const dropTarget = vi.fn()
const originalApi = window.api

beforeEach(() => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: desk-drop and dropOutsideWindow read only these ownership calls
  window.api = { ownership: { dropTarget, get, select } } as unknown as typeof window.api
  select.mockResolvedValue({ ok: true })
  client.claimWindowItems.mockResolvedValue({ ok: true, windowKey: SIDE })
  client.releaseWindowItems.mockResolvedValue(true)
})

afterEach(() => {
  window.api = originalApi
  client.windowKey = 'main'
  client.destinations = () => null
  client.projectOwner = 'main'
  client.snapshot = windows()
  vi.clearAllMocks()
})

describe('windowTakesWorkspaces', () => {
  const dragged = [workspace('repo-b::/b')]

  it('admits workspace cards into a popped-out workspace window', () => {
    expect(windowTakesWorkspaces(windows([SIDE, [workspace('repo-a::/a')]]), SIDE, dragged)).toBe(
      true
    )
  })

  it('refuses main, project, tab, bot, floating and unknown windows', () => {
    const cases: WindowOwnershipSnapshot[] = [
      windows([SIDE, [project('repo-a')]]),
      windows([
        SIDE,
        [{ kind: 'group', hostId: 'local', workspaceKey: 'repo-a::/a', groupId: 'g1' }]
      ]),
      windows([
        SIDE,
        [{ kind: 'bot', hostId: 'local', homeWorkspaceKey: 'folder:bot', botId: 'b1' }]
      ]),
      windows([SIDE, [workspace(FLOATING_TERMINAL_WORKTREE_ID)]]),
      windows()
    ]
    for (const snapshot of cases) {
      expect(windowTakesWorkspaces(snapshot, SIDE, dragged)).toBe(false)
    }
    expect(
      windowTakesWorkspaces(windows(['main', [workspace('repo-a::/a')]]), 'main', dragged)
    ).toBe(false)
  })

  it('refuses project headers and empty drags', () => {
    const snapshot = windows([SIDE, [workspace('repo-a::/a')]])
    expect(windowTakesWorkspaces(snapshot, SIDE, [project('r')])).toBe(false)
    expect(windowTakesWorkspaces(snapshot, SIDE, [])).toBe(false)
  })
})

describe('windowHoldsTheirProject', () => {
  const snapshot = windows([SIDE, [project('repo-a')]])

  it('matches only workspaces of the project that window holds', () => {
    expect(windowHoldsTheirProject(snapshot, SIDE, [workspace('repo-a::/a1')])).toBe(true)
    expect(
      windowHoldsTheirProject(snapshot, SIDE, [workspace('repo-a::/a1'), workspace('repo-b::/b')])
    ).toBe(false)
    expect(windowHoldsTheirProject(snapshot, SIDE, [workspace('folder:abc')])).toBe(false)
    expect(
      windowHoldsTheirProject(snapshot, SIDE, [
        { kind: 'workspace', hostId: 'runtime:home', workspaceKey: 'repo-a::/a1' }
      ])
    ).toBe(false)
  })
})

describe('dropIntoWindow', () => {
  it('leaves main to the upstream release path', () => {
    expect(dropIntoWindow([workspace('repo-b::/b')], 'main', point)).toBeUndefined()
    expect(client.claimWindowItems).not.toHaveBeenCalled()
  })

  it('claims the cards into the target window, then shows one it kept there', async () => {
    client.snapshot = windows([SIDE, [workspace('repo-a::/a')]])
    // Main skipped the first card (say it was archived meanwhile), so the second is shown.
    get.mockResolvedValue(owned({ 'repo-c::/c': SIDE }))
    const claims = [workspace('repo-b::/b'), workspace('repo-c::/c')]
    await expect(dropIntoWindow(claims, SIDE, point)).resolves.toEqual({
      ok: true,
      windowKey: SIDE
    })
    expect(client.claimWindowItems).toHaveBeenCalledWith(
      claims,
      { windowKey: SIDE },
      { dropPoint: point, select: true }
    )
    expect(select).toHaveBeenCalledTimes(1)
    expect(select).toHaveBeenCalledWith(
      { hostId: 'local', workspaceKey: 'repo-c::/c' },
      { focus: true }
    )
  })

  it('selects nothing when main refuses the move or keeps none of the cards', async () => {
    client.snapshot = windows([SIDE, [workspace('repo-a::/a')]])
    client.claimWindowItems.mockResolvedValueOnce({ ok: false, code: 'busy' })
    await dropIntoWindow([workspace('repo-b::/b')], SIDE, point)
    expect(get).not.toHaveBeenCalled()
    get.mockResolvedValue(owned({}))
    await dropIntoWindow([workspace('repo-b::/b')], SIDE, point)
    expect(get).toHaveBeenCalledTimes(1)
    expect(select).not.toHaveBeenCalled()
  })

  it('explains a refused window without claiming', async () => {
    client.snapshot = windows([SIDE, [project('repo-a')]])
    await expect(dropIntoWindow([workspace('repo-b::/b')], SIDE, point)).resolves.toBe(true)
    expect(toastError).toHaveBeenCalledWith('dropRefused')
    expect(client.claimWindowItems).not.toHaveBeenCalled()
  })

  it('returns workspaces to the project window that holds their project', async () => {
    client.snapshot = windows([SIDE, [project('repo-a')]])
    client.windowKey = 'other-side'
    await expect(dropIntoWindow([workspace('repo-a::/a1')], SIDE, point)).resolves.toBe(true)
    expect(client.releaseWindowItems).toHaveBeenCalledWith([workspace('repo-a::/a1')])
    expect(client.claimWindowItems).not.toHaveBeenCalled()
  })
})

describe('sidebar drop onto another window', () => {
  function release(target: string, drop: (event: PointerEvent) => boolean): Promise<void> {
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    dropTarget.mockResolvedValue(target)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: dropOutsideWindow reads only pointerType and coordinates
    const event = {
      pointerType: 'mouse',
      clientX: 1400,
      clientY: 300,
      screenX: point.x,
      screenY: point.y
    } as unknown as PointerEvent
    expect(drop(event)).toBe(true)
    return settle()
  }
  const dropCards = (target: string, ...ids: string[]): Promise<void> =>
    release(target, (event) =>
      dropWorkspacesOutsideWindow(
        event,
        ids.map((id) => ({ id, hostId: 'local' as const }))
      )
    )
  const fromMain: WindowMoveDestinationsResult = {
    currentOwnerWindowKey: 'main',
    canOpenInNewWindow: true,
    destinations: []
  }

  it('still releases to the way back when the target is one', async () => {
    client.windowKey = SIDE
    client.destinations = () => ({
      currentOwnerWindowKey: SIDE,
      canOpenInNewWindow: false,
      destinations: [
        {
          kind: 'main',
          windowKey: 'main',
          label: 'Main',
          action: 'release',
          releaseWindowKey: SIDE
        }
      ]
    })
    await dropCards('main', 'repo-a::/a')
    expect(client.releaseWindowItems).toHaveBeenCalledTimes(1)
    expect(client.claimWindowItems).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('moves workspace cards from main into a secondary workspace window and shows them', async () => {
    client.snapshot = windows([SIDE, [workspace('repo-z::/z')]])
    client.destinations = () => fromMain
    get.mockResolvedValue(owned({ 'repo-b::/b': SIDE, 'repo-c::/c': SIDE }))
    await dropCards(SIDE, 'repo-b::/b', 'repo-c::/c')
    await settle()
    expect(client.claimWindowItems).toHaveBeenCalledWith(
      [workspace('repo-b::/b'), workspace('repo-c::/c')],
      { windowKey: SIDE },
      { dropPoint: point, select: true }
    )
    expect(select).toHaveBeenCalledWith(
      { hostId: 'local', workspaceKey: 'repo-b::/b' },
      { focus: true }
    )
  })

  it('moves nothing when a later card belongs to another window', async () => {
    client.snapshot = windows([SIDE, [workspace('repo-z::/z')]])
    client.destinations = (claim) =>
      claim.kind === 'workspace' && claim.workspaceKey === 'repo-c::/c'
        ? { ...fromMain, currentOwnerWindowKey: 'third' }
        : fromMain
    await dropCards(SIDE, 'repo-b::/b', 'repo-c::/c')
    expect(client.claimWindowItems).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('explains why a project header cannot join a workspace window', async () => {
    client.snapshot = windows([SIDE, [workspace('repo-z::/z')]])
    client.destinations = () => fromMain
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a project drop reads only the repo id and host
    const repo = { id: 'repo-a' } as Repo
    await release(SIDE, (event) => dropProjectOutsideWindow(event, repo))
    expect(toastError).toHaveBeenCalledWith('dropRefused')
    expect(client.claimWindowItems).not.toHaveBeenCalled()
    expect(client.releaseWindowItems).not.toHaveBeenCalled()
  })
})

describe('planSidebarMove and dropVerdict', () => {
  const card = [workspace('repo-b::/b')]
  const fromMain: WindowMoveDestinationsResult = {
    currentOwnerWindowKey: 'main',
    canOpenInNewWindow: true,
    destinations: []
  }
  const fromSide: WindowMoveDestinationsResult = {
    currentOwnerWindowKey: SIDE,
    canOpenInNewWindow: true,
    destinations: [
      { kind: 'main', windowKey: 'main', label: 'Main', action: 'release', releaseWindowKey: SIDE }
    ]
  }

  it('plans upstream moves and joins', () => {
    client.destinations = () => fromMain
    expect(planSidebarMove([], null)).toBe('ignore')
    expect(planSidebarMove(card, null)).toBe('new-window')
    expect(planSidebarMove(card, SIDE)).toBe('join')
    client.destinations = () => ({ ...fromMain, canOpenInNewWindow: false })
    expect(planSidebarMove(card, null)).toBe('ignore')
    client.windowKey = SIDE
    client.destinations = () => fromSide
    expect(planSidebarMove(card, 'main')).toBe('release')
    client.destinations = () => ({ ...fromSide, currentOwnerWindowKey: 'third' })
    expect(planSidebarMove(card, 'main')).toBe('ignore')
  })

  it('says what a release outside the window does', () => {
    client.destinations = () => fromMain
    expect(dropVerdict(card, 'main', 'transfer')).toEqual({
      where: 'source',
      tone: 'muted',
      word: 'dropOverlap'
    })
    expect(dropVerdict(card, null, 'cancel').word).toBe('dropFurther')
    expect(dropVerdict(card, null, 'transfer')).toEqual({
      where: 'source',
      tone: 'ok',
      word: 'dropNewWindow'
    })
    client.snapshot = windows([SIDE, [workspace('repo-z::/z')]], ['proj', [project('repo-b')]])
    expect(dropVerdict(card, SIDE, 'transfer')).toEqual({
      where: 'target',
      tone: 'ok',
      word: 'dropJoin'
    })
    expect(dropVerdict(card, 'proj', 'transfer')).toEqual({
      where: 'target',
      tone: 'refuse',
      word: 'dropRefusedHint'
    })
    client.destinations = () => ({ ...fromMain, currentOwnerWindowKey: 'third' })
    expect(dropVerdict(card, SIDE, 'transfer').word).toBe('dropNothing')
  })

  it('names the way back and a project window the cards belong to', () => {
    client.windowKey = SIDE
    client.snapshot = windows([SIDE, [workspace('repo-b::/b')]], ['proj', [project('repo-b')]])
    client.destinations = () => fromSide
    expect(dropVerdict(card, 'main', 'transfer')).toEqual({
      where: 'target',
      tone: 'ok',
      word: 'dropBack'
    })
    expect(dropVerdict(card, 'proj', 'transfer').word).toBe('dropBack')
    client.destinations = () => ({ ...fromSide, destinations: [] })
    expect(dropVerdict(card, 'main', 'transfer').word).toBe('dropNotMain')
  })

  it('reads a card of a project another window holds as going back to that window', () => {
    client.windowKey = SIDE
    client.projectOwner = 'proj'
    const seen: unknown[] = []
    client.destinations = (_claim, options) => {
      seen.push(options)
      return { ...fromSide, destinations: [] }
    }
    planSidebarMove(card, 'main')
    expect(seen).toEqual([{ enclosingProjectWindow: { windowKey: 'proj', label: '' } }])
    client.projectOwner = 'main'
    seen.length = 0
    planSidebarMove([workspace('folder:abc')], 'main')
    expect(seen).toEqual([undefined])
  })
})
