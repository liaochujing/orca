import { defineFixture } from '../component-fixtures/component-fixture'
import type { GitStatusEntry } from '../../../shared/git/status/git-status-types'
import { ExplorerChanges, HiddenDotfilesNotice } from './ExplorerChanges'

const WT = 'demo::/home/user/code/demo'

const few: GitStatusEntry[] = [
  { path: 'src/renderer/src/custom/ExplorerChanges.tsx', status: 'added', area: 'untracked' },
  { path: 'src/main/ipc/shell/shell.ts', status: 'modified', area: 'unstaged' },
  { path: 'src/main/ipc/shell/shell.ts', status: 'modified', area: 'staged' },
  { path: 'docs/旧的说明.md', status: 'deleted', area: 'unstaged' },
  { path: 'README.md', status: 'renamed', area: 'staged', oldPath: 'readme.md' },
  { path: 'scripts/custom/build-win-patch.sh', status: 'untracked', area: 'untracked' }
]

const many: GitStatusEntry[] = Array.from({ length: 12 }, (_, index) => ({
  path: `packages/module-${index}/src/index.ts`,
  status: 'modified' as const,
  area: 'unstaged' as const
}))

function Panel(): React.JSX.Element {
  return (
    <div className="flex w-[320px] flex-col bg-sidebar text-foreground">
      <ExplorerChanges worktreeId={WT} worktreePath="/home/user/code/demo" />
      <div className="h-16 px-3 py-1 text-xs text-muted-foreground">(file tree)</div>
      <HiddenDotfilesNotice onShow={() => {}} />
    </div>
  )
}

export const fewChanges = defineFixture({
  width: 340,
  store: { gitStatusByWorktree: { [WT]: few } },
  render: () => <Panel />,
  interact: async (frame) => {
    const row = frame.querySelectorAll<HTMLElement>('[role="listitem"]')[1]
    row?.querySelector<HTMLButtonElement>('button')?.focus()
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
})

export const overflowChanges = defineFixture({
  width: 340,
  store: { gitStatusByWorktree: { [WT]: many } },
  render: () => <Panel />
})

// Sample data shaped like a repo with a large untracked build tree beside a few real edits.
const noisy: GitStatusEntry[] = [
  ...Array.from({ length: 1000 }, (_, index) => ({
    path:
      index < 60 ? `.agents/rules/rule-${index}.md` : `src/s90_platform_v3/build/out-${index}.bin`,
    status: 'untracked' as const,
    area: 'untracked' as const
  })),
  { path: 'gate/central/main.go', status: 'modified', area: 'unstaged' },
  { path: 'north/modbus/server.go', status: 'modified', area: 'unstaged' },
  { path: 'docs/部署说明.md', status: 'deleted', area: 'unstaged' }
]

export const untrackedFlood = defineFixture({
  width: 340,
  store: { gitStatusByWorktree: { [WT]: noisy } },
  render: () => <Panel />
})
