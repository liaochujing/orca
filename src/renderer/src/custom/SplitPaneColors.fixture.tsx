// Four auto-colored split cards in a 2x2 grid on the Windows desk surface: the first four palette
// hues should read as clearly different panes, and unfocused headers keep a visible wash.
import { useLayoutEffect } from 'react'
import { defineFixture } from '../component-fixtures/component-fixture'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import TabGroupSplitLayout from '@/components/tab-group/TabGroupSplitLayout'

const WT = 'preview-repo::/preview/repo/feature'
const FILES = ['notes.ts', 'plan.ts', 'review.ts', 'config.ts']

const store = {
  repos: [
    { id: 'preview-repo', path: '/preview/repo', displayName: 'repo', badgeColor: '', addedAt: 1 }
  ],
  worktreesByRepo: {
    'preview-repo': [
      {
        id: WT,
        repoId: 'preview-repo',
        path: '/preview/repo/feature',
        displayName: 'feature',
        branch: 'feature',
        head: 'abc123',
        isBare: false,
        isMainWorktree: false,
        comment: '',
        linkedIssue: null,
        linkedPR: null,
        linkedLinearIssue: null,
        isArchived: false,
        isUnread: false,
        isPinned: false,
        sortOrder: 0,
        lastActivityAt: 1
      }
    ]
  },
  activeWorktreeId: WT,
  openFiles: FILES.map((name) => ({
    id: `/preview/repo/feature/${name}`,
    filePath: `/preview/repo/feature/${name}`,
    relativePath: name,
    worktreeId: WT,
    language: 'typescript',
    isDirty: false,
    mode: 'edit' as const
  })),
  unifiedTabsByWorktree: { [WT]: [] },
  groupsByWorktree: {},
  layoutByWorktree: {},
  activeGroupIdByWorktree: {}
}

function fileInit(name: string): { entityId: string; label: string } {
  return { entityId: `/preview/repo/feature/${name}`, label: name }
}

function splitFrom(sourceGroupId: string, direction: 'right' | 'down', name: string): string {
  const created = useAppStore
    .getState()
    .createUnifiedTabInSplit(
      WT,
      'editor',
      { sourceGroupId, splitDirection: direction },
      fileInit(name)
    )
  if (!created) {
    throw new Error('split group was not created')
  }
  return created.groupId
}

/** Seeds a 2x2 grid and returns its group ids in reading order. */
function seedGrid(): string[] {
  const topLeft = useAppStore.getState().createUnifiedTab(WT, 'editor', fileInit(FILES[0]!)).groupId
  const topRight = splitFrom(topLeft, 'right', FILES[1]!)
  const bottomLeft = splitFrom(topLeft, 'down', FILES[2]!)
  const bottomRight = splitFrom(topRight, 'down', FILES[3]!)
  return [topLeft, topRight, bottomLeft, bottomRight]
}

function Workspace(): React.JSX.Element {
  const layout = useAppStoreEntry('layoutByWorktree', WT)
  const focusedGroupId = useAppStoreEntry('activeGroupIdByWorktree', WT)
  // Why scoped: the fixture page is reused, so the desk surface must not leak into later shots.
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.winDesk = ''
    return () => {
      delete root.dataset.winDesk
    }
  }, [])
  return (
    <ConfirmationDialogProvider>
      <div className="relative flex h-[260px] border border-border bg-background">
        {layout ? (
          <TabGroupSplitLayout
            layout={layout}
            worktreeId={WT}
            focusedGroupId={focusedGroupId}
            isWorktreeActive
          />
        ) : null}
      </div>
    </ConfirmationDialogProvider>
  )
}

export const focusTopLeft = defineFixture({
  width: 1280,
  store,
  setup: () => {
    const [topLeft] = seedGrid()
    useAppStore.getState().focusGroup(WT, topLeft!)
  },
  render: () => <Workspace />
})

export const focusBottomRight = defineFixture({
  width: 1280,
  store,
  setup: () => {
    const grid = seedGrid()
    useAppStore.getState().focusGroup(WT, grid[3]!)
  },
  render: () => <Workspace />
})
