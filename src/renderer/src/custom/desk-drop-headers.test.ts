// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  WindowOwnershipSnapshot,
  WorkspaceWindowClaim
} from '../../../shared/window-ownership/window-claims'

const HOST = 'runtime:env'
const client = vi.hoisted(() => ({
  snapshot: { claims: [], ownerByWorkspace: {} } as unknown as {
    claims: { windowKey: string; claims: unknown[] }[]
    ownerByWorkspace: Record<string, string>
  },
  windowKey: 'main',
  projectOwner: {} as Record<string, string>,
  claimWindowItems: vi.fn(async () => ({ ok: true })),
  releaseWindowItems: vi.fn(async () => true)
}))
const store = vi.hoisted(() => ({ state: {} as Record<string, unknown> }))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }))
vi.mock('./desk-drop-copy', () => ({ dropCopy: (key: string) => key }))
vi.mock('@/lib/bot-catalog-snapshot', () => ({
  readHostBots: () => [{ folderWorkspaceId: 'bot' }]
}))
vi.mock('@/store', () => ({ useAppStore: { getState: () => store.state } }))
vi.mock('./closed-screens', () => ({ skipClosedScreen: vi.fn() }))
vi.mock('@/lib/workspace/ownership/window-ownership-client', () => ({
  getWindowOwnershipSnapshot: () => client.snapshot,
  currentWindowKey: () => client.windowKey,
  getWindowMoveDestinations: () => null,
  ownerWindowKeyOfProject: (_host: string, repoId: string) => client.projectOwner[repoId] ?? 'main',
  ownerWindowKeyOfWorkspace: (key: string, _host: string, snapshot: WindowOwnershipSnapshot) =>
    (snapshot as unknown as { ownerByWorkspace: Record<string, string> }).ownerByWorkspace[key] ??
    'main',
  claimWindowItems: client.claimWindowItems,
  releaseWindowItems: client.releaseWindowItems
}))

import { headerVerdict, planHeaderMove } from './desk-drop-headers'
import { groupHeaderDrag, headerCards, type HeaderDrag } from './desk-drop-projects'

const card = (workspaceKey: string): WorkspaceWindowClaim => ({
  kind: 'workspace',
  hostId: HOST,
  workspaceKey
})

function holds(windowKey: string, keys: string[] = ['folder:seed']) {
  return { windowKey, claims: keys.map((key) => card(key)) }
}

beforeEach(() => {
  client.windowKey = 'main'
  client.projectOwner = {}
  // A secondary workspace window "side" and a project window "proj".
  client.snapshot = {
    claims: [
      holds('side'),
      { windowKey: 'proj', claims: [{ kind: 'project', hostId: HOST, repoId: 'r9' }] }
    ],
    ownerByWorkspace: {}
  }
  store.state = {
    projectGroups: [
      { id: 'personal', parentGroupId: null, executionHostId: HOST },
      { id: 'nested', parentGroupId: 'personal', executionHostId: HOST },
      { id: 'other', parentGroupId: null, executionHostId: HOST }
    ],
    folderWorkspaces: [
      { id: 'psy', projectGroupId: 'personal', executionHostId: HOST },
      { id: 'fml', projectGroupId: 'nested', executionHostId: HOST },
      { id: 'tools', projectGroupId: 'other', executionHostId: HOST },
      { id: 'bot', projectGroupId: 'personal', executionHostId: HOST },
      { id: 'local', projectGroupId: 'personal', executionHostId: 'local' },
      { id: 'gone', projectGroupId: 'personal', executionHostId: HOST, isArchived: true }
    ],
    repos: [
      {
        id: 'gw',
        projectGroupId: 'nested',
        executionHostId: HOST,
        linkedFolderProjectId: 'repo:gw'
      },
      { id: 'gw2', projectGroupId: null, executionHostId: HOST, linkedFolderProjectId: 'repo:gw' },
      { id: 'hid', projectGroupId: 'personal', executionHostId: HOST, hiddenAt: 1 }
    ],
    worktreesByRepo: {
      gw: [
        { id: 'gw::/a', hostId: HOST, isArchived: false },
        { id: 'gw::/old', hostId: HOST, isArchived: true }
      ],
      gw2: [{ id: 'gw2::/b', hostId: HOST, isArchived: false }],
      hid: [{ id: 'hid::/x', hostId: HOST, isArchived: false }]
    }
  }
})

describe('header drags', () => {
  it('stand for what the sidebar lists under them on their host', () => {
    // No archived folder or worktree, no hidden project, no bot home, nothing of another host.
    expect(headerCards({ projectGroupId: 'personal' }).map((c) => c.workspaceKey)).toEqual([
      'folder:psy',
      'folder:fml',
      'gw::/a'
    ])
    // A project brings every checkout of it on its host.
    const gw: HeaderDrag = { project: { kind: 'project', hostId: HOST, repoId: 'gw' } }
    expect(headerCards(gw).map((c) => c.workspaceKey)).toEqual(['gw::/a', 'gw2::/b'])
  })

  it('in host sections, take a group header only from its own host section', () => {
    const keys = (drag: HeaderDrag) => headerCards(drag).map((c) => c.workspaceKey)
    expect(keys({ projectGroupId: 'personal', sectionHostId: HOST })).toHaveLength(3)
    expect(keys({ projectGroupId: 'personal', sectionHostId: 'local' })).toEqual([])
    expect(keys({ projectGroupId: 'personal', sectionHostId: null })).toEqual([])
    // Sections show once a root header names its host.
    expect(groupHeaderDrag('personal', HOST)).toEqual({ projectGroupId: 'personal' })
    const root = document.body.appendChild(document.createElement('div'))
    root.dataset.rootProjectHeaderHost = 'local'
    expect(groupHeaderDrag('personal', HOST)).toEqual({
      projectGroupId: 'personal',
      sectionHostId: HOST
    })
    expect(groupHeaderDrag('nested')).toEqual({ projectGroupId: 'nested', sectionHostId: null })
    root.remove()
  })

  it('collect nothing when another host uses the same id', () => {
    const state = store.state as { projectGroups: object[]; repos: object[] }
    state.projectGroups.push({ id: 'personal', parentGroupId: null, executionHostId: 'local' })
    state.repos.push({ id: 'gw3', executionHostId: 'local', linkedFolderProjectId: 'repo:gw' })
    expect(headerCards({ projectGroupId: 'personal' })).toEqual([])
    expect(headerCards({ project: { kind: 'project', hostId: HOST, repoId: 'gw' } })).toEqual([])
  })

  it('from main, gather every card the target does not hold yet, another window’s too', () => {
    const cards = [card('folder:psy'), card('folder:fml'), card('gw::/a')]
    client.snapshot.ownerByWorkspace = { 'folder:psy': 'side', 'folder:fml': 'third' }
    expect(planHeaderMove(cards, 'side')).toEqual({
      cards: [card('folder:fml'), card('gw::/a')],
      release: false
    })
    client.snapshot.ownerByWorkspace = {
      'folder:psy': 'side',
      'folder:fml': 'side',
      'gw::/a': 'side'
    }
    expect(planHeaderMove(cards, 'side')).toEqual({ cards: [], release: false })
    // A project window takes no workspaces; blank desktop and main itself are not header moves.
    expect(planHeaderMove(cards, 'proj')).toBeNull()
    expect(planHeaderMove(cards, null)).toBeNull()
    expect(planHeaderMove(cards, 'main')).toBeNull()
  })

  it('from a secondary window, move only the cards it holds, back to main or on', () => {
    client.windowKey = 'side'
    client.snapshot.claims.push(holds('far'))
    client.snapshot.ownerByWorkspace = { 'folder:psy': 'side' }
    const cards = [card('folder:psy'), card('folder:fml')]
    expect(planHeaderMove(cards, 'main')).toEqual({ cards: [card('folder:psy')], release: true })
    expect(planHeaderMove(cards, 'far')).toEqual({ cards: [card('folder:psy')], release: false })
    client.snapshot.ownerByWorkspace = {}
    expect(planHeaderMove(cards, 'main')).toBeNull()
  })

  it('leaves anything a project window takes part in to upstream', () => {
    const cards = [card('folder:psy'), card('gw::/a')]
    expect(planHeaderMove(cards, 'proj')).toBeNull()
    client.projectOwner = { gw: 'proj' }
    expect(planHeaderMove(cards, 'side')).toBeNull()
    client.projectOwner = {}
    client.windowKey = 'proj'
    expect(planHeaderMove(cards, 'main')).toBeNull()
  })

  it('says while dragging what the release does', () => {
    client.snapshot.ownerByWorkspace = { 'folder:psy': 'side' }
    const drag = { projectGroupId: 'personal' }
    expect(headerVerdict(drag, 'side', 'transfer')?.word).toBe('dropJoinProject')
    expect(headerVerdict(drag, 'proj', 'transfer')?.word).toBe('dropRefusedHint')
    expect(headerVerdict(drag, null, 'transfer')?.word).toBe('dropGroupNoWindow')
    // A project header outside a workspace window keeps its own rules.
    expect(
      headerVerdict({ project: { kind: 'project', hostId: HOST, repoId: 'gw' } }, null, 'transfer')
    ).toBeNull()
  })
})
