import type * as RuntimeRpcCallModule from '@/runtime/rpc/calls/runtime-rpc-call'
import { expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import { drawTabsFromMain } from '@/store/slices/tabs/tabs-drawn-from-main.test-fixture'
import { makeTabGroup, makeUnifiedTab } from '@/store/slices/tabs/tab-group.test-fixture'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeRpcClientWithLayoutApply({
    ...(await importOriginal<typeof RuntimeRpcCallModule>()),
    callRuntimeRpc: vi.fn().mockResolvedValue({ ok: true })
  })
)
vi.mock('@/runtime/workspace-layout/frames/runtime-layout-client', async (importOriginal) =>
  (
    await import('@/runtime/workspace-layout/testing/layout-apply-test-transport.test-fixture')
  ).runtimeLayoutClientWithTestFrames(await importOriginal())
)
import { captureLayout, layoutQuery } from './desk-layout'
import { shapeFor } from './layout-model'
it('keeps all live tab ids when collapsing and restoring a main-owned three-way split', async () => {
  const wt = 'demo'
  const ids = ['a', 'b', 'c']
  vi.stubGlobal('navigator', { userAgent: 'Windows' })
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({
    activeWorktreeId: wt,
    activeWorkspaceExecutionHostId: 'local',
    activeView: 'terminal',
    unifiedTabsByWorktree: {
      [wt]: ids.map((id) =>
        makeUnifiedTab({
          id,
          entityId: `/demo/${id}.ts`,
          worktreeId: wt,
          groupId: id,
          contentType: 'editor'
        })
      )
    },
    openFiles: ids.map((id) => ({
      id: `/demo/${id}.ts`,
      filePath: `/demo/${id}.ts`,
      relativePath: `${id}.ts`,
      worktreeId: wt,
      language: 'typescript',
      mode: 'edit' as const,
      isDirty: false
    })),
    groupsByWorktree: {
      [wt]: ids.map((id) => makeTabGroup({ id, worktreeId: wt, tabOrder: [id], activeTabId: id }))
    },
    activeGroupIdByWorktree: { [wt]: 'a' },
    layoutByWorktree: {
      [wt]: {
        type: 'split',
        direction: 'horizontal',
        ratio: 0.6,
        first: { type: 'leaf', groupId: 'a' },
        second: {
          type: 'split',
          direction: 'vertical',
          first: { type: 'leaf', groupId: 'b' },
          second: { type: 'leaf', groupId: 'c' }
        }
      }
    }
  })
  const main = await drawTabsFromMain(useAppStore)
  try {
    const initial = captureLayout()!
    expect(initial.shape.tabs).toEqual([['a'], ['b'], ['c']])
    expect(
      await layoutQuery({
        kind: 'restore',
        expected: initial,
        shape: shapeFor('one'),
        template: true
      })
    ).toBe(true)
    await main.settle()
    const collapsed = captureLayout()!
    expect(collapsed.shape.tabs).toEqual([['a', 'b', 'c']])
    expect(
      await layoutQuery({
        kind: 'restore',
        expected: collapsed,
        shape: initial.shape,
        template: false
      })
    ).toBe(true)
    await main.settle()
    expect(captureLayout()?.shape.tabs).toEqual([['a'], ['b'], ['c']])
    expect(
      useAppStore
        .getState()
        .unifiedTabsByWorktree[wt].map((t) => t.id)
        .sort()
    ).toEqual(['a', 'b', 'c'])
  } finally {
    main.close()
    vi.unstubAllGlobals()
  }
})
