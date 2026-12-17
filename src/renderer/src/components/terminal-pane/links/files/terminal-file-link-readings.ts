import type { IBuffer } from '@xterm/xterm'
import { isClientLocalWindowsDrivePath } from '@/lib/files/os-open/windows-path-access'
import { resolveFileLinkTarget, type FileLinkHost } from './terminal-file-link-target'
import { extractTerminalFileLinkReadings } from '../../../../../../shared/terminal/links/terminal-links'
import { terminalLogicalLinkHasOscLink } from '../../../../../../shared/terminal/links/terminal-osc-link-cells'
import { rangeForParsedFileLink } from '../../../../../../shared/terminal/links/wrapped-terminal-link-ranges'
import { buildCandidateLogicalLinesForBufferPosition } from '../../../../../../shared/terminal/links/terminal-link-buffer-hit-testing'

export function fileLinksOnRow(buffer: IBuffer, bufferLineNumber: number, windowsHost: boolean) {
  // Why: xterm hit-tests only the hovered row, so checking the rest of a long line wastes host stats.
  return buildCandidateLogicalLinesForBufferPosition(buffer, bufferLineNumber).flatMap(
    (logicalLine) => {
      const { links, guesses, repoRootGuesses } = extractTerminalFileLinkReadings(
        logicalLine.text,
        windowsHost
      )
      // Why guesses too: every reading below is shown only once the host finds its file.
      return [
        ...[...links, ...guesses].map((parsed) => ({ parsed, fromRepoRoot: false })),
        ...repoRootGuesses.map((parsed) => ({ parsed, fromRepoRoot: true }))
      ].flatMap(({ parsed, fromRepoRoot }) => {
        const range = rangeForParsedFileLink(logicalLine, parsed.startIndex, parsed.endIndex)
        return range && range.start.y <= bufferLineNumber && range.end.y >= bufferLineNumber
          ? [{ logicalLine, parsed, range, fromRepoRoot }]
          : []
      })
    }
  )
}

export function standaloneDriveLink(
  buffer: IBuffer,
  rowLinks: ReturnType<typeof fileLinksOnRow>,
  linkHost: FileLinkHost
) {
  if (!rowLinks.length) {
    return null
  }
  // A standalone drive path needs no guesses. Let the first click reach the menu while
  // the normal open action checks the file on its owner, even on a slow connection.
  const { logicalLine, parsed, range } = rowLinks[0]
  if (
    /^[a-zA-Z]:[\\/]/.test(parsed.pathText) &&
    rowLinks.every(
      (row) =>
        !row.fromRepoRoot &&
        row.parsed.pathText === parsed.pathText &&
        row.logicalLine.text.trim() === parsed.displayText &&
        row.range.start.y === range.start.y &&
        row.range.start.x === range.start.x &&
        row.range.end.y === range.end.y &&
        row.range.end.x === range.end.x
    ) &&
    !terminalLogicalLinkHasOscLink(buffer, logicalLine, parsed.startIndex, parsed.endIndex)
  ) {
    const target = resolveFileLinkTarget(parsed, linkHost)
    if (
      target?.fileContext.sourceHostResolved &&
      (isClientLocalWindowsDrivePath(target.absolutePath, target.fileContext) ||
        /^\/mnt\/[a-z]\//.test(target.absolutePath))
    ) {
      return { range, text: parsed.displayText, target }
    }
  }
  return null
}
