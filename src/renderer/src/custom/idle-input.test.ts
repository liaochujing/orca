// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

vi.mock('./desktop-lite', () => ({ desktopLiteAvailable: true, desktopLite: true }))
// The clear receipt reads the live store; this test covers only the local marks.
vi.mock('./idle-attention', () => ({ rememberClearReceipt: vi.fn() }))
const breadcrumb = vi.hoisted(() => vi.fn())
vi.mock('@/diagnostics/crash-reporting/crash-breadcrumb-recorder', () => ({
  recordRendererCrashBreadcrumb: breadcrumb
}))

const {
  deskDraftHeld,
  holdDeskDraft,
  inputBoundary,
  invalidateDeskLine,
  markDeskInput,
  noteUntypedDeskInput,
  observeDeskChatCommand,
  observeDeskTerminalInput,
  untypedInputShape
} = await import('./idle-input')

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

  it('lets a typed /clear start the timer, but not one a direct write broke into', () => {
    observeDeskTerminalInput('tab-c:leaf', '/clear')
    observeDeskTerminalInput('tab-c:leaf', '\r')
    expect(inputBoundary('tab-c:leaf')).toBeGreaterThan(0)

    observeDeskTerminalInput('tab-d:leaf', '/clear')
    // A dropped path lands mid-line without passing through the typed-input observer.
    invalidateDeskLine('tab-d:leaf')
    observeDeskTerminalInput('tab-d:leaf', '\r')
    expect(inputBoundary('tab-d:leaf')).toBe(0)
  })

  it('treats a line it did not see start as unknown, unless the last input was a /clear', () => {
    // Typed in another window or before a restart: maybe half a command is on the line.
    window.localStorage.setItem('orca.custom.idleInput.v1:tab-f:leaf', '0')
    observeDeskTerminalInput('tab-f:leaf', '/clear')
    observeDeskTerminalInput('tab-f:leaf', '\r')
    expect(inputBoundary('tab-f:leaf')).toBe(0)
    // After that Enter the line is known empty, so the next /clear counts.
    observeDeskTerminalInput('tab-f:leaf', '/clear\r')
    expect(inputBoundary('tab-f:leaf')).toBeGreaterThan(0)

    window.localStorage.setItem('orca.custom.idleInput.v1:tab-g:leaf', '1000')
    observeDeskTerminalInput('tab-g:leaf', '/clear\r')
    expect(inputBoundary('tab-g:leaf')).toBeGreaterThan(1000)
  })

  it('carries the line to another window or the next run', async () => {
    observeDeskTerminalInput('tab-h:leaf', 'ls\r')
    observeDeskTerminalInput('tab-i:leaf', 'echo ')
    // Half a /clear is not trusted later: another device may have changed the line.
    observeDeskTerminalInput('tab-j:leaf', '/cle')
    vi.resetModules()
    // A fresh module is what another window or the next start sees: only storage survives.
    const next = await import('./idle-input')
    next.observeDeskTerminalInput('tab-h:leaf', '/clear\r')
    expect(next.inputBoundary('tab-h:leaf')).toBeGreaterThan(0)
    next.observeDeskTerminalInput('tab-i:leaf', '/clear\r')
    expect(next.inputBoundary('tab-i:leaf')).toBe(0)
    next.observeDeskTerminalInput('tab-j:leaf', 'ar\r')
    expect(next.inputBoundary('tab-j:leaf')).toBe(0)
  })

  it('records only the masked shape of bytes nobody typed, a few per pane', () => {
    expect(untypedInputShape('\x1b[?62;22c\x1b]11;rgb:1e1e/1e1e/1e1e\x07')).toBe(
      'E[?##;##cE]##;aaa:#a#a/#a#a/#a#e^'
    )
    // Never show text: only its length, and no letters or CJK inside a sequence body.
    expect(untypedInputShape('hello')).toBe('text:5')
    expect(untypedInputShape('\x1b]0;\u6d4b\u8bd5\x07')).toBe('E]#;**^')
    for (let i = 0; i < 7; i += 1) {
      noteUntypedDeskInput('tab-e:leaf', '\x1b[?1u')
    }
    expect(breadcrumb).toHaveBeenCalledTimes(5)
    expect(breadcrumb).toHaveBeenCalledWith('desk_untyped_input', {
      pane: 'tab-e:leaf',
      length: 5,
      shape: 'E[?#u'
    })
  })
})
