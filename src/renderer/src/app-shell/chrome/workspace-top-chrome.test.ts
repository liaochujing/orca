import { describe, expect, it } from 'vitest'
import {
  hasTrailingWindowControls,
  shouldShowWorkspaceTopChromeBar,
  type WorkspaceTopChromeInput
} from './workspace-top-chrome'

const BASE_TOP_CHROME_INPUT: WorkspaceTopChromeInput = {
  hasTrailingWindowControls: true,
  leftTitlebarShouldMount: true,
  stackedSidebarOpen: false,
  connectedToRightSidebar: false
}

describe('hasTrailingWindowControls', () => {
  it('detects trailing native overlay controls and clears them in fullscreen or leading-only layouts', () => {
    expect(
      hasTrailingWindowControls({
        nativeControls: { active: true, leading: 0, trailing: 138 },
        hasCustomTitleBar: true,
        tilingControls: false,
        isFullScreen: false
      })
    ).toBe(true)

    expect(
      hasTrailingWindowControls({
        nativeControls: { active: true, leading: 0, trailing: 0 },
        hasCustomTitleBar: true,
        tilingControls: false,
        isFullScreen: true
      })
    ).toBe(false)

    expect(
      hasTrailingWindowControls({
        nativeControls: { active: true, leading: 40, trailing: 0 },
        hasCustomTitleBar: true,
        tilingControls: false,
        isFullScreen: false
      })
    ).toBe(false)
  })

  it('handles frameless fallback, Linux tiling mode, macOS, and web clients', () => {
    expect(
      hasTrailingWindowControls({
        nativeControls: { active: false, leading: 0, trailing: 0 },
        hasCustomTitleBar: true,
        tilingControls: false,
        isFullScreen: false
      })
    ).toBe(true)

    expect(
      hasTrailingWindowControls({
        nativeControls: { active: false, leading: 0, trailing: 0 },
        hasCustomTitleBar: true,
        tilingControls: true,
        isFullScreen: false
      })
    ).toBe(false)

    expect(
      hasTrailingWindowControls({
        nativeControls: { active: false, leading: 0, trailing: 0 },
        hasCustomTitleBar: false,
        tilingControls: false,
        isFullScreen: false
      })
    ).toBe(false)
  })
})

describe('shouldShowWorkspaceTopChromeBar', () => {
  it('enables the 36px frame chrome row only when trailing window controls are uncovered by a docked right sidebar', () => {
    expect(shouldShowWorkspaceTopChromeBar(BASE_TOP_CHROME_INPUT)).toBe(true)
    expect(
      shouldShowWorkspaceTopChromeBar({ ...BASE_TOP_CHROME_INPUT, connectedToRightSidebar: true })
    ).toBe(false)
    expect(
      shouldShowWorkspaceTopChromeBar({
        ...BASE_TOP_CHROME_INPUT,
        hasTrailingWindowControls: false
      })
    ).toBe(false)
    expect(
      shouldShowWorkspaceTopChromeBar({ ...BASE_TOP_CHROME_INPUT, leftTitlebarShouldMount: false })
    ).toBe(false)
    expect(
      shouldShowWorkspaceTopChromeBar({ ...BASE_TOP_CHROME_INPUT, stackedSidebarOpen: true })
    ).toBe(false)
  })
})
