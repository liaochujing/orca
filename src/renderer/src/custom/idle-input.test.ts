// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

vi.mock('./desktop-lite', () => ({ desktopLiteAvailable: true, desktopLite: true }))
// The clear receipt reads the live store; this test covers only the local marks.
vi.mock('./idle-attention', () => ({ rememberClearReceipt: vi.fn() }))

const { deskDraftHeld, holdDeskDraft, inputBoundary, markDeskInput, observeDeskChatCommand } =
  await import('./idle-input')

describe('desk input marks', () => {
  it('keeps a pane with an unsent multi-line draft out of cleanup until it is sent or emptied', () => {
    holdDeskDraft('tab-a:leaf', 'pty-1', 'kept for later')
    markDeskInput('tab-a:leaf', 5000)
    expect(deskDraftHeld('tab-a:leaf', 'pty-1')).toBe(true)
    // A replaced PTY never restores the old draft.
    expect(deskDraftHeld('tab-a:leaf', 'pty-2')).toBe(false)
    holdDeskDraft('tab-a:leaf', 'pty-1', '   ')
    expect(deskDraftHeld('tab-a:leaf', 'pty-1')).toBe(false)
  })

  it('starts a chat /clear boundary only after the Enter is submitted', async () => {
    markDeskInput('tab-b:leaf')
    observeDeskChatCommand('tab-b:leaf', '/clear', Promise.resolve('not-submitted'))
    observeDeskChatCommand('tab-b:leaf', '/clear', Promise.resolve('uncertain'))
    observeDeskChatCommand('tab-b:leaf', '/compact', Promise.resolve('submitted'))
    await Promise.resolve()
    await Promise.resolve()
    expect(inputBoundary('tab-b:leaf')).toBe(0)

    observeDeskChatCommand('tab-b:leaf', ' /clear ', Promise.resolve('submitted'))
    await vi.waitFor(() => expect(inputBoundary('tab-b:leaf')).toBeGreaterThan(0))
  })
})
