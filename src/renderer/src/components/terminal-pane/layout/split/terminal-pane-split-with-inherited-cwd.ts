import type { TerminalPaneSplitSource } from '../../../../../../shared/feature-education/feature-education-telemetry'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import type { PaneManager } from '@/lib/pane-manager/pane-manager'
import { useAppStore } from '@/store/index'
import { openNewTerminalTabInWorkspace } from '@/store/terminals/tabs/creation/terminal-active-workspace-creation'
import { splitWebRuntimeTerminal } from '@/runtime/hosted-terminals/actions/web-runtime-terminal-split'
import {
  isHostTabPane,
  notifyHostTabSplitRefused,
  readHostPublishedSplitSourcePtyId
} from '@/runtime/hosted-terminals/actions/web-runtime-split-source-pty'
import type { PtyTransport } from '../../pty-transport/pty-transport-types'
import { resolveSplitCwd, type PaneCwdMap } from './resolve-split-cwd'
import { recordCreatedTerminalPaneSplit } from './terminal-pane-split-completion'
import {
  splitPaneFirstSize,
  splitPaneInMain,
  splitServerPane,
  type SplitInMainRequest
} from './terminal-pane-split-in-main'

type SplitArgs = {
  worktreeId: string
  tabId: string
  manager: PaneManager
  getManager?: () => PaneManager | null
  paneTransports: Map<number, PtyTransport>
  paneCwdMap: PaneCwdMap
  fallbackCwd: string
  pane: ManagedPane
  direction: 'vertical' | 'horizontal'
  source: TerminalPaneSplitSource
}

export function splitTerminalPaneWithInheritedCwd(args: SplitArgs): void {
  const sourcePane = { worktreeId: args.worktreeId, tabId: args.tabId, leafId: args.pane.leafId }
  // Why the host's binding: a pane whose attach is still in flight has no transport id yet.
  const ptyId =
    args.paneTransports.get(args.pane.id)?.getPtyId() ??
    readHostPublishedSplitSourcePtyId(sourcePane)
  // Custom UX preference: split terminal right/down opens a new split Tab Group with its own top tab bar.
  const state = useAppStore.getState()
  const tabs = state.unifiedTabsByWorktree[args.worktreeId] ?? []
  const unifiedTab =
    tabs.find((tab) => tab.contentType === 'terminal' && tab.entityId === args.tabId) ??
    tabs.find((tab) => tab.id === args.tabId)
  const sourceGroupId =
    unifiedTab?.groupId ??
    (state.groupsByWorktree[args.worktreeId] ?? []).find(
      (group) => unifiedTab && group.tabOrder.includes(unifiedTab.id)
    )?.id ??
    state.activeGroupIdByWorktree[args.worktreeId]
  if (args.worktreeId && sourceGroupId) {
    const splitDirection = args.direction === 'horizontal' ? 'down' : 'right'
    void (async () => {
      let cwd = args.fallbackCwd
      try {
        const cwdResult = splitCwd(args, ptyId)
        if ('cwd' in cwdResult && cwdResult.cwd) {
          cwd = cwdResult.cwd
        } else if ('cwdPromise' in cwdResult) {
          cwd =
            (await Promise.race([
              cwdResult.cwdPromise.catch(() => args.fallbackCwd),
              new Promise<string>((resolve) => setTimeout(() => resolve(args.fallbackCwd), 600))
            ])) || args.fallbackCwd
        }
      } catch {
        // Fall back to workspace cwd when live shell cwd lookup is unavailable.
      }
      await openNewTerminalTabInWorkspace(useAppStore.getState, args.worktreeId, sourceGroupId, {
        split: { sourceGroupId, splitDirection },
        ...(cwd ? { cwd } : {})
      })
    })().catch((error) => {
      console.warn('[custom-orca] split terminal into tab group failed:', error)
    })
    return
  }
  if (splitWebRuntimeTerminal(ptyId, args.direction, args.source, sourcePane)) {
    return
  }
  // Main starts the split and frames draw it; handle-less server-framed panes use their paired main.

  const request: SplitInMainRequest = {
    worktreeId: args.worktreeId,
    tabId: args.tabId,
    sourceLeafId: args.pane.leafId,
    direction: args.direction,
    initialSize: splitPaneFirstSize(args.pane.terminal, args.direction),
    telemetry: { source: args.source }
  }
  const asToday = (): void => splitLocally(args, () => splitCwd(args, ptyId))
  // Local main reads the source's live cwd itself, so the split is not held behind a window lookup.
  if (splitPaneInMain({ ...request, ...knownOrInheritedCwd(args) }, asToday)) {
    return
  }
  const cwd = splitCwd(args, ptyId)
  if (splitServerPane({ ...request, cwd: 'cwd' in cwd ? cwd.cwd : cwd.cwdPromise })) {
    return
  }

  if (isHostTabPane(sourcePane)) {
    notifyHostTabSplitRefused(sourcePane)
    return
  }
  splitLocally(args, () => splitCwd(args, ptyId))
}

/** The new pane's cwd: the source pane's when known, else resolved from its terminal. */
type SplitCwd = { cwd: string } | { cwdPromise: Promise<string> }

function splitCwd(args: SplitArgs, ptyId: string | null): SplitCwd {
  const cached = args.paneCwdMap.get(args.pane.id)
  if (cached?.confirmed && cached.cwd) {
    return { cwd: cached.cwd }
  }
  return {
    cwdPromise:
      cached?.pendingCwd ??
      resolveSplitCwd({
        paneCwdMap: args.paneCwdMap,
        sourcePaneId: args.pane.id,
        sourcePtyId: ptyId,
        fallbackCwd: args.fallbackCwd
      })
  }
}

/** The confirmed cwd when known; otherwise main's own read of the source pane, then the window's best guess. */
function knownOrInheritedCwd(args: SplitArgs): Pick<SplitInMainRequest, 'cwd' | 'inheritCwd'> {
  const cached = args.paneCwdMap.get(args.pane.id)
  if (cached?.confirmed && cached.cwd) {
    return { cwd: cached.cwd }
  }
  return { inheritCwd: { fallback: cached?.cwd || args.fallbackCwd } }
}

/** `cwd` is read only once a manager is there to split. */
function splitLocally(args: SplitArgs, cwd: () => SplitCwd): void {
  const manager = args.getManager ? args.getManager() : args.manager
  if (!manager) {
    return
  }
  const createdPane = manager.splitPane(args.pane.id, args.direction, cwd())
  recordCreatedTerminalPaneSplit(createdPane, {
    source: args.source,
    direction: args.direction
  })
}
