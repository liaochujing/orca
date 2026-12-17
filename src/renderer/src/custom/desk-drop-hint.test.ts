// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DropVerdict } from './desk-drop'

const mocks = vi.hoisted(() => ({
  tellWindow: vi.fn(),
  dropVerdict: vi.fn(),
  info: vi.fn()
}))

vi.mock('sonner', () => ({ toast: { info: mocks.info } }))
vi.mock('./desk-drop-copy', () => ({ dropCopy: (key: string) => key }))
vi.mock('./desk-requests', () => ({ tellWindow: mocks.tellWindow }))
vi.mock('./desk-drop', () => ({ dropVerdict: mocks.dropVerdict }))
vi.mock('@/components/sidebar/worktree-list/drag/sidebar-window-drop', () => ({
  sidebarWorkspaceClaims: () => [{ kind: 'workspace', hostId: 'local', workspaceKey: 'a::/a' }]
}))

import { endSidebarDropHint, showDropHint, updateSidebarDropHint } from './desk-drop-hint'

const copies = [{ id: 'a::/a', hostId: 'local' as const }]
const dropTarget = vi.fn()
const originalApi = window.api

function pointer(clientX: number): PointerEvent {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hint reads only pointerType and coordinates
  return {
    pointerType: 'mouse',
    clientX,
    clientY: 300,
    screenX: clientX,
    screenY: 300
  } as unknown as PointerEvent
}

const join: DropVerdict = { where: 'target', tone: 'ok', word: 'dropJoin' }
const further: DropVerdict = { where: 'source', tone: 'muted', word: 'dropFurther' }

async function flush(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hint calls only ownership.dropTarget
  window.api = { ownership: { dropTarget } } as unknown as typeof window.api
})

afterEach(() => {
  endSidebarDropHint(null)
  showDropHint(null)
  window.api = originalApi
  vi.clearAllMocks()
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('showDropHint', () => {
  it('frames the window with the text and clears itself when the drag stops reporting', async () => {
    showDropHint({ tone: 'ok', text: 'Release to move here' })
    const frame = document.querySelector<HTMLElement>('[data-desk-drop-hint="target"]')
    expect(frame?.textContent).toBe('Release to move here')
    await flush(1600)
    expect(document.querySelector('[data-desk-drop-hint="target"]')).toBeNull()
  })

  it('ignores malformed hints', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: simulates a bad cross-window message
    showDropHint({ tone: 'loud', text: 'x' } as never)
    showDropHint({ tone: 'ok', text: '' })
    expect(document.querySelector('[data-desk-drop-hint]')).toBeNull()
  })
})

describe('sidebar drag hint', () => {
  it('tells the window under the pointer, then clears it when the pointer comes back', async () => {
    dropTarget.mockResolvedValue('side')
    mocks.dropVerdict.mockReturnValue(join)
    updateSidebarDropHint(pointer(1400), copies)
    await flush(150)
    expect(dropTarget).toHaveBeenCalledWith(1400, 300)
    expect(mocks.tellWindow).toHaveBeenCalledWith('side', {
      kind: 'dropHint',
      hint: { tone: 'ok', text: 'dropJoin' }
    })
    expect(document.querySelector('[data-desk-drop-hint="source"]')?.textContent).toBe('dropJoin')

    // Held still: the hint keeps the target's frame alive.
    mocks.tellWindow.mockClear()
    await flush(600)
    expect(mocks.tellWindow).toHaveBeenCalledWith(
      'side',
      expect.objectContaining({ kind: 'dropHint' })
    )

    updateSidebarDropHint(pointer(500), copies)
    expect(mocks.tellWindow).toHaveBeenLastCalledWith('side', { kind: 'dropHint', hint: null })
    expect(document.querySelector('[data-desk-drop-hint="source"]')).toBeNull()
  })

  it('explains a release that moves nothing, but not one that moves', async () => {
    dropTarget.mockResolvedValue(null)
    mocks.dropVerdict.mockReturnValue(further)
    updateSidebarDropHint(pointer(1020), copies)
    await flush(150)
    endSidebarDropHint(pointer(1020))
    expect(mocks.info).toHaveBeenCalledWith('dropFurther')
    expect(document.querySelector('[data-desk-drop-hint]')).toBeNull()

    mocks.info.mockClear()
    dropTarget.mockResolvedValue('side')
    mocks.dropVerdict.mockReturnValue(join)
    updateSidebarDropHint(pointer(1400), copies)
    await flush(150)
    endSidebarDropHint(pointer(1400))
    expect(mocks.info).not.toHaveBeenCalled()
    expect(mocks.tellWindow).toHaveBeenLastCalledWith('side', { kind: 'dropHint', hint: null })
  })
})
