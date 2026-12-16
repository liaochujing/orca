import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resolveNativeChatFileLink } from '@/components/native-chat/links/actions/native-chat-file-link'
import {
  isClientLocalWindowsDrivePath,
  isLocalWindowsFileHost,
  registerWindowsPathAccessEnvironments
} from '@/lib/files/os-open/windows-path-access'
import { createNativeChatFileHref } from '../../../../../../shared/native-chat/file-access/native-chat-href-routing'
import { extractTerminalFileLinks } from '../../../../../../shared/terminal/links/terminal-links'
import { resolveFileLinkTarget } from './terminal-file-link-target'

const loopback = {
  id: 'loopback',
  name: 'WSL',
  endpoints: [
    { id: 'one', kind: 'websocket' as const, label: 'WSL', endpoint: 'ws://127.0.0.1:6768' }
  ]
}
const remote = {
  ...loopback,
  id: 'office',
  endpoints: [{ ...loopback.endpoints[0], endpoint: 'wss://office.example.ts.net' }]
}
const drive = 'D:\\work\\src\\hello.ts'

beforeEach(() => {
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Orca' })
  registerWindowsPathAccessEnvironments(() => [
    loopback,
    remote,
    { ...loopback, id: 'mixed', endpoints: [...loopback.endpoints, ...remote.endpoints] },
    { ...loopback, id: 'tunnel', connectionDependency: 'ssh-tunnel' },
    {
      id: 'managed',
      orcadDeployment: { kind: 'wsl', distro: 'Ubuntu', localPort: 7000, remotePort: 7001 }
    }
  ])
})
afterEach(() => {
  vi.unstubAllGlobals()
  registerWindowsPathAccessEnvironments(() => [])
})

it.each(['office', 'mixed'])(
  'keeps a drive on %s through terminal detection and chat activation',
  (runtimeEnvironmentId) => {
    const host = { worktreeId: 'wt', worktreePath: '/mnt/d/work', runtimeEnvironmentId }
    const [parsed] = extractTerminalFileLinks(`${drive}:17:3`)
    const target = resolveFileLinkTarget(parsed, { ...host, cwd: host.worktreePath })
    const expected = { absolutePath: '/mnt/d/work/src/hello.ts', line: 17, column: 3 }
    expect(target).toMatchObject({ ...expected, isRemoteRuntimePath: true })
    expect(
      resolveNativeChatFileLink(createNativeChatFileHref(`${drive}:17:3`), host)
    ).toMatchObject(expected)
    expect(isLocalWindowsFileHost(target!.fileContext)).toBe(false)
  }
)

it('lets the remote host resolve a mount outside the active workspace', () => {
  const [parsed] = extractTerminalFileLinks(drive)
  const host = {
    worktreeId: 'wt',
    worktreePath: '/home/dev/project',
    runtimeEnvironmentId: 'office'
  }
  expect(resolveFileLinkTarget(parsed, { ...host, cwd: host.worktreePath })).toMatchObject({
    absolutePath: '/mnt/d/work/src/hello.ts',
    isRemoteRuntimePath: false,
    fileContext: { target: { kind: 'environment', environmentId: 'office' } }
  })
})

it('only shares drives with Windows itself and its local WSL hosts', () => {
  const driveOn = (environmentId: string) =>
    isClientLocalWindowsDrivePath(drive, { target: { kind: 'environment', environmentId } })
  expect(driveOn('managed')).toBe(true)
  expect(driveOn('loopback')).toBe(true)
  expect(driveOn('tunnel')).toBe(false)
  expect(driveOn('missing')).toBe(false)
  expect(isClientLocalWindowsDrivePath(drive, { target: { kind: 'local' } })).toBe(true)
  expect(
    isClientLocalWindowsDrivePath(drive, { target: { kind: 'local' }, connectionId: 'ssh' })
  ).toBe(false)
  expect(
    isClientLocalWindowsDrivePath(drive, { target: { kind: 'local' }, sourceHostResolved: false })
  ).toBe(false)
})

it('keeps a remote Windows drive in its Windows workspace', () => {
  const [parsed] = extractTerminalFileLinks(drive, true)
  const target = resolveFileLinkTarget(parsed, {
    worktreeId: 'wt',
    worktreePath: 'D:\\work',
    cwd: 'D:\\work',
    runtimeEnvironmentId: 'office'
  })
  expect(target).toMatchObject({ absolutePath: 'D:/work/src/hello.ts', isRemoteRuntimePath: true })
  expect(isLocalWindowsFileHost(target!.fileContext)).toBe(false)
})
