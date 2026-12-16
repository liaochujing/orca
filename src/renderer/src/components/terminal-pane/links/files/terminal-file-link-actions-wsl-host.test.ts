import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerWindowsPathAccessEnvironments } from '@/lib/files/os-open/windows-path-access'
import { buildFileLinkActions } from './terminal-file-link-actions'

const WINDOWS_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Orca'
const WSL_HOST = {
  id: 'wsl-ubuntu',
  orcadDeployment: { kind: 'wsl' as const, distro: 'Ubuntu', localPort: 7000, remotePort: 7001 }
}
const LOOPBACK_WSL_HOST = {
  id: 'loopback-wsl',
  name: 'WSL',
  orcadDeployment: undefined,
  endpoints: [
    {
      id: 'test-loopback',
      kind: 'websocket' as const,
      label: 'WSL',
      endpoint: 'ws://127.0.0.1:6768'
    }
  ]
}

function rowLabels(runtimeEnvironmentId: string, filePath = '/home/me/repo/notes.md'): string[] {
  const actions = buildFileLinkActions(
    filePath,
    null,
    null,
    { worktreeId: 'wt-1', worktreePath: '/home/me/repo', runtimeEnvironmentId },
    { kind: 'runtime', runtimeEnvironmentId },
    (_key, fallback) => fallback
  )
  return [
    actions.alternate?.label,
    ...(actions.secondaryActions ?? []).map((row) => row.label)
  ].filter((label): label is string => Boolean(label))
}

beforeEach(() => {
  vi.stubGlobal('navigator', { userAgent: WINDOWS_AGENT })
  registerWindowsPathAccessEnvironments(() => [WSL_HOST, LOOPBACK_WSL_HOST])
})

afterEach(() => {
  vi.unstubAllGlobals()
  registerWindowsPathAccessEnvironments(() => [])
})

describe('file link rows for a WSL host project (#63251)', () => {
  it('offers Open with default app and Reveal in File Explorer for a distro this desktop runs', () => {
    const labels = rowLabels('wsl-ubuntu')
    expect(labels).toContain('Open with default app')
    expect(labels).toContain('Reveal in File Explorer')
    expect(labels).not.toContain('Download & open with default app')
    expect(labels).not.toContain('Download…')
  })

  it('offers Open with default app and Reveal in File Explorer for a loopback-paired WSL host', () => {
    const labels = rowLabels('loopback-wsl')
    expect(labels).toContain('Open with default app')
    expect(labels).toContain('Reveal in File Explorer')
    expect(labels).not.toContain('Download & open with default app')
    expect(labels).not.toContain('Download…')
  })

  it('treats a Windows drive path printed inside a remote session as local on Windows desktop', () => {
    const labels = rowLabels('paired-server', 'D:\\Orca\\App\\resources\\_patch\\apply-patch.bat')
    expect(labels).toContain('Open with default app')
    expect(labels).toContain('Reveal in File Explorer')
    expect(labels).not.toContain('Download & open with default app')
    expect(labels).not.toContain('Download…')
  })

  it('keeps Download & open for a server on another machine', () => {
    const labels = rowLabels('paired-server')
    expect(labels).toContain('Download & open with default app')
    expect(labels).not.toContain('Open with default app')
    expect(labels).not.toContain('Reveal in File Explorer')
  })
})
