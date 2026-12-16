import {
  parseWslUncPath,
  windowsDrivePathToLinux,
  wslUncPathToLinux,
  toWindowsWslPath,
  toWindowsWslDrivePath
} from '../../../shared/file-access/wsl-paths'
import { stripWin32LongPathPrefix } from '../../../shared/file-access/windows-path-access'

export function wslSpelling(raw: string, distro: string | null): string | null {
  const value = stripWin32LongPathPrefix(raw)
  if (!value || Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) {
    return null
  }
  const unc = parseWslUncPath(value)
  const path = unc
    ? distro
      ? wslUncPathToLinux(value, distro)
      : null
    : (windowsDrivePathToLinux(value) ?? value)
  if (!path?.startsWith('/') || path.startsWith('//') || path.split('/').includes('..')) {
    return null
  }
  return `/${path
    .split('/')
    .filter((part) => part && part !== '.')
    .join('/')}`
}

export function pathVariants(path: string, root: string, distro: string | null) {
  const linux = wslSpelling(path, distro)
  if (!linux) {
    return null
  }
  const win = distro ? toWindowsWslPath(linux, distro) : toWindowsWslDrivePath(linux)
  const base = wslSpelling(root, distro)
  const prefix = base === '/' ? '/' : `${base}/`
  const relative = !base
    ? null
    : linux === base
      ? '.'
      : linux.startsWith(prefix)
        ? linux.slice(prefix.length)
        : null
  return { linux, win, relative }
}
