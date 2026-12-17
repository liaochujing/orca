import { describe, expect, it } from 'vitest'
import { resolveExternalEditorLaunchSpec } from './external-editor-launch'

const options = { platform: 'win32' as const, fileExists: () => false }
const unc = '\\\\wsl.localhost\\Ubuntu-24.04\\home\\user\\项目 a\\Makefile'

describe('VS Code launch for a WSL path', () => {
  it('opens a file by its remote URI, even without an extension', () => {
    const spec = resolveExternalEditorLaunchSpec('code', unc, { ...options, targetIsFile: true })
    expect(spec.spawnArgs).toEqual([
      '--file-uri',
      'vscode-remote://wsl+Ubuntu-24.04/home/user/%E9%A1%B9%E7%9B%AE%20a/Makefile'
    ])
  })

  it('keeps a folder as a remote workspace', () => {
    const spec = resolveExternalEditorLaunchSpec('code', unc, options)
    expect(spec.spawnArgs).toEqual(['--remote', 'wsl+Ubuntu-24.04', '/home/user/项目 a/Makefile'])
  })

  it('keeps Cursor opening a local file in a new window', () => {
    const local = 'D:\\Work\\a.txt'
    const spec = resolveExternalEditorLaunchSpec('cursor', local, {
      ...options,
      targetIsFile: true
    })
    expect(spec.spawnArgs).toEqual(['--new-window', local])
  })
})
